import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createPool,readConfig} from '../../packages/database/src/connection';
import {hashPassword} from '../../packages/database/src/staff-password';
import {migrate} from '../../packages/database/src/migrate';
import {issueKey} from '../../packages/database/src/keys';
import {seed} from '../../packages/database/src/seed';
import {createApplication} from '../../apps/api/src/bootstrap';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
import {ManagedInventoryBackend} from '../../apps/api/src/inventory/managed-inventory';
import {WorkerService} from '../../apps/worker/src/worker.service';
let pool:Pool,app:NestExpressApplication,base:string,owner:Record<string,string>,reception:Record<string,string>;
const org='10000000-0000-4000-8000-000000000000',property='10000000-0000-4000-8000-000000000001',foreign='20000000-0000-4000-8000-000000000001';
const date=new Date(Date.parse(businessToday())+86400000).toISOString().slice(0,10),ratePath='/properties/'+property+'/resources/badminton-1/rate';
before(async()=>{
 const url=process.env.TEST_DATABASE_URL;
 if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated test database required');
 process.env.DATABASE_URL=url;
 process.env.APP_ENV='local';
 process.env.NODE_ENV='test';
 // These cases deliberately replace or remove rates that other suites use.
 const database='play360_test_pricing_'+randomUUID().replaceAll('-','');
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
 async function user(isOwner:boolean){const id=randomUUID(),email=randomUUID()+'@test.invalid',password='Synthetic-password-123';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,org,email,await hashPassword(password),isOwner]);if(!isOwner)await pool.query("INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,'receptionist')",[org,id,property]);const response=await request('/auth/login',{},'POST',{email,password});assert.equal(response.status,201);return{Cookie:response.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await response.json() as any).csrfToken};}
 owner=await user(true);reception=await user(false);
});
after(async()=>{await app?.close();await pool?.end();});
function request(path:string,headers=owner,method='GET',body?:unknown){return fetch(base+'/staff'+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
function quote(resource='badminton-1',start='06:00',end='08:00'){return{propertyId:property,entries:[{resourceId:resource,sport:'badminton',date,startTime:start,endTime:end}]};}
test('invalid walk-in fields are reported without creating a booking',async()=>{
 const reference='INVALID-WALKIN-'+randomUUID();
 const input={propertyId:property,reference,quoteId:randomUUID(),amountMinor:70000,currency:'INR',
  customer:{name:'Synthetic customer',mobile:'synthetic-contact'}};
 const cases=[
  [{...input,customer:{...input.customer,mobile:'1234'}},'WALK_IN_MOBILE_INVALID'],
  [{...input,customer:{...input.customer,mobile:'1234'},payment:{cashMinor:70000,upiMinor:0}},'WALK_IN_MOBILE_INVALID'],
  [{...input,customer:{...input.customer,name:''}},'WALK_IN_NAME_INVALID'],
  [{...input,payment:{cashMinor:-1,upiMinor:70000}},'WALK_IN_PAYMENT_INVALID'],
  [{...input,amountMinor:-1},'WALK_IN_CHARGE_INVALID'],
 ] as const;
 for(const [body,code] of cases){
  const response=await request('/bookings',reception,'POST',body);
  assert.equal(response.status,400);
  assert.equal((await response.json() as any).error.code,code);
 }
 assert.equal((await pool.query('SELECT 1 FROM inventory_operations WHERE external_reference=$1',[reference])).rowCount,0);
});
test('scoped administration, amount validation and concurrent version edits',async()=>{
 const catalog=await(await request('/properties',reception)).json() as any;assert.ok(catalog.properties.every((p:any)=>!Object.hasOwn(p,'integrations')));
 assert.equal((await request('/operations/status?propertyId='+property,reception)).status,403);
 assert.equal((await request(ratePath,reception,'PUT',{expectedVersion:0,amountMinor:60000,currency:'INR'})).status,403);
 for(const amount of [-1,0.5,Number.MAX_SAFE_INTEGER+1])assert.equal((await request(ratePath,owner,'PUT',{expectedVersion:0,amountMinor:amount,currency:'INR'})).status,400);
 const race=await Promise.all([60000,65000].map(amountMinor=>request(ratePath,owner,'PUT',{expectedVersion:0,amountMinor,currency:'INR'})));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 assert.equal((await request('/properties/'+foreign+'/rates')).status,404);assert.equal((await request('/properties/'+property+'/rates',reception)).status,403);
});
test('native-range quotes preserve immutable facts and reject stale/expired reads',async()=>{
 const response=await request('/pricing/quotes',reception,'POST',quote());assert.equal(response.status,201);const q=await response.json() as any;assert.equal(q.entries[0].nativeCells,2);assert.equal(q.totalMinor,q.entries[0].amountPerCellMinor*2);assert.equal(q.inventoryReserved,false);
 assert.equal((await request('/pricing/quotes/'+q.id,reception)).status,200);
 assert.equal((await request(ratePath,owner,'PUT',{expectedVersion:1,amountMinor:70000,currency:'INR'})).status,200);
 assert.equal((await request('/pricing/quotes/'+q.id,reception)).status,409);assert.equal(Number((await pool.query('SELECT total_minor FROM local_pricing_quotes WHERE id=$1',[q.id])).rows[0].total_minor),q.totalMinor);
 const fresh=await(await request('/pricing/quotes',reception,'POST',quote())).json() as any;await pool.query("UPDATE local_pricing_quotes SET expires_at=now()-interval '1 second' WHERE id=$1",[fresh.id]);assert.equal((await request('/pricing/quotes/'+fresh.id,reception)).status,409);
});
test('missing rates, off-grid, overlap, incorrect sports and disabled module fail',async()=>{
 const missing=await request('/pricing/quotes',reception,'POST',quote('badminton-2'));assert.equal(missing.status,409);assert.equal((await missing.json() as any).error.code,'RATE_NOT_CONFIGURED');
 assert.equal((await request('/pricing/quotes',reception,'POST',quote('badminton-1','06:30','07:00'))).status,422);
 const duplicate=quote();duplicate.entries.push(duplicate.entries[0]!);assert.equal((await request('/pricing/quotes',reception,'POST',duplicate)).status,422);
 const invalid=quote();invalid.entries[0]!.sport='snooker';assert.equal((await request('/pricing/quotes',reception,'POST',invalid)).status,404);
 await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,offlineBookings}','false') WHERE property_id=$1 AND state='active'",[property]);
 try{assert.equal((await request('/pricing/quotes',reception,'POST',quote())).status,403);}finally{await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,offlineBookings}','true') WHERE property_id=$1 AND state='active'",[property]);}
});
test('explicit zero rates work; audit failure rolls activation back',async()=>{
 const path='/properties/'+property+'/resources/badminton-2/rate';
 assert.equal((await request(path,owner,'PUT',{expectedVersion:0,amountMinor:0,currency:'INR'})).status,200);
 const q=await request('/pricing/quotes',reception,'POST',quote('badminton-2'));assert.equal(q.status,201);assert.equal((await q.json() as any).totalMinor,0);
 await pool.query(`CREATE FUNCTION reject_rate_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='rate.activated' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`);
 await pool.query('CREATE TRIGGER reject_rate_audit BEFORE INSERT ON staff_access_audit FOR EACH ROW EXECUTE FUNCTION reject_rate_audit()');
 try{assert.equal((await request(path,owner,'PUT',{expectedVersion:1,amountMinor:50000,currency:'INR'})).status,500);
  assert.equal((await pool.query('SELECT max(version)::int AS version FROM local_rate_versions WHERE property_id=$1 AND resource_id=$2',[property,'badminton-2'])).rows[0].version,1);
 }finally{await pool.query('DROP TRIGGER reject_rate_audit ON staff_access_audit');await pool.query('DROP FUNCTION reject_rate_audit()');}
});
test('staff booking snapshots commit with allocation; retry survives expiry and changed prices',async()=>{
 const quoted=await(await request('/pricing/quotes',reception,'POST',quote('badminton-1','10:00','11:00'))).json() as any;
 const input={propertyId:property,reference:'STAFF-'+randomUUID(),quoteId:quoted.id,amountMinor:quoted.totalMinor,currency:'INR',customer:{name:'Synthetic Customer',mobile:'synthetic-contact'}};
 assert.equal((await request('/bookings',reception,'POST',{...input,amountMinor:quoted.totalMinor-1})).status,422);
 const result=await request('/bookings',reception,'POST',input);assert.equal(result.status,201);const booked=await result.json() as any;
 const detail=await request('/bookings/'+booked.bookingId,reception);assert.equal(detail.status,200);assert.ok(!JSON.stringify(await detail.json()).includes('charged'));assert.equal((await request('/bookings/'+randomUUID(),reception)).status,404);
 assert.equal((await pool.query('SELECT cell_id FROM inventory_allocations WHERE operation_id=$1 AND active',[booked.bookingId])).rowCount,1);
 assert.equal(Number((await pool.query('SELECT charged_minor FROM staff_booking_prices WHERE operation_id=$1',[booked.bookingId])).rows[0].charged_minor),input.amountMinor);
 await pool.query("UPDATE local_pricing_quotes SET expires_at=now()-interval '1 second' WHERE id=$1",[quoted.id]);
 assert.equal((await request('/bookings',reception,'POST',input)).status,201);assert.equal((await request('/bookings',reception,'POST',{...input,amountMinor:input.amountMinor+1})).status,409);
 const backend=app.get(ManagedInventoryBackend);const scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[property],permissions:['inventory:read','inventory:write']};
 await assert.rejects(backend.createBooking({scope,externalReference:'PARTNER-'+randomUUID(),slots:[{propertyId:property,resourceId:'badminton-1',date,startTime:'10:00',endTime:'11:00'}]}));
 const worker=new WorkerService(pool,readConfig());await worker.register();try{for(let n=0;n<20;n++){const batch=await worker.processEvents();if(!batch.processed)break;}assert.equal((await pool.query("SELECT event_id FROM operational_activity WHERE operation_id=$1 AND source_provider='staff'",[booked.bookingId])).rowCount,1);}finally{await worker.stop();}
});
test('price snapshot failure rolls back allocations, operation and outbox together',async()=>{
 const quoted=await(await request('/pricing/quotes',reception,'POST',quote('badminton-2','16:00','17:00'))).json() as any;
 const reference='ROLLBACK-'+randomUUID();await pool.query(`CREATE FUNCTION reject_staff_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic snapshot failure'; END $$`);
 await pool.query('CREATE TRIGGER reject_staff_snapshot BEFORE INSERT ON staff_booking_prices FOR EACH ROW EXECUTE FUNCTION reject_staff_snapshot()');
 try{assert.equal((await request('/bookings',reception,'POST',{propertyId:property,reference,quoteId:quoted.id,amountMinor:quoted.totalMinor,currency:'INR',customer:{name:'Synthetic',mobile:'synthetic'}})).status,500);
  assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[reference])).rowCount,0);
  assert.equal((await pool.query('SELECT a.id FROM inventory_allocations a JOIN inventory_cells c ON c.id=a.cell_id WHERE c.property_id=$1 AND c.resource_id=$2 AND c.business_date=$3 AND c.start_minute=960 AND a.active',[property,'badminton-2',date])).rowCount,0);
 }finally{await pool.query('DROP TRIGGER reject_staff_snapshot ON staff_booking_prices');await pool.query('DROP FUNCTION reject_staff_snapshot()');}
});
test('staff calendar and owner cleanup/blocks preserve role boundaries and terminal retries',async()=>{
 const slot={propertyId:property,resourceId:'badminton-2',date,startTime:'18:00',endTime:'19:00'},body={propertyId:property,reference:'BLOCK-'+randomUUID(),slots:[slot]};
 assert.equal((await request('/bookings/blocks',reception,'POST',body)).status,403);
 const blocked=await request('/bookings/blocks',owner,'POST',body);assert.equal(blocked.status,201);const block=await blocked.json() as any;
 const calendar=await request('/bookings/calendar?propertyId='+property+'&date='+date,reception);assert.equal(calendar.status,200);const cells=(await calendar.json() as any).cells;assert.ok(cells.some((c:any)=>c.resourceId==='badminton-2'&&c.startTime==='18:00'&&c.status==='blocked'));assert.ok(!JSON.stringify(cells).includes('price'));
 assert.equal((await request('/bookings/blocks/'+block.blockId+'/release',reception,'POST',{})).status,403);
 assert.equal((await request('/bookings/blocks/'+block.blockId+'/release',owner,'POST',{})).status,201);assert.equal((await request('/bookings/blocks/'+block.blockId+'/release',owner,'POST',{})).status,201);
 const q=await(await request('/pricing/quotes',reception,'POST',quote('badminton-2','18:00','19:00'))).json() as any;
 const booked=await(await request('/bookings',reception,'POST',{propertyId:property,reference:'CANCEL-'+randomUUID(),quoteId:q.id,amountMinor:q.totalMinor,currency:'INR',customer:{name:'Synthetic',mobile:'synthetic'}})).json() as any;
 assert.equal((await request('/bookings/'+booked.bookingId+'/cancel',reception,'POST',{})).status,403);assert.equal((await request('/bookings/'+booked.bookingId+'/cancel',owner,'POST',{})).status,201);assert.equal((await request('/bookings/'+booked.bookingId+'/cancel',owner,'POST',{})).status,201);
 assert.equal((await pool.query('SELECT id FROM inventory_allocations WHERE operation_id=$1 AND active',[booked.bookingId])).rowCount,0);
 assert.equal((await request('/bookings/calendar?propertyId='+foreign+'&date='+date,reception)).status,403);
 const another={...body,reference:'DISABLE-'+randomUUID(),slots:[{...slot,startTime:'20:00',endTime:'21:00'}]};const activeBlock=await(await request('/bookings/blocks',owner,'POST',another)).json() as any;
 await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,staffBlocks}','false') WHERE property_id=$1 AND state='active'",[property]);
 try{assert.equal((await request('/bookings/blocks',owner,'POST',{...another,reference:'DISABLED-'+randomUUID(),slots:[{...slot,startTime:'21:00',endTime:'22:00'}]})).status,403);
  assert.equal((await request('/bookings/blocks/'+activeBlock.blockId+'/release',owner,'POST',{})).status,201);
 }finally{await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,staffBlocks}','true') WHERE property_id=$1 AND state='active'",[property]);}
});
test('staff and partner race has one owner; stale quote and allocation conflict leave no price snapshot',async()=>{
 const quoted=await(await request('/pricing/quotes',reception,'POST',quote('badminton-1','12:00','13:00'))).json() as any;
 const input={propertyId:property,reference:'RACE-'+randomUUID(),quoteId:quoted.id,amountMinor:quoted.totalMinor,currency:'INR',customer:{name:'Synthetic Customer',mobile:'synthetic-contact'}};
 const backend=app.get(ManagedInventoryBackend),scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[property],permissions:['inventory:write']};
 const results=await Promise.allSettled([request('/bookings',reception,'POST',input),backend.createBooking({scope,externalReference:'RACE-'+randomUUID(),slots:[{propertyId:property,resourceId:'badminton-1',date,startTime:'12:00',endTime:'13:00'}]})]);
 const staff=results[0];assert.equal(results[1]?.status==='fulfilled'?staff.status==='fulfilled'&&staff.value.status===409:staff.status==='fulfilled'&&staff.value.status===201,true);
 const count=await pool.query('SELECT a.id FROM inventory_allocations a JOIN inventory_cells c ON c.id=a.cell_id WHERE c.property_id=$1 AND c.resource_id=$2 AND c.business_date=$3 AND c.start_minute=720 AND a.active',[property,'badminton-1',date]);assert.equal(count.rowCount,1);
 const fresh=await(await request('/pricing/quotes',reception,'POST',quote('badminton-1','14:00','15:00'))).json() as any;
 assert.equal((await request(ratePath,owner,'PUT',{expectedVersion:2,amountMinor:80000,currency:'INR'})).status,200);
 assert.equal((await request('/bookings',reception,'POST',{...input,reference:'STALE-'+randomUUID(),quoteId:fresh.id})).status,409);
});
test('sport weekdays/weekends apply to all courts and invalidate legacy quotes',async()=>{
 const legacy=await(await request('/pricing/quotes',reception,'POST',quote('badminton-1','15:00','16:00'))).json() as any;
 const path='/properties/'+property+'/sports/badminton/rate',body={expectedVersion:0,weekdayMinor:50000,weekendMinor:80000,weekendDays:[0,6]};
 assert.equal((await request(path,reception,'PUT',body)).status,403);assert.equal((await request(path,owner,'PUT',body)).status,200);
 assert.equal((await request('/pricing/quotes/'+legacy.id,reception)).status,409);
 function day(weekday:number){const d=new Date(businessToday()+'T12:00:00Z');do{d.setUTCDate(d.getUTCDate()+1);}while(d.getUTCDay()!==weekday);return d.toISOString().slice(0,10);}
 for(const [businessDate,expected,type] of [[day(1),50000,'weekday'],[day(6),80000,'weekend'],[day(0),80000,'weekend']] as const){for(const resource of ['badminton-1','badminton-2']){const payload=quote(resource,'06:00','07:00');payload.entries[0]!.date=businessDate;const r=await request('/pricing/quotes',reception,'POST',payload);assert.equal(r.status,201);const q=await r.json() as any;assert.equal(q.totalMinor,expected);assert.equal(q.entries[0].dayType,type);assert.equal(q.entries[0].rateSource,'sport');}}
 assert.equal((await request(path,owner,'PUT',body)).status,409);
 assert.equal((await pool.query("SELECT tracking_code FROM resources WHERE property_id=$1 AND tracking_code='TT01'",[property])).rows[0].tracking_code,'TT01');
 const client=await pool.connect();try{await client.query('BEGIN');await client.query("INSERT INTO resources(organization_id,property_id,id,name) VALUES($1,$2,'tracking-test','Tracking test')",[org,property]);await client.query("INSERT INTO resource_sports(organization_id,property_id,resource_id,sport) VALUES($1,$2,'tracking-test','badminton')",[org,property]);const code=(await client.query("SELECT tracking_code FROM resources WHERE property_id=$1 AND id='tracking-test'",[property])).rows[0].tracking_code;assert.equal(code,'BT05');await client.query("INSERT INTO resource_sports(organization_id,property_id,resource_id,sport) VALUES($1,$2,'tracking-test','tennis')",[org,property]);assert.equal((await client.query("SELECT tracking_code FROM resources WHERE property_id=$1 AND id='tracking-test'",[property])).rows[0].tracking_code,code);}finally{await client.query('ROLLBACK');client.release();}
});

test('channel tariffs stay independent and refresh generated KheloMore availability without changing receipts',async()=>{
 const list='/properties/'+property+'/sport-rates',write='/properties/'+property+'/sports/badminton/rate';
 const read=async(channel:string)=>(await(await request(list+'?channel='+channel)).json() as any).sports.find((r:any)=>r.sport==='badminton');
 const local=await read('walk_in'),km=await read('khelomore');
 const key=(await issueKey(pool,{integrationId:'10000000-0000-4000-8000-000000000010',propertyIds:[property],environment:'local',label:'channel-test',permissions:['inventory:read','inventory:write']})).key;
 const partner=async(path:string,body?:unknown)=>fetch(base+'/integrations/khelomore/v1'+path,{method:body?'POST':'GET',headers:{'X-Api-Key':key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 function day(d:number){const value=new Date(businessToday()+'T12:00:00Z');do{value.setUTCDate(value.getUTCDate()+1);}while(value.getUTCDay()!==d);return value.toISOString().slice(0,10);}
 const weekday=day(1),weekend=day(6);
 const availability=async(date:string)=>{const r=await partner('/venues/'+property+'/availability?date='+date+'&court_ids=badminton-4');assert.equal(r.status,200);return(await r.json() as any).courts[0].slots;};
 await availability(weekday);await availability(weekend);
 const input={expectedVersion:km.version,weekdayMinor:12300,weekendMinor:45600,weekendDays:[0,6]};
 assert.equal((await request(write+'?channel=khelomore',reception,'PUT',input)).status,403);
 assert.equal((await request(list+'?channel=playo',reception)).status,403);
 assert.equal((await request('/properties/'+foreign+'/sport-rates?channel=khelomore')).status,404);
 assert.equal((await request(write+'?channel=unknown',owner,'PUT',input)).status,400);
 const race=await Promise.all([request(write+'?channel=khelomore',owner,'PUT',input),request(write+'?channel=khelomore',owner,'PUT',input)]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 assert.equal((await availability(weekday)).find((r:any)=>r.status==='available').price,123);
 assert.equal((await availability(weekend)).find((r:any)=>r.status==='available').price,456);
 assert.deepEqual(await read('walk_in'),local);
 assert.equal((await request(write+'?channel=playo',owner,'PUT',{...input,expectedVersion:0,weekdayMinor:78900,weekendMinor:98700})).status,200);
 assert.equal((await read('playo')).weekdayMinor,78900);assert.equal((await read('khelomore')).weekdayMinor,12300);
 const ref='CHANNEL-'+randomUUID(),body={km_booking_ref:ref,venue_id:property,slots:[{court_id:'badminton-4',date:weekday,start_time:'21:00',end_time:'22:00'}],customer:{name:'Synthetic channel',mobile:'+919999999999'},payment:{collected_by:'khelomore',currency:'INR',amount:1}};
 const created=await partner('/bookings',body);assert.equal(created.status,201);const receipt=await created.json();
 assert.equal((await request(write+'?channel=khelomore',owner,'PUT',{...input,expectedVersion:km.version+1,weekdayMinor:0})).status,200);
 assert.equal((await availability(weekday)).find((r:any)=>r.status==='available').price,0);
 assert.deepEqual(await(await partner('/bookings',body)).json(),receipt);
 await partner('/bookings/'+ref+'/cancel',{});
 await pool.query("DELETE FROM sport_rate_versions WHERE property_id=$1 AND channel='khelomore' AND sport='badminton'",[property]);
 const missing=await partner('/venues/'+property+'/availability?date='+weekday+'&court_ids=badminton-4');assert.equal(missing.status,503);assert.equal((await missing.json() as any).error.code,'INTERNAL_ERROR');
 assert.equal((await request(write+'?channel=playo',owner,'PUT',{...input,expectedVersion:1,weekendDays:[5,6]})).status,409);
 const beforeQuote=await request('/pricing/quotes',reception,'POST',{propertyId:property,entries:[{resourceId:'badminton-4',sport:'badminton',date:weekday,startTime:'06:00',endTime:'07:00'}]});assert.equal(beforeQuote.status,201);assert.equal((await beforeQuote.json() as any).totalMinor,local.weekdayMinor);
 await pool.query("INSERT INTO resource_sports(organization_id,property_id,resource_id,sport) VALUES($1,$2,'badminton-4','tennis')",[org,property]);
 try{assert.equal((await request(write+'?channel=khelomore',owner,'PUT',{...input,expectedVersion:0})).status,422);}finally{await pool.query("DELETE FROM resource_sports WHERE organization_id=$1 AND property_id=$2 AND resource_id='badminton-4' AND sport='tennis'",[org,property]);}
 const missingRef='MISSING-'+randomUUID();const mismatch=await partner('/bookings',{...body,km_booking_ref:missingRef});assert.equal(mismatch.status,201);await partner('/bookings/'+missingRef+'/cancel',{});
});
