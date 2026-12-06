import 'reflect-metadata';
import {before,beforeEach,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {readConfig,createPool} from '../../packages/database/src/connection';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {issueKey} from '../../packages/database/src/keys';
import {createApplication} from '../../apps/api/src/bootstrap';
import {businessToday,dayKey} from '../../apps/api/src/inventory/slot-grid';

const property='10000000-0000-4000-8000-000000000001',secondProperty='20000000-0000-4000-8000-000000000001';
const org='10000000-0000-4000-8000-000000000000',integration='10000000-0000-4000-8000-000000000011',secondIntegration='20000000-0000-4000-8000-000000000011';
const kmIntegration='10000000-0000-4000-8000-000000000010';
const date=new Date(Date.parse(businessToday())+4*86400000).toISOString().slice(0,10);
const permissions=['inventory:read','inventory:write','catalog:read','integration:inspect'];
const playoPath='/integrations/playo/v1';
let pool:Pool,app:NestExpressApplication,base:string,key:string,directKey:string,kmKey:string;
let numeric=100000;
const mutationLatency:number[]=[];
before(async()=>{
  const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Use dedicated test DB');
  process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';
  pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');
  app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();
});
beforeEach(async()=>{
  key=(await issueKey(pool,{integrationId:integration,propertyIds:[property],environment:'local',label:'playo-order',permissions})).key;
  directKey=(await issueKey(pool,{integrationId:secondIntegration,propertyIds:[secondProperty],environment:'local',label:'playo-direct',permissions})).key;
  kmKey=(await issueKey(pool,{integrationId:kmIntegration,propertyIds:[property],environment:'local',label:'cross-provider',permissions})).key;
});
after(async()=>{if(app)await app.close();if(pool)await pool.end();});
async function call(path:string,body?:unknown,apiKey=key){
  const at=performance.now();
  const response=await fetch(base+playoPath+path,{method:body===undefined?'GET':'POST',headers:{'X-API-Key':apiKey,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(body!==undefined&&response.ok)mutationLatency.push(performance.now()-at);
  return response;
}
async function success(response:Response){assert.equal(response.status,200);const body=await response.json() as any;assert.equal(body.requestStatus,'1');assert.equal(typeof body.message,'string');return body;}
async function failure(response:Response,status:number,message?:string){
  assert.equal(response.status,status);const body=await response.json() as any;assert.equal(body.requestStatus,'0');if(message)assert.equal(body.message,message);assert.ok(!('error' in body));return body;
}
function entry(court='badminton-1',start='06:00:00',end:string|undefined='07:00:00',id='PE-'+randomUUID()){
  return{courtId:court,date,startTime:start,...(end?{endTime:end}:{}),price:600,paidAtPlayo:500,playoOrderId:id};
}
function order(orders:Array<ReturnType<typeof entry>&{numTickets?:number}>=[entry()]){return{venueId:property,userName:'Synthetic Playo Customer',userMobile:'9999999999',userEmail:'playo@playo.co',orders};}
function direct(start='07:00:00',end='07:30:00'){
  return{venueId:secondProperty,userName:'Synthetic Customer',bookings:[{...entry('badminton-1',start,end),playoOrderId:++numeric,clubDiscount:0}]};
}
async function availability(sport='badminton',venue=property,apiKey=key){
  return success(await call('/availability?venue_id='+venue+'&sport_id='+sport+'&date='+date,undefined,apiKey));
}
const cancelOrder=(orderIds:string[],apiKey=key)=>call('/order/cancel',{orderIds},apiKey);
test('Playo availability requires the v1 URL and a valid API key',async()=>{
  const query='/availability?venue_id='+property+'&sport_id=badminton&date='+date;
  await failure(await fetch(base+playoPath+query),401,'UNAUTHORIZED');
  await success(await call(query));
  const unversioned=await fetch(base+'/integrations/playo'+query,{headers:{'X-API-Key':key}});
  assert.equal(unversioned.status,404);
});
test('availability uses mapped sport/courts, full native grid and boolean availability',async()=>{
  const grid=await availability();assert.equal(grid.courts.length,4);assert.equal(grid.courts[0].slots.length,17);
  assert.ok(grid.courts.every((court:any)=>court.slots.every((slot:any)=>typeof slot.available==='boolean'&&slot.ticketsAvailable===0&&/^\d{2}:\d{2}:00$/.test(slot.startTime))));
  await failure(await call('/availability?venue_id=unknown&sport_id=badminton&date='+date),404,'VENUE_NOT_FOUND');
  await failure(await call('/availability?venue_id='+property+'&sport_id=unknown&date='+date),404,'SPORT_NOT_FOUND');
});
test('two-entry reservation, replay, confirmation, mapping and confirmed order cleanup',async()=>{
  const input=order([entry('badminton-1','06:00:00','07:00:00'),entry('badminton-1','07:00:00','08:00:00')]);
  const created=await success(await call('/order/create',{...input,unknown:'ignored',orders:input.orders.map(item=>({...item,unknown:'ignored'}))}));
  assert.equal(created.orderIds.length,2);
  const ids=created.orderIds.map((item:any)=>item.externalOrderId);
  assert.deepEqual((await success(await call('/order/create',input))).orderIds,created.orderIds);
  const replay=(await success(await call('/order/create',{...input,orders:[...input.orders].reverse()}))).orderIds;
  assert.equal(replay[0].externalOrderId,ids[1]);
  const held=(await availability()).courts.find((court:any)=>court.courtId==='badminton-1').slots;
  assert.equal(held.find((slot:any)=>slot.startTime==='06:00:00').available,false);
  const stored=(await pool.query('SELECT customer,provider_metadata,extract(epoch from expires_at-created_at) AS ttl FROM inventory_operations WHERE external_reference=$1 AND integration_id=$2',[input.orders[0]!.playoOrderId,integration])).rows[0];
  assert.equal(stored.customer.mobile,'9999999999');assert.equal(stored.provider_metadata.genericContact,true);assert.equal(stored.provider_metadata.priceMinor,60000);
  assert.ok(Number(stored.ttl)>=299&&Number(stored.ttl)<=302);
  const confirmed=await success(await call('/order/confirm',{orderIds:ids}));
  assert.equal(confirmed.bookingIds.length,2);assert.ok(!('orderIds' in confirmed));
  assert.notEqual(confirmed.bookingIds[0].externalBookingId,ids[0]);
  assert.deepEqual(await success(await call('/order/confirm',{orderIds:ids})),confirmed);
  const map={bookingIds:confirmed.bookingIds.map((item:any,index:number)=>({externalBookingId:item.externalBookingId,playoBookingId:'PLAYO-'+index+'-'+randomUUID()}))};
  await success(await call('/booking/map',map));await success(await call('/booking/map',map));
  await failure(await call('/booking/map',{bookingIds:[{...map.bookingIds[0],playoBookingId:'changed'}]}),409,'ID_MAPPING_CONFLICT');
  await success(await cancelOrder(ids));await success(await cancelOrder(ids));
  assert.equal((await availability()).courts[0].slots[0].available,true);
  await failure(await call('/order/confirm',{orderIds:ids}),409,'ORDER_NOT_CONFIRMABLE');
  await failure(await call('/order/create',input),409,'OPERATION_TERMINAL');
});
test('direct booking uses numeric IDs, native omitted endTime and separate refund facts',async()=>{
  const input=direct();delete (input.bookings[0] as any).endTime;
  const created=await success(await call('/booking/create',input,directKey));const mapping=created.bookingIds[0];
  assert.equal(mapping.playoOrderId,String(input.bookings[0]!.playoOrderId));
  assert.deepEqual(await success(await call('/booking/create',input,directKey)),created);
  assert.equal((await availability('pickleball',secondProperty,directKey)).courts[0].slots[0].available,false);
  const op=(await pool.query('SELECT id,slots,provider_metadata FROM inventory_operations WHERE integration_id=$1 AND external_reference=$2',[secondIntegration,mapping.playoOrderId])).rows[0];
  assert.equal(op.slots[0].endTime,'07:30');assert.equal(op.provider_metadata.clubDiscountMinor,0);
  const refund={bookingIds:[{...mapping,price:100,refundAtPlayo:80}]};
  await success(await call('/booking/cancel',refund,directKey));await success(await call('/booking/cancel',refund,directKey));
  assert.equal((await pool.query("SELECT id FROM inventory_events WHERE operation_id=$1 AND event_type='refund.reported'",[op.id])).rowCount,1);
  assert.deepEqual((await pool.query('SELECT refund_receipt FROM playo_entry_identities WHERE operation_id=$1',[op.id])).rows[0].refund_receipt,{refundableMinor:10000,refundAtPlayoMinor:8000});
  await failure(await call('/booking/cancel',{bookingIds:[{...mapping,price:1,refundAtPlayo:1}]},directKey),409,'IDEMPOTENCY_CONFLICT');
  await failure(await call('/booking/create',input,directKey),409,'OPERATION_TERMINAL');
});
test('flow, precision, unsafe numeric IDs, seconds and ticketing are validated',async()=>{
  await failure(await call('/booking/create',{...direct(),venueId:property}),409,'FLOW_NOT_ENABLED');
  await failure(await call('/order/create',{...order(),venueId:secondProperty},directKey),409,'FLOW_NOT_ENABLED');
  await failure(await call('/order/create',order([{...entry(),playoOrderId:1} as any])),400,'BAD_REQUEST');
  await failure(await call('/booking/create',{...direct(),bookings:[{...direct().bookings[0],playoOrderId:Number.MAX_SAFE_INTEGER+1}]},directKey),400,'BAD_REQUEST');
  await failure(await call('/order/create',order([{...entry(),price:1.001}])),400,'BAD_REQUEST');
  await failure(await call('/order/create',order([entry('badminton-1','08:00:01','09:00:00')])),422,'INVALID_SLOT');
  await failure(await call('/order/create',order([{...entry(),numTickets:1}])),422,'TICKETING_UNSUPPORTED');
  await failure(await call('/order/create',order([entry('snooker-8','23:00:00','01:00:00')])),422,'INVALID_SLOT');
  const valid=await success(await call('/order/create',order([entry('snooker-8','23:00:00','00:00:00')])));
  await success(await cancelOrder(valid.orderIds.map((item:any)=>item.externalOrderId)));
  const malformed=await fetch(base+playoPath+'/order/create',{method:'POST',headers:{'X-API-Key':key,'Content-Type':'application/json'},body:'{'});
  await failure(malformed,400,'BAD_REQUEST');
});
test('reservation conflict rolls back free entry, identity and financial metadata',async()=>{
  const first=await success(await call('/order/create',order([entry('badminton-2','06:00:00','07:00:00')])));
  const input=order([entry('badminton-2','06:00:00','07:00:00'),entry('badminton-2','07:00:00','08:00:00')]);
  await failure(await call('/order/create',input),409,'SLOT_UNAVAILABLE');
  assert.equal((await pool.query('SELECT operation_id FROM playo_entry_identities WHERE playo_order_id=ANY($1::text[])',[input.orders.map(item=>item.playoOrderId)])).rowCount,0);
  assert.equal((await availability()).courts.find((court:any)=>court.courtId==='badminton-2').slots.find((slot:any)=>slot.startTime==='07:00:00').available,true);
  await success(await cancelOrder([first.orderIds[0].externalOrderId]));
});
test('batch confirmation failure and mixed terminal retry create no partial success',async()=>{
  const input=order([entry('badminton-2','08:00:00','09:00:00'),entry('badminton-2','09:00:00','10:00:00')]);
  const created=await success(await call('/order/create',input));const ids=created.orderIds.map((item:any)=>item.externalOrderId);
  await pool.query("UPDATE inventory_operations SET expires_at=now()-interval '1 second' WHERE external_reference=$1 AND integration_id=$2",[input.orders[1]!.playoOrderId,integration]);
  await failure(await call('/order/confirm',{orderIds:ids}),409,'ORDER_NOT_CONFIRMABLE');
  assert.equal((await pool.query('SELECT external_booking_id FROM playo_entry_identities WHERE external_order_id=$1',[ids[0]])).rows[0].external_booking_id,null);
  await success(await cancelOrder([ids[0]]));
  await failure(await call('/order/create',order([input.orders[0]!,entry('badminton-2','10:00:00','11:00:00')])),409,'OPERATION_TERMINAL');
  assert.equal((await availability()).courts.find((court:any)=>court.courtId==='badminton-2').slots.find((slot:any)=>slot.startTime==='10:00:00').available,true);
});
test('Playo hold and KheloMore booking race allocate exactly one owner',async()=>{
  const input=order([entry('badminton-3','06:00:00','07:00:00')]);
  const km={km_booking_ref:'KM-'+randomUUID(),venue_id:property,slots:[{court_id:'badminton-3',date,start_time:'06:00',end_time:'07:00'}],
    customer:{name:'Synthetic',mobile:'+919999999999'},payment:{collected_by:'khelomore',amount:600,currency:'INR'}};
  const responses=await Promise.all([call('/order/create',input),fetch(base+'/integrations/khelomore/v1/bookings',{method:'POST',headers:{'X-Api-Key':kmKey,'Content-Type':'application/json'},body:JSON.stringify(km)})]);
  assert.equal(responses.filter(response=>response.ok).length,1);
  if(responses[0]!.ok){const held=await responses[0]!.json() as any;await success(await cancelOrder([held.orderIds[0].externalOrderId]));}
  else{assert.equal(responses[1]!.status,201);assert.equal((await fetch(base+'/integrations/khelomore/v1/bookings/'+km.km_booking_ref+'/cancel',{method:'POST',headers:{'X-Api-Key':kmKey,'Content-Type':'application/json'},body:'{}'})).status,200);}
});
test('concurrent identical order retries return one set of original IDs',async()=>{
  const input=order([entry('badminton-3','07:00:00','08:00:00')]);
  const [first,second]=await Promise.all([call('/order/create',input),call('/order/create',input)]);
  const a=await success(first),b=await success(second);assert.deepEqual(a,b);
  await failure(await call('/order/create',order([{...input.orders[0]!,startTime:'08:00:00',endTime:'09:00:00'}])),409,'IDEMPOTENCY_CONFLICT');
  await success(await cancelOrder(a.orderIds.map((item:any)=>item.externalOrderId)));
});
test('booking cancellation and mapping batches roll back on mismatched/unknown identity',async()=>{
  const input=order([entry('badminton-3','08:00:00','09:00:00'),entry('badminton-3','09:00:00','10:00:00')]);
  const reserved=await success(await call('/order/create',input));
  const confirmed=await success(await call('/order/confirm',{orderIds:reserved.orderIds.map((item:any)=>item.externalOrderId)}));
  const refund={bookingIds:confirmed.bookingIds.map((item:any)=>({...item,price:100,refundAtPlayo:100}))};
  await failure(await call('/booking/cancel',{bookingIds:[refund.bookingIds[0],{...refund.bookingIds[1],playoOrderId:'wrong'}]}),409,'ID_MAPPING_CONFLICT');
  await failure(await call('/booking/cancel',{bookingIds:[refund.bookingIds[0],{...refund.bookingIds[1],externalBookingId:'unknown'}]}),404,'BOOKING_NOT_FOUND');
  const row=(await pool.query('SELECT state FROM inventory_operations WHERE external_reference=$1 AND integration_id=$2',[input.orders[0]!.playoOrderId,integration])).rows[0];assert.equal(row.state,'confirmed');
  await failure(await call('/booking/map',{bookingIds:[{externalBookingId:confirmed.bookingIds[0].externalBookingId,playoBookingId:'MAPPED-A'},{externalBookingId:'unknown',playoBookingId:'MAPPED-B'}]}),404,'BOOKING_NOT_FOUND');
  assert.equal((await pool.query('SELECT playo_booking_id FROM playo_entry_identities WHERE external_booking_id=$1',[confirmed.bookingIds[0].externalBookingId])).rows[0].playo_booking_id,null);
  await success(await call('/booking/cancel',refund));
});
test('invalid/foreign/narrow/read-only keys cannot access ID-only mutation routes',async()=>{
  await failure(await call('/availability?venue_id='+property+'&sport_id=badminton&date='+date,undefined,'invalid'),401,'UNAUTHORIZED');
  await failure(await call('/availability?venue_id='+property+'&sport_id=badminton&date='+date,undefined,directKey),404,'VENUE_NOT_FOUND');
  const read=(await issueKey(pool,{integrationId:integration,propertyIds:[property],environment:'local',label:'readonly',permissions:['inventory:read']})).key;
  await failure(await call('/order/create',order(),read),403,'FORBIDDEN');
  const created=await success(await call('/order/create',order([entry('badminton-4','06:00:00','07:00:00')])));
  await failure(await call('/order/confirm',{orderIds:[created.orderIds[0].externalOrderId]},directKey),404,'BOOKING_NOT_FOUND');
  await success(await cancelOrder([created.orderIds[0].externalOrderId]));
});
test('missing explicit policy rejects sandbox-style profile; cleanup survives flow changes',async()=>{
  const original=(await pool.query('SELECT settings,flow FROM partner_integrations WHERE id=$1',[integration])).rows[0];
  const created=await success(await call('/order/create',order([entry('badminton-4','07:00:00','08:00:00')])));
  try{
    await pool.query("UPDATE partner_integrations SET settings=settings-'holdSeconds' WHERE id=$1",[integration]);
    await failure(await call('/order/create',order([entry('badminton-4','08:00:00','09:00:00')])),422,'HOLD_POLICY_REQUIRED');
    await pool.query("UPDATE partner_integrations SET flow='direct',settings=$2 WHERE id=$1",[integration,original.settings]);
    await success(await cancelOrder([created.orderIds[0].externalOrderId]));
  }finally{await pool.query('UPDATE partner_integrations SET settings=$2,flow=$3 WHERE id=$1',[integration,original.settings,original.flow]);}
});
test('100 Playo calendar reads at 10 requests/sec meet provisional local targets',async()=>{
  const started=performance.now(),durations:number[]=[];
  for(let batch=0;batch<10;batch++){
    const delay=started+batch*1000-performance.now();if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
    await Promise.all(Array.from({length:10},async()=>{const at=performance.now();await availability();durations.push(performance.now()-at);}));
  }
  durations.sort((a,b)=>a-b);
  console.log('Playo local availability: calls=100, target=10 rps, p95='+durations[94]!.toFixed(1)+'ms, p99='+durations[98]!.toFixed(1)+'ms');
  assert.ok(durations[94]!<=1500);assert.ok(durations[98]!<=3000);
});

test('direct creation batches roll back free entries when another entry conflicts',async()=>{
  const taken=direct('08:30:00','09:00:00');const existing=await success(await call('/booking/create',taken,directKey));
  const a=direct('08:00:00','08:30:00').bookings[0]!,b=direct('08:30:00','09:00:00').bookings[0]!;
  await failure(await call('/booking/create',{...taken,bookings:[a,b]},directKey),409,'SLOT_UNAVAILABLE');
  assert.equal((await pool.query('SELECT operation_id FROM playo_entry_identities WHERE integration_id=$1 AND playo_order_id=$2',[secondIntegration,String(a.playoOrderId)])).rowCount,0);
  assert.equal((await availability('badminton',secondProperty,directKey)).courts[0].slots.find((item:any)=>item.startTime==='08:00:00').available,true);
  await success(await call('/booking/cancel',{bookingIds:existing.bookingIds.map((item:any)=>({...item,price:0,refundAtPlayo:0}))},directKey));
});

test('expired holds cannot be replayed/refreshed or confirmed',async()=>{
  const input=order([entry('badminton-4','09:00:00','10:00:00')]);const created=await success(await call('/order/create',input));
  await pool.query("UPDATE inventory_operations SET expires_at=now()-interval '1 second' WHERE integration_id=$1 AND external_reference=$2",[integration,input.orders[0]!.playoOrderId]);
  await failure(await call('/order/create',input),409,'OPERATION_TERMINAL');
  await failure(await call('/order/confirm',{orderIds:[created.orderIds[0].externalOrderId]}),409,'ORDER_NOT_CONFIRMABLE');
  assert.equal((await availability()).courts.find((court:any)=>court.courtId==='badminton-4').slots.find((item:any)=>item.startTime==='09:00:00').available,true);
});

test('client disconnect recovers original order IDs; a SQL timeout rolls back identity and allocation',async()=>{
  const target={propertyId:property,resourceId:'badminton-4',date,startTime:'10:00',endTime:'11:00'};
  const input=order([entry('badminton-4','10:00:00','11:00:00')]);
  const holder=await pool.connect();await holder.query('BEGIN');
  await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cell-day:'+org+':'+dayKey(target)]);
  const abort=new AbortController();
  const pending=fetch(base+playoPath+'/order/create',{method:'POST',headers:{'X-API-Key':key,'Content-Type':'application/json'},body:JSON.stringify(input),signal:abort.signal});
  void pending.catch(()=>{});
  try{
    let waiting=false;
    for(let attempt=0;attempt<100;attempt++){
      if((await pool.query("SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted")).rowCount){waiting=true;break;}
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.equal(waiting,true);abort.abort();await assert.rejects(pending);
  }finally{await holder.query('ROLLBACK');holder.release();}
  const replay=await success(await call('/order/create',input));
  assert.equal((await pool.query('SELECT operation_id FROM playo_entry_identities WHERE integration_id=$1 AND playo_order_id=$2',[integration,input.orders[0]!.playoOrderId])).rowCount,1);
  await success(await cancelOrder([replay.orderIds[0].externalOrderId]));
  const blocked=order([entry('badminton-4','11:00:00','12:00:00')]);
  const blocker=await pool.connect();await blocker.query('BEGIN');
  await blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cell-day:'+org+':'+dayKey(target)]);
  try{await failure(await call('/order/create',blocked),503,'INTERNAL_ERROR');}
  finally{await blocker.query('ROLLBACK');blocker.release();}
  assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE integration_id=$1 AND external_reference=$2',[integration,blocked.orders[0]!.playoOrderId])).rowCount,0);
  const retry=await success(await call('/order/create',blocked));await success(await cancelOrder([retry.orderIds[0].externalOrderId]));
});

test('mapping another booking to an existing Playo booking ID fails without changing either allocation',async()=>{
  const created=await success(await call('/order/create',order([entry('badminton-4','12:00:00','13:00:00'),entry('badminton-4','13:00:00','14:00:00')])));
  const ids=created.orderIds.map((item:any)=>item.externalOrderId);
  const confirmed=await success(await call('/order/confirm',{orderIds:ids}));
  const target='TARGET-'+randomUUID();
  await success(await call('/booking/map',{bookingIds:[{externalBookingId:confirmed.bookingIds[0].externalBookingId,playoBookingId:target}]}));
  await failure(await call('/booking/map',{bookingIds:[{externalBookingId:confirmed.bookingIds[1].externalBookingId,playoBookingId:target}]}),409,'ID_MAPPING_CONFLICT');
  assert.equal((await pool.query('SELECT playo_booking_id FROM playo_entry_identities WHERE external_booking_id=$1',[confirmed.bookingIds[1].externalBookingId])).rows[0].playo_booking_id,null);
  await success(await cancelOrder(ids));
});

test('a narrower same-integration key cannot confirm/cancel/map another property entry',async()=>{
  const extra=randomUUID();await pool.query('INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,$3,$4,$5)',[extra,org,'Scope test','Asia/Kolkata','INR']);
  await pool.query('INSERT INTO integration_properties(organization_id,integration_id,property_id) VALUES($1,$2,$3)',[org,integration,extra]);
  const narrow=(await issueKey(pool,{integrationId:integration,propertyIds:[extra],environment:'local',label:'narrow',permissions})).key;
  const created=await success(await call('/order/create',order([entry('badminton-4','14:00:00','15:00:00')])));
  const ids=created.orderIds.map((item:any)=>item.externalOrderId);
  await failure(await call('/order/confirm',{orderIds:ids},narrow),403,'FORBIDDEN');
  await failure(await cancelOrder(ids,narrow),403,'FORBIDDEN');
  const confirmed=await success(await call('/order/confirm',{orderIds:ids}));
  await failure(await call('/booking/map',{bookingIds:[{externalBookingId:confirmed.bookingIds[0].externalBookingId,playoBookingId:'OUTSIDE'}]},narrow),403,'FORBIDDEN');
  await success(await cancelOrder(ids));
});
test('Playo actual burst returns failure envelope and Retry-After',async()=>{
  const responses=await Promise.all(Array.from({length:60},()=>call('/availability?venue_id='+property+'&sport_id=badminton&date='+date)));
  const limited=responses.filter(response=>response.status===429);assert.ok(limited.length>0);
  assert.ok(limited.every(response=>response.headers.get('Retry-After')==='1'));
  await failure(limited[0]!,429,'RATE_LIMITED');
});
test('mutation latency sample meets provisional 3-second target',()=>{
  mutationLatency.sort((a,b)=>a-b);const p95=mutationLatency[Math.ceil(mutationLatency.length*.95)-1]!;
  console.log('Playo local mutation sample: calls='+mutationLatency.length+', p95='+p95.toFixed(1)+'ms');
  assert.ok(mutationLatency.length>=20);assert.ok(p95<=3000);
});

