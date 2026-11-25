import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createPool,readConfig} from '../../packages/database/src/connection';
import {hashPassword} from '../../packages/database/src/staff-password';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {createApplication} from '../../apps/api/src/bootstrap';
import {ManagedInventoryBackend} from '../../apps/api/src/inventory/managed-inventory';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
const org='10000000-0000-4000-8000-000000000000',p='10000000-0000-4000-8000-000000000001',foreign='20000000-0000-4000-8000-000000000001';
let pool:Pool,app:NestExpressApplication,base:string,owner:Record<string,string>,manager:Record<string,string>,reception:Record<string,string>;
const today=businessToday(),date=new Date(Date.parse(today)+86400000).toISOString().slice(0,10);
before(async()=>{const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated DB required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';const adminPool=createPool(readConfig());const testDatabase='play360_test_collections_'+randomUUID().replaceAll('-','');try{await adminPool.query('CREATE DATABASE "'+testDatabase+'"');}finally{await adminPool.end();}const isolated=new URL(url);isolated.pathname='/'+testDatabase;process.env.DATABASE_URL=isolated.toString();pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
 async function login(role:string){const id=randomUUID(),email=randomUUID()+'@test.invalid',password='Synthetic-report-password';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,org,email,await hashPassword(password),role==='owner']);if(role!=='owner')await pool.query('INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)',[org,id,p,role]);const r=await request('/auth/login',{},'POST',{email,password});assert.equal(r.status,201);return{Cookie:r.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await r.json() as any).csrfToken};}
 owner=await login('owner');manager=await login('manager');reception=await login('receptionist');
});
after(async()=>{await app?.close();await pool?.end();});
function request(path:string,headers=owner,method='GET',body?:unknown){return fetch(base+'/staff'+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});}
function reportPath(property=p){return'/reports?propertyId='+property+'&from='+today+'&to='+today;}
const path=(property=p,limit=8)=>'/bookings/recent?propertyId='+property+'&limit='+limit;
test('recent bookings are session/property scoped, bounded and safe for reception',async()=>{
 assert.equal((await request(path(),{})).status,401);assert.equal((await request(path(foreign),manager)).status,403);assert.equal((await request(path(foreign),owner)).status,404);assert.equal((await request(path(p,21))).status,400);assert.equal((await request(path(),reception)).status,200);
});
test('recent confirmations span dates, deduplicate retries, exclude unconfirmed holds and expose current cancellation without finance',async()=>{
 const backend=app.get(ManagedInventoryBackend),scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']};const ids:string[]=[];
 for(let i=0;i<10;i++){const serviceDate=new Date(Date.parse(today)+(i%2+2)*86400000).toISOString().slice(0,10);const command={scope,externalReference:'RECENT-'+randomUUID(),slots:[{propertyId:p,resourceId:'badminton-3',date:serviceDate,startTime:String(i+6).padStart(2,'0')+':00',endTime:String(i+7).padStart(2,'0')+':00'}],customer:{name:'PRIVATE-RECENT-NAME',mobile:'PRIVATE-RECENT-CONTACT'},payment:{amountMinor:123456,currency:'INR',collectedBy:'khelomore'}};const b=await backend.createBooking(command);await backend.createBooking(command);ids.push(b.bookingId);await pool.query('UPDATE inventory_operations SET customer=$2 WHERE id=$1',[b.bookingId,JSON.stringify(command.customer)]);await pool.query("UPDATE inventory_events SET created_at='2026-10-01T00:00:00Z'::timestamptz+($2::int*interval '1 minute') WHERE operation_id=$1 AND event_type='booking.confirmed'",[b.bookingId,i]);if(i===9)await backend.cancelBooking(scope,command.externalReference);}
 const playoScope={...scope,integrationId:'10000000-0000-4000-8000-000000000011',provider:'playo' as const};const held=await backend.reserve({scope:playoScope,externalReference:'UNCONFIRMED-'+randomUUID(),holdSeconds:300,slots:[{propertyId:p,resourceId:'badminton-4',date,startTime:'06:00',endTime:'07:00'}]});
 const result=await request(path(),reception);assert.equal(result.status,200);const data=await result.json() as any;assert.equal(data.bookings.length,8);assert.deepEqual(data.bookings.map((r:any)=>r.id),ids.slice(-8).reverse());assert.equal(data.bookings[0].status,'cancelled');assert.ok(!data.bookings.some((r:any)=>r.id===held.orderId));assert.equal(new Set(data.bookings.flatMap((r:any)=>r.slots.map((s:any)=>s.date))).size,2);assert.ok(data.bookings.every((r:any)=>r.slots.every((s:any)=>s.resourceName==='BT03')));const text=JSON.stringify(data);assert.ok(!text.includes('PRIVATE-RECENT'));assert.ok(!text.includes('amountMinor'));assert.ok(!text.includes('123456'));assert.equal((await(await request(path(p,3))).json() as any).bookings.length,3);
 await pool.query("INSERT INTO inventory_events(organization_id,operation_id,event_type) VALUES($1,$2,'booking.confirmed')",[org,ids[0]]);const replayed=await(await request(path())).json() as any;assert.deepEqual(replayed.bookings.map((r:any)=>r.id),ids.slice(-8).reverse());
});

test('recent projection excludes foreign environments and mixed-property booking groups',async()=>{
 const other=randomUUID(),group=randomUUID(),sandbox=randomUUID(),actor=(await pool.query('SELECT id FROM staff_users WHERE organization_id=$1 AND owner LIMIT 1',[org])).rows[0].id;
 await pool.query("INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,'Synthetic recent scope','Asia/Kolkata','INR')",[other,org]);
 await pool.query("INSERT INTO inventory_operations(id,public_id,organization_id,integration_id,external_reference,kind,state,request_hash,slots) VALUES($1::uuid,$1::text,$2,$3,$1::text,'booking','confirmed','synthetic',$4)",[group,org,'10000000-0000-4000-8000-000000000010',JSON.stringify([{propertyId:p,resourceId:'badminton-1',date,startTime:'06:00',endTime:'07:00'},{propertyId:other,resourceId:'other',date,startTime:'06:00',endTime:'07:00'}])]);
 await pool.query("INSERT INTO inventory_operations(id,public_id,organization_id,integration_id,external_reference,kind,state,request_hash,slots,staff_property_id,staff_actor_id,staff_environment) VALUES($1::uuid,$1::text,$2,NULL,$1::text,'booking','confirmed','synthetic',$3,$4,$5,'sandbox')",[sandbox,org,JSON.stringify([{propertyId:p,resourceId:'badminton-1',date,startTime:'07:00',endTime:'08:00'}]),p,actor]);
 const result=await(await request(path())).json() as any;assert.ok(!result.bookings.some((r:any)=>r.id===group||r.id===sandbox));assert.equal(result.bookings.length,8);
});


test('booking register filters service dates, references, status/source/courts and paginates without finance',async()=>{
 const list=(extra='',property=p)=>'/bookings?propertyId='+property+'&from='+today+'&to='+new Date(Date.parse(today)+10*86400000).toISOString().slice(0,10)+extra;
 assert.equal((await request(list(),{})).status,401);assert.equal((await request(list('',foreign),reception)).status,403);assert.equal((await request(list('',foreign),owner)).status,404);
 assert.equal((await request(list('&limit=101'),reception)).status,400);assert.equal((await request(list('&source=unknown'),reception)).status,400);assert.equal((await request(list('&resourceId=foreign-court'),reception)).status,422);
 const response=await request(list(),reception);assert.equal(response.status,200);const all=(await response.json() as any).bookings;assert.ok(all.length>=11);assert.ok(!JSON.stringify(all).includes('PRIVATE-RECENT'));assert.ok(!JSON.stringify(all).includes('amountMinor'));
 const first=await(await request(list('&limit=3'))).json() as any,second=await(await request(list('&limit=3&page=2'))).json() as any;assert.equal(first.hasNext,true);assert.deepEqual([...first.bookings,...second.bookings].map((r:any)=>r.id),all.slice(0,6).map((r:any)=>r.id));
 const target=all.find((r:any)=>r.source==='khelomore'&&r.status==='cancelled');assert.ok(target);let found=(await(await request(list('&source=khelomore&status=cancelled&reference='+encodeURIComponent(target.reference)),reception)).json() as any).bookings;assert.equal(found.length,1);assert.equal(found[0].id,target.id);
 assert.equal((await(await request(list('&reference=%25'),reception)).json() as any).bookings.length,0,'wildcard characters are literal');
 const held=all.find((r:any)=>r.source==='playo'&&r.status==='held');assert.ok(held);await pool.query("UPDATE inventory_operations SET expires_at=now()-interval '1 second' WHERE id=$1",[held.id]);found=(await(await request(list('&status=expired'),reception)).json() as any).bookings;assert.ok(found.some((r:any)=>r.id===held.id));assert.ok(!(await(await request(list('&status=held'),reception)).json() as any).bookings.some((r:any)=>r.id===held.id));
 const id=randomUUID(),actor=(await pool.query('SELECT id FROM staff_users WHERE organization_id=$1 AND owner LIMIT 1',[org])).rows[0].id;
 await pool.query("INSERT INTO inventory_operations(id,public_id,organization_id,external_reference,kind,state,request_hash,slots,staff_property_id,staff_actor_id,staff_environment,staff_source) VALUES($1::uuid,$1::text,$2,'DISTRICT-REGISTER-TEST','booking','confirmed','synthetic',$3,$4,$5,'local','district')",[id,org,JSON.stringify([{propertyId:p,resourceId:'badminton-1',date:today,startTime:'06:00',endTime:'07:00'},{propertyId:p,resourceId:'badminton-2',date,startTime:'07:00',endTime:'08:00'}]),p,actor]);
 found=(await(await request(list('&source=district&reference=DISTRICT-REGISTER-TEST'),reception)).json() as any).bookings;assert.equal(found.length,1);assert.equal(found[0].slots.length,2);assert.equal(found[0].slots[0].resourceName,'BT01');
 const mismatch='/bookings?propertyId='+p+'&from='+date+'&to='+date+'&resourceId=badminton-1&reference=DISTRICT-REGISTER-TEST';assert.equal((await(await request(mismatch,reception)).json() as any).bookings.length,0,'date and court must match the same slot');
 const old='/bookings?propertyId='+p+'&from=2020-01-01&to=2026-01-01';assert.equal((await request(old,reception)).status,422);
 const report=JSON.stringify((await(await request(list(),manager)).json() as any).bookings);assert.ok(!report.includes('Synthetic recent scope'));assert.ok(!report.includes('synthetic-mobile'));assert.ok(!report.includes('customer'));
});


test('booking register labels partner identities and searches Playo mapping plus Play360 wire IDs',async()=>{
 const scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000011',provider:'playo' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']};
 const reference='PLAYO-IDENTITY-'+randomUUID(),command={scope,externalReference:reference,slots:[{propertyId:p,resourceId:'badminton-4',date,startTime:'10:00',endTime:'11:00'}]};
 const booking=await app.get(ManagedInventoryBackend).createBooking(command),order='PO-'+randomUUID(),wire='PB-'+randomUUID(),mapped='PLAYO-BOOKING-'+randomUUID();
 await pool.query('INSERT INTO playo_entry_identities(organization_id,integration_id,property_id,operation_id,playo_order_id,external_order_id,external_booking_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[org,scope.integrationId,p,booking.bookingId,reference,order,wire]);
 const basePath='/bookings?propertyId='+p+'&from='+date+'&to='+date+'&reference=';
 const first=(await(await request(basePath+reference,reception)).json() as any).bookings[0];assert.equal(first.partnerOrderReference,reference);assert.equal(first.partnerBookingId,null);assert.equal(first.play360BookingId,wire);assert.equal(first.play360ReservationId,order);
 await pool.query('UPDATE playo_entry_identities SET playo_booking_id=$2 WHERE operation_id=$1',[booking.bookingId,mapped]);
 for(const identity of [reference,mapped,order,wire,booking.bookingId]){const result=await request(basePath+encodeURIComponent(identity),reception);assert.equal(result.status,200);const rows=(await result.json() as any).bookings;assert.equal(rows.length,1);assert.equal(rows[0].id,booking.bookingId);assert.equal(rows[0].partnerBookingId,mapped);assert.equal(rows[0].referenceManuallyEntered,false);}
 const district=(await(await request(basePath+'DISTRICT-REGISTER-TEST',reception)).json() as any).bookings[0];assert.equal(district.partnerOrderReference,null);assert.equal(district.partnerBookingId,'DISTRICT-REGISTER-TEST');assert.equal(district.referenceManuallyEntered,true);assert.equal(district.play360BookingId,district.id);
 const km=(await(await request('/bookings?propertyId='+p+'&from='+today+'&to='+new Date(Date.parse(today)+10*86400000).toISOString().slice(0,10)+'&source=khelomore',reception)).json() as any).bookings[0];assert.equal(km.partnerBookingId,km.reference);assert.equal(km.partnerOrderReference,null);assert.equal(km.play360BookingId,km.id);
});
