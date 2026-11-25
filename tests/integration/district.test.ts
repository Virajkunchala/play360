import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createPool,readConfig} from '../../packages/database/src/connection';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {hashPassword} from '../../packages/database/src/staff-password';
import {createApplication} from '../../apps/api/src/bootstrap';
import {ManagedInventoryBackend} from '../../apps/api/src/inventory/managed-inventory';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
const org='10000000-0000-4000-8000-000000000000',property='10000000-0000-4000-8000-000000000001',foreign='20000000-0000-4000-8000-000000000001';
let pool:Pool,app:NestExpressApplication,base:string,owner:Record<string,string>,reception:Record<string,string>;
const date=new Date(Date.parse(businessToday())+86400000).toISOString().slice(0,10);
before(async()=>{
 const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated test database required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
 async function user(isOwner:boolean){const id=randomUUID(),email=randomUUID()+'@test.invalid',password='Synthetic-password-123';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,org,email,await hashPassword(password),isOwner]);if(!isOwner)await pool.query("INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,'receptionist')",[org,id,property]);const r=await request('/auth/login',{},'POST',{email,password});assert.equal(r.status,201);return{Cookie:r.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await r.json() as any).csrfToken};}owner=await user(true);reception=await user(false);
});
after(async()=>{await app?.close();await pool?.end();});
function request(path:string,headers=owner,method='GET',body?:unknown){return fetch(base+'/staff'+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
function body(start='06:00',end='07:00'){return{propertyId:property,reference:'DISTRICT-'+randomUUID(),slots:[{resourceId:'badminton-4',date,startTime:start,endTime:end}],customer:{name:'PRIVATE-DISTRICT-CUSTOMER',mobile:'synthetic-contact'},reportedMinor:10000,notificationSource:'email'};}
const create=(b:ReturnType<typeof body>)=>request('/bookings/district',reception,'POST',b);
const cancel=(id:string)=>request('/bookings/'+id+'/cancel',owner,'POST',{reason:'District app cancellation received'});
test('manual prepaid booking replays atomically and is operationally projected without finance leakage',async()=>{
 const b=body();b.slots.push({...b.slots[0]!,startTime:'07:00',endTime:'08:00'});
 const responses=await Promise.all([create(b),create({...b,slots:[...b.slots].reverse()})]);assert.ok(responses.every(r=>r.status===201));const receipts=await Promise.all(responses.map(r=>r.json())) as any[];assert.equal(receipts[0].bookingId,receipts[1].bookingId);assert.deepEqual(receipts.map(r=>r.replay).sort(),[false,true]);
 const id=receipts[0].bookingId;
 const block=await request('/bookings/blocks',owner,'POST',{propertyId:property,reference:b.reference,slots:[{propertyId:property,resourceId:'badminton-4',date,startTime:'13:00',endTime:'14:00'}]});assert.equal(block.status,201);const blockId=(await block.json() as any).blockId;assert.notEqual(blockId,id);await request('/bookings/blocks/'+blockId+'/release',owner,'POST',{});
 assert.equal((await create({...b,reportedMinor:999})).status,409);
 const list=await(await request('/bookings/district?propertyId='+property,reception)).json() as any;const r=list.bookings.find((r:any)=>r.bookingId===id);assert.equal(r.reference,b.reference);for(const field of ['reportedMinor','customer','reviewNote','cancellationReason'])assert.ok(!Object.hasOwn(r,field));assert.ok(!JSON.stringify(list).includes('PRIVATE-DISTRICT'));
 const calendar=await(await request('/bookings/calendar?propertyId='+property+'&date='+date,reception)).json() as any;assert.equal(calendar.cells.find((c:any)=>c.operationId===id).source,'district');
 assert.equal((await request('/bookings/'+id+'/cancel',reception,'POST',{reason:'test'})).status,403);assert.equal((await request('/bookings/'+id+'/cancel',owner,'POST',{})).status,400);
 assert.equal((await cancel(id)).status,201);assert.equal((await cancel(id)).status,201);const terminal=await(await create(b)).json() as any;assert.equal(terminal.status,'cancelled');assert.equal((await pool.query('SELECT id FROM inventory_allocations WHERE operation_id=$1 AND active',[id])).rowCount,0);
});
test('batch conflict and cross-channel race leave exactly one physical owner',async()=>{
 const backend=app.get(ManagedInventoryBackend),scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[property],permissions:['inventory:write']};
 const ref='PARTNER-'+randomUUID();await backend.createBooking({scope,externalReference:ref,slots:[{propertyId:property,resourceId:'badminton-4',date,startTime:'08:00',endTime:'09:00'}]});const b=body('08:00','09:00');b.slots.push({...b.slots[0]!,startTime:'09:00',endTime:'10:00'});assert.equal((await create(b)).status,409);assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[b.reference])).rowCount,0);await backend.cancelBooking(scope,ref);
 const race=body('09:00','10:00'),partnerRef='RACE-'+randomUUID();const outcomes=await Promise.allSettled([create(race),backend.createBooking({scope,externalReference:partnerRef,slots:[{...race.slots[0]!,propertyId:property}]})]);assert.equal(outcomes.filter(r=>r.status==='fulfilled'&&(!(r.value instanceof Response)||r.value.status===201)).length,1);
 const manual=outcomes[0];if(manual.status==='fulfilled'&&manual.value.status===201)await cancel((await manual.value.json() as any).bookingId);else await backend.cancelBooking(scope,partnerRef);
});
test('reconciliation is versioned, restricted and reports keep District separate from partner and walk-in money',async()=>{
 const reportPath='/reports?propertyId='+property+'&from='+businessToday()+'&to='+businessToday(),before=await(await request(reportPath)).json() as any;
 const b=body('10:00','11:00'),created=await create(b);assert.equal(created.status,201);const id=(await created.json() as any).bookingId;
 const path='/bookings/district/'+id+'/review',review={expectedVersion:0,state:'checked',note:'Compared with District email'};assert.equal((await request(path,reception,'POST',review)).status,403);assert.equal((await request(path,owner,'POST',review)).status,201);assert.equal((await request(path,owner,'POST',review)).status,409);
 const admin=await(await request('/bookings/district?propertyId='+property)).json() as any;assert.equal(admin.bookings.find((r:any)=>r.bookingId===id).reportedMinor,10000);
 const report=await(await request(reportPath)).json() as any;assert.equal(report.totals.districtCollectionsMinor-before.totals.districtCollectionsMinor,10000);assert.equal(report.totals.partnerCollectionsMinor,before.totals.partnerCollectionsMinor);assert.equal(report.totals.walkInBookedMinor,before.totals.walkInBookedMinor);
 await cancel(id);const cancelled=await(await request(reportPath)).json() as any;assert.equal(cancelled.totals.districtCancelledValueMinor-before.totals.districtCancelledValueMinor,10000);assert.equal(cancelled.totals.partnerRefundsMinor,before.totals.partnerRefundsMinor);assert.ok((await(await request(reportPath+'&format=csv')).text()).includes('District reported collections INR'));
 assert.equal((await request('/bookings/district?propertyId='+foreign,reception)).status,403);assert.equal((await request('/bookings/district?propertyId='+foreign)).status,404);
});
test('invalid inputs, environment isolation and disabled sales preserve cleanup',async()=>{
 for(const b of [{...body(),reportedMinor:-1},{...body(),notificationSource:'sms'},{...body(),slots:[]},{...body(),customer:{name:' ',mobile:'synthetic'}}])assert.equal((await create(b)).status,400);
 assert.equal((await create({...body(),slots:[{...body().slots[0]!,startTime:'06:15'}]})).status,422);
 const b=body('11:00','12:00'),id=(await(await create(b)).json() as any).bookingId;await pool.query("UPDATE inventory_operations SET staff_environment='sandbox' WHERE id=$1",[id]);assert.equal((await cancel(id)).status,404);await pool.query("UPDATE inventory_operations SET staff_environment='local' WHERE id=$1",[id]);
 await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,offlineBookings}','false') WHERE property_id=$1 AND state='active'",[property]);try{assert.equal((await create(body('12:00','13:00'))).status,403);assert.equal((await create(b)).status,201);assert.equal((await cancel(id)).status,201);}finally{await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,offlineBookings}','true') WHERE property_id=$1 AND state='active'",[property]);}
});
test('audit failure rolls manual allocation, metadata and outbox back together',async()=>{
 await pool.query("CREATE FUNCTION reject_district_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='district.booking.created' THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$");await pool.query('CREATE TRIGGER district_test_audit BEFORE INSERT ON staff_access_audit FOR EACH ROW EXECUTE FUNCTION reject_district_audit()');const b=body('12:00','13:00');try{assert.equal((await create(b)).status,500);assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[b.reference])).rowCount,0);}finally{await pool.query('DROP TRIGGER district_test_audit ON staff_access_audit');await pool.query('DROP FUNCTION reject_district_audit()');}
 const success=await create(b);assert.equal(success.status,201);await cancel((await success.json() as any).bookingId);
});

test('District booking requires no amount and preserves unknown versus previously recorded payments',async()=>{
 const {reportedMinor,...input}=body('21:00','22:00');const path='/reports?propertyId='+property+'&from='+businessToday()+'&to='+businessToday(),before=await(await request(path)).json() as any;
 const response=await request('/bookings/district',reception,'POST',input);assert.equal(response.status,201);const receipt=await response.json() as any;assert.equal((await pool.query('SELECT reported_minor FROM district_booking_details WHERE operation_id=$1',[receipt.bookingId])).rows[0].reported_minor,null);
 const replay=await(await request('/bookings/district',reception,'POST',input)).json() as any;assert.equal(replay.bookingId,receipt.bookingId);assert.equal(replay.replay,true);assert.equal((await request('/bookings/district',reception,'POST',{...input,reportedMinor:0})).status,409);
 const register=await(await request('/bookings/district?propertyId='+property)).json() as any;assert.equal(register.bookings.find((r:any)=>r.bookingId===receipt.bookingId).reportedMinor,null);assert.ok(register.bookings.some((r:any)=>r.reportedMinor===10000));const after=await(await request(path)).json() as any;assert.equal(after.totals.districtCollectionsMinor,before.totals.districtCollectionsMinor);assert.equal(after.totals.districtUnreportedBookings,before.totals.districtUnreportedBookings+1);assert.equal((await cancel(receipt.bookingId)).status,201);
});
