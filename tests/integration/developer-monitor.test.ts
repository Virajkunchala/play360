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
import {DeveloperMonitorService} from '../../apps/api/src/operations/developer-monitor.service';
const org='10000000-0000-4000-8000-000000000000',property='10000000-0000-4000-8000-000000000001';
let pool:Pool,app:NestExpressApplication,base:string,developer:any,owner:any,manager:any,reception:any;
const oldAllowlist=process.env.DEVELOPER_USER_IDS;
before(async()=>{const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw Error('Dedicated test database required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';delete process.env.DEVELOPER_USER_IDS;
 const admin=createPool(readConfig()),name='play360_test_monitor_'+randomUUID().replaceAll('-','');try{await admin.query('CREATE DATABASE "'+name+'"');}finally{await admin.end();}const isolated=new URL(url);isolated.pathname='/'+name;process.env.DATABASE_URL=isolated.toString();pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
 async function login(role:string){const id=randomUUID(),email=randomUUID()+'@private-monitor.test';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,org,email,await hashPassword('Synthetic-monitor-password'),role==='owner']);if(role!=='owner')await pool.query('INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)',[org,id,property,role]);const r=await request('/auth/login',{},'POST',{email,password:'Synthetic-monitor-password'});assert.equal(r.status,201);const headers={Cookie:r.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await r.json() as any).csrfToken};return{id,email,headers};}
 developer=await login('owner');owner=await login('owner');manager=await login('manager');reception=await login('receptionist');});
after(async()=>{if(oldAllowlist===undefined)delete process.env.DEVELOPER_USER_IDS;else process.env.DEVELOPER_USER_IDS=oldAllowlist;await app?.close();await pool?.end();});
function request(path:string,headers:Record<string,string>={},method='GET',body?:unknown){return fetch(base+'/staff'+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
test('monitor denies by default and requires explicit UUID grant even for owners/managers',async()=>{
 assert.equal((await request('/developer/monitor')).status,401);
 for(const user of [developer,owner,manager,reception]){assert.equal((await request('/developer/monitor',user.headers)).status,403);assert.deepEqual(await(await request('/developer/access',user.headers)).json(),{enabled:false});}
 process.env.DEVELOPER_USER_IDS=developer.id;assert.deepEqual(await(await request('/developer/access',developer.headers)).json(),{enabled:true});for(const user of [owner,manager,reception])assert.equal((await request('/developer/monitor',user.headers)).status,403);
});
test('developer sees aggregate metrics and templated routes without secrets, query values or customer data',async()=>{
 process.env.DEVELOPER_USER_IDS=developer.id;const recordId=randomUUID();await request('/bookings/'+recordId+'?secret=PRIVATE_QUERY_VALUE',developer.headers);await request('/unknown-PRIVATE_PATH_VALUE');
 const res=await request('/developer/monitor',developer.headers);assert.equal(res.status,200);const body=await res.json() as any;assert.equal(body.environment,'local');assert.ok(body.host.cpuCores>=1);assert.ok(body.host.memory.totalBytes>0);assert.ok(body.host.memory.availableBytes>=0);assert.equal(body.database.healthy,true);assert.ok(body.database.sizeBytes>0);assert.equal(typeof body.worker.healthy,'boolean');assert.ok(body.traffic.requests>0);
 const output=JSON.stringify(body);for(const secret of [recordId,'PRIVATE_QUERY_VALUE','PRIVATE_PATH_VALUE',developer.email,'DATABASE_URL','sessionHash','password',developer.headers.Cookie])assert.ok(!output.includes(secret),secret+' leaked');assert.ok(body.traffic.routes.some((r:any)=>r.route==='GET /staff/bookings/:id'));assert.ok(!body.traffic.routes.some((r:any)=>r.route.includes('/developer/')));
 const metrics=app.get(DeveloperMonitorService).traffic.view();assert.ok(metrics.routes.length<=101);assert.ok(body.limits.some((v:string)=>v.includes('Backup')));
});
test('invalid allowlist, grant removal and session revocation deny live requests',async()=>{
 process.env.DEVELOPER_USER_IDS=developer.id+',not-a-uuid';assert.equal((await request('/developer/monitor',developer.headers)).status,403);process.env.DEVELOPER_USER_IDS='';assert.equal((await request('/developer/monitor',developer.headers)).status,403);process.env.DEVELOPER_USER_IDS=developer.id;
 assert.equal((await request('/auth/logout',developer.headers,'POST',{})).status,201);assert.equal((await request('/developer/monitor',developer.headers)).status,401);
});
