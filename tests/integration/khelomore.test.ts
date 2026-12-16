import 'reflect-metadata';
import {before,beforeEach,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createPool,readConfig,transaction} from '../../packages/database/src/connection';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {issueKey} from '../../packages/database/src/keys';
import {createApplication} from '../../apps/api/src/bootstrap';
import {ManagedInventoryBackend} from '../../apps/api/src/inventory/managed-inventory';
import {businessToday,dayKey} from '../../apps/api/src/inventory/slot-grid';
import type {IntegrationScope} from '../../packages/contracts/src';

const property='10000000-0000-4000-8000-000000000001',org='10000000-0000-4000-8000-000000000000';
const integration='10000000-0000-4000-8000-000000000010',playoIntegration='10000000-0000-4000-8000-000000000011';
const date=new Date(Date.parse(businessToday())+2*86400000).toISOString().slice(0,10);
let pool:Pool,app:NestExpressApplication,base:string,key:string,backend:ManagedInventoryBackend;
const mutationLatency:number[]=[];
const permissions=['catalog:read','inventory:read','inventory:write','integration:inspect'];
const playo:IntegrationScope={organizationId:org,integrationId:playoIntegration,provider:'playo',environment:'local',propertyIds:[property],permissions:['inventory:read','inventory:write']};
before(async()=>{
  const url=process.env.TEST_DATABASE_URL;
  if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Use dedicated play360_test DB');
  process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';
  const config=readConfig();pool=createPool(config);await migrate(pool);await seed(pool,'local');
  backend=new ManagedInventoryBackend(pool,config);app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
});
beforeEach(async()=>{key=(await issueKey(pool,{integrationId:integration,propertyIds:[property],environment:'local',label:'km-contract',permissions})).key;});
after(async()=>{if(app)await app.close();if(pool)await pool.end();});
const prefix='/integrations/khelomore/v1';
async function call(path:string,body?:unknown,apiKey=key){
  const started=performance.now();
  const response=await fetch(base+prefix+path,{method:body===undefined?'GET':'POST',headers:{'X-Api-Key':apiKey,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(body!==undefined&&response.ok)mutationLatency.push(performance.now()-started);
  return response;
}
function slot(court='badminton-1',start='06:00',end='07:00'){return{court_id:court,date,start_time:start,end_time:end};}
function booking(slots=[slot()],ref=randomUUID()){
  return{km_booking_ref:ref,venue_id:property,slots,customer:{name:'Synthetic Customer',mobile:'+919999999999'},payment:{collected_by:'khelomore',amount:1,currency:'INR'}};
}
async function error(response:Response,status:number,code:string){assert.equal(response.status,status);const body=await response.json() as any;assert.equal(body.error.code,code);return body.error;}
async function available(court='badminton-1'){
  const response=await call('/venues/'+property+'/availability?date='+date+'&court_ids='+court);
  assert.equal(response.status,200);return await response.json() as any;
}
const cancel=(ref:string)=>call('/bookings/'+ref+'/cancel',{reason:'test'});

async function waitForAdvisoryWaiters(expected: number) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const {rows: [result]} = await pool.query<{count: number}>(`SELECT count(*)::int AS count FROM pg_locks
      WHERE locktype='advisory' AND NOT granted AND database=(SELECT oid FROM pg_database WHERE datname=current_database())`);
    if (result!.count >= expected) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail(`Expected ${expected} advisory lock waiters`);
}
test('certification 1–3: scoped stable discovery, full grid and unknown venue',async()=>{
  const first=await(await call('/venues')).json() as any,second=await(await call('/venues')).json() as any;
  assert.deepEqual(first,second);assert.equal(first.venues.length,1);assert.equal(first.venues[0].courts.length,17);
  const grid=await(await call('/venues/'+property+'/availability?date='+date)).json() as any;
  assert.equal(grid.courts.length,17);
  const slots=grid.courts.flatMap((court:any)=>court.slots);
  assert.equal(slots.length,309);
  assert.ok(slots.every((slot:any)=>['available','booked','blocked','closed'].includes(slot.status)));
  assert.ok(slots.filter((slot:any)=>slot.status==='available').every((slot:any)=>typeof slot.price==='number'));
  await error(await call('/venues/unknown/availability?date='+date),404,'VENUE_NOT_FOUND');
  await error(await call('/venues/'+property+'/availability?date='+date+'&court_ids=unknown'),404,'COURT_NOT_FOUND');
  await error(await call('/venues/'+property+'/availability?date=2099-01-01'),422,'INVALID_SLOT');
});
test('certification 4–6,10–12: create, exact reordered replay, mismatch, cancellation and terminal retry',async()=>{
  const input=booking([slot('badminton-1','06:00','07:00'),slot('badminton-1','07:00','08:00')]);
  const created=await call('/bookings',{...input,payment:{collected_by:'khelomore',amount:input.payment.amount},unknown:'ignored',customer:{...input.customer,extra:'ignored'}});
  assert.equal(created.status,201);const original=await created.json() as any;
  assert.equal(original.status,'confirmed');assert.ok(original.partner_booking_id.length<=36);
  assert.equal(original.slots.length,2);assert.ok(original.slots.every((slot:any)=>slot.partner_slot_booking_id));
  const replay=await call('/bookings',{...input,slots:[...input.slots].reverse(),payment:{...input.payment,amount:999}});
  assert.equal(replay.status,200);assert.deepEqual(await replay.json(),original);
  const stored=(await pool.query('SELECT customer,payment,wire_response FROM inventory_operations WHERE public_id=$1',[original.partner_booking_id])).rows[0];
  assert.equal(stored.customer.name,'Synthetic Customer');assert.equal(stored.payment.amountMinor,100);assert.equal(stored.payment.currency,'INR');assert.deepEqual(stored.wire_response,original);
  const view=await available();const occupied=view.courts[0].slots.filter((slot:any)=>slot.start_time<'08:00');
  assert.ok(occupied.every((slot:any)=>slot.status==='booked'&&slot.held_by==='khelomore'&&slot.khelomore_ref===input.km_booking_ref));
  await error(await call('/bookings',{...input,slots:[slot('badminton-1','08:00','09:00')]}),409,'IDEMPOTENCY_CONFLICT');
  assert.equal((await cancel(input.km_booking_ref)).status,200);assert.equal((await cancel(input.km_booking_ref)).status,200);
  assert.ok((await available()).courts[0].slots.filter((slot:any)=>slot.start_time<'08:00').every((slot:any)=>slot.status==='available'));
  await error(await cancel('unknown'),404,'BOOKING_NOT_FOUND');
  await error(await call('/bookings',input),409,'BOOKING_CANCELLED');
});

test('cancellation before creation survives retry and leaves the requested slots free', async () => {
  const input = booking([slot('badminton-1', '12:00', '13:00'), slot('badminton-2', '12:00', '13:00')]);
  await error(await cancel(input.km_booking_ref), 404, 'BOOKING_NOT_FOUND');
  await error(await cancel(input.km_booking_ref), 404, 'BOOKING_NOT_FOUND');
  await error(await call('/bookings', input), 409, 'BOOKING_CANCELLED');
  await error(await call('/bookings', {...input, slots: [slot('badminton-1', '13:00', '14:00')]}), 409, 'BOOKING_CANCELLED');

  const markers = await pool.query('SELECT property_id FROM cancelled_booking_references WHERE integration_id=$1 AND external_reference=$2', [integration, input.km_booking_ref]);
  assert.deepEqual(markers.rows, [{property_id: property}]);
  const operations = await pool.query('SELECT id FROM inventory_operations WHERE integration_id=$1 AND external_reference=$2', [integration, input.km_booking_ref]);
  assert.equal(operations.rowCount, 0);
  for (const range of input.slots) {
    const view = await available(range.court_id);
    assert.equal(view.courts[0].slots.find((entry: any) => entry.start_time === range.start_time).status, 'available');
  }

  // The same external reference in a different integration has its own lifecycle.
  const range = input.slots[0]!;
  await backend.createBooking({scope: playo, externalReference: input.km_booking_ref, slots: [{
    propertyId: property, resourceId: range.court_id, date, startTime: range.start_time, endTime: range.end_time,
  }]});
  await backend.cancelBooking(playo, input.km_booking_ref);
});

test('certification 7: multi-slot conflict rolls back every new allocation',async()=>{
  const taken=booking([slot('badminton-2','06:00','07:00')]);assert.equal((await call('/bookings',taken)).status,201);
  const failed=booking([slot('badminton-2','06:00','07:00'),slot('badminton-2','07:00','08:00')]);
  const conflict=await error(await call('/bookings',failed),409,'SLOT_UNAVAILABLE');
  assert.equal(conflict.details.unavailable_slots[0].status,'booked');
  assert.equal(conflict.details.unavailable_slots[0].court_id,'badminton-2');
  assert.equal((await available('badminton-2')).courts[0].slots.find((slot:any)=>slot.start_time==='07:00').status,'available');
  assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[failed.km_booking_ref])).rowCount,0);
  await cancel(taken.km_booking_ref);
});
test('certification 8: competing refs have one winner; concurrent same-ref yields 201/200',async()=>{
  const a=booking([slot('badminton-3','06:00','07:00')]),b=booking(a.slots);
  const responses=await Promise.all([call('/bookings',a),call('/bookings',b)]);
  assert.deepEqual(responses.map(response=>response.status).sort(),[201,409]);
  await cancel(responses[0]!.status===201?a.km_booking_ref:b.km_booking_ref);
  const same=booking([slot('badminton-3','07:00','08:00')]);
  const duplicates=await Promise.all([call('/bookings',same),call('/bookings',same)]);
  assert.deepEqual(duplicates.map(response=>response.status).sort(),[200,201]);
  assert.deepEqual(await duplicates[0]!.json(),await duplicates[1]!.json());await cancel(same.km_booking_ref);
});
test('certification 9: slot alignment, midnight, malformed fields, money and unknown fields',async()=>{
  await error(await call('/bookings',booking([slot('badminton-4','08:15','09:15')])),422,'INVALID_SLOT');
  await error(await call('/bookings',booking([slot('snooker-8','23:00','01:00')])),422,'INVALID_SLOT');
  await error(await call('/bookings',{...booking(),customer:{name:'Missing mobile'}}),400,'BAD_REQUEST');
  await error(await call('/bookings',{...booking(),payment:{collected_by:'khelomore',currency:'INR',amount:1.001}}),400,'BAD_REQUEST');
  const midnight=booking([slot('snooker-8','23:00','00:00')]);
  assert.equal((await call('/bookings',midnight)).status,201);await cancel(midnight.km_booking_ref);
  const malformed=await fetch(base+prefix+'/bookings',{method:'POST',headers:{'X-Api-Key':key,'Content-Type':'application/json'},body:'{'});
  await error(malformed,400,'BAD_REQUEST');
  const oversized=booking([slot('badminton-4','16:00','17:00')]);
  await error(await call('/bookings',{...oversized,padding:'x'.repeat(70000)}),400,'BAD_REQUEST');
  assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[oversized.km_booking_ref])).rowCount,0);
  const supported=booking([slot('snooker-8','23:00','00:00')]);
  const accepted=await call('/bookings',{...supported,padding:'x'.repeat(60000)});assert.equal(accepted.status,201);await cancel(supported.km_booking_ref);
});
test('certification 13–18 and 15a: partial block, stable IDs, release precedence and ownership',async()=>{
  const ref=randomUUID();
  await backend.createBooking({scope:playo,externalReference:ref,slots:[{propertyId:property,resourceId:'table_tennis-1',date,startTime:'08:00',endTime:'09:00'}]});
  const free=slot('table_tennis-1','09:00','10:00'),taken=slot('table_tennis-1','08:00','09:00');
  const input={venue_id:property,slots:[free,taken],reason:'test'};
  const created=await call('/blocks',input);assert.equal(created.status,200);const results=await created.json() as any;
  assert.deepEqual(results.slots.map((result:any)=>result.result),['blocked','unavailable']);
  assert.equal(results.slots[1].held_by,'partner');const id=results.slots[0].block_id;assert.ok(id.length<=20);
  const replay=await(await call('/blocks',{venue_id:property,slots:[free]})).json() as any;assert.equal(replay.slots[0].block_id,id);
  const view=await available('table_tennis-1');assert.equal(view.courts[0].slots.find((slot:any)=>slot.start_time==='09:00').khelomore_ref,id);
  await error(await call('/blocks',{venue_id:property,slots:[taken]}),409,'SLOT_UNAVAILABLE');
  const released=await(await call('/blocks/release',{venue_id:property,slots:[{...free,start_time:'15:15',end_time:'15:16',block_id:id}]})).json();
  assert.deepEqual(released,{status:'released',released:1,not_found:0});
  assert.deepEqual(await(await call('/blocks/release',{venue_id:property,slots:[{...free,block_id:id}]})).json(),{status:'released',released:0,not_found:1});
  assert.deepEqual(await(await call('/blocks/release',{venue_id:property,slots:[taken]})).json(),{status:'released',released:0,not_found:1});
  const replacement=await(await call('/blocks',{venue_id:property,slots:[free]})).json() as any;
  assert.notEqual(replacement.slots[0].block_id,id);
  assert.equal((await(await call('/blocks/release',{venue_id:property,slots:[{...free,block_id:id}]})).json() as any).released,0);
  await call('/blocks/release',{venue_id:property,slots:[free]});await backend.cancelBooking(playo,ref);
  const two=[slot('table_tennis-2','08:00','09:00'),slot('table_tennis-2','09:00','10:00')];
  assert.equal((await call('/blocks',{venue_id:property,slots:two})).status,200);
  assert.deepEqual(await(await call('/blocks/release',{venue_id:property,slots:two})).json(),{status:'released',released:2,not_found:0});
  assert.deepEqual(await(await call('/blocks/release',{venue_id:property,slots:two})).json(),{status:'released',released:0,not_found:2});
});
test('certification 19: missing/wrong provider keys and scopes are rejected',async()=>{
  await error(await call('/venues',undefined,'invalid'),401,'UNAUTHORIZED');
  const foreign=await issueKey(pool,{integrationId:playoIntegration,propertyIds:[property],environment:'local',label:'wrong-provider',permissions});
  await error(await call('/venues',undefined,foreign.key),403,'FORBIDDEN');
  const readonly=await issueKey(pool,{integrationId:integration,propertyIds:[property],environment:'local',label:'readonly',permissions:['catalog:read','inventory:read']});
  await error(await call('/bookings',booking(),readonly.key),403,'FORBIDDEN');
  await error(await call('/venues/20000000-0000-4000-8000-000000000001/availability?date='+date),404,'VENUE_NOT_FOUND');
});
test('certification 20: actual burst gets 429 with Retry-After',async()=>{
  const responses=await Promise.all(Array.from({length:60},()=>call('/venues')));
  const limited=responses.filter(response=>response.status===429);assert.ok(limited.length>0);
  assert.ok(limited.every(response=>Number(response.headers.get('Retry-After'))>=1));
  await error(limited[0]!,429,'RATE_LIMITED');
});
test('certification 21: 100 full-venue reads at 10 requests/sec meet local p95/p99',async()=>{
  const durations:number[]=[];
  const started=performance.now();
  for(let batch=0;batch<10;batch++){
    const delay=started+batch*1000-performance.now();if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
    const requests=Array.from({length:10},async()=>{const at=performance.now();const response=await call('/venues/'+property+'/availability?date='+date);assert.equal(response.status,200);await response.json();durations.push(performance.now()-at);});
    await Promise.all(requests);
  }
  durations.sort((a,b)=>a-b);const p95=durations[94]!,p99=durations[98]!;
  console.log('KheloMore local availability: calls=100, target=10 rps, p95='+p95.toFixed(1)+'ms, p99='+p99.toFixed(1)+'ms');
  assert.ok(p95<=1500);assert.ok(p99<=3000);
});
test('lost response replay returns original receipt and a blocked SQL mutation rolls back',async()=>{
  const input=booking([slot('badminton-4','10:00','11:00')]);
  // Consume/discard the first successful response, then retry as a client would after a lost response.
  const first=await call('/bookings',input);assert.equal(first.status,201);await first.arrayBuffer();
  const replay=await call('/bookings',input);assert.equal(replay.status,200);assert.equal((await replay.json() as any).status,'confirmed');await cancel(input.km_booking_ref);
  const target={propertyId:property,resourceId:'badminton-4',date,startTime:'11:00',endTime:'12:00'};
  const holder=await pool.connect();await holder.query('BEGIN');
  await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cell-day:'+org+':'+dayKey(target)]);
  const pending=booking([slot('badminton-4','11:00','12:00')]);const at=performance.now();
  try{await error(await call('/bookings',pending),503,'INTERNAL_ERROR');assert.ok(performance.now()-at<8000);}
  finally{await holder.query('ROLLBACK');holder.release();}
  assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[pending.km_booking_ref])).rowCount,0);
  assert.equal((await call('/bookings',pending)).status,201);await cancel(pending.km_booking_ref);
});
test('transaction budget expiry rolls back instead of committing late',async()=>{
  const id=randomUUID();
  await assert.rejects(transaction(pool,async client=>{
    await client.query('INSERT INTO organizations(id,name) VALUES($1,$2)',[id,'deadline test']);
    await client.query('SELECT pg_sleep(0.2)');
  },50));
  assert.equal((await pool.query('SELECT id FROM organizations WHERE id=$1',[id])).rowCount,0);
});

test('opaque venue/court IDs resolve mapped resources without creating separate inventory',async()=>{
  await pool.query('INSERT INTO partner_venue_mappings(organization_id,integration_id,external_venue_id,property_id) VALUES($1,$2,$3,$4)',[org,integration,'VENUE-OPAQUE',property]);
  await pool.query('INSERT INTO partner_resource_mappings(organization_id,integration_id,property_id,external_venue_id,external_resource_id,resource_id) VALUES($1,$2,$3,$4,$5,$6)',[org,integration,property,'VENUE-OPAQUE','COURT-A','badminton-4']);
  const input={...booking([{...slot('COURT-A','14:00','15:00')}]),venue_id:'VENUE-OPAQUE'};
  const response=await call('/bookings',input);assert.equal(response.status,201);
  assert.equal((await response.json() as any).slots[0].court_id,'COURT-A');
  const view=await call('/venues/VENUE-OPAQUE/availability?date='+date);assert.equal(view.status,200);
  assert.equal((await view.json() as any).courts.length,1);
  await error(await call('/bookings',booking([slot('badminton-4','14:00','15:00')])),409,'SLOT_UNAVAILABLE');
  await cancel(input.km_booking_ref);
});

test('per-key rate quota does not spill into another credential',async()=>{
  const second=(await issueKey(pool,{integrationId:integration,propertyIds:[property],environment:'local',label:'second-quota',permissions})).key;
  const limited=await Promise.all(Array.from({length:60},()=>call('/venues')));
  assert.ok(limited.some(response=>response.status===429));
  assert.equal((await call('/venues',undefined,second)).status,200);
});

test('client disconnect does not release a committed booking; retry/cancel recover it',async()=>{
  const target={propertyId:property,resourceId:'badminton-4',date,startTime:'15:00',endTime:'16:00'};
  const input=booking([slot('badminton-4','15:00','16:00')]);
  const holder=await pool.connect();await holder.query('BEGIN');
  await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cell-day:'+org+':'+dayKey(target)]);
  const abort=new AbortController();
  const pending=fetch(base+prefix+'/bookings',{method:'POST',headers:{'X-Api-Key':key,'Content-Type':'application/json'},body:JSON.stringify(input),signal:abort.signal});
  void pending.catch(()=>{});
  try{
    await waitForAdvisoryWaiters(1);abort.abort();await assert.rejects(pending);
  }finally{await holder.query('ROLLBACK');holder.release();}
  // Cancellation/creation share the reference mutex; retry waits for the in-flight commit.
  const recovered=await call('/bookings',input);assert.equal(recovered.status,200);
  assert.equal((await recovered.json() as any).status,'confirmed');await cancel(input.km_booking_ref);
});

test('cancellation waits for an in-flight creation and releases the committed booking', async () => {
  const range = {propertyId: property, resourceId: 'badminton-4', date, startTime: '17:00', endTime: '18:00'};
  const input = booking([slot(range.resourceId, range.startTime, range.endTime)]);
  const holder = await pool.connect();
  let creation: Promise<Response>;
  let cancellation: Promise<Response>;
  try {
    await holder.query('BEGIN');
    await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['cell-day:' + org + ':' + dayKey(range)]);
    creation = call('/bookings', input);
    void creation.catch(() => {});
    await waitForAdvisoryWaiters(1);
    cancellation = cancel(input.km_booking_ref);
    void cancellation.catch(() => {});
    await waitForAdvisoryWaiters(2);
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
  const [created, cancelled] = await Promise.all([creation, cancellation]);
  assert.equal(created.status, 201);
  assert.equal(cancelled.status, 200);
  assert.equal((await cancelled.json() as any).partner_booking_id, (await created.json() as any).partner_booking_id);
  await error(await call('/bookings', input), 409, 'BOOKING_CANCELLED');
  const view = await available(range.resourceId);
  assert.equal(view.courts[0].slots.find((entry: any) => entry.start_time === range.startTime).status, 'available');
});

test('certification 18: partner-owned blocks and closed resources stay unavailable after release',async()=>{
  const range={propertyId:property,resourceId:'snooker-7',date,startTime:'10:00',endTime:'11:00'};
  const partner=(await backend.block(playo,[range]))[0]!;
  const input={venue_id:property,slots:[{...slot('snooker-7','10:00','11:00'),block_id:partner.blockId}]};
  assert.deepEqual(await(await call('/blocks/release',input)).json(),{status:'released',released:0,not_found:1});
  assert.equal((await available('snooker-7')).courts[0].slots.find((item:any)=>item.start_time==='10:00').held_by,'partner');
  await backend.release(playo,[{...range,blockId:partner.blockId}]);
  await pool.query('INSERT INTO inventory_day_closures(organization_id,property_id,resource_id,business_date,reason) VALUES($1,$2,$3,$4,$5)',[org,property,'snooker-7',date,'test closure']);
  const blocked=await error(await call('/blocks',{venue_id:property,slots:[slot('snooker-7','10:00','11:00')]}),409,'SLOT_UNAVAILABLE');
  assert.equal(blocked.details.unavailable_slots[0].status,'closed');
});

test('ID-only cancellation cannot bypass a credential property subset',async()=>{
  const extra=randomUUID();
  await pool.query('INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,$3,$4,$5)',[extra,org,'Narrow credential test','Asia/Kolkata','INR']);
  await pool.query('INSERT INTO integration_properties(organization_id,integration_id,property_id) VALUES($1,$2,$3)',[org,integration,extra]);
  const narrow=(await issueKey(pool,{integrationId:integration,propertyIds:[extra],environment:'local',label:'narrow-cancel',permissions})).key;
  const input=booking([slot('badminton-4','16:00','17:00')]);assert.equal((await call('/bookings',input)).status,201);
  await error(await call('/bookings/'+input.km_booking_ref+'/cancel',{},narrow),403,'FORBIDDEN');
  assert.equal((await available('badminton-4')).courts[0].slots.find((item:any)=>item.start_time==='16:00').status,'booked');
  await cancel(input.km_booking_ref);
  const fresh = booking([slot('badminton-4', '16:00', '17:00')]);
  await error(await call('/bookings/' + fresh.km_booking_ref + '/cancel', {}, narrow), 404, 'BOOKING_NOT_FOUND');
  const markers = await pool.query('SELECT property_id FROM cancelled_booking_references WHERE integration_id=$1 AND external_reference=$2', [integration, fresh.km_booking_ref]);
  assert.deepEqual(markers.rows, [{property_id: extra}]);
  assert.equal((await call('/bookings', fresh)).status, 201);
  await cancel(fresh.km_booking_ref);
});

test('local successful mutation p95 satisfies the 3-second requirement',()=>{
  mutationLatency.sort((a,b)=>a-b);const p95=mutationLatency[Math.ceil(mutationLatency.length*.95)-1]!;
  console.log('KheloMore local mutation sample: calls='+mutationLatency.length+', p95='+p95.toFixed(1)+'ms');
  assert.ok(mutationLatency.length>=20);assert.ok(p95<=3000);
});

