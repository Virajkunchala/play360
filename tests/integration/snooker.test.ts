import 'reflect-metadata';
import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createApplication} from '../../apps/api/src/bootstrap';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
import {createPool,readConfig} from '../../packages/database/src/connection';
import {issueKey} from '../../packages/database/src/keys';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {hashPassword} from '../../packages/database/src/staff-password';

const organizationId='10000000-0000-4000-8000-000000000000';
const propertyId='10000000-0000-4000-8000-000000000001';
const foreignProperty='20000000-0000-4000-8000-000000000001';
const integrationId='10000000-0000-4000-8000-000000000010';
const resourceId='snooker-1';
const browserPath=process.env.PLAY360_SNOOKER_BROWSER;
const date=businessToday();
const root='/staff/bookings/snooker';
const collections='/staff/properties/'+propertyId+'/collections';
let pool:Pool,app:NestExpressApplication,base:string,key:string;
let owner:Record<string,string>,staff:Record<string,string>,ownerEmail:string,staffEmail:string;
const password='Synthetic-snooker-password';

before(async()=>{
 const url=process.env.TEST_DATABASE_URL;
 if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated test database required');
 process.env.APP_ENV='local';
 process.env.NODE_ENV='test';
 process.env.DATABASE_URL=url;
 const separate='play360_test_snooker_'+randomUUID().replaceAll('-','');
 const admin=createPool(readConfig());
 try {await admin.query('CREATE DATABASE "'+separate+'"');}
 finally {await admin.end();}
 const isolated=new URL(url);
 isolated.pathname='/'+separate;
 process.env.DATABASE_URL=isolated.toString();
 pool=createPool(readConfig());
 await migrate(pool);
 await seed(pool,'local');
 await pool.query("UPDATE resource_schedules SET opening_time='00:00',closing_time='00:00' WHERE property_id=$1 AND resource_id LIKE 'snooker-%'",[propertyId]);
 await pool.query(`INSERT INTO sport_rate_versions(organization_id,property_id,channel,sport,version,slot_minutes,weekday_minor,weekend_minor,weekend_days,provenance)
   VALUES ($1,$2,'walk_in','snooker',1,60,60001,80001,ARRAY[0,6],'local_fixture')`,[organizationId,propertyId]);
 app=await createApplication();
 await app.listen(0,'127.0.0.1');
 base=await app.getUrl();
 owner=await login(true);
 staff=await login(false);
 key=(await issueKey(pool,{integrationId,propertyIds:[propertyId],environment:'local',
  label:'snooker-check',permissions:['catalog:read','inventory:read','inventory:write']})).key;
});
after(async()=>{await app?.close();await pool?.end();});

function request(path:string,headers:Record<string,string>,method='GET',body?:unknown) {
 return fetch(base+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},
   ...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function login(isOwner:boolean) {
 const id=randomUUID(), email=randomUUID()+'@test.invalid';
 if(isOwner)ownerEmail=email;
 else staffEmail=email;
 await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',
  [id,organizationId,email,await hashPassword(password),isOwner]);
 if(!isOwner)await pool.query("INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,'receptionist')",[organizationId,id,propertyId]);
 const response=await request('/staff/auth/login',{},'POST',{email,password});
 assert.equal(response.status,201);
 return {Cookie:response.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await response.json() as any).csrfToken};
}
async function json(response:Response,status:number) {
 const result=await response.json() as any;
 assert.equal(response.status,status,JSON.stringify(result));
 return result;
}
function partner(start:string,end:string,court=resourceId) {
 return request('/integrations/khelomore/v1/bookings',{'X-Api-Key':key},'POST',{
  km_booking_ref:randomUUID(),venue_id:propertyId,slots:[{court_id:court,date,start_time:start,end_time:end}],
  customer:{name:'Synthetic guest',mobile:'+919999999999'},payment:{collected_by:'khelomore',amount:600,currency:'INR'}
 });
}

test('timed play locks native slots, preserves the hourly rate on extension and finalizes one receipt',async t=>{
 const startTime=Date.parse(date+'T11:15:20+05:30');
 const clock=t.mock.method(Date,'now',()=>startTime);
 const booking={propertyId,resourceId,requestId:randomUUID()};
 assert.equal((await request(root+'?propertyId='+foreignProperty,staff)).status,403);
 assert.equal((await request(root,staff,'POST',{...booking,resourceId:'badminton-1'})).status,404);
 await json(await partner('13:00','14:00'),201);
 const attempts=[booking,{...booking,requestId:randomUUID()}];
 const race=await Promise.all(attempts.map(body=>request(root,staff,'POST',body)));
 const winner=race.find(response=>response.status===201)!;
 const session=await json(winner,201);
 assert.equal((await json(await request(root,staff,'POST',attempts[race.indexOf(winner)]),201)).id,session.id);
 assert.equal((await json(race.find(response=>response!==winner)!,409)).error.code,'SNOOKER_ALREADY_IN_PLAY');
 assert.equal(Date.parse(session.startedAt),startTime);
 assert.equal(Date.parse(session.authorizedUntil)-startTime,3600000);
 const hourly=[0,6].includes(new Date(date+'T12:00:00Z').getUTCDay())?80001:60001;
 assert.equal(session.totalMinor,hourly);
 assert.equal(session.extensionMinor,Math.ceil(hourly/2));
 const calendar=await json(await request('/staff/bookings/calendar?propertyId='+propertyId+'&date='+date,staff),200);
 for(const startTime of ['11:00','12:00'])assert.ok(calendar.cells.some((cell:any)=>cell.timedSessionId===session.id&&cell.startTime===startTime));
 const allocated=(await pool.query(`SELECT c.start_minute FROM inventory_allocations a JOIN inventory_cells c ON c.id=a.cell_id
  WHERE a.operation_id=$1 AND a.active ORDER BY c.start_minute`,[session.id])).rows;
 assert.deepEqual(allocated.map(cell=>cell.start_minute),[660,720]);
 assert.equal((await json(await partner('12:00','13:00'),409)).error.code,'SLOT_UNAVAILABLE');
 assert.equal((await json(await request('/staff/bookings/blocks/'+session.id+'/release',owner,'POST',{}),409)).error.code,'SNOOKER_USE_END_PLAY');

 await pool.query(`INSERT INTO sport_rate_versions(organization_id,property_id,channel,sport,version,slot_minutes,weekday_minor,weekend_minor,weekend_days,provenance)
   VALUES ($1,$2,'walk_in','snooker',2,60,100000,100000,ARRAY[0,6],'local_fixture')`,[organizationId,propertyId]);
 const sessionPath=root+'/'+session.id;
 const extra={propertyId,expectedExtensions:0,action:'extend',requestId:randomUUID()};
 const [one,two]=await Promise.all([request(sessionPath,staff,'POST',extra),request(sessionPath,staff,'POST',extra)]);
 const extended=await json(one,201);
 assert.deepEqual(await json(two,201),extended);
 assert.equal(extended.extensions,1);
 assert.equal(extended.totalMinor,hourly+Math.ceil(hourly/2));
 assert.equal(Date.parse(extended.authorizedUntil)-startTime,5400000);
 assert.equal((await json(await request(sessionPath,staff,'POST',{...extra,expectedExtensions:1,requestId:randomUUID()}),409)).error.code,'SNOOKER_TABLE_UNAVAILABLE');
 const closed={propertyId,action:'finish',expectedExtensions:1,payment:{cashMinor:extended.totalMinor,upiMinor:0}};
 clock.mock.mockImplementation(()=>startTime+10*60000);
 assert.equal((await json(await request(sessionPath,staff,'POST',closed),409)).error.code,'COLLECTIONS_DISABLED');
 assert.equal((await json(await request(root+'?propertyId='+propertyId,staff),200)).sessions.length,1);
 await json(await request(collections+'/settings',owner,'PUT',{enabled:true}),200);
 const results=await Promise.all([request(sessionPath,staff,'POST',closed),request(sessionPath,staff,'POST',closed)]);
 for(const result of results)assert.equal((await json(result,201)).totalMinor,extended.totalMinor);
 assert.equal((await json(await request(root+'?propertyId='+propertyId,staff),200)).sessions.length,0);
 const saved=await json(await request(collections+'?from='+date+'&to='+date,staff),200);
 assert.equal(saved.charges.find((charge:any)=>charge.id===session.id).outstandingMinor,0);
 assert.equal(saved.receipts.filter((receipt:any)=>receipt.targetId===session.id).length,1);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM snooker_session_extensions WHERE operation_id=$1',[session.id])).rows[0].n),1);
 await json(await partner('12:00','13:00'),201);
});

test('receptionist can start, extend and finish a snooker session in a mobile browser',{skip:!browserPath},async t=>{
 t.mock.method(Date,'now',()=>Date.parse(date+'T15:15:00+05:30'));
 const origin=process.env.STAFF_ORIGIN;
 process.env.STAFF_ORIGIN=base;
 const browser=await chromium.launch({executablePath:browserPath,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);
  await page.getByLabel('Email',{exact:true}).fill(staffEmail);
  await page.getByLabel('Password',{exact:true}).fill(password);
  const loginResult=page.waitForResponse(response=>response.url().endsWith('/staff/auth/login')&&response.request().method()==='POST');
  await page.getByRole('button',{name:/^Sign in/}).click();
  assert.equal((await loginResult).status(),201);
  await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  const panel=page.getByRole('region',{name:'Snooker sessions'});
  await panel.getByRole('combobox',{name:'Snooker table'}).selectOption('snooker-4');
  await panel.getByRole('button',{name:/^Start play/}).click();
  await panel.getByRole('status').filter({hasText:'Play started.'}).waitFor();
  await panel.getByRole('button',{name:/^Extend 30 min/}).click();
  await panel.getByRole('status').filter({hasText:'Extended by 30 minutes.'}).waitFor();
  await panel.getByRole('button',{name:'End play',exact:true}).click();
  await panel.getByRole('button',{name:'Confirm end play',exact:true}).click();
  await panel.getByRole('status').filter({hasText:'Play ended.'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),true);
  assert.deepEqual(errors,[]);
 }finally{
  await browser.close();
  if(origin===undefined)delete process.env.STAFF_ORIGIN;
  else process.env.STAFF_ORIGIN=origin;
 }
});

test('a previous-day overrun blocks current inventory until staff end play',async t=>{
 const clock=t.mock.method(Date,'now',()=>Date.parse(date+'T10:00:00+05:30'));
 const booking=await json(await request(root,staff,'POST',{propertyId,resourceId:'snooker-2',requestId:randomUUID()}),201);
 await pool.query(`UPDATE snooker_sessions SET business_date=business_date-1,started_at=started_at-interval '24 hours',
   authorized_until=authorized_until-interval '24 hours' WHERE operation_id=$1`,[booking.id]);
 clock.mock.restore();
 const [currentHour]=(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',hourCycle:'h23'}).format(new Date())).split(':');
 const end=String((Number(currentHour)+1)%24).padStart(2,'0')+':00';
 assert.equal((await json(await partner(currentHour+':00',end,'snooker-2'),409)).error.code,'SLOT_UNAVAILABLE');
 assert.equal((await json(await request(root+'/'+booking.id,staff,'POST',{propertyId,action:'extend',expectedExtensions:0,requestId:randomUUID()}),422)).error.code,'SNOOKER_OUTSIDE_HOURS');
 await json(await request(root+'/'+booking.id,staff,'POST',{propertyId,action:'finish',expectedExtensions:0}),201);
 await json(await partner(currentHour+':00',end,'snooker-2'),201);
});

test('table rates override the sport price for quotes and timed play, while open play keeps its original rate', async t => {
 const table = 'snooker-3';
 const path = '/staff/properties/'+propertyId+'/resources/'+table+'/snooker-rate';
 const clock = Date.parse(date+'T11:15:20+05:30');
 t.mock.method(Date,'now',()=>clock);
 const day = new Date(date+'T12:00:00Z').getUTCDay();
 const next = (weekday: number) => new Date(Date.parse(date)+((weekday-day+7)%7)*86_400_000).toISOString().slice(0,10);
 const quote = async (resourceId: string, serviceDate: string) => json(await request('/staff/pricing/quotes',staff,'POST',{
  propertyId, entries:[{resourceId,sport:'snooker',date:serviceDate,startTime:'18:00',endTime:'19:00'}]
 }),201);
 const defaultQuote = await quote(table,next(1));
 assert.equal((await request(path,staff)).status,403);
 assert.equal((await request(path,staff,'PUT',{expectedVersion:0,weekdayMinor:70000,weekendMinor:85000})).status,403);
 assert.equal((await request(path.replace(propertyId,foreignProperty),owner)).status,404);
 assert.equal((await request(path.replace(table,'badminton-1'),owner)).status,404);
 assert.equal((await request(path,owner,'PUT',{expectedVersion:0,weekdayMinor:70000,weekendMinor:null})).status,400);

 const override = {expectedVersion:0,weekdayMinor:70000,weekendMinor:85000};
 const edits = await Promise.all([request(path,owner,'PUT',override),request(path,owner,'PUT',override)]);
 assert.deepEqual(edits.map(response=>response.status).sort(),[200,409]);
 assert.deepEqual(await json(await request(path,owner),200),{resourceId:table,version:1,weekdayMinor:70000,weekendMinor:85000});
 assert.equal((await request('/staff/pricing/quotes/'+defaultQuote.id,staff)).status,409);
 const weekday = await quote(table,next(1));
 const weekend = await quote(table,next(6));
 assert.equal(weekday.totalMinor,70000);
 assert.equal(weekday.entries[0].rateSource,'snooker_table');
 assert.equal(weekend.totalMinor,85000);
 assert.equal((await quote('snooker-6',next(1))).totalMinor,defaultQuote.totalMinor);

 const started = await json(await request(root,staff,'POST',{propertyId,resourceId:table,requestId:randomUUID()}),201);
 const openingPrice = [0,6].includes(day) ? 85000 : 70000;
 assert.equal(started.totalMinor,openingPrice);
 const sessionPath = root+'/'+started.id;
 await json(await request(path,owner,'PUT',{expectedVersion:1,weekdayMinor:90000,weekendMinor:100000}),200);
 const booking = {propertyId,reference:'TABLE-'+randomUUID(),quoteId:weekday.id,amountMinor:weekday.totalMinor,currency:'INR',
  customer:{name:'Synthetic guest',mobile:'+919999999999'}};
 assert.equal((await json(await request('/staff/bookings',staff,'POST',booking),409)).error.code,'QUOTE_REFRESH_REQUIRED');
 const extension = await json(await request(sessionPath,staff,'POST',{propertyId,action:'extend',expectedExtensions:0,requestId:randomUUID()}),201);
 assert.equal(extension.totalMinor,openingPrice*1.5);
 await json(await request(sessionPath,staff,'POST',{propertyId,action:'finish',expectedExtensions:1}),201);
 const saved = (await pool.query('SELECT charged_minor,entries FROM staff_booking_prices WHERE operation_id=$1',[started.id])).rows[0];
 assert.equal(Number(saved.charged_minor),extension.totalMinor);
 assert.equal(saved.entries[0].rateSource,'snooker_table');
 assert.equal(saved.entries[0].rateVersion,1);
 const fresh = await quote(table,next(1));
 assert.equal(fresh.totalMinor,90000);
 assert.equal((await json(await request('/staff/bookings',staff,'POST',{...booking,quoteId:fresh.id,amountMinor:89999}),422)).error.code,'PRICE_BELOW_MINIMUM');
 await json(await request('/staff/bookings',staff,'POST',{...booking,quoteId:fresh.id,amountMinor:fresh.totalMinor}),201);

 await json(await request(path,owner,'PUT',{expectedVersion:2,weekdayMinor:null,weekendMinor:null}),200);
 const inherited = await quote(table,next(1));
 assert.equal(inherited.totalMinor,defaultQuote.totalMinor);
 assert.equal(inherited.entries[0].rateSource,'sport');
});

test('owner can save and clear a Snooker table price in Pricing & plans',{skip:!browserPath},async()=>{
 const origin = process.env.STAFF_ORIGIN;
 process.env.STAFF_ORIGIN = base;
 const browser = await chromium.launch({executablePath:browserPath,headless:true});
 try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.goto(base);
  await page.getByLabel('Email',{exact:true}).fill(ownerEmail);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:/^Sign in/}).click();
  await page.getByRole('button',{name:/Pricing & plans/}).click();
  await page.getByLabel('Sport / category').selectOption('snooker');
  const section = page.getByRole('region',{name:'Snooker table prices'});
  await section.getByLabel('Snooker pricing table').selectOption('snooker-4');
  await section.getByLabel('Table weekday price (₹ per hour)').fill('500');
  await section.getByLabel('Table weekend price (₹ per hour)').fill('650');
  await section.getByRole('button',{name:'Save table prices'}).click();
  await section.getByRole('status').filter({hasText:'Table prices saved.'}).waitFor();
  await section.getByLabel('Snooker pricing table').selectOption('snooker-5');
  await section.getByText('Using default Snooker prices.').waitFor();
  await section.getByLabel('Snooker pricing table').selectOption('snooker-4');
  assert.equal(await section.getByLabel('Table weekend price (₹ per hour)').inputValue(),'650');
  await section.getByRole('button',{name:'Use default Snooker prices'}).click();
  await section.getByRole('status').filter({hasText:'Table now uses the default Snooker price.'}).waitFor();
 } finally {
  await browser.close();
  if (origin === undefined) delete process.env.STAFF_ORIGIN;
  else process.env.STAFF_ORIGIN = origin;
 }
});
