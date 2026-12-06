import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createPool,readConfig} from '../../packages/database/src/connection';
import {hashPassword} from '../../packages/database/src/staff-password';
import {tokenHash} from '../../packages/database/src/staff-password';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {createApplication} from '../../apps/api/src/bootstrap';
import {StaffService} from '../../apps/api/src/identity/staff.service';
import {StaffManagementService} from '../../apps/api/src/identity/staff-management.service';
const org='10000000-0000-4000-8000-000000000000',property='10000000-0000-4000-8000-000000000001',foreign='20000000-0000-4000-8000-000000000001';
let pool:Pool,app:NestExpressApplication,base:string;
const email='owner-'+randomUUID()+'@test.invalid',password='Synthetic-test-password-123';
before(async()=>{const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated database required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,true)',[randomUUID(),org,email,await hashPassword(password)]);app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();});
after(async()=>{await app?.close();await pool?.end();});
async function login(address=email){const response=await fetch(base+'/staff/auth/login',{method:'POST',headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json'},body:JSON.stringify({email:address,password})});assert.equal(response.status,201);const body=await response.json() as any;return{Cookie:response.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':body.csrfToken,Origin:'http://127.0.0.1:3000','Content-Type':'application/json'};}
async function post(path:string,headers:Record<string,string>,body:unknown={}){return fetch(base+'/staff'+path,{method:'POST',headers,body:JSON.stringify(body)});}
test('super admin creation requires a live grant and stays in the organization',async()=>{const headers=await login(),body={email:randomUUID()+'@test.invalid',password,role:'manager',propertyId:property};assert.equal((await post('/super-admin/users',headers,body)).status,403);const actor=(await pool.query('SELECT id FROM staff_users WHERE email=$1',[email])).rows[0].id;await pool.query("INSERT INTO platform_super_admin_grants(user_id,environment) VALUES($1,'local')",[actor]);assert.equal((await post('/super-admin/users',headers,{...body,propertyId:foreign})).status,403);const created=await post('/super-admin/users',headers,body);assert.equal(created.status,201);const user=await created.json() as any;assert.equal((await pool.query('SELECT organization_id FROM staff_users WHERE id=$1',[user.id])).rows[0].organization_id,org);assert.equal((await pool.query("SELECT count(*)::int AS n FROM platform_super_admin_audit WHERE target_user_id=$1 AND action='user.created'",[user.id])).rows[0].n,1);await pool.query("UPDATE platform_super_admin_grants SET revoked_at=now() WHERE user_id=$1 AND environment='local'",[actor]);assert.equal((await post('/super-admin/users',headers,{...body,email:randomUUID()+'@test.invalid'})).status,403);});
test('origin, authentication and session projections are protected',async()=>{assert.equal((await post('/auth/login',{},{})).status,403);assert.equal((await fetch(base+'/staff/auth/me')).status,401);const headers=await login();const me=await(await fetch(base+'/staff/auth/me',{headers})).json() as any;assert.equal(me.owner,true);assert.ok(me.properties.some((p:any)=>p.propertyId===property));assert.ok(!me.properties.some((p:any)=>p.propertyId===foreign));assert.ok(!JSON.stringify(me).includes('password'));assert.equal((await post('/auth/logout',{...headers,'X-CSRF-Token':'bad'})).status,403);assert.equal((await post('/auth/logout',headers)).status,201);assert.equal((await fetch(base+'/staff/auth/me',{headers})).status,401);});
test('staff catalog exposes configured resources without rates or foreign properties',async()=>{
 const headers=await login(),r=await fetch(base+'/staff/properties',{headers});assert.equal(r.status,200);const data=await r.json() as any;assert.ok(data.properties.some((p:any)=>p.id===property));assert.ok(!data.properties.some((p:any)=>p.id===foreign));assert.ok(!JSON.stringify(data).includes('rate_minor'));assert.ok(!JSON.stringify(data).includes('amountMinor'));
 assert.equal((await fetch(base+'/staff/operations/status?propertyId='+property,{headers})).status,200);assert.equal((await fetch(base+'/staff/operations/status?propertyId='+foreign,{headers})).status,403);
});
test('owner creates scoped staff; receptionist cannot escalate; deactivation revokes sessions',async()=>{const owner=await login(),address='reception-'+randomUUID()+'@test.invalid';assert.equal((await post('/users',owner,{email:address,password,propertyId:foreign,role:'manager'})).status,403);const created=await post('/users',owner,{email:address,password,propertyId:property,role:'receptionist'});assert.equal(created.status,201);const user=await created.json() as any;const reception=await login(address);assert.equal((await post('/users',reception,{email:'other@test.invalid',password,propertyId:property,role:'manager'})).status,403);assert.equal((await post('/users/'+user.id+'/deactivate',owner)).status,201);assert.equal((await fetch(base+'/staff/auth/me',{headers:reception})).status,401);});
test('manager can create receptionists only within assigned properties',async()=>{const owner=await login(),address='manager-'+randomUUID()+'@test.invalid';assert.equal((await post('/users',owner,{email:address,password,propertyId:property,role:'manager'})).status,201);const manager=await login(address);for(const body of [{role:'manager',propertyId:property},{role:'receptionist',propertyId:foreign}])assert.equal((await post('/users',manager,{...body,email:randomUUID()+'@test.invalid',password})).status,403);assert.equal((await post('/users',manager,{role:'receptionist',propertyId:property,email:randomUUID()+'@test.invalid',password})).status,201);});
test('wrong passwords are generic and repeated attempts are bounded',async()=>{const address='absent-'+randomUUID()+'@test.invalid';for(let i=0;i<11;i++){const response=await post('/auth/login',{Origin:'http://127.0.0.1:3000','Content-Type':'application/json'},{email:address,password});assert.equal(response.status,i===10?429:401);}});
test('expired and foreign-environment sessions fail authentication',async()=>{for(const mode of ['expiry','environment']){const headers=await login();const hash=tokenHash(headers.Cookie.slice('p360_staff='.length));await pool.query(mode==='expiry'?"UPDATE staff_sessions SET expires_at=now()-interval '1 second' WHERE token_hash=$1":"UPDATE staff_sessions SET environment='sandbox' WHERE token_hash=$1",[hash]);assert.equal((await fetch(base+'/staff/auth/me',{headers})).status,401);}});

test('staff lists project managed properties; versioned role edits revoke sessions and prevent escalation',async()=>{
 const owner=await login(),second=randomUUID();await pool.query("INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,'Second assigned location','Asia/Kolkata','INR')",[second,org]);
 async function create(role:string){const address=randomUUID()+'@test.invalid';const response=await post('/users',owner,{email:address,password,propertyId:property,role});assert.equal(response.status,201);return{...await response.json() as any,address};}
 const manager=await create('manager'),target=await create('receptionist');const managerSession=await login(manager.address),targetSession=await login(target.address);
 async function edit(id:string,p:string,headers:Record<string,string>,version:number,role?:string){return fetch(base+'/staff/users/'+id+'/assignments/'+p,{method:role?'PUT':'DELETE',headers,body:JSON.stringify({expectedAccessVersion:version,...(role?{role}:{})})});}
 assert.equal((await edit(target.id,second,owner,1,'manager')).status,200);
 assert.equal((await fetch(base+'/staff/auth/me',{headers:targetSession})).status,401);
 const list=await(await fetch(base+'/staff/users',{headers:managerSession})).json() as any;
 const visible=list.users.find((u:any)=>u.id===target.id);assert.deepEqual(visible.assignments,[{propertyId:property,role:'receptionist'}]);assert.equal(visible.accessVersion,2);
 assert.ok(!JSON.stringify(list).includes('password_hash'));assert.equal((await fetch(base+'/staff/users?propertyId='+second,{headers:managerSession})).status,403);
 assert.equal((await edit(target.id,property,managerSession,2,'manager')).status,403);
 assert.equal((await edit(manager.id,property,managerSession,1,'receptionist')).status,403);
 assert.equal((await edit(target.id,property,{...owner,'X-CSRF-Token':'bad'},2,'manager')).status,403);
 assert.equal((await edit(target.id,property,owner,1,'manager')).status,409);
 const race=await Promise.all([edit(target.id,property,owner,2,'manager'),edit(target.id,property,owner,2,'receptionist')]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 assert.equal((await edit(target.id,second,owner,3)).status,200);
 assert.equal((await pool.query("SELECT id FROM staff_access_audit WHERE target_id=$1 AND action='assignment.changed'",[target.id])).rowCount,3);
 const reception=await create('receptionist'),receptionSession=await login(reception.address);assert.equal((await fetch(base+'/staff/users',{headers:receptionSession})).status,403);
 assert.equal((await fetch(base+'/staff/users?limit=101',{headers:owner})).status,400);
 const detail=await fetch(base+'/staff/users/'+target.id,{headers:owner});assert.equal(detail.status,200);assert.equal((await detail.json() as any).accessVersion,4);
 const foreignId=randomUUID();await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash) VALUES($1,$2,$3,$4)',[foreignId,'20000000-0000-4000-8000-000000000000',randomUUID()+'@test.invalid',await hashPassword(password)]);
 assert.equal((await fetch(base+'/staff/users/'+foreignId,{headers:owner})).status,404);assert.equal((await edit(foreignId,property,owner,1,'receptionist')).status,404);
});
test('assignment rollback preserves sessions/version; stale authenticated manager cannot mutate after access removal',async()=>{
 const owner=await login(),address=randomUUID()+'@test.invalid';const created=await post('/users',owner,{email:address,password,propertyId:property,role:'manager'});const manager=await created.json() as any;const headers=await login(address);
 const targetResponse=await post('/users',owner,{email:randomUUID()+'@test.invalid',password,propertyId:property,role:'receptionist'});const target=await targetResponse.json() as any;
 const service=app.get(StaffService),management=app.get(StaffManagementService);const ownerScope=await service.authenticate(owner.Cookie.slice(11)),managerScope=await service.authenticate(headers.Cookie.slice(11));
 await pool.query(`CREATE FUNCTION reject_assignment_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='assignment.changed' THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`);
 await pool.query('CREATE TRIGGER reject_assignment_audit BEFORE INSERT ON staff_access_audit FOR EACH ROW EXECUTE FUNCTION reject_assignment_audit()');
 try{await assert.rejects(management.assignment(ownerScope,manager.id,property,1,'receptionist'));
  assert.equal((await pool.query('SELECT access_version FROM staff_users WHERE id=$1',[manager.id])).rows[0].access_version,1);
  assert.equal((await fetch(base+'/staff/auth/me',{headers})).status,200);
 }finally{await pool.query('DROP TRIGGER reject_assignment_audit ON staff_access_audit');await pool.query('DROP FUNCTION reject_assignment_audit()');}
 await management.assignment(ownerScope,manager.id,property,1);
 await assert.rejects(management.assignment(managerScope,target.id,property,1,'receptionist'));
 assert.equal((await pool.query('SELECT access_version FROM staff_users WHERE id=$1',[target.id])).rows[0].access_version,1);
 const page=await(await fetch(base+'/staff/users?limit=1',{headers:owner})).json() as any;
 const next=await(await fetch(base+'/staff/users?limit=1&after='+page.nextCursor,{headers:owner})).json() as any;assert.notEqual(page.users[0].id,next.users[0].id);
});
test('password change revokes all sessions; CSRF refresh and self-session revoke work',async()=>{
 const address=randomUUID()+'@test.invalid',id=randomUUID();await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash) VALUES($1,$2,$3,$4)',[id,org,address,await hashPassword(password)]);
 const first=await login(address),second=await login(address);
 assert.equal((await post('/auth/password/change',first,{currentPassword:'wrong-password-123',newPassword:'New-password-test-123'})).status,401);
 const refresh=await fetch(base+'/staff/auth/csrf',{headers:first});assert.equal(refresh.status,200);const csrf=await refresh.json() as any;
 assert.equal((await post('/auth/sessions/revoke',first)).status,403);
 const updated={...first,'X-CSRF-Token':csrf.csrfToken};assert.equal((await post('/auth/password/change',updated,{currentPassword:password,newPassword:'New-password-test-123'})).status,201);
 for(const headers of [first,second])assert.equal((await fetch(base+'/staff/auth/me',{headers})).status,401);
 const response=await post('/auth/login',{Origin:'http://127.0.0.1:3000','Content-Type':'application/json'},{email:address,password:'New-password-test-123'});assert.equal(response.status,201);
 const body=await response.json() as any,headers={...first,Cookie:response.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':body.csrfToken};
 assert.equal((await post('/auth/sessions/revoke',headers)).status,201);assert.equal((await fetch(base+'/staff/auth/me',{headers})).status,401);
});
test('audit views are scoped; receptionist cannot revoke another user sessions',async()=>{
 const ownerId=randomUUID(),address=randomUUID()+'@test.invalid';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,true)',[ownerId,org,address,await hashPassword(password)]);const owner=await login(address);
 const audit=await fetch(base+'/staff/access-audit',{headers:owner});assert.equal(audit.status,200);const result=await audit.json() as any;assert.ok(result.events.length);assert.ok(!JSON.stringify(result).includes('password_hash'));
 const receptionAddress=randomUUID()+'@test.invalid';const created=await post('/users',owner,{email:receptionAddress,password,propertyId:property,role:'receptionist'});const user=await created.json() as any;const reception=await login(receptionAddress);
 assert.equal((await fetch(base+'/staff/access-audit',{headers:reception})).status,403);
 assert.equal((await post('/users/'+ownerId+'/sessions/revoke',reception)).status,403);
 assert.equal((await post('/users/'+user.id+'/sessions/revoke',owner)).status,201);assert.equal((await fetch(base+'/staff/auth/me',{headers:reception})).status,401);
 assert.equal((await post('/users/'+randomUUID()+'/sessions/revoke',owner)).status,404);
});
test('invitation and recovery tokens are single-use; reset revokes existing sessions',async()=>{
 const address=randomUUID()+'@test.invalid',id=randomUUID();await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,true)',[id,org,address,await hashPassword(password)]);const owner=await login(address),newEmail=randomUUID()+'@test.invalid';
 const issued=await post('/invitations',owner,{email:newEmail,propertyId:property,role:'receptionist'});assert.equal(issued.status,201);const invite=await issued.json() as any;
 const token='A'.repeat(43);await pool.query('UPDATE staff_recovery_tokens SET token_hash=$2 WHERE id=$1',[invite.id,tokenHash(token)]);
 const publicHeaders={Origin:'http://127.0.0.1:3000','Content-Type':'application/json'};
 const concurrent=await Promise.all([post('/invitations/accept',publicHeaders,{token,password}),post('/invitations/accept',publicHeaders,{token,password})]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,403]);
 const session=await login(newEmail),user=(await pool.query('SELECT id FROM staff_users WHERE email=$1',[newEmail])).rows[0];
 assert.equal((await post('/users/'+id+'/password-reset',session)).status,403);
 const reset=await(await post('/users/'+user.id+'/password-reset',owner)).json() as any;const recovery='B'.repeat(43);await pool.query('UPDATE staff_recovery_tokens SET token_hash=$2 WHERE id=$1',[reset.id,tokenHash(recovery)]);
 assert.equal((await post('/invitations/accept',publicHeaders,{token:recovery,password})).status,403);
 assert.equal((await post('/auth/password/reset',publicHeaders,{token:recovery,password:'Changed-password-123'})).status,201);
 assert.equal((await fetch(base+'/staff/auth/me',{headers:session})).status,401);
 assert.equal((await post('/auth/password/reset',publicHeaders,{token:recovery,password})).status,403);
});
test('expired/revoked invitation and revoked issuer cannot grant access',async()=>{
 const address=randomUUID()+'@test.invalid',id=randomUUID();await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,true)',[id,org,address,await hashPassword(password)]);const owner=await login(address);
 for(const failure of ['expired','revoked','issuer']){
  const email=randomUUID()+'@test.invalid',response=await post('/invitations',owner,{email,propertyId:property,role:'receptionist'});assert.equal(response.status,201);const invite=await response.json() as any,token=(failure==='expired'?'C':failure==='revoked'?'D':'E').repeat(43);
  await pool.query('UPDATE staff_recovery_tokens SET token_hash=$2 WHERE id=$1',[invite.id,tokenHash(token)]);
  if(failure==='expired')await pool.query("UPDATE staff_recovery_tokens SET expires_at=now()-interval '1 second' WHERE id=$1",[invite.id]);
  if(failure==='revoked')await pool.query('UPDATE staff_recovery_tokens SET revoked_at=now() WHERE id=$1',[invite.id]);
  if(failure==='issuer')await pool.query('UPDATE staff_users SET active=false WHERE id=$1',[id]);
  assert.equal((await post('/invitations/accept',{Origin:'http://127.0.0.1:3000','Content-Type':'application/json'},{token,password})).status,403);
  assert.equal((await pool.query('SELECT id FROM staff_users WHERE email=$1',[email])).rowCount,0);
 }
});

test('stale CSRF is distinct from role denial and refreshing restores authorized writes',async()=>{
 const address=randomUUID()+'@test.invalid';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,true)',[randomUUID(),org,address,await hashPassword(password)]);const headers=await login(address);const refresh=await fetch(base+'/staff/auth/csrf',{headers});assert.equal(refresh.status,200);const token=(await refresh.json() as any).csrfToken;
 const stale=await post('/auth/logout',headers);assert.equal(stale.status,403);assert.equal((await stale.json() as any).error.code,'CSRF_INVALID');assert.equal((await fetch(base+'/staff/auth/me',{headers})).status,200);
 const wrongOrigin=await post('/auth/logout',{...headers,Origin:'https://foreign.invalid','X-CSRF-Token':token});assert.equal(wrongOrigin.status,403);assert.equal((await wrongOrigin.json() as any).error.code,'STAFF_ORIGIN_MISMATCH');assert.equal((await post('/auth/logout',{...headers,'X-CSRF-Token':token})).status,201);
});
