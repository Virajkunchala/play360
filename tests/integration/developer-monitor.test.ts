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
import {issueKey} from '../../packages/database/src/keys';
import {createApplication} from '../../apps/api/src/bootstrap';
import {DeveloperMonitorService} from '../../apps/api/src/operations/developer-monitor.service';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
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
test('partner booking activity follows real confirmations and contains no partner payload data', async () => {
 process.env.DEVELOPER_USER_IDS = developer.id;
 const read = async () => {
  const response = await request('/developer/monitor', developer.headers);
  assert.equal(response.status, 200);
  return (await response.json() as any).traffic.partners;
 };
 const empty = {requests:0,serverErrors:0,aborted:0,lastSuccessfulBookingAt:null};
 assert.deepEqual(await read(), [{provider:'khelomore',...empty},{provider:'playo',...empty}]);
 const kmKey = (await issueKey(pool,{integrationId:'10000000-0000-4000-8000-000000000010',
  propertyIds:[property],environment:'local',label:'monitor-khelomore',permissions:['inventory:write']})).key;
 const playoKey = (await issueKey(pool,{integrationId:'10000000-0000-4000-8000-000000000011',
  propertyIds:[property],environment:'local',label:'monitor-playo',permissions:['inventory:write']})).key;
 const date = new Date(Date.parse(businessToday()) + 4 * 86_400_000).toISOString().slice(0,10);
 const reference = 'MONITOR-' + randomUUID();
 const book = (path: string, key: string, body: object) => fetch(base+path,{method:'POST',
  headers:{'X-Api-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const km = await book('/integrations/khelomore/v1/bookings',kmKey,{
  km_booking_ref:reference,venue_id:property,slots:[{court_id:'badminton-1',date,start_time:'06:00',end_time:'07:00'}],
  customer:{name:'Synthetic monitor guest',mobile:'+919999999999'},payment:{collected_by:'khelomore',amount:600,currency:'INR'}
 });
 assert.equal(km.status,201);
 await km.json();
 const reserved = await book('/integrations/playo/v1/order/create',playoKey,{
  venueId:property,userName:'Synthetic monitor guest',userMobile:'9999999999',userEmail:'monitor@playo.co',
  orders:[{courtId:'badminton-1',date,startTime:'07:00:00',endTime:'08:00:00',price:600,paidAtPlayo:500,playoOrderId:reference}]
 });
 assert.equal(reserved.status,200);
 const {orderIds} = await reserved.json() as any;
 const beforeConfirm = await read();
 assert.equal(beforeConfirm[0].requests,1);
 assert.ok(Number.isFinite(Date.parse(beforeConfirm[0].lastSuccessfulBookingAt)));
 assert.deepEqual(beforeConfirm[1],{provider:'playo',...empty,requests:1});

 const confirmed = await book('/integrations/playo/v1/order/confirm',playoKey,{orderIds:[orderIds[0].externalOrderId]});
 assert.equal(confirmed.status,200);
 await confirmed.json();
 const afterConfirm = await read();
 assert.equal(afterConfirm[1].requests,2);
 assert.ok(Number.isFinite(Date.parse(afterConfirm[1].lastSuccessfulBookingAt)));
 const output = JSON.stringify(afterConfirm);
 for (const value of [kmKey,playoKey,reference,orderIds[0].externalOrderId,'Synthetic monitor guest','monitor@playo.co']) {
  assert.ok(!output.includes(value),'Partner response exposes only aggregate metrics');
 }
});
test('invalid allowlist, grant removal and session revocation deny live requests',async()=>{
 process.env.DEVELOPER_USER_IDS=developer.id+',not-a-uuid';assert.equal((await request('/developer/monitor',developer.headers)).status,403);process.env.DEVELOPER_USER_IDS='';assert.equal((await request('/developer/monitor',developer.headers)).status,403);process.env.DEVELOPER_USER_IDS=developer.id;
 assert.equal((await request('/auth/logout',developer.headers,'POST',{})).status,201);assert.equal((await request('/developer/monitor',developer.headers)).status,401);
});
