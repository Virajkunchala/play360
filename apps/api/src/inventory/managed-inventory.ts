import {collectInline,type Split} from '../finance/collection-ledger';
import {readPolicy,salesAllowed} from '../configuration/channel-policy';
import { Inject, Injectable } from '@nestjs/common';
import { randomBytes, randomUUID,createHash } from 'node:crypto';
import type {StaffScope} from '../identity/staff.service';
import {resolveLocalRate} from '../pricing/rate-resolution';
import type { Pool, PoolClient } from 'pg';
import type { AvailabilityCell, BookingCommand, BookingResult, CanonicalSlotRange, Capability, HoldResult, IntegrationScope, InventoryBackend, BlockResult } from '../../../../packages/contracts/src';
import { propertyConfigSchema } from '../../../../packages/contracts/src';
import { transaction, type RuntimeConfig } from '../../../../packages/database/src/connection';
import { DATABASE } from '../database.module';
import { RUNTIME_CONFIG } from '../configuration/runtime.module';
import { businessToday, canonicalSlots, dayKey, fingerprint, InventoryError, minute, time, validDate } from './slot-grid';

type Operation = {
  id: string; public_id: string; external_reference: string; kind: 'booking' | 'hold' | 'block';
  state: 'held' | 'confirmed' | 'cancelled' | 'expired' | 'blocked' | 'released';
  request_hash: string; slots: CanonicalSlotRange[];
  wire_response: unknown;
};
type Cell = { id: string; start_minute: number; end_minute: number; price_minor: string; resource_id: string; business_date: string };
type Occupant = { cell_id: string; operation_id: string; integration_id: string; provider: string; external_reference: string; public_id: string; kind: string; state: string };
type InventoryScope=IntegrationScope|{organizationId:string;propertyIds:readonly string[];staff:true};

@Injectable()
export class ManagedInventoryBackend implements InventoryBackend {
  readonly key = 'managed';
  readonly implementedCapabilities = new Set<Capability>(['availability','createBooking','reserve','confirm','cancelBooking','cancelOrder','block','release']);
  constructor(@Inject(DATABASE) private readonly pool: Pool, @Inject(RUNTIME_CONFIG) private readonly config: RuntimeConfig) {}
  private inTransaction<T>(work:(client:PoolClient)=>Promise<T>):Promise<T>{return transaction(this.pool,work,8000);}

  private async scope(client: PoolClient, scope: IntegrationScope, permission: string): Promise<void> {
    if (!scope.permissions.includes(permission) || scope.environment !== this.config.environment) throw new InventoryError('FORBIDDEN', 403);
    const result = await client.query('SELECT 1 FROM partner_integrations WHERE id=$1 AND organization_id=$2 AND provider=$3 AND environment=$4 AND enabled',
      [scope.integrationId, scope.organizationId, scope.provider, scope.environment]);
    if (!result.rowCount) throw new InventoryError('FORBIDDEN', 403);
  }
  private async property(client: PoolClient, scope: InventoryScope, propertyId: string) {
    if (!scope.propertyIds.includes(propertyId)) throw new InventoryError('FORBIDDEN', 403);
    const row = (await client.query<{ inventory_mode: string; timezone: string; currency: string; version: number; config: unknown }>(
      `SELECT p.inventory_mode,p.timezone,p.currency,c.version,c.config FROM properties p
      LEFT JOIN integration_properties ip ON ip.organization_id=p.organization_id AND ip.property_id=p.id AND ip.integration_id=$3
      JOIN property_configuration_versions c ON c.organization_id=p.organization_id AND c.property_id=p.id AND c.state='active'
      WHERE p.organization_id=$1 AND p.id=$2 AND ($4::boolean OR ip.integration_id=$3) FOR SHARE OF p,c`,
      [scope.organizationId, propertyId, 'staff' in scope?null:scope.integrationId,'staff' in scope])).rows[0];
    if (!row) throw new InventoryError('PROPERTY_NOT_FOUND', 404);
    if (row.inventory_mode !== 'managed' || row.timezone !== 'Asia/Kolkata' || row.currency !== 'INR') throw new InventoryError('BACKEND_UNSUPPORTED', 422);
    return { ...row, settings: propertyConfigSchema.parse(row.config) };
  }
  private async locks(client: PoolClient, keys: readonly string[]): Promise<void> {
    await client.query("SET LOCAL lock_timeout='2500ms'");
    for (const key of [...new Set(keys)].sort()) {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
    }
  }
  private async days(client: PoolClient, scope: InventoryScope, slots: readonly CanonicalSlotRange[]): Promise<Map<string, Cell[]>> {
    await this.locks(client, slots.map(slot => 'cell-day:' + scope.organizationId + ':' + dayKey(slot)));
    const result = new Map<string, Cell[]>();
    for (const slot of slots) {
      const key = dayKey(slot);
      if (result.has(key)) continue;
      validDate(slot.date);
      const property = await this.property(client, scope, slot.propertyId);
      const distance = (Date.parse(slot.date) - Date.parse(businessToday())) / 86400000;
      if (distance < 0 || distance >= property.settings.bookingHorizonDays) throw new InventoryError('INVALID_SLOT', 422);
      const schedule = (await client.query<{ slot_minutes: number; opening: string; closing: string; rate_minor: string; active: boolean }>(
        `SELECT s.slot_minutes,to_char(s.opening_time,'HH24:MI') AS opening,to_char(s.closing_time,'HH24:MI') AS closing,s.rate_minor,r.active
        FROM resources r JOIN resource_schedules s ON s.organization_id=r.organization_id AND s.property_id=r.property_id AND s.resource_id=r.id
        WHERE r.organization_id=$1 AND r.property_id=$2 AND r.id=$3 AND s.configuration_version=$4 FOR SHARE OF r,s`,
        [scope.organizationId, slot.propertyId, slot.resourceId, property.version])).rows[0];
      if (!schedule) throw new InventoryError('RESOURCE_NOT_FOUND', 404);
      if (!Number.isSafeInteger(Number(schedule.rate_minor))) throw new InventoryError('INVALID_GRID', 422);
      const start = minute(schedule.opening), end = minute(schedule.closing, true);
      if (end <= start || (end - start) % schedule.slot_minutes !== 0) throw new InventoryError('INVALID_GRID', 422);
      const existing = (await client.query<{ configuration_version: number }>(
        'SELECT DISTINCT configuration_version FROM inventory_cells WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3 AND business_date=$4',
        [scope.organizationId, slot.propertyId, slot.resourceId, slot.date])).rows;
      if (existing.some(row => row.configuration_version !== property.version)) throw new InventoryError('GRID_MIGRATION_REQUIRED', 409);
      await client.query(`INSERT INTO inventory_cells(organization_id,property_id,resource_id,business_date,start_minute,end_minute,configuration_version,price_minor)
        SELECT $1,$2,$3,$4,n,n+$5,$6,$7 FROM generate_series($8::int,$9::int-$5,$5) n ON CONFLICT DO NOTHING`,
        [scope.organizationId, slot.propertyId, slot.resourceId, slot.date, schedule.slot_minutes, property.version, schedule.rate_minor, start, end]);
      const cells = (await client.query<Cell>(`SELECT id::text,start_minute,end_minute,price_minor::text,resource_id,business_date::text
        FROM inventory_cells WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3 AND business_date=$4 ORDER BY start_minute FOR UPDATE`,
        [scope.organizationId, slot.propertyId, slot.resourceId, slot.date])).rows;
      result.set(key, cells);
    }
    return result;
  }
  private expand(slots: readonly CanonicalSlotRange[], days: Map<string, Cell[]>): Cell[] {
    const cells: Cell[] = [];
    for (const slot of slots) {
      const start = minute(slot.startTime), end = minute(slot.endTime, true);
      const selected = (days.get(dayKey(slot)) ?? []).filter(cell => cell.start_minute >= start && cell.end_minute <= end);
      if (!selected.length || selected[0]!.start_minute !== start || selected[selected.length - 1]!.end_minute !== end) throw new InventoryError('INVALID_SLOT', 422);
      cells.push(...selected);
    }
    if (new Set(cells.map(cell => cell.id)).size !== cells.length) throw new InventoryError('INVALID_SLOT', 422);
    return cells;
  }
  private async expire(client: PoolClient, ids: readonly string[]): Promise<number> {
    let count = 0;
    for (const id of [...new Set(ids)].sort()) {
      const expired = await client.query(`UPDATE inventory_operations SET state='expired'
        WHERE id=$1 AND state='held' AND expires_at<=clock_timestamp() RETURNING organization_id`, [id]);
      if (!expired.rowCount) continue;
      await client.query('UPDATE inventory_allocations SET active=false,released_at=now() WHERE operation_id=$1 AND active', [id]);
      await this.event(client, expired.rows[0].organization_id, id, 'hold.expired');
      count++;
    }
    return count;
  }
  private async occupants(client: PoolClient, cells: readonly Cell[], extraExpiryIds: readonly string[] = []): Promise<Map<string, Occupant>> {
    const ids = cells.map(cell => cell.id);
    const expired = await client.query<{ id: string }>(`SELECT DISTINCT o.id FROM inventory_operations o JOIN inventory_allocations a ON a.operation_id=o.id
      WHERE a.active AND a.cell_id=ANY($1::bigint[]) AND o.state='held' AND o.expires_at<=clock_timestamp()`, [ids]);
    await this.expire(client, [...expired.rows.map(row => row.id), ...extraExpiryIds]);
    const rows = (await client.query<Occupant>(`SELECT a.cell_id::text,a.operation_id,o.integration_id,COALESCE(i.provider,'staff') AS provider,o.external_reference,o.public_id,o.kind,o.state
      FROM inventory_allocations a JOIN inventory_operations o ON o.id=a.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id
      WHERE a.active AND a.cell_id=ANY($1::bigint[])`, [ids])).rows;
    return new Map(rows.map(row => [row.cell_id, row]));
  }
  private async closed(client: PoolClient, scope: InventoryScope, slot: CanonicalSlotRange): Promise<boolean> {
    const row = (await client.query<{ closed: boolean }>(`SELECT (NOT r.active OR EXISTS(
      SELECT 1 FROM inventory_day_closures d WHERE d.organization_id=r.organization_id AND d.property_id=r.property_id AND d.resource_id=r.id AND d.business_date=$4)) AS closed
      FROM resources r WHERE r.organization_id=$1 AND r.property_id=$2 AND r.id=$3`,
      [scope.organizationId, slot.propertyId, slot.resourceId, slot.date])).rows[0];
    return !row || row.closed;
  }
  private async event(client: PoolClient, organization: string, operation: string, type: string): Promise<void> {
    await client.query('INSERT INTO inventory_events(organization_id,operation_id,event_type) VALUES($1,$2,$3)', [organization, operation, type]);
  }
  private async read(client: PoolClient, scope: IntegrationScope, reference: string): Promise<Operation | undefined> {
    return (await client.query<Operation>('SELECT * FROM inventory_operations WHERE organization_id=$1 AND integration_id=$2 AND external_reference=$3',
      [scope.organizationId, scope.integrationId, reference])).rows[0];
  }
  private checkReference(reference: string): void {
    if (!reference || reference.length > 64) throw new InventoryError('BAD_REQUEST', 400);
  }
  async availability(scope: IntegrationScope, propertyId: string, date: string,applySalesPolicy=false): Promise<readonly AvailabilityCell[]> {
    return this.inTransaction(async client => {
      await this.scope(client, scope, 'inventory:read');
      validDate(date);
      const property = await this.property(client, scope, propertyId);
      const distance = (Date.parse(date) - Date.parse(businessToday())) / 86400000;
      if (distance < 0 || distance >= property.settings.bookingHorizonDays) throw new InventoryError('INVALID_SLOT', 422);
      const salesPolicy=applySalesPolicy?await readPolicy(client,scope.organizationId,propertyId,scope.environment,scope.integrationId):null;
      const resources = (await client.query<{ id: string; opening: string; closing: string; slot_minutes: number | null; cell_count: number; incompatible: boolean }>(
        `SELECT r.id,to_char(s.opening_time,'HH24:MI') AS opening,to_char(s.closing_time,'HH24:MI') AS closing,s.slot_minutes,
          count(c.id)::int AS cell_count,COALESCE(bool_or(c.configuration_version<>$4),false) AS incompatible
        FROM resources r LEFT JOIN resource_schedules s ON s.organization_id=r.organization_id AND s.property_id=r.property_id AND s.resource_id=r.id AND s.configuration_version=$4
        LEFT JOIN inventory_cells c ON c.organization_id=r.organization_id AND c.property_id=r.property_id AND c.resource_id=r.id AND c.business_date=$3
        WHERE r.organization_id=$1 AND r.property_id=$2 GROUP BY r.id,s.opening_time,s.closing_time,s.slot_minutes ORDER BY r.id`,
        [scope.organizationId, propertyId, date, property.version])).rows;
      const missing: CanonicalSlotRange[] = [];
      for (const resource of resources) {
        if (!resource.slot_minutes) throw new InventoryError('INVALID_GRID', 422);
        const duration = minute(resource.closing, true) - minute(resource.opening);
        if (duration <= 0 || duration % resource.slot_minutes) throw new InventoryError('INVALID_GRID', 422);
        if (resource.incompatible) throw new InventoryError('GRID_MIGRATION_REQUIRED', 409);
        if (resource.cell_count !== duration / resource.slot_minutes) missing.push({ propertyId, resourceId: resource.id, date, startTime: '00:00', endTime: '00:00' });
      }
      // Creation fallback locks only missing resource-days. Ordinary reads remain non-locking.
      if (missing.length) await this.days(client, scope, missing);
      const expired = await client.query<{ id: string }>(`SELECT DISTINCT o.id FROM inventory_operations o
        JOIN inventory_allocations a ON a.operation_id=o.id JOIN inventory_cells c ON c.id=a.cell_id
        WHERE c.organization_id=$1 AND c.property_id=$2 AND c.business_date=$3 AND a.active
          AND o.state='held' AND o.expires_at<=clock_timestamp()`, [scope.organizationId,propertyId,date]);
      await this.expire(client, expired.rows.map(row=>row.id));
      const rows = (await client.query<Cell & {
        public_id: string | null; external_reference: string | null; provider: string | null; status: AvailabilityCell['status'];
      }>(`SELECT c.resource_id,c.business_date::text,c.start_minute,c.end_minute,c.price_minor::text,
          o.public_id,CASE WHEN o.kind='block' THEN o.public_id ELSE o.external_reference END AS external_reference,CASE WHEN o.id IS NOT NULL THEN COALESCE(i.provider,'staff') END AS provider,
          CASE WHEN o.kind='block' THEN 'blocked' WHEN o.state='held' AND o.expires_at>clock_timestamp() THEN 'held'
            WHEN o.state='confirmed' THEN 'booked' WHEN NOT r.active OR d.resource_id IS NOT NULL THEN 'closed' ELSE 'available' END AS status
        FROM inventory_cells c JOIN resources r ON r.organization_id=c.organization_id AND r.property_id=c.property_id AND r.id=c.resource_id
        LEFT JOIN inventory_day_closures d ON d.organization_id=c.organization_id AND d.property_id=c.property_id AND d.resource_id=c.resource_id AND d.business_date=c.business_date
        LEFT JOIN inventory_allocations a ON a.cell_id=c.id AND a.active
        LEFT JOIN inventory_operations o ON o.id=a.operation_id
        LEFT JOIN partner_integrations i ON i.id=o.integration_id
        WHERE c.organization_id=$1 AND c.property_id=$2 AND c.business_date=$3 AND c.configuration_version=$4 ORDER BY c.resource_id,c.start_minute`,
        [scope.organizationId,propertyId,date,property.version])).rows;
      return rows.map(row => {
        const priceMinor = Number(row.price_minor);
        if (!Number.isSafeInteger(priceMinor)) throw new InventoryError('INVALID_GRID',422);
        return { propertyId,resourceId:row.resource_id,date,startTime:time(row.start_minute),endTime:time(row.end_minute),
          status:row.status==='available'&&salesPolicy&&!salesAllowed(salesPolicy.rules,row.resource_id,date,time(row.start_minute),time(row.end_minute))?'blocked' as const:row.status,priceMinor,...(['held','booked','blocked'].includes(row.status) && row.provider && row.external_reference
            ? {sourceChannel:row.provider,externalReference:row.external_reference} : {}) };
      });
    });
  }
  private async createBatch(commands: readonly BookingCommand[], kind: 'booking' | 'hold', responseFactory?: (id: string) => unknown,
    onCreated?: (client:PoolClient,row:Operation,command:BookingCommand)=>Promise<unknown>): Promise<Operation[]> {
    if (!commands.length || commands.length > 100) throw new InventoryError('BAD_REQUEST', 400);
    const scope = commands[0]!.scope;
    if (commands.some(command => JSON.stringify(command.scope) !== JSON.stringify(scope))) throw new InventoryError('FORBIDDEN', 403);
    const normalized = commands.map(command => {
      this.checkReference(command.externalReference);
      if (kind === 'hold' && (!Number.isInteger(command.holdSeconds) || command.holdSeconds! < 1 || command.holdSeconds! > 3600)) throw new InventoryError('HOLD_POLICY_REQUIRED', 422);
      if (command.payment && (!Number.isSafeInteger(command.payment.amountMinor) || command.payment.amountMinor < 0 || command.payment.currency !== 'INR' || command.payment.collectedBy !== scope.provider)) throw new InventoryError('BAD_REQUEST', 400);
      return { ...command, slots: canonicalSlots(command.slots) };
    });
    if (new Set(normalized.map(command => command.externalReference)).size !== normalized.length) throw new InventoryError('BAD_REQUEST', 400);
    canonicalSlots(normalized.flatMap(command => command.slots));
    return this.inTransaction(async client => {
      await this.scope(client, scope, 'inventory:write');
      await this.locks(client, normalized.map(command => 'reference:' + scope.integrationId + ':' + command.externalReference));
      const previous = await Promise.all(normalized.map(command => this.read(client, scope, command.externalReference)));
      for (let i = 0; i < normalized.length; i++) {
        const old = previous[i], command = normalized[i]!;
        if (old && (old.kind !== kind || old.request_hash !== fingerprint(kind, command.slots))) throw new InventoryError('IDEMPOTENCY_CONFLICT', 409);
        for (const slot of command.slots) await this.property(client, scope, slot.propertyId);
      }
      const fresh = normalized.filter((_, index) => !previous[index]);
      const policies=new Map<string,Awaited<ReturnType<typeof readPolicy>>>();
      for(const p of [...new Set(fresh.flatMap(c=>c.slots.map(s=>s.propertyId)))].sort())policies.set(p,await readPolicy(client,scope.organizationId,p,scope.environment,scope.integrationId));
      const days = fresh.length ? await this.days(client, scope, fresh.flatMap(command => command.slots)) : new Map<string, Cell[]>();
      const occupied = await this.occupants(client, [...days.values()].flat(), previous.filter((row): row is Operation => Boolean(row)).map(row => row.id));
      // Expiry may have changed a replayed hold; do not report an elapsed hold as live.
      for (let index = 0; index < previous.length; index++) {
        if (previous[index]) previous[index] = await this.read(client, scope, normalized[index]!.externalReference);
      }
      if (fresh.length && previous.some(row => row && row.state !== (kind === 'hold' ? 'held' : 'confirmed'))) {
        throw new InventoryError('OPERATION_TERMINAL', 409);
      }
      const unavailable: Array<CanonicalSlotRange & {status:AvailabilityCell['status'];sourceChannel?:string}> = [];
      for (const command of fresh) for (const slot of command.slots) {
        const owner=this.expand([slot],days).map(cell=>occupied.get(cell.id)).find(Boolean);
        if(owner)unavailable.push({...slot,status:owner.kind==='block'?'blocked':owner.state==='held'?'held':'booked',sourceChannel:owner.provider});
        else if(await this.closed(client,scope,slot))unavailable.push({...slot,status:'closed'});
        else if(!salesAllowed(policies.get(slot.propertyId)!.rules,slot.resourceId,slot.date,slot.startTime,slot.endTime))unavailable.push({...slot,status:'blocked'});
      }
      if (unavailable.length) throw new InventoryError('SLOT_UNAVAILABLE', 409, unavailable);
      const output: Operation[] = [];
      for (let index = 0; index < normalized.length; index++) {
        const old = previous[index], command = normalized[index]!;
        if (old) { output.push(old); continue; }
        const id = randomUUID();
        const row = (await client.query<Operation>(`INSERT INTO inventory_operations(id,public_id,organization_id,integration_id,external_reference,kind,state,request_hash,slots,payment,expires_at)
          VALUES($1::uuid,$1::text,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $5='hold' THEN clock_timestamp()+($10::int*interval '1 second') ELSE NULL END) RETURNING *`,
          [id, scope.organizationId, scope.integrationId, command.externalReference, kind, kind === 'hold' ? 'held' : 'confirmed',
            fingerprint(kind, command.slots), JSON.stringify(command.slots), command.payment ? JSON.stringify(command.payment) : null, command.holdSeconds ?? null])).rows[0]!;
        for (const slot of command.slots) {
          for (const cell of this.expand([slot], days)) await client.query('INSERT INTO inventory_allocations(organization_id,property_id,cell_id,operation_id) VALUES($1,$2,$3,$4)',
            [scope.organizationId, slot.propertyId, cell.id, id]);
        }
        if (responseFactory) {
          row.wire_response = responseFactory(id);
          await client.query('UPDATE inventory_operations SET wire_response=$2,customer=$3 WHERE id=$1',
            [id,JSON.stringify(row.wire_response),command.customer ? JSON.stringify(command.customer) : null]);
        }
        await client.query('UPDATE inventory_operations SET sales_policy_versions=$2 WHERE id=$1',[row.id,Object.fromEntries([...policies].map(([p,v])=>[p,v.version]))]);
        if(onCreated){
          row.wire_response=await onCreated(client,row,command);
          await client.query('UPDATE inventory_operations SET wire_response=$2,customer=$3,provider_metadata=$4 WHERE id=$1',
            [id,JSON.stringify(row.wire_response),command.customer?JSON.stringify(command.customer):null,command.providerMetadata?JSON.stringify(command.providerMetadata):null]);
        }
        await this.event(client, scope.organizationId, id, kind === 'hold' ? 'hold.created' : 'booking.confirmed');
        output.push(row);
      }
      return output;
    });
  }
  async createBooking(command: BookingCommand): Promise<BookingResult> {
    return (await this.createBookings([command]))[0]!;
  }
  async createStaffBooking(s:StaffScope,input:{propertyId:string;reference:string;quoteId:string;amountMinor:number;currency:string;payment?:Split;customer:{name:string;mobile:string}}){
    const hash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
    return this.inTransaction(async client=>{
      await client.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[s.organizationId]);
      const actor=(await client.query(`SELECT u.owner FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id WHERE u.id=$1 AND u.organization_id=$2 AND u.active
       AND ss.token_hash=$3 AND ss.environment=$4 AND ss.revoked_at IS NULL AND ss.expires_at>now()`,[s.userId,s.organizationId,s.sessionHash,this.config.environment])).rows[0];
      if(!actor)throw new InventoryError('FORBIDDEN',403);
      if(!actor.owner&&!(await client.query('SELECT 1 FROM staff_assignments WHERE user_id=$1 AND property_id=$2',[s.userId,input.propertyId])).rowCount)throw new InventoryError('FORBIDDEN',403);
      const scope:InventoryScope={organizationId:s.organizationId,propertyIds:[input.propertyId],staff:true};
      const property=await this.property(client,scope,input.propertyId);
      await this.locks(client,['staff-reference:'+s.organizationId+':'+input.propertyId+':'+input.reference]);
      const old=(await client.query(`SELECT o.id,o.state,p.request_hash FROM inventory_operations o JOIN staff_booking_prices p ON p.operation_id=o.id
       WHERE o.organization_id=$1 AND o.staff_property_id=$2 AND o.integration_id IS NULL AND o.staff_environment=$4 AND o.external_reference=$3 AND o.staff_source='walk_in'`,[s.organizationId,input.propertyId,input.reference,this.config.environment])).rows[0];
      if(old){if(old.request_hash!==hash)throw new InventoryError('IDEMPOTENCY_CONFLICT',409);return{bookingId:old.id,status:old.state,replay:true};}
      if(!property.settings.modules.offlineBookings)throw new InventoryError('OFFLINE_BOOKINGS_DISABLED',403);
      const quote=(await client.query('SELECT * FROM local_pricing_quotes WHERE id=$1 AND organization_id=$2 AND property_id=$3 FOR UPDATE',[input.quoteId,s.organizationId,input.propertyId])).rows[0];
      if(!quote)throw new InventoryError('QUOTE_NOT_FOUND',404);
      if(new Date(quote.expires_at).getTime()<=Date.now()||quote.config_version!==property.version)throw new InventoryError('QUOTE_REFRESH_REQUIRED',409);
      if(input.currency!==quote.currency||!Number.isSafeInteger(input.amountMinor)||input.amountMinor<Number(quote.total_minor))throw new InventoryError('PRICE_BELOW_MINIMUM',422);
      for(const e of quote.entries){const rate=await resolveLocalRate(client,s.organizationId,input.propertyId,e.resourceId,e.sport,e.date);if(!rate||rate.version!==e.rateVersion||rate.source!==(e.rateSource??'resource'))throw new InventoryError('QUOTE_REFRESH_REQUIRED',409);
       if(!(await client.query('SELECT 1 FROM resource_sports WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3 AND sport=$4',[s.organizationId,input.propertyId,e.resourceId,e.sport])).rowCount)throw new InventoryError('RESOURCE_NOT_FOUND',404);}
      const slots=canonicalSlots(quote.entries.map((e:{resourceId:string;date:string;startTime:string;endTime:string})=>({propertyId:input.propertyId,resourceId:e.resourceId,date:e.date,startTime:e.startTime,endTime:e.endTime})));
      const days=await this.days(client,scope,slots),cells=this.expand(slots,days),owners=await this.occupants(client,cells);
      if(owners.size)throw new InventoryError('SLOT_UNAVAILABLE',409);
      for(const slot of slots)if(await this.closed(client,scope,slot))throw new InventoryError('SLOT_UNAVAILABLE',409);
      const id=randomUUID();await client.query(`INSERT INTO inventory_operations(id,public_id,organization_id,integration_id,external_reference,kind,state,request_hash,slots,customer,staff_property_id,staff_actor_id,staff_environment)
       VALUES($1::uuid,$1::text,$2,NULL,$3,'booking','confirmed',$4,$5,$6,$7,$8,$9)`,[id,s.organizationId,input.reference,fingerprint('booking',slots),JSON.stringify(slots),JSON.stringify(input.customer),input.propertyId,s.userId,this.config.environment]);
      for(const slot of slots)for(const cell of this.expand([slot],days))await client.query('INSERT INTO inventory_allocations(organization_id,property_id,cell_id,operation_id) VALUES($1,$2,$3,$4)',[s.organizationId,slot.propertyId,cell.id,id]);
      await client.query('INSERT INTO staff_booking_prices(operation_id,quote_id,minimum_minor,charged_minor,currency,config_version,entries,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,quote.id,quote.total_minor,input.amountMinor,input.currency,quote.config_version,JSON.stringify(quote.entries),hash]);
      await collectInline(client,s,input.propertyId,'walk_in',id,input.amountMinor,input.payment);
      await this.event(client,s.organizationId,id,'booking.confirmed');return{bookingId:id,status:'confirmed',replay:false};
    });
  }
  async createDistrictBooking(s:StaffScope,input:{propertyId:string;reference:string;slots:{resourceId:string;date:string;startTime:string;endTime:string}[];customer:{name:string;mobile:string};reportedMinor:number|null;notificationSource:'app'|'email'}){
    const slots=canonicalSlots(input.slots.map(slot=>({...slot,propertyId:input.propertyId})));
    const hash=createHash('sha256').update(JSON.stringify({...input,slots})).digest('hex');
    return this.inTransaction(async client=>{
      const scope=await this.staffAccess(client,s,input.propertyId),property=await this.property(client,scope,input.propertyId);
      await this.locks(client,['staff-reference:'+s.organizationId+':'+input.propertyId+':district:'+input.reference]);
      const old=(await client.query(`SELECT o.id,o.state,d.request_hash FROM inventory_operations o JOIN district_booking_details d ON d.operation_id=o.id WHERE o.organization_id=$1 AND o.staff_property_id=$2 AND o.staff_environment=$3 AND o.staff_source='district' AND o.external_reference=$4`,[s.organizationId,input.propertyId,this.config.environment,input.reference])).rows[0];
      if(old){if(old.request_hash!==hash)throw new InventoryError('IDEMPOTENCY_CONFLICT',409);return{bookingId:old.id,status:old.state,replay:true};}
      if(!property.settings.modules.offlineBookings)throw new InventoryError('OFFLINE_BOOKINGS_DISABLED',403);
      const advisory=await readPolicy(client,s.organizationId,input.propertyId,this.config.environment,'district-manual'),outsideSalesPolicy=slots.some(slot=>!salesAllowed(advisory.rules,slot.resourceId,slot.date,slot.startTime,slot.endTime));
      const days=await this.days(client,scope,slots),cells=this.expand(slots,days),owners=await this.occupants(client,cells);
      if(owners.size)throw new InventoryError('SLOT_UNAVAILABLE',409);
      for(const slot of slots)if(await this.closed(client,scope,slot))throw new InventoryError('SLOT_UNAVAILABLE',409);
      const id=randomUUID();await client.query(`INSERT INTO inventory_operations(id,public_id,organization_id,external_reference,kind,state,request_hash,slots,customer,staff_property_id,staff_actor_id,staff_environment,staff_source) VALUES($1::uuid,$1::text,$2,$3,'booking','confirmed',$4,$5,$6,$7,$8,$9,'district')`,[id,s.organizationId,input.reference,fingerprint('booking',slots),JSON.stringify(slots),JSON.stringify(input.customer),input.propertyId,s.userId,this.config.environment]);
      for(const cell of cells)await client.query('INSERT INTO inventory_allocations(organization_id,property_id,cell_id,operation_id) VALUES($1,$2,$3,$4)',[s.organizationId,input.propertyId,cell.id,id]);
      await client.query('INSERT INTO district_booking_details(operation_id,reported_minor,notification_source,request_hash) VALUES($1,$2,$3,$4)',[id,input.reportedMinor,input.notificationSource,hash]);
      await this.event(client,s.organizationId,id,'booking.confirmed');
      await client.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'district.booking.created',$3)",[s.organizationId,s.userId,input.propertyId]);
      return{bookingId:id,status:'confirmed',replay:false,outsideSalesPolicy};
    });
  }
  async districtList(s:StaffScope,p:string,after:string,limit:number){return this.inTransaction(async client=>{
    const scope=await this.staffAccess(client,s,p);await this.property(client,scope,p);
    const rows=(await client.query(`SELECT o.id,o.external_reference,o.state,o.slots,o.created_at,d.* FROM inventory_operations o JOIN district_booking_details d ON d.operation_id=o.id WHERE o.organization_id=$1 AND o.staff_property_id=$2 AND o.staff_environment=$3 AND o.staff_source='district' AND ($4::uuid IS NULL OR o.id>$4::uuid) ORDER BY o.id LIMIT $5`,[s.organizationId,p,this.config.environment,after||null,limit+1])).rows;
    return{bookings:rows.slice(0,limit).map(r=>({bookingId:r.id,reference:r.external_reference,status:r.state,slots:r.slots,createdAt:r.created_at,notificationSource:r.notification_source,reviewState:r.review_state,reviewVersion:r.review_version,...(scope.canManage?{reportedMinor:r.reported_minor===null?null:Number(r.reported_minor),currency:r.currency,reviewNote:r.review_note,cancellationReason:r.cancellation_reason,reviewedAt:r.reviewed_at,cancelledAt:r.cancelled_at}:{})})),nextCursor:rows.length>limit?rows[limit-1].id:null};
  });}
  async districtReview(s:StaffScope,id:string,input:{expectedVersion:number;state:'needs_review'|'checked'|'unresolved';note:string}){return this.inTransaction(async client=>{
    const row=(await client.query("SELECT staff_property_id FROM inventory_operations WHERE id=$1 AND organization_id=$2 AND staff_environment=$3 AND staff_source='district'",[id,s.organizationId,this.config.environment])).rows[0];if(!row)throw new InventoryError('BOOKING_NOT_FOUND',404);
    await this.staffAccess(client,s,row.staff_property_id,true);
    const changed=await client.query('UPDATE district_booking_details SET review_state=$2,review_note=$3,review_version=review_version+1,reviewed_by=$4,reviewed_at=now() WHERE operation_id=$1 AND review_version=$5 RETURNING review_version',[id,input.state,input.note,s.userId,input.expectedVersion]);if(!changed.rowCount)throw new InventoryError('REVIEW_VERSION_CHANGED',409);
    await client.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'district.review.updated',$3)",[s.organizationId,s.userId,row.staff_property_id]);return{version:changed.rows[0].review_version};
  });}
  async staffBookingDetail(s:StaffScope,id:string){
    const row=(await this.pool.query(`SELECT o.id AS "bookingId",o.state AS status,o.staff_property_id AS "propertyId",o.slots,o.created_at AS "createdAt"
     FROM inventory_operations o WHERE o.id=$1 AND o.organization_id=$2 AND o.integration_id IS NULL AND o.staff_environment=$3
     AND EXISTS(SELECT 1 FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id WHERE u.id=$4 AND u.active AND ss.token_hash=$5
      AND ss.revoked_at IS NULL AND ss.expires_at>now() AND ss.environment=$3
      AND (u.owner OR EXISTS(SELECT 1 FROM staff_assignments a WHERE a.user_id=u.id AND a.property_id=o.staff_property_id)))`,[id,s.organizationId,this.config.environment,s.userId,s.sessionHash])).rows[0];
    if(!row)throw new InventoryError('BOOKING_NOT_FOUND',404);return row;
  }
  private async staffAccess(client:PoolClient,s:StaffScope,p:string,admin=false){
    await client.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[s.organizationId]);
    const actor=(await client.query(`SELECT u.owner FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id WHERE u.id=$1 AND u.organization_id=$2 AND u.active
     AND ss.token_hash=$3 AND ss.environment=$4 AND ss.revoked_at IS NULL AND ss.expires_at>now()`,[s.userId,s.organizationId,s.sessionHash,this.config.environment])).rows[0];
    const assignment=(await client.query('SELECT role FROM staff_assignments WHERE user_id=$1 AND property_id=$2',[s.userId,p])).rows[0];
    if(!actor||(!actor.owner&&(!assignment||(admin&&assignment.role!=='manager'))))throw new InventoryError('FORBIDDEN',403);
    return{organizationId:s.organizationId,propertyIds:[p],staff:true as const,canManage:actor.owner||assignment?.role==='manager'};
  }
  async staffBookingRegister(s:StaffScope,q:{propertyId:string;from:string;to:string;resourceId:string;source:string;status:string;reference:string;page:number;limit:number}){
    validDate(q.from);validDate(q.to);if(q.from>q.to||(Date.parse(q.to)-Date.parse(q.from))/86400000>365)throw new InventoryError('INVALID_SLOT',422);
    return this.inTransaction(async client=>{const scope=await this.staffAccess(client,s,q.propertyId);await this.property(client,scope,q.propertyId);
      const resources=(await client.query('SELECT id,COALESCE(tracking_code,name) AS name FROM resources WHERE organization_id=$1 AND property_id=$2',[s.organizationId,q.propertyId])).rows;
      if(q.resourceId&&!resources.some(r=>r.id===q.resourceId))throw new InventoryError('INVALID_SLOT',422);
      const rows=(await client.query(`WITH scoped AS (
        SELECT o.id,o.external_reference,pi.playo_booking_id,pi.external_order_id,pi.external_booking_id,o.slots,o.created_at,o.expires_at,CASE WHEN o.state='held' AND o.expires_at<=clock_timestamp() THEN 'expired' ELSE o.state END AS status,
         COALESCE(i.provider,CASE WHEN o.staff_source='district' THEN 'district' ELSE 'staff' END) AS source
        FROM inventory_operations o LEFT JOIN partner_integrations i ON i.id=o.integration_id
        LEFT JOIN playo_entry_identities pi ON i.provider='playo' AND pi.organization_id=o.organization_id AND pi.integration_id=o.integration_id AND pi.property_id=$2 AND pi.operation_id=o.id AND pi.playo_order_id=o.external_reference
        WHERE o.organization_id=$1 AND COALESCE(i.environment,o.staff_environment)=$3 AND o.kind IN ('booking','hold')
        AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId'=$2::text AND x->>'date' BETWEEN $4 AND $5 AND ($6='' OR x->>'resourceId'=$6))
        AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId' IS DISTINCT FROM $2::text)
      ) SELECT * FROM scoped WHERE ($7='' OR source=$7) AND ($8='' OR status=$8)
       AND ($9='' OR position(lower($9) in lower(external_reference))>0 OR position(lower($9) in id::text)>0 OR position(lower($9) in lower(playo_booking_id))>0 OR position(lower($9) in lower(external_order_id))>0 OR position(lower($9) in lower(external_booking_id))>0)
       ORDER BY created_at DESC,id DESC LIMIT $10 OFFSET $11`,[s.organizationId,q.propertyId,this.config.environment,q.from,q.to,q.resourceId,q.source,q.status,q.reference,q.limit+1,(q.page-1)*q.limit])).rows;
      return{page:q.page,hasNext:rows.length>q.limit,bookings:rows.slice(0,q.limit).map(r=>({id:r.id,reference:r.external_reference,partnerOrderReference:r.source==='playo'?r.external_reference:null,partnerBookingId:r.source==='playo'?r.playo_booking_id??null:['khelomore','district'].includes(r.source)?r.external_reference:null,play360BookingId:r.source==='playo'?r.external_booking_id??null:r.id,play360ReservationId:r.external_order_id??null,referenceManuallyEntered:r.source==='district',status:r.status,source:r.source,createdAt:r.created_at,expiresAt:r.expires_at,slots:r.slots.map((slot:CanonicalSlotRange)=>({resourceId:slot.resourceId,resourceName:resources.find(x=>x.id===slot.resourceId)?.name??slot.resourceId,date:slot.date,startTime:slot.startTime,endTime:slot.endTime}))}))};
    });
  }
  async staffRecentBookings(s:StaffScope,propertyId:string,limit=8){
    return this.inTransaction(async client=>{const scope=await this.staffAccess(client,s,propertyId);await this.property(client,scope,propertyId);
      const rows=(await client.query(`SELECT o.id,o.state,o.slots,COALESCE(i.provider,CASE WHEN o.staff_source='district' THEN 'district' ELSE 'staff' END) AS source,COALESCE(ev.confirmed,o.created_at) AS confirmed_at
        FROM inventory_operations o LEFT JOIN partner_integrations i ON i.id=o.integration_id
        LEFT JOIN LATERAL(SELECT min(created_at) AS confirmed FROM inventory_events WHERE operation_id=o.id AND event_type='booking.confirmed') ev ON true
        WHERE o.organization_id=$1 AND COALESCE(i.environment,o.staff_environment)=$3 AND o.kind IN ('booking','hold') AND (o.kind='booking' OR ev.confirmed IS NOT NULL)
        AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId'=$2::text)
        AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId' IS DISTINCT FROM $2::text)
        ORDER BY COALESCE(ev.confirmed,o.created_at) DESC,o.id DESC LIMIT $4`,[s.organizationId,propertyId,this.config.environment,limit])).rows;
      const resources=(await client.query('SELECT id,COALESCE(tracking_code,name) AS name FROM resources WHERE organization_id=$1 AND property_id=$2',[s.organizationId,propertyId])).rows;
      return{bookings:rows.map(r=>({id:r.id,status:r.state,source:r.source,confirmedAt:r.confirmed_at,slots:r.slots.map((slot:CanonicalSlotRange)=>({resourceId:slot.resourceId,resourceName:resources.find(x=>x.id===slot.resourceId)?.name??slot.resourceId,date:slot.date,startTime:slot.startTime,endTime:slot.endTime}))}))};
    });
  }
  async staffCalendar(s:StaffScope,p:string,date:string){validDate(date);return this.inTransaction(async client=>{
    const scope=await this.staffAccess(client,s,p),property=await this.property(client,scope,p);
    const distance=(Date.parse(date)-Date.parse(businessToday()))/86400000;if(distance<0||distance>=property.settings.bookingHorizonDays)throw new InventoryError('INVALID_SLOT',422);
    const resources=(await client.query('SELECT id FROM resources WHERE organization_id=$1 AND property_id=$2 ORDER BY id',[s.organizationId,p])).rows;
    if(resources.length)await this.days(client,scope,resources.map(r=>({propertyId:p,resourceId:r.id,date,startTime:'00:00',endTime:'00:00'})));
    const rows=(await client.query(`SELECT c.resource_id,c.start_minute,c.end_minute,o.id AS operation_id,
     CASE WHEN NOT r.active OR d.resource_id IS NOT NULL THEN 'closed' WHEN o.state='blocked' THEN 'blocked'
      WHEN o.state='confirmed' THEN 'booked' WHEN o.state='held' AND o.expires_at>clock_timestamp() THEN 'held' ELSE 'available' END AS status,
     CASE WHEN o.id IS NOT NULL THEN COALESCE(i.provider,CASE WHEN o.staff_source='district' THEN 'district' ELSE 'staff' END) END AS source
     FROM inventory_cells c JOIN resources r ON r.organization_id=c.organization_id AND r.property_id=c.property_id AND r.id=c.resource_id
     LEFT JOIN inventory_day_closures d ON d.organization_id=c.organization_id AND d.property_id=c.property_id AND d.resource_id=c.resource_id AND d.business_date=c.business_date
     LEFT JOIN inventory_allocations a ON a.cell_id=c.id AND a.active LEFT JOIN inventory_operations o ON o.id=a.operation_id
     LEFT JOIN partner_integrations i ON i.id=o.integration_id WHERE c.organization_id=$1 AND c.property_id=$2 AND c.business_date=$3 AND c.configuration_version=$4
     ORDER BY c.resource_id,c.start_minute`,[s.organizationId,p,date,property.version])).rows;
    return{propertyId:p,date,cells:rows.map(r=>({resourceId:r.resource_id,startTime:time(r.start_minute),endTime:time(r.end_minute),status:r.status,operationId:r.operation_id,source:r.source}))};
  });}
  async staffBlock(s:StaffScope,input:{propertyId:string;reference:string;slots:CanonicalSlotRange[]}){
    const slots=canonicalSlots(input.slots);if(slots.some(slot=>slot.propertyId!==input.propertyId))throw new InventoryError('FORBIDDEN',403);
    return this.inTransaction(async client=>{
      const scope=await this.staffAccess(client,s,input.propertyId,true),property=await this.property(client,scope,input.propertyId);
      await this.locks(client,['staff-reference:'+s.organizationId+':'+input.propertyId+':'+input.reference]);
      const old=(await client.query(`SELECT id,state,kind,request_hash FROM inventory_operations WHERE organization_id=$1 AND staff_property_id=$2 AND staff_environment=$3 AND staff_source='walk_in' AND external_reference=$4`,[s.organizationId,input.propertyId,this.config.environment,input.reference])).rows[0];
      if(old){if(old.kind!=='block'||old.request_hash!==fingerprint('block',slots))throw new InventoryError('IDEMPOTENCY_CONFLICT',409);return{blockId:old.id,status:old.state,replay:true};}
      if(!property.settings.modules.staffBlocks)throw new InventoryError('STAFF_BLOCKS_DISABLED',403);
      const days=await this.days(client,scope,slots),cells=this.expand(slots,days),owners=await this.occupants(client,cells);
      if(owners.size)throw new InventoryError('SLOT_UNAVAILABLE',409);for(const slot of slots)if(await this.closed(client,scope,slot))throw new InventoryError('SLOT_UNAVAILABLE',409);
      const id=randomUUID();await client.query(`INSERT INTO inventory_operations(id,public_id,organization_id,integration_id,external_reference,kind,state,request_hash,slots,staff_property_id,staff_actor_id,staff_environment)
       VALUES($1::uuid,$1::text,$2,NULL,$3,'block','blocked',$4,$5,$6,$7,$8)`,[id,s.organizationId,input.reference,fingerprint('block',slots),JSON.stringify(slots),input.propertyId,s.userId,this.config.environment]);
      for(const slot of slots)for(const cell of this.expand([slot],days))await client.query('INSERT INTO inventory_allocations(organization_id,property_id,cell_id,operation_id) VALUES($1,$2,$3,$4)',[s.organizationId,slot.propertyId,cell.id,id]);
      await client.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'block.created',$3)",[s.organizationId,s.userId,input.propertyId]);
      await this.event(client,s.organizationId,id,'block.created');return{blockId:id,status:'blocked',replay:false};
    });
  }
  async staffCleanup(s:StaffScope,id:string,kind:'booking'|'block',reason?:string){
    return this.inTransaction(async client=>{
      const candidate=(await client.query('SELECT staff_property_id,staff_source,slots FROM inventory_operations WHERE id=$1 AND organization_id=$2 AND integration_id IS NULL AND staff_environment=$3 AND kind=$4',[id,s.organizationId,this.config.environment,kind])).rows[0];if(!candidate)throw new InventoryError('BOOKING_NOT_FOUND',404);
      await this.staffAccess(client,s,candidate.staff_property_id,true);
      await this.locks(client,candidate.slots.map((slot:CanonicalSlotRange)=>'cell-day:'+s.organizationId+':'+dayKey(slot)));
      const row=(await client.query('SELECT state FROM inventory_operations WHERE id=$1 FOR UPDATE',[id])).rows[0],terminal=kind==='booking'?'cancelled':'released';
      if(row.state===terminal)return{id,status:terminal,replay:true};
      if(candidate.staff_source==='district'&&!reason?.trim())throw new InventoryError('CANCELLATION_REASON_REQUIRED',400);
      if(row.state!==(kind==='booking'?'confirmed':'blocked'))throw new InventoryError('OPERATION_TERMINAL',409);
      await client.query('UPDATE inventory_allocations SET active=false,released_at=now() WHERE operation_id=$1 AND active',[id]);
      await client.query('UPDATE inventory_operations SET state=$2 WHERE id=$1',[id,terminal]);
      if(candidate.staff_source==='district')await client.query("UPDATE district_booking_details SET cancellation_reason=$2,cancelled_by=$3,cancelled_at=now(),review_state='needs_review',review_version=review_version+1 WHERE operation_id=$1",[id,reason,s.userId]);
      const event=kind==='booking'?'booking.cancelled':'block.released';await this.event(client,s.organizationId,id,event);
      await client.query('INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,$3,$4)',[s.organizationId,s.userId,event,candidate.staff_property_id]);return{id,status:terminal,replay:false};
    });
  }
  async createProviderEntries<T>(commands:readonly BookingCommand[],kind:'booking'|'hold',writer:(client:PoolClient,operationId:string,command:BookingCommand)=>Promise<T>):Promise<readonly {id:string;state:string;receipt:T}[]>{
    const rows=await this.createBatch(commands,kind,undefined,(client,row,command)=>writer(client,row.id,command));
    if(rows.some(row=>['cancelled','expired'].includes(row.state)))throw new InventoryError('OPERATION_TERMINAL',409);
    if(rows.some(row=>!row.wire_response))throw new InventoryError('RECEIPT_UNAVAILABLE',503);
    return rows.map(row=>({id:row.id,state:row.state,receipt:row.wire_response as T}));
  }
  async createBookingReceipt<T>(command: BookingCommand, responseFactory: (id: string) => T): Promise<{ response: T; replay: boolean }> {
    let created = false;
    const row = (await this.createBatch([command], 'booking', id => { created = true; return responseFactory(id); }))[0]!;
    if (row.state !== 'confirmed') throw new InventoryError('BOOKING_CANCELLED',409);
    if (!row.wire_response) throw new InventoryError('RECEIPT_UNAVAILABLE',503);
    return {response:row.wire_response as T,replay:!created};
  }
  async createBookings(commands: readonly BookingCommand[]): Promise<readonly BookingResult[]> {
    return (await this.createBatch(commands, 'booking')).map(operation => ({ bookingId: operation.public_id, status: operation.state === 'cancelled' ? 'cancelled' : 'confirmed' }));
  }
  async reserve(command: BookingCommand): Promise<HoldResult> { return (await this.reserveBatch([command]))[0]!; }
  async reserveBatch(commands: readonly BookingCommand[]): Promise<readonly HoldResult[]> {
    return (await this.createBatch(commands, 'hold')).map(operation => ({ orderId: operation.public_id, status: operation.state as HoldResult['status'] }));
  }

  private async transition(scope: IntegrationScope, references: readonly string[], action: 'confirm' | 'cancelBooking' | 'cancelOrder',
    onTransition?:(client:PoolClient,rows:readonly Operation[])=>Promise<void>): Promise<Operation[]> {
    if (!references.length || references.length > 100 || new Set(references).size !== references.length) throw new InventoryError('BAD_REQUEST', 400);
    return this.inTransaction(async client => {
      await this.scope(client, scope, 'inventory:write');
      if (action === 'cancelBooking') {
        references.forEach(reference => this.checkReference(reference));
        // Serialize with an in-flight create before deciding that a reference is unknown.
        await this.locks(client, references.map(reference => 'reference:' + scope.integrationId + ':' + reference));
      }
      const rows: Operation[] = [];
      for (const reference of references) {
        this.checkReference(reference);
        const row = action === 'cancelBooking' ? await this.read(client, scope, reference) :
          (await client.query<Operation>('SELECT * FROM inventory_operations WHERE organization_id=$1 AND integration_id=$2 AND public_id=$3 AND kind=$4',
            [scope.organizationId, scope.integrationId, reference, 'hold'])).rows[0];
        if (!row || (action === 'cancelBooking' && row.kind === 'block')) throw new InventoryError('BOOKING_NOT_FOUND', 404);
        for (const slot of row.slots) await this.property(client, scope, slot.propertyId);
        rows.push(row);
      }
      await this.locks(client, rows.map(row => 'reference:' + scope.integrationId + ':' + row.external_reference));
      await this.locks(client, rows.flatMap(row => row.slots.map(slot => 'cell-day:' + scope.organizationId + ':' + dayKey(slot))));
      // All operation row locks use a stable order, including the expiry path.
      const current = (await client.query<Operation>('SELECT * FROM inventory_operations WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE', [rows.map(row => row.id)])).rows;
      for (const row of current) {
        if (action === 'confirm') {
          if (row.state === 'confirmed') continue;
          const changed = await client.query(`UPDATE inventory_operations SET state='confirmed'
            WHERE id=$1 AND state='held' AND expires_at>clock_timestamp() RETURNING id`, [row.id]);
          if (!changed.rowCount) throw new InventoryError('ORDER_NOT_CONFIRMABLE', 409);
          await this.event(client, scope.organizationId, row.id, 'booking.confirmed');
        } else if (!['cancelled','expired'].includes(row.state)) {
          await client.query("UPDATE inventory_operations SET state='cancelled' WHERE id=$1", [row.id]);
          await client.query('UPDATE inventory_allocations SET active=false,released_at=now() WHERE operation_id=$1 AND active', [row.id]);
          await this.event(client, scope.organizationId, row.id, 'booking.cancelled');
        }
      }
      const final=(await client.query<Operation>('SELECT * FROM inventory_operations WHERE id=ANY($1::uuid[])', [rows.map(row => row.id)])).rows.sort((a,b) => rows.findIndex(row => row.id === a.id) - rows.findIndex(row => row.id === b.id));
      if(onTransition)await onTransition(client,final);
      return final;
    });
  }
  async confirm(scope: IntegrationScope, orderIds: readonly string[]): Promise<readonly BookingResult[]> {
    return (await this.transition(scope, orderIds, 'confirm')).map(row => ({ bookingId: row.public_id, status: 'confirmed' }));
  }
  async transitionProviderEntries<T>(scope:IntegrationScope,refs:readonly string[],action:'confirm'|'cancelBooking'|'cancelOrder',writer:(client:PoolClient,operationIds:readonly string[])=>Promise<T>):Promise<T>{
    let response!:T;
    await this.transition(scope,refs,action,async(client,rows)=>{response=await writer(client,rows.map(row=>row.id));});
    return response;
  }
  async cancelBooking(scope: IntegrationScope, reference: string): Promise<BookingResult> {
    const row = (await this.transition(scope, [reference], 'cancelBooking'))[0]!;
    return { bookingId: row.public_id, status: 'cancelled' };
  }
  async cancelOrder(scope: IntegrationScope, orderIds: readonly string[]): Promise<void> { await this.transition(scope, orderIds, 'cancelOrder'); }
  async cancelBookings(scope: IntegrationScope, references: readonly string[]): Promise<void> { await this.transition(scope, references, 'cancelBooking'); }
  async expireHolds(limit = 100): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new InventoryError('BAD_REQUEST', 400);
    return this.inTransaction(async client => {
      const candidates=(await client.query<{id:string;organization_id:string;slots:CanonicalSlotRange[]}>(`SELECT o.id,o.organization_id,o.slots FROM inventory_operations o JOIN partner_integrations i ON i.id=o.integration_id
        WHERE i.environment=$2 AND o.state='held' AND o.expires_at<=clock_timestamp() ORDER BY o.id LIMIT $1`,[limit,this.config.environment])).rows;
      await this.locks(client,candidates.flatMap(row=>row.slots.map(slot=>'cell-day:'+row.organization_id+':'+dayKey(slot))));
      const rows = (await client.query<{ id: string }>("SELECT id FROM inventory_operations WHERE id=ANY($1::uuid[]) AND state='held' AND expires_at<=clock_timestamp() ORDER BY id FOR UPDATE SKIP LOCKED", [candidates.map(row=>row.id)])).rows;
      return this.expire(client, rows.map(row => row.id));
    });
  }
  async block(scope: IntegrationScope, slots: readonly CanonicalSlotRange[]): Promise<readonly BlockResult[]> {
    // Each original range is indivisible; the request may succeed partially.
    canonicalSlots(slots);
    return this.inTransaction(async client => {
      await this.scope(client, scope, 'inventory:write');
      const days = await this.days(client, scope, slots);
      const occupied = await this.occupants(client, [...days.values()].flat());
      const results: BlockResult[] = [];
      for (const slot of slots) {
        const cells = this.expand([slot], days);
        const owners = cells.map(cell => occupied.get(cell.id));
        const first = owners[0];
        if (first && owners.every(owner => owner?.operation_id === first.operation_id) && first.kind === 'block' && first.integration_id === scope.integrationId) {
          results.push({ slot, result: 'blocked', blockId: first.public_id }); continue;
        }
        const conflict=owners.find(Boolean);
        if (conflict || await this.closed(client, scope, slot)) {
          results.push({slot,result:'unavailable',status:conflict?(conflict.kind==='block'?'blocked':conflict.state==='held'?'held':'booked'):'closed',
            ...(conflict?{sourceChannel:conflict.provider}:{})});continue;
        }
        const id = randomUUID(), publicId = randomBytes(9).toString('hex');
        await client.query(`INSERT INTO inventory_operations(id,public_id,organization_id,integration_id,external_reference,kind,state,request_hash,slots)
          VALUES($1,$2,$3,$4,$2,'block','blocked',$5,$6)`,
          [id, publicId, scope.organizationId, scope.integrationId, fingerprint('block', [slot]), JSON.stringify([slot])]);
        for (const cell of cells) {
          await client.query('INSERT INTO inventory_allocations(organization_id,property_id,cell_id,operation_id) VALUES($1,$2,$3,$4)', [scope.organizationId, slot.propertyId, cell.id, id]);
          occupied.set(cell.id, { cell_id: cell.id, operation_id: id, integration_id: scope.integrationId, provider: scope.provider, external_reference: publicId, public_id: publicId, kind: 'block', state: 'blocked' });
        }
        await this.event(client, scope.organizationId, id, 'block.created');
        results.push({ slot, result: 'blocked', blockId: publicId });
      }
      if (!results.some(result => result.result === 'blocked')) throw new InventoryError('SLOT_UNAVAILABLE',409,results.map(result=>({...result.slot,status:result.status,sourceChannel:result.sourceChannel})));
      return results;
    });
  }
  async release(scope: IntegrationScope, slots: readonly (CanonicalSlotRange & { blockId?: string })[]): Promise<{ released: number; notFound: number }> {
    if (!slots.length || slots.length > 100) throw new InventoryError('BAD_REQUEST', 400);
    return this.inTransaction(async client => {
      await this.scope(client, scope, 'inventory:write');
      const selected: Operation[] = [];
      for (const slot of slots) {
        await this.property(client, scope, slot.propertyId);
        const rows = (await client.query<Operation>(`SELECT * FROM inventory_operations WHERE organization_id=$1 AND integration_id=$2 AND kind='block' AND state='blocked'
          AND ($3::text IS NULL OR public_id=$3)`, [scope.organizationId, scope.integrationId, slot.blockId ?? null])).rows;
        const row = rows.find(row => row.slots.every(range => scope.propertyIds.includes(range.propertyId)) &&
          row.slots[0]?.propertyId === slot.propertyId && (slot.blockId ? true : fingerprint('block', row.slots) === fingerprint('block', [slot])));
        if (row) selected.push(row);
      }
      await this.locks(client, selected.flatMap(row => row.slots.map(slot => 'cell-day:' + scope.organizationId + ':' + dayKey(slot))));
      let released = 0;
      for (const id of [...new Set(selected.map(row => row.id))].sort()) {
        const changed = await client.query("UPDATE inventory_operations SET state='released' WHERE id=$1 AND state='blocked' RETURNING id", [id]);
        if (!changed.rowCount) continue;
        await client.query('UPDATE inventory_allocations SET active=false,released_at=now() WHERE operation_id=$1 AND active', [id]);
        await this.event(client, scope.organizationId, id, 'block.released');
        released++;
      }
      return { released, notFound: slots.length - released };
    });
  }
}

