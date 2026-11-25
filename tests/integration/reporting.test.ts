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
before(async()=>{const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated DB required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
 async function login(role:string){const id=randomUUID(),email=randomUUID()+'@test.invalid',password='Synthetic-report-password';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,org,email,await hashPassword(password),role==='owner']);if(role!=='owner')await pool.query('INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)',[org,id,p,role]);const r=await request('/auth/login',{},'POST',{email,password});assert.equal(r.status,201);return{Cookie:r.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await r.json() as any).csrfToken};}
 owner=await login('owner');manager=await login('manager');reception=await login('receptionist');
});
after(async()=>{await app?.close();await pool?.end();});
function request(path:string,headers=owner,method='GET',body?:unknown){return fetch(base+'/staff'+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});}
function reportPath(property=p){return'/reports?propertyId='+property+'&from='+today+'&to='+today;}
test('reports and CSV deny receptionist, anonymous and cross-property access',async()=>{
 assert.equal((await request(reportPath(),{})).status,401);assert.equal((await request(reportPath(),reception)).status,403);assert.equal((await request(reportPath()+'&format=csv',reception)).status,403);
 assert.equal((await request(reportPath(foreign),manager)).status,403);assert.equal((await request(reportPath(foreign),owner)).status,404);assert.equal((await request('/reports?propertyId='+p+'&from=2026-02-30&to=2026-03-01')).status,422);
});
test('walk-in cancellation, completed membership and partner refund facts are separated and deduplicated',async()=>{
 const initial=await request(reportPath());assert.equal(initial.status,200);const baseline=await initial.json() as any;
 const rate=await(await request('/properties/'+p+'/sport-rates')).json() as any;const bt=rate.sports.find((s:any)=>s.sport==='badminton');await request('/properties/'+p+'/sports/badminton/rate',owner,'PUT',{expectedVersion:bt.version,weekdayMinor:60000,weekendMinor:60000});
 const q=await(await request('/pricing/quotes',reception,'POST',{propertyId:p,entries:[{resourceId:'badminton-4',sport:'badminton',date,startTime:'20:00',endTime:'21:00'}]})).json() as any;
 const b={propertyId:p,reference:'REPORT-'+randomUUID(),quoteId:q.id,amountMinor:70000,currency:'INR',customer:{name:'PRIVATE-REPORT-CUSTOMER',mobile:'PRIVATE-REPORT-CONTACT'}};
 const booking=await(await request('/bookings',reception,'POST',b)).json() as any;assert.ok(booking.bookingId);await request('/bookings',reception,'POST',b);await request('/bookings/'+booking.bookingId+'/cancel',owner,'POST',{});await request('/bookings/'+booking.bookingId+'/cancel',owner,'POST',{});
 const settings=await(await request('/memberships/settings?propertyId='+p)).json() as any;await request('/memberships/settings',owner,'PUT',{propertyId:p,enabled:true,expectedVersion:settings.version});
 const plan=await(await request('/memberships/plans',owner,'PUT',{propertyId:p,name:'Report plan',months:1,baseMinor:100000,expectedVersion:0})).json() as any;
 const m=await(await request('/memberships/members',reception,'POST',{propertyId:p,name:'Synthetic member',mobile:'PRIVATE-REPORT-MEMBER'})).json() as any;
 const input={propertyId:p,memberId:m.id,planId:plan.id,reference:'MEM-REPORT-'+randomUUID(),action:'sale',expectedPlanVersion:1,amountMinor:80000,paidMinor:80000,currency:'INR'};
 const pending=await(await request('/memberships/transactions',reception,'POST',input)).json() as any;
 const before=await(await request(reportPath())).json() as any;assert.equal(before.totals.membershipPaymentsMinor,baseline.totals.membershipPaymentsMinor);
 await request('/memberships/transactions/'+pending.id+'/decision',owner,'POST',{approve:true});await request('/memberships/transactions/'+pending.id+'/decision',owner,'POST',{approve:true});
 const backend=app.get(ManagedInventoryBackend),scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000011',provider:'playo' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']},ref='PLAYO-REPORT-'+randomUUID();
 const partner=await backend.createBooking({scope,externalReference:ref,slots:[{propertyId:p,resourceId:'badminton-4',date,startTime:'21:00',endTime:'22:00'}],payment:{amountMinor:50000,currency:'INR',collectedBy:'playo'}});await backend.cancelBooking(scope,ref);
 await pool.query('INSERT INTO playo_entry_identities(organization_id,integration_id,property_id,operation_id,playo_order_id,refund_receipt) VALUES($1,$2,$3,$4,$5,$6)',[org,scope.integrationId,p,partner.bookingId,ref,JSON.stringify({refundableMinor:20000,refundAtPlayoMinor:20000})]);await pool.query("INSERT INTO inventory_events(organization_id,operation_id,event_type) VALUES($1,$2,'refund.reported')",[org,partner.bookingId]);
 const r=await request(reportPath(),manager);assert.equal(r.status,200);const data=await r.json() as any;
 assert.equal(data.totals.walkInBookedMinor-baseline.totals.walkInBookedMinor,70000);assert.equal(data.totals.walkInCancelledMinor-baseline.totals.walkInCancelledMinor,70000);
 assert.equal(data.totals.membershipPaymentsMinor-baseline.totals.membershipPaymentsMinor,80000);assert.equal(data.totals.partnerCollectionsMinor-baseline.totals.partnerCollectionsMinor,50000);assert.equal(data.totals.partnerRefundsMinor-baseline.totals.partnerRefundsMinor,20000);
 assert.ok(!JSON.stringify(data).includes('PRIVATE-REPORT'));const csv=await request(reportPath()+'&format=csv');assert.equal(csv.status,200);assert.ok(csv.headers.get('content-type')?.includes('text/csv'));assert.ok(!(await csv.text()).includes('PRIVATE-REPORT'));
});
test('confirmation event date uses IST boundaries; reporting module disables financial access',async()=>{
 const baseline=await(await request(reportPath())).json() as any,backend=app.get(ManagedInventoryBackend);const scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']};
 const booking=await backend.createBooking({scope,externalReference:'BOUNDARY-'+randomUUID(),slots:[{propertyId:p,resourceId:'badminton-4',date,startTime:'22:00',endTime:'23:00'}],payment:{amountMinor:5000,currency:'INR',collectedBy:'khelomore'}});
 await pool.query("UPDATE inventory_operations SET created_at=($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')-interval '1 second' WHERE id=$1",[booking.bookingId,today]);
 await pool.query("UPDATE inventory_events SET created_at=($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')+interval '1 second' WHERE operation_id=$1 AND event_type='booking.confirmed'",[booking.bookingId,today]);
 const report=await(await request(reportPath())).json() as any;assert.equal(report.totals.partnerCollectionsMinor-baseline.totals.partnerCollectionsMinor,5000);
 await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,reporting}','false') WHERE property_id=$1 AND state='active'",[p]);
 try{assert.equal((await request(reportPath())).status,403);}finally{await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,reporting}','true') WHERE property_id=$1 AND state='active'",[p]);}
});
test('cross-property partner total is excluded instead of split or exposed',async()=>{
 const before=await(await request(reportPath())).json() as any,other=randomUUID(),id=randomUUID(),integration='10000000-0000-4000-8000-000000000010';
 await pool.query("INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,'Other scoped property','Asia/Kolkata','INR')",[other,org]);
 await pool.query('INSERT INTO integration_properties(organization_id,integration_id,property_id) VALUES($1,$2,$3)',[org,integration,other]);
 try{await pool.query(`INSERT INTO inventory_operations(id,public_id,organization_id,integration_id,external_reference,kind,state,request_hash,slots,payment)
 VALUES($1::uuid,$1::text,$2,$3,$4,'booking','confirmed','synthetic',$5,$6)`,[id,org,integration,'GROUP-'+randomUUID(),JSON.stringify([{propertyId:p,resourceId:'badminton-1',date,startTime:'06:00',endTime:'07:00'},{propertyId:other,resourceId:'other-court',date,startTime:'06:00',endTime:'07:00'}]),JSON.stringify({amountMinor:123456789,currency:'INR',collectedBy:'khelomore'})]);
 const report=await(await request(reportPath(),manager)).json() as any;assert.equal(report.totals.partnerCollectionsMinor,before.totals.partnerCollectionsMinor);assert.equal(report.excludedCrossPropertyOperations,before.excludedCrossPropertyOperations+1);assert.ok(!JSON.stringify(report).includes('123456789'));
 }finally{await pool.query('DELETE FROM inventory_operations WHERE id=$1',[id]);await pool.query('DELETE FROM integration_properties WHERE integration_id=$1 AND property_id=$2',[integration,other]);await pool.query('DELETE FROM properties WHERE id=$1',[other]);}
});

const activityPath=(extra='')=>'/reports/staff-activity?propertyId='+p+'&from='+today+'&to='+today+extra;
test('staff activity protects JSON/CSV, validates dates, and scopes staff history',async()=>{
 assert.equal((await request(activityPath(),reception)).status,403);assert.equal((await request(activityPath('&format=csv'),reception)).status,403);assert.equal((await request(activityPath(),{})).status,401);
 assert.equal((await request(activityPath().replace(p,foreign),manager)).status,403);assert.equal((await request(activityPath().replace(today,'2026-02-30'))).status,422);
 const r=await request(activityPath(),manager);assert.equal(r.status,200);const body=await r.json() as any;assert.ok(body.entries.some((e:any)=>e.kind==='walk_in'&&e.state==='cancelled'));assert.ok(body.entries.some((e:any)=>e.kind==='membership_sale'&&e.paidMinor===80000));assert.ok(!JSON.stringify(body).includes('PRIVATE-REPORT-CONTACT'));assert.ok(!JSON.stringify(body).includes('PRIVATE-REPORT-MEMBER'));
 const booking=body.entries.find((e:any)=>e.kind==='walk_in');assert.notEqual(booking.actorId,undefined);const filtered=await(await request(activityPath('&actorId='+booking.actorId+'&kind=walk_in'))).json() as any;assert.ok(filtered.entries.length>0);assert.ok(filtered.entries.every((e:any)=>e.actorId===booking.actorId&&e.kind==='walk_in'));
 await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,reporting}','false') WHERE property_id=$1 AND state='active'",[p]);try{assert.equal((await request(activityPath())).status,403);}finally{await pool.query("UPDATE property_configuration_versions SET config=jsonb_set(config,'{modules,reporting}','true') WHERE property_id=$1 AND state='active'",[p]);}
});
test('staff goods activity keeps original balance, quantities, actor and safe CSV through later sales/replays',async()=>{
 const root='/properties/'+p+'/goods',state=await(await request(root)).json() as any;if(!state.settings.enabled)assert.equal((await request(root+'/settings',owner,'PUT',{enabled:true,expectedVersion:state.settings.version})).status,200);
 const item={id:randomUUID(),expectedVersion:0,sku:'ACT'+Date.now(),name:'=FORMULA-SYNTHETIC',category:'Beverages',unit:'bottle',saleMinor:2000,reorderLevel:1,active:true,openingQuantity:10};assert.equal((await request(root+'/items',owner,'PUT',item)).status,200);
 const body={reference:'ACT-'+randomUUID(),itemId:item.id,expectedVersion:1,kind:'sale',quantity:2,unitMinor:2500,businessDate:today};assert.equal((await request(root+'/transactions',reception,'POST',body)).status,201);assert.equal((await request(root+'/transactions',reception,'POST',body)).status,201);
 assert.equal((await request(root+'/transactions',reception,'POST',{...body,reference:'ACT-'+randomUUID(),quantity:1})).status,201);
 const report=await(await request(activityPath('&kind=goods_sale'))).json() as any;const sale=report.entries.filter((e:any)=>e.reference===body.reference);assert.equal(sale.length,1);assert.equal(sale[0].balanceAfter,8);assert.equal(sale[0].quantity,2);assert.equal(sale[0].amountMinor,5000);
 const csv=await request(activityPath('&format=csv'));assert.equal(csv.status,200);const text=await csv.text();assert.ok(text.includes(body.reference));assert.ok(!text.includes('PRIVATE-REPORT-CONTACT'));
 const m=(await pool.query('SELECT id FROM membership_transactions WHERE environment=$1 LIMIT 1',['local'])).rows[0];await pool.query('UPDATE membership_transactions SET environment=NULL WHERE id=$1',[m.id]);try{const legacy=await(await request(activityPath())).json() as any;assert.ok(legacy.unknownEnvironmentMemberships>=1);assert.ok(!legacy.entries.some((e:any)=>e.id===m.id));}finally{await pool.query("UPDATE membership_transactions SET environment='local' WHERE id=$1",[m.id]);}
});

test('rental issue/return show actual separate actors and immutable hourly charge snapshots',async()=>{
 const rentalDate=new Date(Date.parse(date)+6*86400000).toISOString().slice(0,10);
 const item={id:randomUUID(),expectedVersion:0,sku:'RENT'+Date.now(),name:'Synthetic racket',category:'Equipment',unit:'racket',saleMinor:2000,reorderLevel:0,active:true,openingQuantity:5};assert.equal((await request('/properties/'+p+'/goods/items',owner,'PUT',item)).status,200);
 const root='/properties/'+p+'/equipment';assert.equal((await request(root+'/rates',owner,'PUT',{itemId:item.id,sport:'badminton',hourlyMinor:5000,enabled:true,expectedVersion:0})).status,200);
 const scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']};
 const b=await app.get(ManagedInventoryBackend).createBooking({scope,externalReference:'ACT-RENT-'+randomUUID(),slots:[{propertyId:p,resourceId:'badminton-1',date:rentalDate,startTime:'10:00',endTime:'12:00'}]});
 const input={reference:'RENT-'+randomUUID(),itemId:item.id,operationId:b.bookingId,resourceId:'badminton-1',date:rentalDate,quantity:2,expectedVersion:1};const issuedResponse=await request(root+'/rentals',reception,'POST',input);assert.equal(issuedResponse.status,201);const issued=await issuedResponse.json() as any;
 const returned=await request(root+'/rentals/'+issued.id+'/return',manager,'POST',{reference:'RETURN-'+randomUUID(),quantity:1});assert.equal(returned.status,201);
 const r=await(await request(activityPath())).json() as any;const issue=r.entries.find((e:any)=>e.id===issued.id&&e.kind==='rental_issue'),ret=r.entries.find((e:any)=>e.kind==='rental_return'&&e.details.rentalId===issued.id);
 assert.equal(issue.amountMinor,20000);assert.equal(issue.unitMinor,5000);assert.equal(issue.quantity,2);assert.equal(issue.details.returned,1);assert.equal(issue.state,'part_returned');assert.equal(ret.quantity,1);assert.notEqual(issue.actorId,ret.actorId);assert.equal(ret.amountMinor,0);
});

test('partner cancellation zeroes remaining value independently of refunds and preserves cross-month adjustments',async()=>{
 const initial=await(await request(reportPath())).json() as any,backend=app.get(ManagedInventoryBackend);
 const serviceDate=new Date(Date.parse(date)+3*86400000).toISOString().slice(0,10);
 const scopes={khelomore:{organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']},playo:{organizationId:org,integrationId:'10000000-0000-4000-8000-000000000011',provider:'playo' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']}};
 async function create(provider:'playo'|'khelomore',hour:number,amount:number,paid=amount){const scope=scopes[provider],ref='CANCEL-VALUE-'+randomUUID();const result=await backend.createBooking({scope,externalReference:ref,slots:[{propertyId:p,resourceId:'badminton-2',date:serviceDate,startTime:String(hour).padStart(2,'0')+':00',endTime:String(hour+1).padStart(2,'0')+':00'}],payment:{amountMinor:paid,currency:'INR',collectedBy:provider},...(provider==='playo'?{providerMetadata:{priceMinor:amount,paidAtPlayoMinor:paid}}:{})});if(provider==='playo')await pool.query('UPDATE inventory_operations SET provider_metadata=$2 WHERE id=$1',[result.bookingId,JSON.stringify({priceMinor:amount,paidAtPlayoMinor:paid})]);return{...result,scope,ref};}
 const km=await create('khelomore',6,60000),play=await create('playo',7,60000,50000),active=await create('khelomore',8,70000),older=await create('khelomore',9,80000);
 for(const b of [km,play,older]){await backend.cancelBooking(b.scope,b.ref);await backend.cancelBooking(b.scope,b.ref);}
 await pool.query('INSERT INTO playo_entry_identities(organization_id,integration_id,property_id,operation_id,playo_order_id,refund_receipt) VALUES($1,$2,$3,$4,$5,$6)',[org,play.scope.integrationId,p,play.bookingId,play.ref,JSON.stringify({refundableMinor:10000,refundAtPlayoMinor:10000})]);await pool.query("INSERT INTO inventory_events(organization_id,operation_id,event_type) VALUES($1,$2,'refund.reported')",[org,play.bookingId]);
 const priorMonth=new Date(Date.parse(today.slice(0,8)+'01')-86400000).toISOString().slice(0,10);
 await pool.query("UPDATE inventory_operations SET created_at=($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')+interval '12 hours' WHERE id=$1",[older.bookingId,priorMonth]);await pool.query("UPDATE inventory_events SET created_at=($2::date::timestamp AT TIME ZONE 'Asia/Kolkata')+interval '12 hours' WHERE operation_id=$1 AND event_type='booking.confirmed'",[older.bookingId,priorMonth]);
 const report=await(await request(reportPath())).json() as any;
 assert.equal(report.totals.partnerGrossBookedMinor-initial.totals.partnerGrossBookedMinor,190000);assert.equal(report.totals.partnerCancelledBookedMinor-initial.totals.partnerCancelledBookedMinor,120000);assert.equal(report.totals.partnerRemainingBookedMinor-initial.totals.partnerRemainingBookedMinor,70000);assert.equal(report.totals.partnerCancellationAdjustmentsMinor-initial.totals.partnerCancellationAdjustmentsMinor,200000);assert.equal(report.totals.partnerNetMovementMinor-initial.totals.partnerNetMovementMinor,-10000);
 const olderRow=report.partnerBookings.find((b:any)=>b.bookingId===older.bookingId);assert.equal(olderRow.confirmedDate,priorMonth);assert.equal(olderRow.cancelledDate,today);assert.equal(olderRow.remainingBookedMinor,0);assert.equal(olderRow.includedInConfirmationCohort,false);
 const playRow=report.partnerBookings.find((b:any)=>b.bookingId===play.bookingId);assert.equal(playRow.originalBookedMinor,60000);assert.equal(playRow.remainingBookedMinor,0);assert.equal(report.partnerBookings.find((b:any)=>b.bookingId===active.bookingId).remainingBookedMinor,70000);
 const past=await(await request('/reports?propertyId='+p+'&from='+priorMonth+'&to='+priorMonth)).json() as any;const old=past.partnerBookings.find((b:any)=>b.bookingId===older.bookingId);assert.equal(old.remainingBookedMinor,0);assert.equal(past.totals.partnerGrossBookedMinor,80000);assert.equal(past.totals.partnerCancelledBookedMinor,80000);assert.equal(past.totals.partnerCancellationAdjustmentsMinor,0);
 const csv=await(await request(reportPath()+'&format=csv')).text();assert.ok(csv.includes('Partner remaining booking INR'));assert.ok(csv.includes('Partner cancellation adjustment INR'));
 const stored=(await pool.query('SELECT payment FROM inventory_operations WHERE id=$1',[km.bookingId])).rows[0];assert.equal(stored.payment.amountMinor,60000);
});
