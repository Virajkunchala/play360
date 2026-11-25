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
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
import {addCalendarMonths,addFixedDays} from '../../apps/api/src/memberships/membership.service';
const org='10000000-0000-4000-8000-000000000000',property='10000000-0000-4000-8000-000000000001',foreign='20000000-0000-4000-8000-000000000001';
let pool:Pool,app:NestExpressApplication,base:string,owner:Record<string,string>,reception:Record<string,string>,plan:any,member:any,sale:any;
before(async()=>{const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated database required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
 async function staff(isOwner:boolean){const id=randomUUID(),email=randomUUID()+'@test.invalid',password='Synthetic-password-123';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,org,email,await hashPassword(password),isOwner]);if(!isOwner)await pool.query("INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,'receptionist')",[org,id,property]);const r=await fetch(base+'/staff/auth/login',{method:'POST',headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json'},body:JSON.stringify({email,password})});assert.equal(r.status,201);return{Cookie:r.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await r.json() as any).csrfToken};}owner=await staff(true);reception=await staff(false);
});
after(async()=>{await app?.close();await pool?.end();});
function request(path:string,headers=owner,method='GET',body?:unknown){return fetch(base+'/staff/memberships'+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
const planBody={propertyId:property,name:'Configured monthly plan',months:1,baseMinor:100000,expectedVersion:0,active:true};
test('module and scoped plan administration; enrolment and below-base pending sale',async()=>{
 const initial=await(await request('/settings?propertyId='+property,reception)).json() as any;assert.equal(initial.enabled,false);assert.equal(initial.version,0);
 assert.equal((await request('/plans',reception,'PUT',planBody)).status,403);
 assert.equal((await request('/settings',owner,'PUT',{propertyId:property,enabled:true,expectedVersion:0})).status,200);
 const active=await(await request('/settings?propertyId='+property,reception)).json() as any;assert.equal(active.enabled,true);assert.equal(active.version,1);
 plan=await(await request('/plans',owner,'PUT',planBody)).json() as any;assert.ok(plan.id);
 member=await(await request('/members',reception,'POST',{propertyId:property,name:'Synthetic member',mobile:'synthetic-contact'})).json() as any;assert.ok(member.id);
 const body={propertyId:property,planId:plan.id,memberId:member.id,reference:'SALE-'+randomUUID(),action:'sale',expectedPlanVersion:1,amountMinor:80000,paidMinor:80000,currency:'INR'};
 const r=await request('/transactions',reception,'POST',body);assert.equal(r.status,201);sale=await r.json() as any;assert.equal(sale.state,'pending');assert.equal((await pool.query('SELECT id FROM member_subscriptions WHERE member_id=$1',[member.id])).rowCount,0);
 assert.equal((await request('/transactions/'+sale.id+'/decision',reception,'POST',{approve:true})).status,403);
 assert.equal((await request('/approvals?propertyId='+property,reception)).status,403);
 assert.equal((await request('/plans?propertyId='+foreign,reception)).status,403);
});
test('owner approval grants once and approved monthly amount survives plan increases',async()=>{
 const result=await request('/transactions/'+sale.id+'/decision',owner,'POST',{approve:true});assert.equal(result.status,201);const accepted=await result.json() as any;assert.equal(accepted.state,'completed');assert.equal(accepted.validFrom,businessToday());assert.equal(accepted.validUntil,addCalendarMonths(businessToday(),1));sale=accepted;
 assert.equal((await request('/transactions/'+sale.id+'/decision',owner,'POST',{approve:true})).status,201);
 assert.equal((await request('/plans',owner,'PUT',{...planBody,id:plan.id,expectedVersion:1,baseMinor:150000})).status,200);
 const body={propertyId:property,planId:plan.id,memberId:member.id,reference:'RENEW-'+randomUUID(),action:'renewal',expectedPlanVersion:2,amountMinor:80000,paidMinor:80000,currency:'INR'};
 const race=await Promise.all([request('/transactions',reception,'POST',body),request('/transactions',reception,'POST',body)]);assert.ok(race.every(r=>r.status===201));const a=await race[0]!.json() as any,b=await race[1]!.json() as any;assert.equal(a.id,b.id);assert.equal(a.validFrom,sale.validUntil);assert.equal(a.validUntil,addCalendarMonths(sale.validUntil,1));
 assert.equal((await request('/transactions',reception,'POST',{...body,amountMinor:79999,paidMinor:79999})).status,409);
 assert.equal((await request('/transactions',reception,'POST',{...body,reference:'UNPAID-'+randomUUID(),paidMinor:0})).status,422);
});
test('further reduction requires fresh approval; agreement change affects future renewals only',async()=>{
 const body={propertyId:property,planId:plan.id,memberId:member.id,reference:'REDUCE-'+randomUUID(),action:'renewal',expectedPlanVersion:2,amountMinor:70000,paidMinor:70000,currency:'INR'};
 const pending=await(await request('/transactions',reception,'POST',body)).json() as any;assert.equal(pending.state,'pending');
 const sub=(await pool.query('SELECT id,agreement_version FROM member_subscriptions WHERE member_id=$1',[member.id])).rows[0];
 assert.equal((await request('/subscriptions/'+sub.id+'/price',reception,'PUT',{propertyId:property,amountMinor:90000,expectedAgreementVersion:sub.agreement_version})).status,403);
 const original=(await pool.query('SELECT amount_minor FROM membership_transactions WHERE id=$1',[sale.id])).rows[0].amount_minor;
 assert.equal((await request('/subscriptions/'+sub.id+'/price',owner,'PUT',{propertyId:property,amountMinor:90000,expectedAgreementVersion:sub.agreement_version})).status,200);
 assert.equal((await request('/transactions/'+pending.id+'/decision',owner,'POST',{approve:true})).status,409);
 assert.equal((await request('/transactions/'+pending.id+'/decision',owner,'POST',{approve:false})).status,201);
 assert.equal((await pool.query('SELECT amount_minor FROM membership_transactions WHERE id=$1',[sale.id])).rows[0].amount_minor,original);
});
test('expired renewal restarts today; disabled module preserves history and blocks new transactions',async()=>{
 await pool.query("UPDATE member_subscriptions SET valid_from='2020-01-01',valid_until='2020-02-01' WHERE member_id=$1",[member.id]);
 const body={propertyId:property,planId:plan.id,memberId:member.id,reference:'EXPIRED-'+randomUUID(),action:'renewal',expectedPlanVersion:2,amountMinor:90000,paidMinor:90000,currency:'INR'};
 const result=await(await request('/transactions',reception,'POST',body)).json() as any;assert.equal(result.validFrom,businessToday());
 assert.equal((await request('/settings',owner,'PUT',{propertyId:property,enabled:false,expectedVersion:1})).status,200);
 assert.equal((await request('/transactions',reception,'POST',{...body,reference:'DISABLED-'+randomUUID()})).status,403);
 assert.equal((await request('/transactions',reception,'POST',body)).status,201);
 const history=await request('/members/'+member.id+'?propertyId='+property,reception);assert.equal(history.status,200);assert.ok(!JSON.stringify(await history.json()).includes('paidMinor'));
 assert.equal((await pool.query('SELECT valid_from::text AS start FROM member_subscriptions WHERE member_id=$1',[member.id])).rows[0].start,businessToday());
});
test('concurrent approvals apply once and audit failure rolls back entitlement and receipt',async()=>{
 assert.equal((await request('/settings',owner,'PUT',{propertyId:property,enabled:true,expectedVersion:2})).status,200);
 const enrolled=await(await request('/members',reception,'POST',{propertyId:property,name:'Rollback member',mobile:'synthetic-contact'})).json() as any;
 const body={propertyId:property,memberId:enrolled.id,planId:plan.id,reference:'CONCURRENT-'+randomUUID(),action:'sale',expectedPlanVersion:2,amountMinor:60000,paidMinor:60000,currency:'INR'};
 const pending=await(await request('/transactions',reception,'POST',body)).json() as any;
 const responses=await Promise.all([request('/transactions/'+pending.id+'/decision',owner,'POST',{approve:true}),request('/transactions/'+pending.id+'/decision',owner,'POST',{approve:true})]);assert.ok(responses.every(r=>r.status===201));
 const a=await responses[0]!.json() as any,b=await responses[1]!.json() as any;assert.equal(a.subscriptionId,b.subscriptionId);assert.equal(a.validUntil,addCalendarMonths(businessToday(),1));
 await pool.query(`CREATE FUNCTION reject_member_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='membership.completed' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`);
 await pool.query('CREATE TRIGGER reject_member_audit BEFORE INSERT ON staff_access_audit FOR EACH ROW EXECUTE FUNCTION reject_member_audit()');
 const ref='ROLLBACK-'+randomUUID();try{assert.equal((await request('/transactions',reception,'POST',{...body,reference:ref,action:'renewal',amountMinor:60000,paidMinor:60000})).status,500);
  assert.equal((await pool.query('SELECT id FROM membership_transactions WHERE reference=$1',[ref])).rowCount,0);
  assert.equal((await pool.query('SELECT valid_until::text AS expiry FROM member_subscriptions WHERE id=$1',[a.subscriptionId])).rows[0].expiry,a.validUntil);
 }finally{await pool.query('DROP TRIGGER reject_member_audit ON staff_access_audit');await pool.query('DROP FUNCTION reject_member_audit()');}
 const found=await(await request('/members?propertyId='+property+'&search=Rollback',reception)).json() as any;assert.ok(found.members.some((m:any)=>m.id===enrolled.id));assert.ok(!JSON.stringify(found).includes('synthetic-contact'));
});

test('30-day coaching plans snapshot exact days and renew from expiry without changing calendar plans',async()=>{
 const settings=await(await request('/settings?propertyId='+property)).json() as any;if(!settings.enabled)await request('/settings',owner,'PUT',{propertyId:property,enabled:true,expectedVersion:settings.version});
 const planInput={...planBody,name:'Kids Coaching',baseMinor:50000,durationDays:30};assert.equal((await request('/plans',reception,'PUT',planInput)).status,403);assert.equal((await request('/plans',owner,'PUT',{...planInput,durationDays:0})).status,400);const created=await request('/plans',owner,'PUT',planInput);assert.equal(created.status,200);const p=await created.json() as any,m=await(await request('/members',reception,'POST',{propertyId:property,name:'Synthetic 30-day member',mobile:'synthetic-contact'})).json() as any;
 const body={propertyId:property,memberId:m.id,planId:p.id,reference:randomUUID(),action:'sale',expectedPlanVersion:1,amountMinor:50000,paidMinor:50000,currency:'INR'};const receipt=await request('/transactions',reception,'POST',body);assert.equal(receipt.status,201);const first=await receipt.json() as any;assert.equal(first.validUntil,addFixedDays(businessToday(),30));assert.equal((await pool.query('SELECT duration_days FROM membership_transactions WHERE id=$1',[first.id])).rows[0].duration_days,30);
 const renewed=await(await request('/transactions',reception,'POST',{...body,reference:randomUUID(),action:'renewal'})).json() as any;assert.equal(renewed.validFrom,first.validUntil);assert.equal(renewed.validUntil,addFixedDays(first.validUntil,30));const replay=await(await request('/transactions',reception,'POST',body)).json() as any;assert.equal(replay.validUntil,first.validUntil);
 assert.equal((await request('/plans',owner,'PUT',{...planInput,id:p.id,expectedVersion:1,durationDays:45})).status,200);assert.equal((await pool.query('SELECT duration_days FROM membership_transactions WHERE id=$1',[first.id])).rows[0].duration_days,30);assert.equal((await pool.query('SELECT duration_days FROM membership_plans WHERE id=$1',[plan.id])).rows[0].duration_days,null);
 assert.equal(addFixedDays('2026-01-31',30),'2026-03-02');assert.equal(addFixedDays('2028-02-01',30),'2028-03-02');
});
