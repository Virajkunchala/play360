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

const org='10000000-0000-4000-8000-000000000000';
const propertyId='10000000-0000-4000-8000-000000000001';
const foreignProperty='20000000-0000-4000-8000-000000000001';
const kmIntegration='10000000-0000-4000-8000-000000000010';
const playoIntegration='10000000-0000-4000-8000-000000000011';
const date=new Date(Date.parse(businessToday())+86400000).toISOString().slice(0,10);
const root='/staff/bookings/membership-reservations';
const query='?propertyId='+propertyId;
const password='Synthetic-membership-reservations-password';
const browserPath=process.env.PLAY360_MEMBERSHIP_BROWSER;
const staffOrigin='http://127.0.0.1:3000';
let pool:Pool,app:NestExpressApplication,base:string,planId:string,staffEmail:string,kmKey:string,playoKey:string;
let owner:Record<string,string>,staff:Record<string,string>;

before(async()=>{
 const url=process.env.TEST_DATABASE_URL;
 if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated test database required');
 process.env.APP_ENV='local';
 process.env.NODE_ENV='test';
 process.env.DATABASE_URL=url;
 const database='play360_test_memberslot_'+randomUUID().replaceAll('-','');
 const admin=createPool(readConfig());
 try{await admin.query('CREATE DATABASE "'+database+'"');}finally{await admin.end();}
 const isolated=new URL(url);
 isolated.pathname='/'+database;
 process.env.DATABASE_URL=isolated.toString();
 pool=createPool(readConfig());
 await migrate(pool);
 await seed(pool,'local');
 app=await createApplication();
 await app.listen(0,'127.0.0.1');
 base=await app.getUrl();
 owner=await login(true);
 staff=await login(false);
 const permissions=['catalog:read','inventory:read','inventory:write'];
 kmKey=(await issueKey(pool,{integrationId:kmIntegration,propertyIds:[propertyId],environment:'local',label:'km-membership-slots',permissions})).key;
 playoKey=(await issueKey(pool,{integrationId:playoIntegration,propertyIds:[propertyId],environment:'local',label:'playo-membership-slots',permissions})).key;
 planId=(await result(await call('/staff/memberships/plans',owner,'PUT',{
  propertyId,name:'Kids Coaching',months:1,baseMinor:50000,expectedVersion:0,active:true
 }),200)).id;
});
after(async()=>{await app?.close();await pool?.end();});

function call(path:string,headers:Record<string,string>,method='GET',body?:unknown){
 return fetch(base+path,{method,headers:{Origin:staffOrigin,'Content-Type':'application/json',...headers},
  ...(body===undefined?{}:{body:JSON.stringify(body)})});
}
async function result(response:Response,status:number){
 const document=await response.json() as any;
 assert.equal(response.status,status,JSON.stringify(document));
 return document;
}
async function login(isOwner:boolean){
 const id=randomUUID(),email=randomUUID()+'@test.invalid';
 if(!isOwner)staffEmail=email;
 await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',
  [id,org,email,await hashPassword(password),isOwner]);
 if(!isOwner)await pool.query("INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,'receptionist')",[org,id,propertyId]);
 const response=await call('/staff/auth/login',{},'POST',{email,password});
 const loginData=await result(response,201);
 return{Cookie:response.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':loginData.csrfToken};
}
function reservation(resourceId='badminton-1'){
 return{propertyId,planId,requestId:randomUUID(),slot:{resourceId,date,startTime:'06:00',endTime:'07:00'}};
}
function kmBooking(courtId:string,startTime='06:00',endTime='07:00'){
 return call('/integrations/khelomore/v1/bookings',{'X-Api-Key':kmKey},'POST',{
  km_booking_ref:randomUUID(),venue_id:propertyId,slots:[{court_id:courtId,date,start_time:startTime,end_time:endTime}],
  customer:{name:'Synthetic client',mobile:'+919999999999'},payment:{collected_by:'khelomore',amount:600,currency:'INR'}
 });
}
function playoHold(courtId:string){
 return call('/integrations/playo/v1/order/create',{'X-Api-Key':playoKey},'POST',{
  venueId:propertyId,userName:'Synthetic client',userMobile:'9999999999',orders:[{
   courtId,date,startTime:'06:00:00',endTime:'07:00:00',price:600,paidAtPlayo:500,playoOrderId:'M-'+randomUUID()
  }]
 });
}
function membershipSetting(enabled:boolean,expectedVersion:number){
 return call('/staff/memberships/settings',owner,'PUT',{propertyId,enabled,expectedVersion});
}

test('receptionist reserves by type with private notes, both partners see the block, release has no charge',async()=>{
 const input={...reservation(),notes:'  Synthetic group practice  '};
 assert.equal((await result(await call(root,staff,'POST',input),403)).error.code,'MEMBERSHIPS_DISABLED');
 await result(await membershipSetting(true,0),200);
 assert.deepEqual((await result(await call(root+'/options'+query,staff),200)).plans,[{id:planId,name:'Kids Coaching'}]);
 await result(await call(root+'/options?propertyId='+foreignProperty,staff),403);
 await result(await call(root,staff,'POST',{...input,planId:randomUUID()}),422);
 await result(await call(root,staff,'POST',{...input,notes:'x'.repeat(501)}),400);
 const calls=await Promise.all([call(root,staff,'POST',input),call(root,staff,'POST',input)]);
 const outcomes=await Promise.all(calls.map(response=>result(response,201)));
 const id=outcomes[0].blockId;
 assert.equal(outcomes[1].blockId,id);
 assert.deepEqual(outcomes.map(value=>value.replay).sort(),[false,true]);
 await result(await call(root,staff,'POST',{...input,notes:'changed'}),409);
 const detail=await result(await call(root+'/'+id+query,staff),200);
 assert.equal(detail.notes,'Synthetic group practice');
 assert.equal(detail.planName,'Kids Coaching');
 await result(await call(root+'/'+id+'?propertyId='+foreignProperty,owner),404);
 const calendar=await result(await call('/staff/bookings/calendar'+query+'&date='+date,staff),200);
 assert.ok(calendar.cells.some((cell:any)=>cell.operationId===id&&cell.membershipPlanName==='Kids Coaching'));
 assert.ok(!JSON.stringify(calendar).includes('Synthetic group practice'));
 const kmGrid=await result(await call('/integrations/khelomore/v1/venues/'+propertyId+'/availability?date='+date+'&court_ids=badminton-1',{'X-Api-Key':kmKey}),200);
 assert.equal(kmGrid.courts[0].slots.find((slot:any)=>slot.start_time==='06:00').status,'blocked');
 const playoGrid=await result(await call('/integrations/playo/v1/availability?venue_id='+propertyId+'&sport_id=badminton&date='+date,{'X-Api-Key':playoKey}),200);
 assert.equal(playoGrid.courts.find((court:any)=>court.courtId==='badminton-1').slots.find((slot:any)=>slot.startTime==='06:00:00').available,false);
 assert.doesNotMatch(JSON.stringify([kmGrid,playoGrid]),/Kids Coaching|Synthetic group practice/);
 assert.equal((await result(await kmBooking('badminton-1'),409)).error.code,'SLOT_UNAVAILABLE');
 await result(await playoHold('badminton-1'),409);
 assert.equal((await result(await call('/staff/bookings/district',staff,'POST',{propertyId,reference:randomUUID(),
  slots:[input.slot],customer:{name:'Synthetic client',mobile:'9999999999'},notificationSource:'app'}),409)).error.code,'DISTRICT_MEMBERSHIP_CONFLICT');

 const tasks=await result(await call(root+'/district'+query,staff),200);
 assert.equal(tasks.tasks.find((task:any)=>task.id===id).action,'close');
 assert.ok(!JSON.stringify(tasks).includes('Synthetic group practice'));
 await result(await call(root+'/'+id+'/district',staff,'POST',{propertyId,action:'close'}),201);
 assert.equal((await result(await call(root+'/district'+query,staff),200)).tasks.length,0);
 await result(await call('/staff/bookings/blocks/'+id+'/release',owner,'POST',{}),404);
 await result(await membershipSetting(false,1),200);
 for(let attempt=0;attempt<2;attempt++)await result(await call(root+'/'+id+'/release',staff,'POST',{}),201);
 assert.equal((await result(await call(root+'/district'+query,staff),200)).tasks.find((task:any)=>task.id===id).action,'review_release');
 await result(await call(root+'/'+id+'/district',staff,'POST',{propertyId,action:'close'}),409);
 assert.equal((await result(await call(root,staff,'POST',input),201)).status,'released');
 const charges=await pool.query('SELECT operation_id FROM staff_booking_prices WHERE operation_id=$1',[id]);
 assert.equal(charges.rowCount,0);
 await result(await kmBooking('badminton-1'),201);
 await result(await call(root+'/'+id+'/district',staff,'POST',{propertyId,action:'review_release'}),201);
 await result(await membershipSetting(true,2),200);
});

test('a reservation and partner booking cannot win the same cells, and existing Playo holds keep ownership',async()=>{
 const race=await Promise.all([call(root,staff,'POST',reservation('badminton-2')),kmBooking('badminton-2')]);
 assert.deepEqual(race.map(result=>result.status).sort(),[201,409]);
 const hold=await result(await playoHold('badminton-3'),200);
 await result(await call(root,staff,'POST',reservation('badminton-3')),409);
 const orderIds=hold.orderIds.map((order:any)=>order.externalOrderId);
 assert.equal((await result(await call('/integrations/playo/v1/order/confirm',{'X-Api-Key':playoKey},'POST',{orderIds}),200)).requestStatus,'1');
});

test('a same-day batch is atomic, keeps gaps open, and groups the District checklist',async()=>{
 const {slot,...input}=reservation();
 const first={...slot,startTime:'08:00',endTime:'09:00'};
 const conflict={...first,resourceId:'badminton-2'};
 const last={...conflict,startTime:'10:00',endTime:'11:00'};
 await result(await kmBooking(conflict.resourceId,conflict.startTime,conflict.endTime),201);
 const failure=await result(await call(root,staff,'POST',{...input,slots:[first,conflict,last]}),409);
 assert.equal(failure.error.code,'SLOT_UNAVAILABLE');
 assert.deepEqual(failure.error.details.unavailableSlots,[{propertyId,...conflict}]);
 const free=await result(await call('/staff/bookings/calendar'+query+'&date='+date,staff),200);
 assert.ok(free.cells.some((cell:any)=>cell.resourceId===first.resourceId&&cell.startTime===first.startTime&&cell.status==='available'));
 assert.ok(free.cells.some((cell:any)=>cell.resourceId===last.resourceId&&cell.startTime===last.startTime&&cell.status==='available'));
 const otherDate=new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
 assert.equal((await result(await call(root,staff,'POST',{...input,slots:[first,{...last,date:otherDate}]}),422)).error.code,'MEMBERSHIP_SAME_DAY_REQUIRED');
 const {blockId}=await result(await call(root,staff,'POST',{...input,slots:[first,last]}),201);
 const replay=await result(await call(root,staff,'POST',{...input,slots:[last,first]}),201);
 assert.equal(replay.blockId,blockId);
 assert.equal(replay.replay,true);
 const detail=await result(await call(root+'/'+blockId+query,staff),200);
 assert.deepEqual(detail.slots,[{propertyId,...first},{propertyId,...last}]);
 const tasks=await result(await call(root+'/district'+query,staff),200);
 assert.deepEqual(tasks.tasks.find((task:any)=>task.id===blockId).slots,detail.slots);
 await result(await kmBooking(first.resourceId,first.startTime,first.endTime),409);
 await result(await kmBooking(last.resourceId,last.startTime,last.endTime),409);
 await result(await kmBooking(last.resourceId,'09:00','10:00'),201);
 await result(await call(root+'/'+blockId+'/release',staff,'POST',{}),201);
 await result(await kmBooking(first.resourceId,first.startTime,first.endTime),201);
 await result(await kmBooking(last.resourceId,last.startTime,last.endTime),201);
 const releasedTasks=await result(await call(root+'/district'+query,staff),200);
 assert.equal(releasedTasks.tasks.find((task:any)=>task.id===blockId).action,'review_release');
});

test('receptionist reserves and releases single and bulk slots from the calendar',{skip:!browserPath},async()=>{
 const priorOrigin=process.env.STAFF_ORIGIN;
 process.env.STAFF_ORIGIN=base;
 const browser=await chromium.launch({executablePath:browserPath,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1180,height:820}});
  await page.goto(base);
  await page.getByLabel('Email',{exact:true}).fill(staffEmail);
  await page.getByLabel('Password',{exact:true}).fill(password);
  await page.getByRole('button',{name:/^Sign in/}).click();
  await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
  const court=(await pool.query('SELECT tracking_code FROM resources WHERE id=$1 AND property_id=$2',['badminton-4',propertyId])).rows[0].tracking_code;
  await page.getByRole('button',{name:court+' 6:00 AM available',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Reserve for membership'}).click();
  await dialog.getByRole('combobox',{name:'Membership type'}).selectOption({label:'Kids Coaching'});
  await dialog.getByLabel('Notes (optional)').fill('Practice group');
  await dialog.getByRole('button',{name:'Confirm reservation'}).click();
  await page.getByRole('button',{name:court+' 6:00 AM Kids Coaching',exact:true}).click();
  await dialog.getByText('Practice group',{exact:true}).waitFor();
  page.once('dialog',event=>void event.accept());
  await dialog.getByRole('button',{name:'Release membership reservation'}).click();
  await page.getByRole('button',{name:court+' 6:00 AM available',exact:true}).waitFor();

  await page.getByRole('button',{name:'Bulk reserve for membership',exact:true}).click();
  await dialog.getByRole('combobox',{name:'Court or table'}).selectOption('badminton-4');
  await dialog.getByRole('checkbox',{name:'6:00 AM – 7:00 AM',exact:true}).check();
  await dialog.getByRole('checkbox',{name:'8:00 AM – 9:00 AM',exact:true}).check();
  await dialog.getByRole('combobox',{name:'Court or table'}).selectOption('badminton-3');
  await dialog.getByRole('checkbox',{name:'7:00 AM – 8:00 AM',exact:true}).check();
  await dialog.getByRole('heading',{name:'Selected slots (3)',exact:true}).waitFor();
  await dialog.getByRole('combobox',{name:'Membership type'}).selectOption({label:'Kids Coaching'});
  const raced=reservation('badminton-3');
  await result(await fetch(base+root,{method:'POST',headers:{Origin:base,'Content-Type':'application/json',...staff},
   body:JSON.stringify({...raced,slot:{...raced.slot,date:businessToday(),startTime:'07:00',endTime:'08:00'}})}),201);
  await dialog.getByRole('button',{name:'Confirm reservation'}).click();
  await dialog.getByRole('alert').filter({hasText:'Some selected slots are unavailable'}).waitFor();
  await dialog.getByText('· Unavailable',{exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Confirm reservation'}).isDisabled(),true);
  const otherCourt=(await pool.query('SELECT tracking_code FROM resources WHERE id=$1 AND property_id=$2',['badminton-3',propertyId])).rows[0].tracking_code;
  await dialog.getByRole('button',{name:'Remove '+otherCourt+' · 7:00 AM – 8:00 AM',exact:true}).click();
  await dialog.getByRole('checkbox',{name:'8:00 AM – 9:00 AM',exact:true}).check();
  await dialog.getByRole('button',{name:'Confirm reservation'}).click();
  await page.getByRole('button',{name:court+' 7:00 AM available',exact:true}).waitFor();
  await page.getByRole('button',{name:court+' 8:00 AM Kids Coaching',exact:true}).click();
  await dialog.getByText('3 slots in this reservation',{exact:true}).waitFor();
  page.once('dialog',event=>void event.accept());
  await dialog.getByRole('button',{name:'Release all 3 slots',exact:true}).click();
  await page.getByRole('button',{name:court+' 8:00 AM available',exact:true}).waitFor();
 }finally{
  await browser.close();
  if(priorOrigin===undefined)delete process.env.STAFF_ORIGIN;
  else process.env.STAFF_ORIGIN=priorOrigin;
 }
});
