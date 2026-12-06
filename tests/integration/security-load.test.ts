import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {readConfig,createPool} from '../../packages/database/src/connection';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {issueKey,revokeKey} from '../../packages/database/src/keys';
import {createApplication} from '../../apps/api/src/bootstrap';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';

const property='10000000-0000-4000-8000-000000000001',otherProperty='20000000-0000-4000-8000-000000000001';
const km='10000000-0000-4000-8000-000000000010',playo='10000000-0000-4000-8000-000000000011',foreign='20000000-0000-4000-8000-000000000011';
const date=new Date(Date.parse(businessToday())+7*86400000).toISOString().slice(0,10);
const permissions=['catalog:read','inventory:read','inventory:write','integration:inspect'];
let pool:Pool,app:NestExpressApplication,base:string;
const report:{scope:string;profiles:unknown[];securityChecks:string[];limitations:string[]}={
  scope:'Isolated localhost API and temporary PostgreSQL; no live customer data or production host',
  profiles:[],securityChecks:[],limitations:['Same-machine load generator/API/database; not a GoDaddy benchmark','Short sustained samples; not a complete independent penetration test','No TLS/proxy/OS/browser/staff-session deployment assessed'],
};
before(async()=>{
  const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated test database required');
  process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';
  pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');
  app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
});
after(async()=>{
  if(app)await app.close();if(pool)await pool.end();
  await mkdir('.local/security-load',{recursive:true});
  const filename='report-'+Date.now()+'.json';
  await writeFile('.local/security-load/'+filename,JSON.stringify(report,null,2));
  console.log('Sanitized report saved under .local/security-load/'+filename);
});
async function key(integrationId=km,propertyId=property,perms=permissions){
  return issueKey(pool,{integrationId,propertyIds:[propertyId],environment:'local',label:'security-load',permissions:perms});
}
async function request(path:string,apiKey?:string,body?:unknown){
  return fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(apiKey?{'X-Api-Key':apiKey}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(12000)});
}
const kmPath='/integrations/khelomore/v1/venues/'+property+'/availability?date='+date;
const playoPath='/integrations/playo/v1/availability?venue_id='+property+'&sport_id=badminton&date='+date;
async function checkAvailability(path:string,apiKey:string){
  const response=await request(path,apiKey);
  assert.equal(response.status,200,'Availability must succeed before the load sample');
  await response.arrayBuffer();
}
async function load(name:string,entries:{key:string;path:string}[],seconds:number){
  const count=100*seconds,started=performance.now(),cpu=process.cpuUsage(),rss=process.memoryUsage().rss;
  const statuses:Record<string,number>={},latencies:number[]=[],jobs:Promise<void>[]=[];
  let maxInFlight=0,inFlight=0,lastDispatch=started,timeouts=0;
  for(let index=0;index<count;index++){
    const delay=started+index*10-performance.now();if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
    lastDispatch=performance.now();const entry=entries[index%entries.length]!;
    inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);
    const at=performance.now();
    jobs.push((async()=>{
      try{const response=await request(entry.path,entry.key);await response.arrayBuffer();statuses[response.status]=(statuses[response.status]??0)+1;if(response.status===429)assert.ok(Number(response.headers.get('Retry-After'))>=1);}
      catch(error){if(error instanceof assert.AssertionError)throw error;timeouts++;}
      finally{latencies.push(performance.now()-at);inFlight--;}
    })());
  }
  await Promise.all(jobs);latencies.sort((a,b)=>a-b);
  const elapsed=performance.now()-started,used=process.cpuUsage(cpu);
  const result={name,targetRps:100,requests:count,statuses,timeouts,offeredRps:Number((count/((lastDispatch-started+10)/1000)).toFixed(1)),
    completedRps:Number((count/(elapsed/1000)).toFixed(1)),p95Ms:Number(latencies[Math.ceil(count*.95)-1]!.toFixed(1)),p99Ms:Number(latencies[Math.ceil(count*.99)-1]!.toFixed(1)),
    maxInFlight,elapsedMs:Math.round(elapsed),cpuMs:Math.round((used.user+used.system)/1000),rssBeforeMB:Math.round(rss/1048576),rssAfterMB:Math.round(process.memoryUsage().rss/1048576)};
  report.profiles.push(result);console.log('LOAD '+JSON.stringify(result));
  assert.equal(Object.entries(statuses).filter(([status])=>Number(status)>=500).reduce((sum,[,count])=>sum+count,0),0,'Unexpected 5xx under load');
  return result;
}
test('local API security: keys, scopes, injection, mass assignment and oversized payloads',async()=>{
  const authorized=await key(),foreignKey=await key(foreign,otherProperty),readOnly=await key(km,property,['inventory:read']);
  const headers=await request('/health/live');
  assert.equal(headers.headers.get('cache-control'),'no-store');assert.equal(headers.headers.get('x-content-type-options'),'nosniff');
  assert.equal(headers.headers.get('x-frame-options'),'DENY');assert.equal(headers.headers.get('x-powered-by'),null);
  assert.equal((await request(kmPath)).status,401);
  assert.equal((await request(kmPath,'invalid')).status,401);
  assert.equal((await request(kmPath,foreignKey.key)).status,403);
  const scopePath='/integrations/khelomore/v1/venues/'+otherProperty+'/availability?date='+date;
  assert.equal((await request(scopePath,authorized.key)).status,404);
  const injection=await request('/integrations/khelomore/v1/venues/'+encodeURIComponent("' OR 1=1 --")+'/availability?date='+date,authorized.key);
  assert.equal(injection.status,404);assert.ok(!(await injection.text()).includes('SELECT'));
  const input={km_booking_ref:'SEC-'+randomUUID(),venue_id:property,slots:[{court_id:'badminton-1',date,start_time:'06:00',end_time:'07:00'}],
    customer:{name:'SECURITY-SYNTHETIC-CONTACT',mobile:'+919999999999'},payment:{collected_by:'khelomore',currency:'INR',amount:600},
    organization_id:'20000000-0000-4000-8000-000000000000',integration_id:foreign,scope:{propertyIds:[otherProperty]},status:'cancelled'};
  assert.equal((await request('/integrations/khelomore/v1/bookings',readOnly.key,input)).status,403);
  const created=await request('/integrations/khelomore/v1/bookings',authorized.key,input);assert.equal(created.status,201);
  const response=await created.json() as any;assert.ok(!JSON.stringify(response).includes('SECURITY-SYNTHETIC-CONTACT'));
  const stored=(await pool.query('SELECT organization_id,integration_id,state FROM inventory_operations WHERE public_id=$1',[response.partner_booking_id])).rows[0];
  assert.equal(stored.organization_id,'10000000-0000-4000-8000-000000000000');assert.equal(stored.integration_id,km);assert.equal(stored.state,'confirmed');
  await request('/integrations/khelomore/v1/bookings/'+input.km_booking_ref+'/cancel',authorized.key,{});
  const oversized=await request('/integrations/khelomore/v1/bookings',authorized.key,{payload:'x'.repeat(70000)});
  assert.equal(oversized.status,400);const oversizedBody=await oversized.text();assert.equal(JSON.parse(oversizedBody).error.code,'BAD_REQUEST');assert.ok(!oversizedBody.includes(authorized.key));
  await revokeKey(pool,authorized.id,'local');assert.equal((await request(kmPath,authorized.key)).status,401);
  report.securityChecks.push('Missing/invalid/revoked/wrong-provider keys rejected','Foreign property and SQL-like opaque ID denied','Mass-assignment fields cannot change authenticated ownership','Read-only credential cannot mutate','Customer/key/SQL details absent from tested responses','64-KB body limit enforced','Non-cacheable API responses and content/frame headers enforced');
});
test('100 requests/sec single-key rate enforcement for both partners',async()=>{
  const a=await key(),b=await key(playo);
  await checkAvailability(kmPath,a.key);
  await checkAvailability(playoPath,b.key);
  const first=await load('KheloMore 100 rps / one key',[{key:a.key,path:kmPath}],3);
  const second=await load('Playo 100 rps / one key',[{key:b.key,path:playoPath}],3);
  assert.ok((first.statuses['429']??0)>0);assert.ok((second.statuses['429']??0)>0);
});
test('100 requests/sec accepted-capacity samples with 10 keys',async()=>{
  const kmKeys=await Promise.all(Array.from({length:10},()=>key())),playoKeys=await Promise.all(Array.from({length:10},()=>key(playo)));
  await checkAvailability(kmPath,kmKeys[0]!.key);
  await checkAvailability(playoPath,playoKeys[0]!.key);
  await load('KheloMore 100 rps / 10 keys',kmKeys.map(item=>({key:item.key,path:kmPath})),5);
  await load('Playo 100 rps / 10 keys',playoKeys.map(item=>({key:item.key,path:playoPath})),5);
  await load('Mixed partners 100 rps / 10 keys',[
    ...kmKeys.slice(0,5).map(item=>({key:item.key,path:kmPath})),...playoKeys.slice(0,5).map(item=>({key:item.key,path:playoPath})),
  ],5);
});
test('100 requests/sec wrong-secret pressure cannot authenticate',async()=>{
  const known=await key();
  const wrong=known.key.slice(0,-1)+(known.key.endsWith('A')?'B':'A');
  const result=await load('Known selector / wrong secret 100 rps',[{key:wrong,path:kmPath}],3);
  assert.equal(result.statuses['200']??0,0);
});
test('100 competing booking attempts leave exactly one allocation',async()=>{
  const keys=await Promise.all(Array.from({length:10},()=>key()));
  const refs=Array.from({length:100},()=> 'SEC-RACE-'+randomUUID());
  const responses=await Promise.all(refs.map((ref,index)=>request('/integrations/khelomore/v1/bookings',keys[index%10]!.key,{
    km_booking_ref:ref,venue_id:property,slots:[{court_id:'badminton-2',date,start_time:'06:00',end_time:'07:00'}],
    customer:{name:'Synthetic race',mobile:'+919999999999'},payment:{collected_by:'khelomore',currency:'INR',amount:1},
  })));
  assert.equal(responses.filter(response=>response.status===201).length,1);
  assert.ok(responses.every(response=>[201,409,429].includes(response.status)));
  const row=(await pool.query("SELECT count(*)::int AS count FROM inventory_allocations a JOIN inventory_cells c ON c.id=a.cell_id WHERE a.active AND c.property_id=$1 AND c.resource_id='badminton-2' AND c.business_date=$2 AND c.start_minute=360",[property,date])).rows[0];
  assert.equal(row.count,1);
  const winner=responses.findIndex(response=>response.status===201);
  const cleanup=await key();assert.equal((await request('/integrations/khelomore/v1/bookings/'+refs[winner]+'/cancel',cleanup.key,{})).status,200);
  report.securityChecks.push('100 competing bookings produced one confirmed booking and one active cell allocation');
});

