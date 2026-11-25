import 'reflect-metadata';
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { IntegrationScope, BookingCommand, CanonicalSlotRange } from '../../packages/contracts/src';
import { createPool, readConfig } from '../../packages/database/src/connection';
import { migrate } from '../../packages/database/src/migrate';
import { seed } from '../../packages/database/src/seed';
import { ManagedInventoryBackend } from '../../apps/api/src/inventory/managed-inventory';
import { InventoryError, businessToday, dayKey } from '../../apps/api/src/inventory/slot-grid';
import { InventoryBackendRegistry } from '../../apps/api/src/inventory-backends/backend-registry';
import { createApplication } from '../../apps/api/src/bootstrap';
import { issueKey } from '../../packages/database/src/keys';

const property = '10000000-0000-4000-8000-000000000001';
const secondProperty = '20000000-0000-4000-8000-000000000001';
const date = new Date(Date.parse(businessToday()) + 86400000).toISOString().slice(0,10);
const km: IntegrationScope = { organizationId: '10000000-0000-4000-8000-000000000000', integrationId: '10000000-0000-4000-8000-000000000010', provider: 'khelomore', environment: 'local', propertyIds: [property], permissions: ['inventory:read','inventory:write'] };
const playo: IntegrationScope = { ...km, integrationId: '10000000-0000-4000-8000-000000000011', provider: 'playo' };
const other: IntegrationScope = { ...km, organizationId: '20000000-0000-4000-8000-000000000000', integrationId: '20000000-0000-4000-8000-000000000011', provider: 'playo', propertyIds: [secondProperty] };
let pool: Pool, backend: ManagedInventoryBackend;
before(async () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.startsWith('/play360_test')) throw new Error('Use dedicated play360_test database');
  process.env.DATABASE_URL = url; process.env.APP_ENV = 'local'; process.env.NODE_ENV = 'test';
  const config = readConfig();
  pool = createPool(config);
  await migrate(pool); await seed(pool, 'local');
  backend = new ManagedInventoryBackend(pool, config);
});
after(async () => { if (pool) await pool.end(); });
function slot(resourceId: string, startTime: string, endTime: string, propertyId = property): CanonicalSlotRange { return { propertyId, resourceId, date, startTime, endTime }; }
function command(scope: IntegrationScope, slots: readonly CanonicalSlotRange[], ref = randomUUID()): BookingCommand { return { scope, slots, externalReference: ref }; }
async function rejectsCode(work: Promise<unknown>, code: string) { await assert.rejects(work, (error: unknown) => error instanceof InventoryError && error.code === code); }
async function find(resource: string, start: string, scope = km, propertyId = property) {
  return (await backend.availability(scope, propertyId, date)).find(cell => cell.resourceId === resource && cell.startTime === start)!;
}
async function expire(orderId: string) { await pool.query("UPDATE inventory_operations SET expires_at=now()-interval '1 second' WHERE public_id=$1", [orderId]); }

test('managed backend is registered and full native grid includes midnight and prices', async () => {
  assert.equal(new InventoryBackendRegistry(backend).resolve('managed'), backend);
  const grid = await backend.availability(km, property, date);
  assert.equal(grid.length, 4*17 + 4*28 + 17 + 8*14);
  assert.ok(grid.every(cell => cell.status === 'available' && Number.isSafeInteger(cell.priceMinor)));
  assert.equal(grid.filter(cell => cell.resourceId === 'snooker-1').at(-1)?.endTime, '00:00');
});
test('independent concurrent providers allocate one cell exactly once', async () => {
  const target = slot('badminton-1','06:00','07:00');
  // Both operations are released by one barrier and use separate pooled SQL connections.
  let release!: () => void;
  const barrier = new Promise<void>(resolve => { release = resolve; });
  const jobs = [km,playo].map(async scope => { await barrier; return backend.createBooking(command(scope,[target])); });
  release();
  const result = await Promise.allSettled(jobs);
  assert.equal(result.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal(result.filter(row => row.status === 'rejected' && row.reason.code === 'SLOT_UNAVAILABLE').length, 1);
  assert.equal((await find('badminton-1','06:00')).status, 'booked');
  assert.equal((await pool.query(`SELECT a.id FROM inventory_allocations a JOIN inventory_cells c ON c.id=a.cell_id
    WHERE a.active AND c.property_id=$1 AND c.resource_id=$2 AND c.business_date=$3 AND c.start_minute=360`,[property,'badminton-1',date])).rowCount,1);
});
test('conflicting multi-slot booking rolls back its free slot and receipt', async () => {
  const ref = randomUUID();
  await rejectsCode(backend.createBooking(command(km,[slot('badminton-1','06:00','07:00'),slot('badminton-1','07:00','08:00')],ref)), 'SLOT_UNAVAILABLE');
  assert.equal((await find('badminton-1','07:00')).status,'available');
  assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[ref])).rowCount,0);
});
test('concurrent identical requests replay one booking and changed slots conflict', async () => {
  const request = command(km,[slot('badminton-2','06:00','07:00'),slot('badminton-2','07:00','08:00')]);
  const [a,b] = await Promise.all([backend.createBooking(request),backend.createBooking(request)]);
  assert.equal(a.bookingId,b.bookingId);
  const replay = await backend.createBooking({ ...request,slots:[...request.slots].reverse() });
  assert.equal(a.bookingId,replay.bookingId);
  await rejectsCode(backend.createBooking({ ...request,slots:[slot('badminton-2','08:00','09:00')] }),'IDEMPOTENCY_CONFLICT');
  const originalEvents = await pool.query('SELECT id FROM inventory_events WHERE operation_id=$1',[a.bookingId]);
  assert.equal(originalEvents.rowCount,1);
});
test('off-grid, duplicate, cross-midnight and outside-horizon requests fail', async () => {
  for (const ranges of [
    [slot('badminton-2','08:15','09:15')],
    [slot('badminton-2','08:00','09:00'),slot('badminton-2','08:00','09:00')],
    [slot('snooker-1','23:00','01:00')],
    [{ ...slot('badminton-2','08:00','09:00'),date:'2026-02-30' }],
    [{ ...slot('badminton-2','08:00','09:00'),date:'2099-12-12' }],
  ]) await rejectsCode(backend.createBooking(command(km,ranges)),'INVALID_SLOT');
});
test('multi-native range allocation and cancellation expose primary read-after-write', async () => {
  const request = command(km,[slot('table_tennis-1','08:00','09:00')]);
  const booking = await backend.createBooking(request);
  assert.equal((await find('table_tennis-1','08:00')).status,'booked');
  assert.equal((await find('table_tennis-1','08:30')).status,'booked');
  assert.equal((await backend.cancelBooking(km,request.externalReference)).bookingId,booking.bookingId);
  assert.equal((await backend.cancelBooking(km,request.externalReference)).status,'cancelled');
  assert.equal((await find('table_tennis-1','08:00')).status,'available');
  assert.equal((await backend.createBooking(request)).status,'cancelled');
  await rejectsCode(backend.cancelBooking(playo,request.externalReference),'BOOKING_NOT_FOUND');
  await rejectsCode(backend.cancelBooking(km,'unknown-ref'),'BOOKING_NOT_FOUND');
});
test('holds occupy every channel; confirm preserves IDs; order cancel cleans confirmed inventory', async () => {
  const request = { ...command(playo,[slot('badminton-3','06:00','07:00')]),holdSeconds:60 };
  const hold = await backend.reserve(request);
  assert.equal((await find('badminton-3','06:00')).status,'held');
  await rejectsCode(backend.createBooking(command(km,request.slots)),'SLOT_UNAVAILABLE');
  assert.equal((await backend.reserve(request)).orderId,hold.orderId);
  const confirmed = await backend.confirm(playo,[hold.orderId]);
  assert.equal(confirmed[0]?.bookingId,hold.orderId);
  assert.equal((await backend.confirm(playo,[hold.orderId]))[0]?.bookingId,hold.orderId);
  assert.equal((await find('badminton-3','06:00')).status,'booked');
  await backend.cancelOrder(playo,[hold.orderId]);
  await backend.cancelOrder(playo,[hold.orderId]);
  assert.equal((await find('badminton-3','06:00')).status,'available');
  await rejectsCode(backend.confirm(playo,[hold.orderId]),'ORDER_NOT_CONFIRMABLE');
});
test('hold policy is explicit and elapsed replay/availability release without a worker', async () => {
  await rejectsCode(backend.reserve(command(playo,[slot('badminton-3','07:00','08:00')])),'HOLD_POLICY_REQUIRED');
  const request = { ...command(playo,[slot('badminton-3','07:00','08:00')]),holdSeconds:60 };
  const hold = await backend.reserve(request);
  await expire(hold.orderId);
  assert.equal((await backend.reserve(request)).status,'expired');
  assert.equal((await find('badminton-3','07:00')).status,'available');
  await rejectsCode(backend.confirm(playo,[hold.orderId]),'ORDER_NOT_CONFIRMABLE');
  const next = await backend.createBooking(command(km,request.slots));
  assert.equal(next.status,'confirmed');
});
test('multi-order confirmation and cancellation are all-or-nothing', async () => {
  const requests = [
    { ...command(playo,[slot('badminton-4','06:00','07:00')]),holdSeconds:60 },
    { ...command(playo,[slot('badminton-4','07:00','08:00')]),holdSeconds:60 },
  ];
  const holds = await backend.reserveBatch(requests);
  await expire(holds[1]!.orderId);
  await rejectsCode(backend.confirm(playo,holds.map(hold=>hold.orderId)),'ORDER_NOT_CONFIRMABLE');
  assert.equal((await find('badminton-4','06:00')).status,'held');
  await rejectsCode(backend.cancelBookings(playo,[requests[0]!.externalReference,'unknown']),'BOOKING_NOT_FOUND');
  assert.equal((await find('badminton-4','06:00')).status,'held');
  await backend.cancelOrder(playo,[holds[0]!.orderId]);
  assert.equal((await find('badminton-4','06:00')).status,'available');
});
test('expiry sweep is idempotent and confirm/cancel races cannot resurrect inventory', async () => {
  const hold = await backend.reserve({ ...command(playo,[slot('snooker-1','10:00','11:00')]),holdSeconds:60 });
  await expire(hold.orderId);
  assert.ok(await backend.expireHolds() >= 1);
  assert.equal(await backend.expireHolds(),0);
  const next = await backend.reserve({ ...command(playo,[slot('snooker-1','11:00','12:00')]),holdSeconds:60 });
  const raced = await Promise.allSettled([backend.confirm(playo,[next.orderId]),backend.cancelOrder(playo,[next.orderId])]);
  assert.equal(raced[1]!.status,'fulfilled');
  assert.equal((await find('snooker-1','11:00')).status,'available');
  await rejectsCode(backend.confirm(playo,[next.orderId]),'ORDER_NOT_CONFIRMABLE');
});
test('blocks preserve partial successes and stable IDs; stale/foreign release cannot free another owner', async () => {
  await backend.createBooking(command(playo,[slot('table_tennis-2','08:00','09:00')]));
  const free = slot('table_tennis-2','09:00','10:00');
  const results = await backend.block(km,[free,slot('table_tennis-2','08:00','09:00')]);
  assert.deepEqual(results.map(result=>result.result),['blocked','unavailable']);
  assert.ok(results[0]!.blockId!.length<=20);
  assert.equal((await backend.block(km,[free]))[0]!.blockId,results[0]!.blockId);
  assert.equal((await backend.release(playo,[{...free,blockId:results[0]!.blockId}])).released,0);
  assert.deepEqual(await backend.release(km,[{...free,blockId:results[0]!.blockId}]),{released:1,notFound:0});
  const replacement = (await backend.block(km,[free]))[0]!;
  assert.deepEqual(await backend.release(km,[{...free,blockId:results[0]!.blockId}]),{released:0,notFound:1});
  assert.equal((await find('table_tennis-2','09:00')).externalReference,replacement.blockId);
  await rejectsCode(backend.block(km,[slot('table_tennis-2','08:00','09:00')]),'SLOT_UNAVAILABLE');
});
test('closures persist after booking cancellation and reject new bookings', async () => {
  const request = command(km,[slot('cricket-1','06:00','07:00')]);
  await backend.createBooking(request);
  await pool.query('INSERT INTO inventory_day_closures(organization_id,property_id,resource_id,business_date,reason) VALUES($1,$2,$3,$4,$5)',
    [km.organizationId,property,'cricket-1',date,'test maintenance']);
  assert.equal((await find('cricket-1','06:00')).status,'booked');
  await backend.cancelBooking(km,request.externalReference);
  assert.equal((await find('cricket-1','06:00')).status,'closed');
  await rejectsCode(backend.createBooking(command(km,request.slots)),'SLOT_UNAVAILABLE');
});
test('cross-property, permission and environmental checks apply to core commands', async () => {
  await rejectsCode(backend.createBooking(command(km,[slot('badminton-1','09:00','10:00',secondProperty)])),'FORBIDDEN');
  await rejectsCode(backend.availability({...km,permissions:[]},property,date),'FORBIDDEN');
  await rejectsCode(backend.createBooking(command({...km,environment:'sandbox'},[slot('badminton-1','09:00','10:00')])),'FORBIDDEN');
  const shared = command(other,[slot('badminton-1','07:00','08:00',secondProperty)]);
  await backend.createBooking(shared);
  await rejectsCode(backend.createBooking(command(other,shared.slots)),'SLOT_UNAVAILABLE');
});
test('direct price mismatch is accepted and payment snapshot is retained', async () => {
  const request = { ...command(km,[slot('snooker-2','10:00','11:00')]),payment:{amountMinor:1,currency:'INR',collectedBy:'khelomore'} };
  const booking = await backend.createBooking(request);
  const stored = (await pool.query('SELECT payment FROM inventory_operations WHERE id=$1',[booking.bookingId])).rows[0];
  assert.equal(stored.payment.amountMinor,1);
});
test('foundation availability is scoped; KheloMore mutations require authentication', async () => {
  const app = await createApplication();
  try {
    await app.listen(0,'127.0.0.1');
    const base = await app.getUrl();
    const read = await issueKey(pool,{integrationId:km.integrationId,propertyIds:[property],environment:'local',label:'inventory-read',permissions:['inventory:read']});
    const catalog = await issueKey(pool,{integrationId:km.integrationId,propertyIds:[property],environment:'local',label:'catalog'});
    const path = '/foundation/khelomore/properties/'+property+'/availability?date='+date;
    assert.equal((await fetch(base+path,{headers:{'X-API-Key':catalog.key}})).status,403);
    assert.equal((await fetch(base+path,{headers:{'X-API-Key':read.key}})).status,200);
    const invalid = await fetch(base+path.replace(date,'2099-01-01'),{headers:{'X-API-Key':read.key}});
    assert.equal(invalid.status,422);
    assert.equal((await fetch(base+'/integrations/khelomore/v1/bookings',{method:'POST'})).status,401);
  } finally { await app.close(); }
});

test('locking one resource does not serialize unrelated resources', async () => {
  const heldSlot = slot('snooker-3','10:00','11:00');
  const holder = await pool.connect();
  await holder.query('BEGIN');
  await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['cell-day:'+km.organizationId+':'+dayKey(heldSlot)]);
  const waiting = backend.createBooking(command(km,[heldSlot]));
  // Attach a handler immediately while the blocker is intentionally held.
  void waiting.catch(() => {});
  try {
    let waiterFound = false;
    for (let attempt=0;attempt<100;attempt++) {
      const blocked = await pool.query("SELECT 1 FROM pg_locks WHERE locktype='advisory' AND NOT granted");
      if (blocked.rowCount) { waiterFound=true; break; }
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.equal(waiterFound,true);
    assert.equal((await backend.createBooking(command(km,[slot('snooker-4','10:00','11:00')]))).status,'confirmed');
  } finally { await holder.query('COMMIT'); holder.release(); }
  assert.equal((await waiting).status,'confirmed');
});

test('generated full-venue availability supports concurrent primary reads', async () => {
  const snapshots = await Promise.all(Array.from({length:20},()=>backend.availability(km,property,date)));
  assert.ok(snapshots.every(snapshot=>snapshot.length===309));
  assert.ok(snapshots.every(snapshot=>snapshot.some(cell=>cell.resourceId==='cricket-1' && cell.status==='closed')));
});

test('mixed retries containing terminal references do not create fresh entries', async () => {
  const original = command(km,[slot('snooker-6','10:00','11:00')]);
  await backend.createBooking(original);
  await backend.cancelBooking(km,original.externalReference);
  const fresh = command(km,[slot('snooker-6','11:00','12:00')]);
  await rejectsCode(backend.createBookings([original,fresh]),'OPERATION_TERMINAL');
  assert.equal((await find('snooker-6','11:00')).status,'available');
  assert.equal((await pool.query('SELECT id FROM inventory_operations WHERE external_reference=$1',[fresh.externalReference])).rowCount,0);
});

test('database constraints reject overlapping cells and a second active owner', async () => {
  const next = await backend.createBooking(command(km,[slot('snooker-3','11:00','12:00')]));
  const cell = (await pool.query('SELECT id FROM inventory_cells WHERE property_id=$1 AND resource_id=$2 AND business_date=$3 AND start_minute=600',[property,'snooker-3',date])).rows[0];
  await assert.rejects(pool.query('INSERT INTO inventory_allocations(organization_id,property_id,cell_id,operation_id) VALUES($1,$2,$3,$4)',
    [km.organizationId,property,cell.id,next.bookingId]),(error: unknown)=>typeof error==='object' && error!==null && 'code' in error && error.code==='23505');
  await assert.rejects(pool.query(`INSERT INTO inventory_cells(organization_id,property_id,resource_id,business_date,start_minute,end_minute,configuration_version,price_minor)
    VALUES($1,$2,$3,$4,630,660,1,1)`,[km.organizationId,property,'snooker-3',date]),
    (error: unknown)=>typeof error==='object' && error!==null && 'code' in error && error.code==='23P01');
});

test('expiry versus confirmation race cannot confirm an elapsed hold', async () => {
  const hold = await backend.reserve({...command(playo,[slot('snooker-5','10:00','11:00')]),holdSeconds:60});
  await expire(hold.orderId);
  const results = await Promise.allSettled([backend.confirm(playo,[hold.orderId]),backend.expireHolds()]);
  assert.equal(results[0]!.status,'rejected');
  assert.equal(results[1]!.status,'fulfilled');
  assert.equal((await find('snooker-5','10:00')).status,'available');
});

test('inactive resources and grid-version changes cannot silently replace existing cells', async () => {
  await pool.query('UPDATE resources SET active=false WHERE organization_id=$1 AND property_id=$2 AND id=$3',[km.organizationId,property,'snooker-8']);
  try {
    assert.equal((await find('snooker-8','10:00')).status,'closed');
    await rejectsCode(backend.createBooking(command(km,[slot('snooker-8','10:00','11:00')])),'SLOT_UNAVAILABLE');
  } finally { await pool.query('UPDATE resources SET active=true WHERE organization_id=$1 AND property_id=$2 AND id=$3',[km.organizationId,property,'snooker-8']); }
  await pool.query(`INSERT INTO property_configuration_versions(organization_id,property_id,version,state,config,created_by)
    SELECT organization_id,property_id,2,'draft',jsonb_set(config,'{version}','2'),'test'
    FROM property_configuration_versions WHERE property_id=$1 AND version=1`,[property]);
  await pool.query(`INSERT INTO resource_schedules SELECT organization_id,property_id,resource_id,2,slot_minutes,opening_time,closing_time,rate_minor
    FROM resource_schedules WHERE property_id=$1 AND resource_id='snooker-8' AND configuration_version=1`,[property]);
  await pool.query("UPDATE property_configuration_versions SET state='superseded' WHERE property_id=$1 AND version=1",[property]);
  await pool.query("UPDATE property_configuration_versions SET state='active' WHERE property_id=$1 AND version=2",[property]);
  try { await rejectsCode(backend.createBooking(command(km,[slot('snooker-8','10:00','11:00')])),'GRID_MIGRATION_REQUIRED'); }
  finally {
    await pool.query("UPDATE property_configuration_versions SET state='superseded' WHERE property_id=$1 AND version=2",[property]);
    await pool.query("UPDATE property_configuration_versions SET state='active' WHERE property_id=$1 AND version=1",[property]);
  }
});

