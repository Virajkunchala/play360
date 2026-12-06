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
const root='/properties/'+p+'/collections',goods='/properties/'+p+'/goods';
let first:any,legacy:any;
async function state(headers=owner){const r=await request(root+'?from='+today+'&to='+today,headers);assert.equal(r.status,200);return await r.json() as any;}
async function sale(quantity=1,unitMinor=10000){const item={id:randomUUID(),expectedVersion:0,sku:'PAY'+randomUUID().slice(0,8),name:'Synthetic beverage',category:'Beverages',unit:'bottle',saleMinor:unitMinor,reorderLevel:0,active:true,openingQuantity:20};assert.equal((await request(goods+'/items',owner,'PUT',item)).status,200);const response=await request(goods+'/transactions',reception,'POST',{reference:'SALE-'+randomUUID(),itemId:item.id,expectedVersion:1,kind:'sale',quantity,unitMinor,businessDate:today});assert.equal(response.status,201);return{...(await response.json() as any),kind:'goods_sale'};}
function payment(target:any,overrides:any={}){return{reference:'PAY-'+randomUUID(),targetKind:target.kind,targetId:target.id,direction:'collection',cashMinor:target.totalMinor,upiMinor:0,reason:'',...overrides};}
test('tracking is opt-in, scoped and legacy payments are not fabricated',async()=>{
 assert.equal((await request(root+'/settings',reception,'PUT',{enabled:true})).status,403);assert.equal((await request(root.replace(p,foreign)+'/settings',manager)).status,403);assert.equal((await request(root.replace(p,foreign)+'/settings',owner)).status,404);
 const config=await(await request(goods)).json() as any;await request(goods+'/settings',owner,'PUT',{enabled:true,expectedVersion:config.settings.version});legacy=await sale();assert.equal((await request(root+'/receipts',reception,'POST',payment(legacy))).status,409);
 assert.equal((await request(root+'/settings',owner,'PUT',{enabled:true})).status,200);assert.ok(!(await state()).charges.some((c:any)=>c.id===legacy.id));assert.equal((await request(root+'/receipts',reception,'POST',payment(legacy))).status,404);first=await sale();assert.ok((await state()).charges.some((c:any)=>c.id===first.id&&c.outstandingMinor===10000));
});
test('cash/UPI split receipt replay is atomic; duplicate reference, overpayment and UPI reuse are rejected',async()=>{
 const input=payment(first,{cashMinor:4000,upiMinor:6000,upiReference:'SYN-'+randomUUID()});const results=await Promise.all(Array.from({length:10},()=>request(root+'/receipts',reception,'POST',input)));assert.ok(results.every(r=>r.status===201));const receipts=await Promise.all(results.map(r=>r.json() as Promise<any>));assert.equal(new Set(receipts.map(r=>r.id)).size,1);assert.equal((await pool.query('SELECT count(*)::int AS count FROM collection_receipts WHERE reference=$1',[input.reference])).rows[0].count,1);
 assert.equal((await request(root+'/receipts',reception,'POST',{...input,cashMinor:5000,upiMinor:5000})).status,409);assert.equal((await request(root+'/receipts',reception,'POST',payment(first,{cashMinor:1}))).status,409);const another=await sale();assert.equal((await request(root+'/receipts',reception,'POST',payment(another,{cashMinor:0,upiMinor:10000,upiReference:input.upiReference}))).status,409);
 const competing=await Promise.all([request(root+'/receipts',reception,'POST',payment(another)),request(root+'/receipts',reception,'POST',payment(another))]);assert.deepEqual(competing.map(r=>r.status).sort(),[201,409]);
 const own=await state(reception),all=await state(owner);assert.equal(own.receipts.length,all.receipts.length);assert.equal(own.charges.find((c:any)=>c.id===first.id).outstandingMinor,0);assert.equal((await request(root+'/receipts',reception,'POST',payment(first,{direction:'refund',originalId:receipts[0].id,cashMinor:100,reason:'test'}))).status,403);
});
test('refunds are explicit, bounded per original method, scoped and preserve immutable collection',async()=>{
 const before=await state(),original=before.receipts.find((r:any)=>r.targetId===first.id);const ref=payment(first,{direction:'refund',originalId:original.id,cashMinor:5000,upiMinor:0,reason:'Synthetic refund'});assert.equal((await request(root+'/receipts',owner,'POST',ref)).status,409);
 const valid={...ref,cashMinor:1000,upiMinor:1000};const a=await request(root+'/receipts',owner,'POST',valid),b=await request(root+'/receipts',owner,'POST',valid);assert.equal(a.status,201);assert.equal(b.status,201);assert.equal((await a.json() as any).id,(await b.json() as any).id);const current=(await state()).charges.find((c:any)=>c.id===first.id);assert.equal(current.paidMinor,8000);assert.equal(current.outstandingMinor,2000);
 const unchanged=(await pool.query('SELECT cash_minor::text,upi_minor::text FROM collection_receipts WHERE id=$1',[original.id])).rows[0];assert.equal(unchanged.cash_minor,'4000');assert.equal(unchanged.upi_minor,'6000');
 const receipt=(await state()).receipts.find((r:any)=>r.id===original.id);assert.equal((await request(root+'/receipts/'+receipt.id+'/review',reception,'POST',{expectedVersion:0,state:'checked',note:'Not permitted'})).status,403);assert.equal((await request(root+'/receipts/'+receipt.id+'/review',manager,'POST',{expectedVersion:0,state:'checked',note:'Synthetic statement match'})).status,201);assert.equal((await request(root+'/receipts/'+receipt.id+'/review',manager,'POST',{expectedVersion:0,state:'checked',note:'Stale version'})).status,409);
 const own=await state(reception);assert.ok(own.receipts.every((r:any)=>r.direction!=='refund'));assert.ok(own.receipts.every((r:any)=>r.bankReview===undefined));const csv=await request(root+'?from='+today+'&to='+today+'&format=csv',reception);assert.equal(csv.status,200);assert.ok((await csv.text()).includes('staff_recorded'));
});
test('correction reversals retain the acting manager and adjust the original collectors balance, not refunds',async()=>{
 const target=await sale(),input=payment(target);const original=await(await request(root+'/receipts',reception,'POST',input)).json() as any;const receipt=await(await request(root+'/receipts',owner,'POST',payment(target,{direction:'reversal',originalId:original.id,cashMinor:1000,reason:'Incorrect cash amount corrected'}))).json() as any;
 assert.equal(receipt.direction,'reversal');assert.notEqual(receipt.actorId,original.actorId);assert.equal(receipt.balanceActorId,original.actorId);const personal=await state(reception);assert.equal(personal.totals.cashReversals,1000);assert.ok(personal.receipts.some((r:any)=>r.id===receipt.id));assert.equal(personal.charges.find((c:any)=>c.id===target.id).outstandingMinor,1000);
});

test('walk-in cancellation creates refund due and rental returns preserve their collectible charge; prepaid partners are excluded',async()=>{
 const rate=await(await request('/properties/'+p+'/sport-rates')).json() as any;const bt=rate.sports.find((v:any)=>v.sport==='badminton');assert.equal((await request('/properties/'+p+'/sports/badminton/rate',owner,'PUT',{expectedVersion:bt.version,weekdayMinor:10000,weekendMinor:10000})).status,200);
 const q=await(await request('/pricing/quotes',owner,'POST',{propertyId:p,entries:[{resourceId:'badminton-4',sport:'badminton',date,startTime:'18:00',endTime:'19:00'}]})).json() as any;const b=await(await request('/bookings',owner,'POST',{propertyId:p,reference:'CASH-BOOK-'+randomUUID(),quoteId:q.id,amountMinor:10000,currency:'INR',customer:{name:'Synthetic cash booking',mobile:'synthetic-mobile'}})).json() as any;assert.ok(b.bookingId);assert.equal((await request(root+'/receipts',owner,'POST',payment({id:b.bookingId,kind:'walk_in',totalMinor:10000}))).status,201);await request('/bookings/'+b.bookingId+'/cancel',owner,'POST',{});const cancelled=(await state()).charges.find((c:any)=>c.id===b.bookingId);assert.equal(cancelled.refundDueMinor,10000);assert.equal(cancelled.outstandingMinor,0);
 const scope={organizationId:org,integrationId:'10000000-0000-4000-8000-000000000010',provider:'khelomore' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:write']};const partner=await app.get(ManagedInventoryBackend).createBooking({scope,externalReference:'PREPAID-'+randomUUID(),slots:[{propertyId:p,resourceId:'badminton-1',date,startTime:'10:00',endTime:'12:00'}]});assert.equal((await request(root+'/receipts',owner,'POST',payment({id:partner.bookingId,kind:'walk_in',totalMinor:10000}))).status,404);
 const item={id:randomUUID(),expectedVersion:0,sku:'EQUIP'+Date.now(),name:'Synthetic racket',category:'Equipment',unit:'racket',saleMinor:2000,reorderLevel:0,active:true,openingQuantity:5};await request(goods+'/items',owner,'PUT',item);const equipment='/properties/'+p+'/equipment';await request(equipment+'/rates',owner,'PUT',{itemId:item.id,sport:'badminton',hourlyMinor:2000,enabled:true,expectedVersion:0});const issueResponse=await request(equipment+'/rentals',owner,'POST',{reference:'RENT-PAY-'+randomUUID(),itemId:item.id,operationId:partner.bookingId,resourceId:'badminton-1',date,quantity:2,expectedVersion:1});assert.equal(issueResponse.status,201);const issue=await issueResponse.json() as any;assert.equal((await request(root+'/receipts',owner,'POST',payment({id:issue.id,kind:'rental',totalMinor:8000},{cashMinor:0,upiMinor:8000}))).status,201);await request(equipment+'/rentals/'+issue.id+'/return',owner,'POST',{reference:'RETURN-'+randomUUID(),quantity:2});const rental=(await state()).charges.find((c:any)=>c.id===issue.id);assert.equal(rental.chargeMinor,8000);assert.equal(rental.outstandingMinor,0);assert.equal(rental.state,'returned');
});

test('closing discrepancy, immutable version history, reopening and handover acknowledgement',async()=>{
 const current=await state(reception),expected=10000+current.totals.cashCollections-current.totals.cashRefunds-current.totals.cashReversals;const input={openingMinor:10000,countedMinor:expected,handoverMinor:expected,note:''};assert.equal((await request(root+'/closing',reception,'POST',{...input,countedMinor:expected+1,handoverMinor:expected,note:''})).status,422);assert.equal((await request(root+'/closing',reception,'POST',input)).status,201);assert.equal((await request(root+'/closing',reception,'POST',input)).status,201);const closing=(await state(reception)).closings[0];assert.equal(closing.expectedMinor,expected);const next=await sale();assert.equal((await request(root+'/receipts',reception,'POST',payment(next))).status,409);
 assert.equal((await request(root+'/closing/action',reception,'POST',{actorId:closing.actorId,date:today,version:1,action:'reopen'})).status,403);assert.equal((await request(root+'/closing/action',owner,'POST',{actorId:closing.actorId,date:today,version:1,action:'reopen'})).status,201);assert.equal((await request(root+'/closing',reception,'POST',input)).status,409);assert.equal((await request(root+'/receipts',reception,'POST',payment(next))).status,201);const after=await state(reception),newExpected=10000+after.totals.cashCollections-after.totals.cashRefunds-after.totals.cashReversals;assert.equal((await request(root+'/closing',reception,'POST',{expectedVersion:1,openingMinor:10000,countedMinor:newExpected,handoverMinor:newExpected,note:'Reclosed after another sale'})).status,201);assert.equal((await state(reception)).closings.length,2);
 assert.equal((await request(root+'/closing/action',manager,'POST',{actorId:closing.actorId,date:today,version:2,action:'acknowledge'})).status,201);assert.equal((await request(root+'/closing/action',owner,'POST',{actorId:closing.actorId,date:today,version:2,action:'reopen'})).status,409);
});
test('membership split is required, full payment and entitlement commit together and pending rejection leaves refund due',async()=>{
 const setting=await(await request('/memberships/settings?propertyId='+p)).json() as any;await request('/memberships/settings',owner,'PUT',{propertyId:p,enabled:true,expectedVersion:setting.version});const plan=await(await request('/memberships/plans',owner,'PUT',{propertyId:p,name:'Payment plan',months:1,baseMinor:10000,expectedVersion:0})).json() as any;const m=await(await request('/memberships/members',owner,'POST',{propertyId:p,name:'Synthetic member',mobile:'synthetic-mobile'})).json() as any;
 const input={propertyId:p,memberId:m.id,planId:plan.id,reference:'MEM-'+randomUUID(),action:'sale',expectedPlanVersion:1,amountMinor:10000,paidMinor:10000,currency:'INR'};assert.equal((await request('/memberships/transactions',owner,'POST',input)).status,422);assert.equal((await request('/memberships/transactions',owner,'POST',{...input,payment:{cashMinor:5000,upiMinor:4000}})).status,422);
 const full={...input,payment:{cashMinor:5000,upiMinor:5000}};const created=await request('/memberships/transactions',owner,'POST',full);assert.equal(created.status,201);const done=await created.json() as any;assert.equal(done.state,'completed');await request('/memberships/transactions',owner,'POST',full);assert.equal((await pool.query("SELECT count(*)::int AS count FROM collection_receipts WHERE target_id=$1",[done.id])).rows[0].count,1);
 const other=await(await request('/memberships/members',owner,'POST',{propertyId:p,name:'Synthetic pending',mobile:'synthetic-mobile'})).json() as any;const pending=await(await request('/memberships/transactions',owner,'POST',{...input,memberId:other.id,reference:'PENDING-'+randomUUID(),amountMinor:8000,paidMinor:8000,payment:{cashMinor:8000,upiMinor:0}})).json() as any;assert.equal(pending.state,'pending');assert.equal((await request('/memberships/transactions/'+pending.id+'/decision',owner,'POST',{approve:false})).status,201);const obligation=(await state()).charges.find((c:any)=>c.id===pending.id);assert.equal(obligation.refundDueMinor,8000);assert.equal(obligation.chargeMinor,0);
});
test('disabled tracking retains refunds, history and original replay; source windows isolate new untracked charges',async()=>{
 const target=await sale(),input=payment(target);assert.equal((await request(root+'/receipts',owner,'POST',input)).status,201);const receipt=(await state()).receipts.find((r:any)=>r.reference===input.reference);await request(root+'/settings',owner,'PUT',{enabled:false});assert.equal((await request(root+'/receipts',owner,'POST',input)).status,201);const untracked=await sale();assert.ok(!(await state()).charges.some((c:any)=>c.id===untracked.id));assert.equal((await request(root+'/receipts',owner,'POST',payment(untracked))).status,409);assert.equal((await request(root+'/receipts',owner,'POST',payment(target,{direction:'refund',originalId:receipt.id,reason:'Synthetic disabled-module cleanup'}))).status,201);
 await request(root+'/settings',owner,'PUT',{enabled:true});await pool.query("UPDATE goods_transactions SET created_at=(SELECT min(started_at)+interval '1 microsecond' FROM collection_windows WHERE property_id=$2) WHERE id=$1",[untracked.id,p]);assert.equal((await pool.query('SELECT collection_window_id FROM goods_transactions WHERE id=$1',[untracked.id])).rows[0].collection_window_id,null);assert.ok(!(await state()).charges.some((c:any)=>c.id===untracked.id));
});

test('audit failures roll back receipts, membership requests and entitlements atomically',async()=>{
 const target=await sale(),input=payment(target);
 await pool.query("CREATE FUNCTION reject_collection_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action IN ('collection.recorded','membership.collection_recorded') THEN RAISE EXCEPTION 'synthetic rollback'; END IF; RETURN NEW; END $$");await pool.query('CREATE TRIGGER fail_collection_audit BEFORE INSERT ON staff_access_audit FOR EACH ROW EXECUTE FUNCTION reject_collection_audit()');
 try{assert.equal((await request(root+'/receipts',owner,'POST',input)).status,500);assert.equal((await pool.query('SELECT count(*)::int AS count FROM collection_receipts WHERE reference=$1',[input.reference])).rows[0].count,0);
 const plan=(await pool.query("SELECT id,version FROM membership_plans WHERE property_id=$1 AND name='Payment plan'",[p])).rows[0];const member=await(await request('/memberships/members',owner,'POST',{propertyId:p,name:'Synthetic rollback member',mobile:'synthetic-mobile'})).json() as any;const ref='ROLLBACK-'+randomUUID();assert.equal((await request('/memberships/transactions',owner,'POST',{propertyId:p,memberId:member.id,planId:plan.id,reference:ref,action:'sale',expectedPlanVersion:plan.version,amountMinor:10000,paidMinor:10000,currency:'INR',payment:{cashMinor:10000,upiMinor:0}})).status,500);assert.equal((await pool.query('SELECT count(*)::int AS count FROM membership_transactions WHERE reference=$1',[ref])).rows[0].count,0);assert.equal((await pool.query('SELECT count(*)::int AS count FROM member_subscriptions WHERE member_id=$1',[member.id])).rows[0].count,0);
 }finally{await pool.query('DROP TRIGGER fail_collection_audit ON staff_access_audit');await pool.query('DROP FUNCTION reject_collection_audit()');}
});

test('inline goods, walk-in and rental payments commit with their source and cannot be duplicated on retry',async()=>{
 const item={id:randomUUID(),expectedVersion:0,sku:'INLINE'+Date.now(),name:'Synthetic inline item',category:'Equipment',unit:'unit',saleMinor:10000,reorderLevel:0,active:true,openingQuantity:10};await request(goods+'/items',owner,'PUT',item);
 const input={reference:'INLINE-SALE-'+randomUUID(),itemId:item.id,expectedVersion:1,kind:'sale',quantity:1,unitMinor:10000,businessDate:today,payment:{cashMinor:4000,upiMinor:6000,upiReference:'INLINE-UTR-'+randomUUID()}};
 const saleResponse=await request(goods+'/transactions',manager,'POST',input);assert.equal(saleResponse.status,201);const saleResult=await saleResponse.json() as any;assert.equal((await request(goods+'/transactions',manager,'POST',input)).status,201);assert.equal((await pool.query('SELECT count(*)::int AS count FROM collection_receipts WHERE target_id=$1',[saleResult.id])).rows[0].count,1);assert.equal((await state()).charges.find((c:any)=>c.id===saleResult.id).outstandingMinor,0);
 const quote=await(await request('/pricing/quotes',manager,'POST',{propertyId:p,entries:[{resourceId:'badminton-4',sport:'badminton',date,startTime:'19:00',endTime:'20:00'}]})).json() as any;const bookingInput={propertyId:p,reference:'INLINE-BOOK-'+randomUUID(),quoteId:quote.id,amountMinor:10000,currency:'INR',customer:{name:'Synthetic inline walkin',mobile:'synthetic-mobile'},payment:{cashMinor:10000,upiMinor:0}};const bookingResponse=await request('/bookings',manager,'POST',bookingInput);assert.equal(bookingResponse.status,201);const b=await bookingResponse.json() as any;assert.equal((await state()).charges.find((c:any)=>c.id===b.bookingId).paidMinor,10000);assert.equal((await request('/bookings',manager,'POST',bookingInput)).status,201);
 const equipment='/properties/'+p+'/equipment';await request(equipment+'/rates',owner,'PUT',{itemId:item.id,sport:'badminton',hourlyMinor:2000,enabled:true,expectedVersion:0});const rentalInput={reference:'INLINE-RENT-'+randomUUID(),itemId:item.id,operationId:b.bookingId,resourceId:'badminton-4',date,quantity:1,expectedVersion:1,payment:{cashMinor:0,upiMinor:2000}};const rental=await request(equipment+'/rentals',manager,'POST',rentalInput);assert.equal(rental.status,201);const rentalResult=await rental.json() as any;assert.equal((await state()).charges.find((c:any)=>c.id===rentalResult.id).outstandingMinor,0);assert.equal((await request(equipment+'/rentals',manager,'POST',rentalInput)).status,201);
});
test('inline payment failure rolls back stock/allocation rather than leaving a half-paid transaction',async()=>{
 const item={id:randomUUID(),expectedVersion:0,sku:'ROLL'+Date.now(),name:'Synthetic closed till item',category:'Beverages',unit:'unit',saleMinor:10000,reorderLevel:0,active:true,openingQuantity:10};await request(goods+'/items',owner,'PUT',item);const ref='CLOSED-'+randomUUID();const saleInput={reference:ref,itemId:item.id,expectedVersion:1,kind:'sale',quantity:1,unitMinor:10000,businessDate:today,payment:{cashMinor:10000,upiMinor:0}};assert.equal((await request(goods+'/transactions',reception,'POST',saleInput)).status,409);assert.equal((await pool.query('SELECT available FROM goods_items WHERE id=$1',[item.id])).rows[0].available,10);assert.equal((await pool.query('SELECT count(*)::int AS count FROM goods_transactions WHERE reference=$1',[ref])).rows[0].count,0);
 const q=await(await request('/pricing/quotes',reception,'POST',{propertyId:p,entries:[{resourceId:'badminton-4',sport:'badminton',date,startTime:'20:00',endTime:'21:00'}]})).json() as any;const booking={propertyId:p,reference:'CLOSED-BOOK-'+randomUUID(),quoteId:q.id,amountMinor:10000,currency:'INR',customer:{name:'Synthetic closed till',mobile:'synthetic-mobile'},payment:{cashMinor:10000,upiMinor:0}};assert.equal((await request('/bookings',reception,'POST',booking)).status,409);assert.equal((await pool.query('SELECT count(*)::int AS count FROM inventory_operations WHERE external_reference=$1',[booking.reference])).rows[0].count,0);
 const {payment,...later}=saleInput;assert.equal((await request(goods+'/transactions',reception,'POST',later)).status,201);
});
test('walk-in and staged extras commit together and a stock conflict rolls back every charge',async()=>{
 const item={id:randomUUID(),expectedVersion:0,sku:'WALKINEXTRA'+Date.now(),name:'Synthetic rental item',category:'Equipment',
  unit:'unit',saleMinor:10000,reorderLevel:0,active:true,openingQuantity:3};
 assert.equal((await request(goods+'/items',owner,'PUT',item)).status,200);
 assert.equal((await request('/properties/'+p+'/equipment/rates',owner,'PUT',{
  itemId:item.id,sport:'badminton',hourlyMinor:2000,enabled:true,expectedVersion:0,
 })).status,200);
 const quote=await request('/pricing/quotes',manager,'POST',{
  propertyId:p,entries:[{resourceId:'badminton-4',sport:'badminton',date,startTime:'22:00',endTime:'23:00'}],
 });
 assert.equal(quote.status,201);
 const q=await quote.json() as any;
 const paymentFor=(amount:number)=>({cashMinor:amount,upiMinor:0});
 const sale={kind:'sale',itemId:item.id,quantity:2,expectedVersion:1,unitMinor:10000,payment:paymentFor(20000)};
 const rental={kind:'rental',itemId:item.id,quantity:1,expectedVersion:1,payment:paymentFor(2000)};
 const input={propertyId:p,reference:'EXTRAS-'+randomUUID(),quoteId:q.id,amountMinor:q.totalMinor,currency:'INR',
  customer:{name:'Synthetic walk-in',mobile:'synthetic-mobile'},payment:paymentFor(q.totalMinor),items:[sale,rental]};
 const receiptCount=Number((await pool.query('SELECT count(*) AS n FROM collection_receipts')).rows[0].n);
 const conflict=await request('/bookings',manager,'POST',{...input,items:[sale,{...rental,quantity:2}]});
 assert.equal(conflict.status,409);
 assert.equal((await conflict.json() as any).error.code,'GOODS_INSUFFICIENT_STOCK');
 assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[input.reference])).rowCount,0);
 assert.deepEqual((await pool.query('SELECT available,rental_out FROM goods_items WHERE id=$1',[item.id])).rows[0],{available:3,rental_out:0});
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM collection_receipts')).rows[0].n),receiptCount);
 const attempts=await Promise.all([request('/bookings',manager,'POST',input),request('/bookings',manager,'POST',input)]);
 assert.ok(attempts.every(response=>response.status===201));
 const results=await Promise.all(attempts.map(response=>response.json() as Promise<any>));
 assert.equal(results[0].bookingId,results[1].bookingId);
 assert.equal((await pool.query('SELECT operation_id FROM equipment_rentals WHERE item_id=$1',[item.id])).rows[0].operation_id,results[0].bookingId);
 assert.equal((await pool.query("SELECT id FROM goods_transactions WHERE item_id=$1 AND kind='sale'",[item.id])).rowCount,1);
 assert.deepEqual((await pool.query('SELECT available,rental_out FROM goods_items WHERE id=$1',[item.id])).rows[0],{available:0,rental_out:1});
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM collection_receipts')).rows[0].n),receiptCount+3);
});
test('QR uploads stay scoped and collections enforce the booking sport or General QR',async()=>{
 const route='/properties/'+p+'/payment-qr-profiles';
 const image=Buffer.alloc(100000);
 image.set([255,216,255]);
 const body={name:'Synthetic upload test',imageData:'data:image/jpeg;base64,'+image.toString('base64'),sportKeys:['badminton'],generalDefault:false,enabled:true,expectedVersion:0};
 assert.equal((await request(route,reception,'PUT',body)).status,403);
 assert.equal((await request('/properties/'+foreign+'/payment-qr-profiles',owner,'PUT',body)).status,404);
 assert.equal((await request(root+'/settings',owner,'PUT',body)).status,413);
 assert.equal((await request(route,owner,'PUT',{...body,imageData:'data:image/jpeg;base64,AAAA'})).status,422);
 const saved=await request(route,manager,'PUT',body);
 assert.equal(saved.status,200);
 const profile=await saved.json() as {id:string;version:number;imageData:string};
 assert.equal(profile.imageData,body.imageData);
 const staff=await(await request(route,reception)).json() as {manage:boolean;profiles:{id:string}[]};
 assert.equal(staff.manage,false);
 assert.ok(staff.profiles.some(row=>row.id===profile.id));
 const target=await sale();
 const receiptBody=payment(target,{cashMinor:0,upiMinor:10000});
 const missing=await request(root+'/receipts',manager,'POST',receiptBody);
 assert.equal(missing.status,422);
 assert.equal((await missing.json() as any).error.code,'UPI_QR_NOT_CONFIGURED');
 const generalResponse=await request(route,owner,'PUT',{...body,name:'General QR',sportKeys:['cricket','snooker','table_tennis'],generalDefault:true});
 assert.equal(generalResponse.status,200);
 const general=await generalResponse.json() as {id:string};
 assert.equal((await request(root+'/receipts',manager,'POST',{...receiptBody,upiQrProfileId:profile.id})).status,422);
 const collected=await request(root+'/receipts',manager,'POST',{...receiptBody,upiQrProfileId:general.id});
 assert.equal(collected.status,201);
 const receipt=await collected.json() as {id:string};
 assert.equal((await pool.query('SELECT upi_qr_profile_id FROM collection_receipts WHERE id=$1',[receipt.id])).rows[0].upi_qr_profile_id,general.id);
 assert.equal((await request(root+'/receipts',owner,'POST',payment(target,{direction:'reversal',originalId:receipt.id,cashMinor:0,upiMinor:10000,reason:'Synthetic correction'}))).status,201);
 const quoteResponse=await request('/pricing/quotes',manager,'POST',{propertyId:p,entries:[{resourceId:'badminton-4',sport:'badminton',date,startTime:'21:00',endTime:'22:00'}]});
 assert.equal(quoteResponse.status,201);
 const quote=await quoteResponse.json() as {id:string;totalMinor:number};
 const booking=await request('/bookings',manager,'POST',{propertyId:p,reference:'QR-LATER-'+randomUUID(),quoteId:quote.id,amountMinor:quote.totalMinor,currency:'INR',customer:{name:'Synthetic walk-in',mobile:'synthetic'}});
 assert.equal(booking.status,201);
 const {bookingId}=await booking.json() as {bookingId:string};
 assert.deepEqual((await state(manager)).charges.find((charge:any)=>charge.id===bookingId)?.sports,['badminton']);
 const walkIn=payment({id:bookingId,kind:'walk_in'},{cashMinor:0,upiMinor:quote.totalMinor});
 assert.equal((await request(root+'/receipts',manager,'POST',{...walkIn,upiQrProfileId:general.id})).status,422);
 assert.equal((await request(root+'/receipts',manager,'POST',{...walkIn,upiQrProfileId:profile.id})).status,201);
});
