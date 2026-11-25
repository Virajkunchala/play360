import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fork} from 'node:child_process';
import {createServer} from 'node:net';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import type {IntegrationScope} from '../../packages/contracts/src';
import {readConfig,createPool,type RuntimeConfig} from '../../packages/database/src/connection';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {issueKey} from '../../packages/database/src/keys';
import {issueOperationsKey,revokeOperationsKey} from '../../packages/database/src/operations-keys';
import {ManagedInventoryBackend} from '../../apps/api/src/inventory/managed-inventory';
import {createApplication} from '../../apps/api/src/bootstrap';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
import {WorkerService} from '../../apps/worker/src/worker.service';
import {workerConfig} from '../../apps/worker/src/config';

const org='10000000-0000-4000-8000-000000000000',property='10000000-0000-4000-8000-000000000001',integration='10000000-0000-4000-8000-000000000011';
const otherOrg='20000000-0000-4000-8000-000000000000',otherProperty='20000000-0000-4000-8000-000000000001';
const date=new Date(Date.parse(businessToday())+9*86400000).toISOString().slice(0,10);
const scope:IntegrationScope={organizationId:org,integrationId:integration,provider:'playo',environment:'local',propertyIds:[property],permissions:['inventory:read','inventory:write']};
let pool:Pool,runtime:RuntimeConfig,worker:WorkerService,backend:ManagedInventoryBackend,app:NestExpressApplication,base:string,readKey:string,manageKey:string,foreignKey:string;
const settings=workerConfig({WORKER_BATCH_SIZE:'100'});
before(async()=>{
  const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated test DB required');
  process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';
  runtime=readConfig();pool=createPool(runtime);await migrate(pool);await seed(pool,'local');
  backend=new ManagedInventoryBackend(pool,runtime);worker=new WorkerService(pool,runtime,settings);await worker.register();
  for(let n=0;n<20;n++){const result=await worker.processEvents();if(!result.processed&&!result.failed)break;}
  app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
  readKey=(await issueOperationsKey(pool,{organizationId:org,environment:'local',propertyIds:[property],label:'read'})).key;
  manageKey=(await issueOperationsKey(pool,{organizationId:org,environment:'local',propertyIds:[property],label:'manage',permissions:['operations:read','operations:manage']})).key;
  foreignKey=(await issueOperationsKey(pool,{organizationId:otherOrg,environment:'local',propertyIds:[otherProperty],label:'foreign',permissions:['operations:read','operations:manage']})).key;
});
after(async()=>{if(worker)await worker.stop();if(app)await app.close();if(pool)await pool.end();});
async function request(path:string,apiKey=readKey,body?:unknown){
  return fetch(base+'/operations'+path,{method:body===undefined?'GET':'POST',headers:{'X-Operations-Key':apiKey,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
}
function command(start='06:00',end='07:00',resource='badminton-1'){
  return{scope,externalReference:'OPS-'+randomUUID(),slots:[{propertyId:property,resourceId:resource,date,startTime:start,endTime:end}]};
}
async function forceDue(id:string){await pool.query("UPDATE inventory_operations SET expires_at=now()-interval '120 seconds' WHERE public_id=$1",[id]);}
test('concurrent workers deliver once; stale confirmed event projects current cancelled state',async()=>{
  const input=command();const booking=await backend.createBooking(input);await backend.cancelBooking(scope,input.externalReference);
  const second=new WorkerService(pool,runtime,settings);await second.register();
  try{
    await Promise.all([worker.processEvents(),second.processEvents()]);
    const rows=(await pool.query('SELECT event_type,current_state FROM operational_activity WHERE operation_id=$1 ORDER BY event_id',[booking.bookingId])).rows;
    assert.equal(rows.length,2);assert.ok(rows.every(row=>row.current_state==='cancelled'));
    const event=(await pool.query('SELECT id FROM inventory_events WHERE operation_id=$1 ORDER BY id LIMIT 1',[booking.bookingId])).rows[0];
    await pool.query('UPDATE inventory_events SET delivered_at=NULL WHERE id=$1',[event.id]);await second.processEvents();
    assert.equal((await pool.query('SELECT event_id FROM operational_activity WHERE operation_id=$1',[booking.bookingId])).rowCount,2);
  }finally{await second.stop();}
});
test('expired holds clean up when integration is disabled; confirmed bookings never expire',async()=>{
  const hold=await backend.reserve({...command('07:00','08:00'),holdSeconds:300});
  const confirmed=await backend.reserve({...command('08:00','09:00'),holdSeconds:300});await backend.confirm(scope,[confirmed.orderId]);
  await forceDue(hold.orderId);await forceDue(confirmed.orderId);
  await pool.query('UPDATE partner_integrations SET enabled=false WHERE id=$1',[integration]);
  try{const result=await worker.tick();assert.ok(result.expired>=1);}
  finally{await pool.query('UPDATE partner_integrations SET enabled=true WHERE id=$1',[integration]);}
  const states=(await pool.query('SELECT public_id,state FROM inventory_operations WHERE public_id=ANY($1::text[])',[[hold.orderId,confirmed.orderId]])).rows;
  assert.equal(states.find(row=>row.public_id===hold.orderId).state,'expired');assert.equal(states.find(row=>row.public_id===confirmed.orderId).state,'confirmed');
  assert.equal((await pool.query('SELECT id FROM inventory_allocations WHERE operation_id=$1 AND active',[confirmed.orderId])).rowCount,1);
  await backend.cancelOrder(scope,[confirmed.orderId]);
});
test('worker environment isolation preserves sandbox holds/events until sandbox worker runs',async()=>{
  const id=randomUUID();await pool.query("INSERT INTO partner_integrations(id,organization_id,provider,environment,enabled,flow) VALUES($1,$2,'playo','sandbox',true,'order')",[id,org]);
  await pool.query('INSERT INTO integration_properties(organization_id,integration_id,property_id) VALUES($1,$2,$3)',[org,id,property]);
  const sandboxRuntime={...runtime,environment:'sandbox' as const},sandboxScope={...scope,integrationId:id,environment:'sandbox' as const};
  const sandbox=new ManagedInventoryBackend(pool,sandboxRuntime);const hold=await sandbox.reserve({...command('09:00','10:00'),scope:sandboxScope,holdSeconds:300});await forceDue(hold.orderId);
  await worker.tick();assert.equal((await pool.query('SELECT state FROM inventory_operations WHERE public_id=$1',[hold.orderId])).rows[0].state,'held');
  const isolated=new WorkerService(pool,sandboxRuntime,settings);await isolated.register();
  try{await isolated.tick();assert.equal((await pool.query('SELECT state FROM inventory_operations WHERE public_id=$1',[hold.orderId])).rows[0].state,'expired');}
  finally{await isolated.stop();}
});
test('poison event reaches dead letter; protected retry after repair restores delivery',async()=>{
  const booking=await backend.createBooking(command('10:00','11:00'));await worker.processEvents();
  const event=(await pool.query("INSERT INTO inventory_events(organization_id,operation_id,event_type) VALUES($1,$2,'unknown-poison-event') RETURNING id::text",[org,booking.bookingId])).rows[0];
  for(let attempt=0;attempt<5;attempt++){
    await pool.query('UPDATE inventory_events SET next_attempt_at=now() WHERE id=$1',[event.id]);await worker.processEvents();
  }
  const failed=(await pool.query('SELECT attempts,failed_at,last_error_code,delivered_at FROM inventory_events WHERE id=$1',[event.id])).rows[0];
  assert.equal(failed.attempts,5);assert.ok(failed.failed_at);assert.equal(failed.last_error_code,'UNSUPPORTED_EVENT');assert.equal(failed.delivered_at,null);
  const pending=await(await request('/events')).json() as any;
  assert.ok(pending.events.some((row:any)=>row.eventId===event.id&&row.failedAt));
  const foreignPending=await(await request('/events',foreignKey)).json() as any;
  assert.ok(!foreignPending.events.some((row:any)=>row.eventId===event.id));
  await worker.scan();
  const alerts=await(await request('/alerts?state=open')).json() as any;assert.ok(alerts.alerts.some((row:any)=>row.kind==='OUTBOX_FAILED'));
  assert.equal((await request('/events/'+event.id+'/retry',readKey,{})).status,403);
  assert.equal((await request('/events/'+event.id+'/retry',foreignKey,{})).status,404);
  await pool.query("UPDATE inventory_events SET event_type='booking.confirmed' WHERE id=$1",[event.id]);
  assert.equal((await request('/events/'+event.id+'/retry',manageKey,{})).status,200);
  await worker.processEvents();await worker.scan();
  assert.ok((await pool.query('SELECT delivered_at FROM inventory_events WHERE id=$1',[event.id])).rows[0].delivered_at);
  assert.equal((await request('/events/'+event.id+'/retry',manageKey,{})).status,409);
  assert.equal((await pool.query("SELECT id FROM operations_actions WHERE event_id=$1 AND action='event.retry_requested'",[event.id])).rowCount,1);
});
test('projection savepoint rolls back partial writes; restart retries without duplicates',async()=>{
  const booking=await backend.createBooking(command('11:00','12:00'));const row=(await pool.query('SELECT slots FROM inventory_operations WHERE id=$1',[booking.bookingId])).rows[0];
  await pool.query('UPDATE inventory_operations SET slots=$2 WHERE id=$1',[booking.bookingId,JSON.stringify([...row.slots,{propertyId:randomUUID()}])]);
  const attempt=await worker.processEvents();assert.ok(attempt.failed>=1);
  assert.equal((await pool.query('SELECT event_id FROM operational_activity WHERE operation_id=$1',[booking.bookingId])).rowCount,0);
  await pool.query('UPDATE inventory_operations SET slots=$2 WHERE id=$1',[booking.bookingId,JSON.stringify(row.slots)]);
  await pool.query('UPDATE inventory_events SET next_attempt_at=now() WHERE operation_id=$1',[booking.bookingId]);
  const restarted=new WorkerService(pool,runtime,settings);await restarted.register();
  try{await restarted.processEvents();assert.equal((await pool.query('SELECT event_id FROM operational_activity WHERE operation_id=$1',[booking.bookingId])).rowCount,1);}
  finally{await restarted.stop();}
});
test('reconciliation detects partial ownership and terminal allocations; alerts ack, resolve and recur',async()=>{
  const input=command('08:00','09:00','table_tennis-1');const booking=await backend.createBooking({...input,customer:{name:'PRIVATE-CUSTOMER',mobile:'PRIVATE-PHONE'},payment:{amountMinor:123,currency:'INR',collectedBy:'playo'}});
  const allocation=(await pool.query('SELECT id FROM inventory_allocations WHERE operation_id=$1 ORDER BY id LIMIT 1',[booking.bookingId])).rows[0];
  await pool.query('UPDATE inventory_allocations SET active=false WHERE id=$1',[allocation.id]);await worker.scan();
  const response=await request('/reconciliation');assert.equal(response.status,200);
  const details=await response.json() as any;const mismatch=details.issues.find((row:any)=>row.operationId===booking.bookingId);
  assert.equal(mismatch.expectedCells,2);assert.equal(mismatch.activeCells,1);
  assert.ok(!JSON.stringify(details).includes('PRIVATE-CUSTOMER'));assert.ok(!JSON.stringify(details).includes('PRIVATE-PHONE'));
  const open=(await(await request('/alerts?state=open')).json() as any).alerts.find((row:any)=>row.operationId===booking.bookingId);
  assert.ok(open);assert.equal((await request('/alerts/'+open.id+'/acknowledge',readKey,{})).status,403);
  assert.equal((await request('/alerts/'+open.id+'/acknowledge',foreignKey,{})).status,404);
  assert.equal((await request('/alerts/'+open.id+'/acknowledge',manageKey,{})).status,200);
  await worker.scan();assert.equal((await pool.query('SELECT state FROM operational_issues WHERE id=$1',[open.id])).rows[0].state,'acknowledged');
  await pool.query('UPDATE inventory_allocations SET active=true WHERE id=$1',[allocation.id]);await worker.scan();
  assert.equal((await pool.query('SELECT state FROM operational_issues WHERE id=$1',[open.id])).rows[0].state,'resolved');
  await pool.query("UPDATE inventory_operations SET state='cancelled' WHERE id=$1",[booking.bookingId]);await worker.scan();
  assert.equal((await pool.query('SELECT state FROM operational_issues WHERE id=$1',[open.id])).rows[0].state,'open');
  await pool.query("UPDATE inventory_allocations SET active=false,released_at=now() WHERE operation_id=$1",[booking.bookingId]);await worker.scan();
});
test('configured outbox lag raises one alert and resolves when backlog clears',async()=>{
  const booking=await backend.createBooking(command('12:00','13:00'));const event=(await pool.query('SELECT id FROM inventory_events WHERE operation_id=$1 ORDER BY id LIMIT 1',[booking.bookingId])).rows[0];
  await pool.query('INSERT INTO property_operations_settings(organization_id,property_id,outbox_lag_seconds,expiry_lag_seconds,pending_event_limit) VALUES($1,$2,1,30,1)',[org,property]);
  await pool.query("UPDATE inventory_events SET created_at=now()-interval '5 seconds' WHERE id=$1",[event.id]);await worker.scan();await worker.scan();
  const lag=(await pool.query("SELECT id,state FROM operational_issues WHERE organization_id=$1 AND property_id=$2 AND kind='OUTBOX_LAG'",[org,property])).rows;
  assert.equal(lag.length,1);assert.equal(lag[0].state,'open');
  await worker.processEvents();await worker.scan();assert.equal((await pool.query('SELECT state FROM operational_issues WHERE id=$1',[lag[0].id])).rows[0].state,'resolved');
});
test('operations credentials are separate, scoped, revocable and environment-bound',async()=>{
  const partner=await issueKey(pool,{integrationId:integration,propertyIds:[property],environment:'local',label:'not-ops'});
  assert.equal((await fetch(base+'/operations/status')).status,401);
  assert.equal((await request('/status',partner.key)).status,401);
  assert.equal((await request('/status?property_id='+otherProperty)).status,403);
  assert.equal((await request('/status?limit=1000')).status,400);
  const count=(await pool.query('SELECT count(*)::int AS count FROM operations_credentials')).rows[0].count;
  await assert.rejects(issueOperationsKey(pool,{organizationId:org,environment:'local',propertyIds:[otherProperty],label:'foreign'}));
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM operations_credentials')).rows[0].count,count);
  const sandbox=await issueOperationsKey(pool,{organizationId:org,environment:'sandbox',propertyIds:[property],label:'wrong-env'});
  assert.equal((await request('/status',sandbox.key)).status,401);
  const revoked=await issueOperationsKey(pool,{organizationId:org,environment:'local',propertyIds:[property],label:'revoke'});
  await revokeOperationsKey(pool,revoked.id,'local');assert.equal((await request('/status',revoked.key)).status,401);
  const expired=await issueOperationsKey(pool,{organizationId:org,environment:'local',propertyIds:[property],label:'expire'});
  await pool.query("UPDATE operations_credentials SET expires_at=now()-interval '1 second' WHERE id=$1",[expired.id]);
  assert.equal((await request('/status',expired.key)).status,401);
});
test('worker heartbeat and in-memory readiness become stale instead of falsely healthy',async()=>{
  await worker.tick();assert.equal(worker.ready(),true);
  const status=await(await request('/status')).json() as any;assert.equal(status.worker.healthy,true);
  await pool.query("UPDATE worker_instances SET heartbeat_at=now()-interval '1 minute' WHERE environment='local'");
  assert.equal((await(await request('/status')).json() as any).worker.healthy,false);
  let clock=Date.now();const fake=new WorkerService(pool,runtime,settings,()=>clock);await fake.register();
  try{assert.equal(fake.ready(),false);await fake.tick();assert.equal(fake.ready(),true);clock+=31000;assert.equal(fake.ready(),false);}
  finally{await fake.stop();}
});
test('activity pagination and scope exclude financial/customer data',async()=>{
  await worker.processEvents();const first=await request('/activity?limit=2');assert.equal(first.status,200);
  const page=await first.json() as any;assert.ok(page.activity.length<=2);
  assert.ok(!JSON.stringify(page).includes('PRIVATE-CUSTOMER'));assert.ok(!JSON.stringify(page).includes('payment'));
  const next=await(await request('/activity?limit=2&after_id='+page.nextAfterId+'&after_property_id='+page.nextAfterPropertyId)).json() as any;
  assert.ok(next.activity.every((item:any)=>!page.activity.some((previous:any)=>previous.eventId===item.eventId&&previous.propertyId===item.propertyId)));
  const foreign=await(await request('/activity',foreignKey)).json() as any;
  assert.ok(foreign.activity.every((item:any)=>item.propertyId===otherProperty));
});
test('one-shot worker process exits; foreground health and graceful IPC shutdown work',async()=>{
  const probe=createServer();await new Promise<void>(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=(probe.address() as {port:number}).port;await new Promise<void>(resolve=>probe.close(()=>resolve()));
  const child=fork('dist/apps/worker/src/main.js',[],{silent:true,windowsHide:true,env:{...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,APP_ENV:'local',NODE_ENV:'test',WORKER_HEALTH_PORT:String(port),WORKER_POLL_MS:'100',WORKER_SCAN_MS:'1000'}});
  let diagnostic='';child.stdout?.on('data',chunk=>{diagnostic+=chunk.toString();});child.stderr?.on('data',chunk=>{diagnostic+=chunk.toString();});
  const exited=new Promise<number|null>(resolve=>child.once('exit',resolve));
  try{
    let ready=false;for(let attempt=0;attempt<150;attempt++){
      try{const response=await fetch('http://127.0.0.1:'+port+'/health/ready');if(response.status===200){ready=true;break;}}catch{}
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.equal(ready,true,diagnostic);child.send('shutdown');
    const code=await Promise.race([exited,new Promise<null>(resolve=>setTimeout(()=>resolve(null),5000))]);assert.equal(code,0);
  }finally{if(child.exitCode===null)child.kill();}
  const once=fork('dist/apps/worker/src/main.js',['--once'],{silent:true,windowsHide:true,env:{...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,APP_ENV:'local',WORKER_HEALTH_PORT:'0'}});
  once.stdout?.resume();once.stderr?.resume();assert.equal(await new Promise(resolve=>once.once('exit',resolve)),0);
});

