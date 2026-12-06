import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomInt} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createPool,readConfig} from '../../packages/database/src/connection';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {issueKey} from '../../packages/database/src/keys';
import {createApplication} from '../../apps/api/src/bootstrap';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
const property='10000000-0000-4000-8000-000000000001',playo='10000000-0000-4000-8000-000000000011',km='10000000-0000-4000-8000-000000000010';
let pool:Pool,app:NestExpressApplication,base:string;
const report:any={runAt:new Date().toISOString(),scope:'Isolated local HTTP API and real PostgreSQL; synthetic partner clients; not partner UAT or VPS capacity certification',rounds:[]};
before(async()=>{const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw Error('Dedicated test database required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();});
after(async()=>{await mkdir('.local/concurrency-evidence',{recursive:true});await writeFile('.local/concurrency-evidence/latest.json',JSON.stringify(report,null,2));await app?.close();await pool?.end();});
async function key(integrationId:string){return(await issueKey(pool,{integrationId,propertyIds:[property],environment:'local',label:'synthetic-concurrency',permissions:['inventory:read','inventory:write','catalog:read']})).key;}
function stats(rows:any[]){const times=rows.map(r=>r.ms).sort((a,b)=>a-b);const percentile=(p:number)=>Number(times[Math.ceil(times.length*p)-1].toFixed(2));return{requests:rows.length,statuses:rows.reduce((a,r)=>(a[r.status]=(a[r.status]??0)+1,a),{} as any),minMs:times[0],p50Ms:percentile(.5),p95Ms:percentile(.95),maxMs:times.at(-1)};}
for(const [round,count] of [[1,10],[2,20],[3,20]] as const)test(`${count} simultaneous mixed-partner attempts, round ${round}`,async()=>{
 const date=new Date(Date.parse(businessToday())+(round+2)*86400000).toISOString().slice(0,10),court='badminton-'+randomInt(1,5),hour=randomInt(7,20),start=String(hour).padStart(2,'0')+':00',end=String(hour+1).padStart(2,'0')+':00';
 const keys={playo:await key(playo),khelomore:await key(km)};
 async function send(provider:'playo'|'khelomore',body:any,path?:string,overrideKey?:string){const at=performance.now();const response=await fetch(base+(path??(provider==='playo'?'/integrations/playo/v1/order/create':'/integrations/khelomore/v1/bookings')),{method:'POST',headers:{'Content-Type':'application/json','X-Api-Key':overrideKey??keys[provider]},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});const result=await response.json() as any;return{provider,status:response.status,ms:Number((performance.now()-at).toFixed(2)),result};}
 const inputs=Array.from({length:count},(_,i)=>{const provider=i%2?'playo':'khelomore';const ref='RACE-'+randomUUID();return{provider:provider as 'playo'|'khelomore',ref,body:provider==='playo'?{venueId:property,userName:'Synthetic race',orders:[{courtId:court,date,startTime:start+':00',endTime:end+':00',price:600,paidAtPlayo:600,playoOrderId:ref}]}:{km_booking_ref:ref,venue_id:property,slots:[{court_id:court,date,start_time:start,end_time:end}],customer:{name:'Synthetic race',mobile:'+919999999999'},payment:{collected_by:'khelomore',amount:600,currency:'INR'}}};});
 const at=performance.now();const responses=await Promise.all(inputs.map(i=>send(i.provider,i.body)));const elapsedMs=Number((performance.now()-at).toFixed(2));
 const winners=responses.map((r,i)=>({r,i})).filter(x=>x.r.status===200||x.r.status===201);assert.equal(winners.length,1);assert.ok(responses.every(r=>[200,201,409,429].includes(r.status)));assert.equal(responses.filter(r=>r.status===409||r.status===429).length,count-1);
 const audit=async()=> (await pool.query('SELECT count(*)::int AS active_allocations,count(DISTINCT a.operation_id)::int AS owning_operations FROM inventory_allocations a JOIN inventory_cells c ON c.id=a.cell_id WHERE a.active AND c.property_id=$1 AND c.resource_id=$2 AND c.business_date=$3 AND c.start_minute=$4',[property,court,date,hour*60])).rows[0];
 const beforeRetry=await audit();assert.equal(beforeRetry.active_allocations,1);assert.equal(beforeRetry.owning_operations,1);
 const winner=winners[0]!,input=inputs[winner.i]!;const retryKey=await key(input.provider==='playo'?playo:km);const retries=await Promise.all(Array.from({length:10},()=>send(input.provider,input.body,undefined,retryKey)));for(const r of retries){assert.equal(r.status,200);assert.deepEqual(r.result,winner.r.result);}assert.equal((await audit()).active_allocations,1);
 const cleanupKey=await key(input.provider==='playo'?playo:km);const cleaned=await send(input.provider,input.provider==='playo'?{orderIds:winner.r.result.orderIds.map((o:any)=>o.externalOrderId)}:{},input.provider==='playo'?'/integrations/playo/v1/order/cancel':'/integrations/khelomore/v1/bookings/'+input.ref+'/cancel',cleanupKey);assert.equal(cleaned.status,200);const afterCleanup=await audit();assert.equal(afterCleanup.active_allocations,0);
 const evidence={round,slot:{date,court,start,end},elapsedMs,winner:input.provider,contenders:stats(responses),byPartner:{playo:stats(responses.filter(r=>r.provider==='playo')),khelomore:stats(responses.filter(r=>r.provider==='khelomore'))},databaseBeforeRetry:beforeRetry,identicalRetries:stats(retries),databaseAfterCleanup:afterCleanup,requests:responses.map(({provider,status,ms,result})=>({provider,status,ms,outcome:result.message??result.status??result.error?.code}))};report.rounds.push(evidence);console.log(JSON.stringify(evidence));
});
