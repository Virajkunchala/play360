import {Inject,Injectable,ForbiddenException,NotFoundException,ConflictException,UnprocessableEntityException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {DATABASE} from '../database.module';
import {transaction} from '../../../../packages/database/src/connection';
import {propertyConfigSchema} from '../../../../packages/contracts/src';
import type {StaffScope} from '../identity/staff.service';
import {minute,validDate,businessToday,canonicalSlots} from '../inventory/slot-grid';
import {latestSnookerTableRate, resolveLocalRate} from './rate-resolution';
export interface QuoteEntry{resourceId:string;sport:string;date:string;startTime:string;endTime:string;}
@Injectable()
export class PricingService{
 constructor(@Inject(DATABASE)private pool:Pool){}
 async getSnookerRate(s: StaffScope, propertyId: string, resourceId: string) {
   return transaction(this.pool, db => this.snookerRateForAdmin(db, s, propertyId, resourceId), 8000);
 }

 async setSnookerRate(s: StaffScope, propertyId: string, resourceId: string,
   input: {expectedVersion: number; weekdayMinor: number | null; weekendMinor: number | null}) {
   return transaction(this.pool, async db => {
     const current = await this.snookerRateForAdmin(db, s, propertyId, resourceId);
     if (current.version !== input.expectedVersion) throw new ConflictException('RATE_VERSION_CHANGED');
     const {weekdayMinor, weekendMinor} = input;
     const version = current.version + 1;
     await db.query(`INSERT INTO snooker_table_rate_versions
       (organization_id, property_id, resource_id, version, weekday_minor, weekend_minor, actor_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`, [s.organizationId, propertyId, resourceId, version, weekdayMinor, weekendMinor, s.userId]);
     await db.query(`INSERT INTO staff_access_audit (organization_id, actor_id, target_id, action, property_id)
       VALUES ($1,$2,$2,$3,$4)`, [s.organizationId, s.userId,
       weekdayMinor === null ? 'snooker.rate.cleared' : 'snooker.rate.activated', propertyId]);
     return {resourceId, version, weekdayMinor, weekendMinor};
   }, 8000);
 }

 private async snookerRateForAdmin(db: PoolClient, s: StaffScope, propertyId: string, resourceId: string) {
   const property = await this.access(db, s, propertyId, true);
   const table = (await db.query<{ slot_minutes: number }>(`
     SELECT schedule.slot_minutes FROM resources r
     JOIN resource_sports sport ON (sport.organization_id, sport.property_id, sport.resource_id) = (r.organization_id, r.property_id, r.id)
     JOIN resource_schedules schedule ON (schedule.organization_id, schedule.property_id, schedule.resource_id) = (r.organization_id, r.property_id, r.id)
     WHERE r.organization_id=$1 AND r.property_id=$2 AND r.id=$3 AND r.active
       AND sport.sport='snooker' AND schedule.configuration_version=$4`,
     [s.organizationId, propertyId, resourceId, property.version])).rows[0];
   if (!table) throw new NotFoundException();
   if (table.slot_minutes !== 60) throw new UnprocessableEntityException('SNOOKER_HOURLY_GRID_REQUIRED');
   const rate = await latestSnookerTableRate(db, s.organizationId, propertyId, resourceId);
   return {
     resourceId, version: rate?.version ?? 0,
     weekdayMinor: rate?.weekday_minor == null ? null : Number(rate.weekday_minor),
     weekendMinor: rate?.weekend_minor == null ? null : Number(rate.weekend_minor)
   };
 }
 async sports(s:StaffScope,p:string,channel='walk_in'){return transaction(this.pool,async db=>{await this.access(db,s,p,true);const rows=(await db.query(`SELECT rs.sport,array_agg(DISTINCT ss.slot_minutes) AS durations FROM resource_sports rs JOIN resources r ON r.organization_id=rs.organization_id AND r.property_id=rs.property_id AND r.id=rs.resource_id AND r.active
 JOIN resource_schedules ss ON ss.organization_id=r.organization_id AND ss.property_id=r.property_id AND ss.resource_id=r.id JOIN property_configuration_versions c ON c.organization_id=ss.organization_id AND c.property_id=ss.property_id AND c.version=ss.configuration_version AND c.state='active'
 WHERE rs.organization_id=$1 AND rs.property_id=$2 GROUP BY rs.sport ORDER BY rs.sport`,[s.organizationId,p])).rows;
 const sports=[];for(const row of rows){const rate=(await db.query('SELECT * FROM sport_rate_versions WHERE organization_id=$1 AND property_id=$2 AND sport=$3 AND channel=$4 ORDER BY version DESC LIMIT 1',[s.organizationId,p,row.sport,channel])).rows[0];const calendar=(await db.query('SELECT weekend_days FROM sport_rate_versions WHERE organization_id=$1 AND property_id=$2 AND sport=$3 ORDER BY created_at DESC LIMIT 1',[s.organizationId,p,row.sport])).rows[0];sports.push({channel,currency:'INR',sport:row.sport,slotMinutes:row.durations.length===1?row.durations[0]:null,version:rate?.version??0,weekdayMinor:rate?Number(rate.weekday_minor):null,weekendMinor:rate?Number(rate.weekend_minor):null,weekendDays:rate?.weekend_days??calendar?.weekend_days??[0,6]});}return{channel,sports};},8000);}
 async setSport(s:StaffScope,p:string,sport:string,input:{expectedVersion:number;weekdayMinor:number;weekendMinor:number;weekendDays:number[]},channel='walk_in'){return transaction(this.pool,async db=>{
 await this.access(db,s,p,true);const duration=(await db.query(`SELECT DISTINCT ss.slot_minutes FROM resource_sports rs JOIN resources r ON r.organization_id=rs.organization_id AND r.property_id=rs.property_id AND r.id=rs.resource_id AND r.active
 JOIN resource_schedules ss ON ss.organization_id=r.organization_id AND ss.property_id=r.property_id AND ss.resource_id=r.id JOIN property_configuration_versions c ON c.organization_id=ss.organization_id AND c.property_id=ss.property_id AND c.version=ss.configuration_version AND c.state='active'
 WHERE rs.organization_id=$1 AND rs.property_id=$2 AND rs.sport=$3`,[s.organizationId,p,sport])).rows;
 if(channel!=='walk_in'&&(await db.query(`SELECT 1 FROM resource_sports selected JOIN resource_sports other ON other.organization_id=selected.organization_id AND other.property_id=selected.property_id AND other.resource_id=selected.resource_id AND other.sport<>selected.sport JOIN resources r ON r.organization_id=selected.organization_id AND r.property_id=selected.property_id AND r.id=selected.resource_id WHERE selected.organization_id=$1 AND selected.property_id=$2 AND selected.sport=$3 AND r.active LIMIT 1`,[s.organizationId,p,sport])).rowCount)throw new UnprocessableEntityException('AMBIGUOUS_PRICE_CATEGORY');
 if(!duration.length)throw new NotFoundException();if(duration.length!==1)throw new UnprocessableEntityException('MIXED_NATIVE_DURATIONS');
 const version=(await db.query('SELECT COALESCE(max(version),0)::int AS version FROM sport_rate_versions WHERE organization_id=$1 AND property_id=$2 AND sport=$3 AND channel=$4',[s.organizationId,p,sport,channel])).rows[0].version;if(version!==input.expectedVersion)throw new ConflictException();
 const other=(await db.query('SELECT DISTINCT ON(channel) weekend_days FROM sport_rate_versions WHERE organization_id=$1 AND property_id=$2 AND sport=$3 AND channel<>$4 ORDER BY channel,version DESC',[s.organizationId,p,sport,channel])).rows;const days=[...new Set(input.weekendDays)].sort();if(other.some(r=>JSON.stringify(r.weekend_days)!==JSON.stringify(days)))throw new ConflictException('WEEKEND_CALENDAR_MISMATCH');
 await db.query('INSERT INTO sport_rate_versions(organization_id,property_id,sport,version,slot_minutes,weekday_minor,weekend_minor,weekend_days,actor_id,channel) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[s.organizationId,p,sport,version+1,duration[0].slot_minutes,input.weekdayMinor,input.weekendMinor,days,s.userId,channel]);
 await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'sport.rate.'||$4||'.activated',$3)",[s.organizationId,s.userId,p,channel]);return{sport,channel,version:version+1};
 },8000);}
 private async access(db:PoolClient,s:StaffScope,propertyId:string,admin=false){
  await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[s.organizationId]);
  const user=(await db.query(`SELECT u.owner FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id WHERE u.id=$1 AND u.organization_id=$2 AND u.active
   AND ss.token_hash=$3 AND ss.revoked_at IS NULL AND ss.expires_at>now() AND ss.environment=$4`,[s.userId,s.organizationId,s.sessionHash,process.env.APP_ENV??'local'])).rows[0];
  if(!user)throw new ForbiddenException();
  const assigned=(await db.query('SELECT role FROM staff_assignments WHERE user_id=$1 AND property_id=$2',[s.userId,propertyId])).rows[0];
  if(!user.owner&&(!assigned||(admin&&assigned.role!=='manager')))throw new ForbiddenException();
  const p=(await db.query(`SELECT p.currency,p.timezone,p.inventory_mode,c.version,c.config FROM properties p
   JOIN property_configuration_versions c ON c.organization_id=p.organization_id AND c.property_id=p.id AND c.state='active'
   WHERE p.organization_id=$1 AND p.id=$2 FOR SHARE OF p,c`,[s.organizationId,propertyId])).rows[0];
  if(!p)throw new NotFoundException();if(p.currency!=='INR'||p.timezone!=='Asia/Kolkata'||p.inventory_mode!=='managed')throw new UnprocessableEntityException();return p;
 }
 async set(s:StaffScope,p:string,r:string,expected:number,amount:number,currency:string){return transaction(this.pool,async db=>{
  const property=await this.access(db,s,p,true);if(currency!==property.currency)throw new UnprocessableEntityException();
  if(!(await db.query('SELECT 1 FROM resources WHERE organization_id=$1 AND property_id=$2 AND id=$3 AND active',[s.organizationId,p,r])).rowCount)throw new NotFoundException();
  const current=(await db.query('SELECT COALESCE(max(version),0)::int AS version FROM local_rate_versions WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3',[s.organizationId,p,r])).rows[0].version;
  if(current!==expected)throw new ConflictException('RATE_VERSION_CHANGED');
  await db.query('INSERT INTO local_rate_versions(organization_id,property_id,resource_id,version,amount_minor,currency,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7)',[s.organizationId,p,r,current+1,amount,currency,s.userId]);
  await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'rate.activated',$3)",[s.organizationId,s.userId,p]);return{propertyId:p,resourceId:r,version:current+1,amountMinor:amount,currency};
 },8000);}
 async list(s:StaffScope,p:string,after:string,limit:number){return transaction(this.pool,async db=>{await this.access(db,s,p,true);return{rates:(await db.query(`SELECT DISTINCT ON(resource_id) resource_id AS "resourceId",version,amount_minor::text AS amount,currency
   FROM local_rate_versions WHERE organization_id=$1 AND property_id=$2 AND resource_id>$3 ORDER BY resource_id,version DESC LIMIT $4`,[s.organizationId,p,after,limit])).rows.map(row=>({resourceId:row.resourceId,version:row.version,amountMinor:Number(row.amount),currency:row.currency}))};},8000);}
 async quote(s:StaffScope,p:string,input:QuoteEntry[]){return transaction(this.pool,async db=>{
  const property=await this.access(db,s,p),config=propertyConfigSchema.parse(property.config);if(!config.modules.offlineBookings)throw new ForbiddenException('OFFLINE_BOOKINGS_DISABLED');
  canonicalSlots(input.map(e=>({...e,propertyId:p})));const entries=[];let total=0;
  for(const e of input){validDate(e.date);const distance=(Date.parse(e.date)-Date.parse(businessToday()))/86400000;if(distance<0||distance>=config.bookingHorizonDays)throw new UnprocessableEntityException('INVALID_SLOT');
   const grid=(await db.query(`SELECT ss.slot_minutes,to_char(ss.opening_time,'HH24:MI') AS opening,to_char(ss.closing_time,'HH24:MI') AS closing
    FROM resource_schedules ss JOIN resources r ON r.organization_id=ss.organization_id AND r.property_id=ss.property_id AND r.id=ss.resource_id
    JOIN resource_sports rs ON rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id AND rs.sport=$5
    WHERE ss.organization_id=$1 AND ss.property_id=$2 AND ss.resource_id=$3 AND ss.configuration_version=$4 AND r.active FOR SHARE OF ss,r`,[s.organizationId,p,e.resourceId,property.version,e.sport])).rows[0];
   if(!grid)throw new NotFoundException();const start=minute(e.startTime),end=minute(e.endTime,true),opening=minute(grid.opening),closing=minute(grid.closing,true);
   if(start<opening||end>closing||end<=start||(start-opening)%grid.slot_minutes||(end-opening)%grid.slot_minutes)throw new UnprocessableEntityException('INVALID_SLOT');
   const rate=await resolveLocalRate(db,s.organizationId,p,e.resourceId,e.sport,e.date);
   if(!rate)throw new ConflictException('RATE_NOT_CONFIGURED');if(rate.slotMinutes&&rate.slotMinutes!==grid.slot_minutes)throw new ConflictException('RATE_DURATION_CHANGED');const cells=(end-start)/grid.slot_minutes,subtotal=rate.amountMinor*cells;total+=subtotal;if(!Number.isSafeInteger(total))throw new UnprocessableEntityException('AMOUNT_TOO_LARGE');
   entries.push({...e,rateVersion:rate.version,rateSource:rate.source,dayType:rate.dayType,nativeCells:cells,amountPerCellMinor:rate.amountMinor,minimumMinor:subtotal});
  }
  const id=randomUUID();const saved=(await db.query(`INSERT INTO local_pricing_quotes(id,organization_id,property_id,creator_id,config_version,currency,total_minor,entries,expires_at)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '5 minutes') RETURNING expires_at`,[id,s.organizationId,p,s.userId,property.version,property.currency,total,JSON.stringify(entries)])).rows[0];
  return{id,propertyId:p,configVersion:property.version,currency:property.currency,totalMinor:total,entries,expiresAt:saved.expires_at,inventoryReserved:false};
 },8000);}
 async get(s:StaffScope,id:string){return transaction(this.pool,async db=>{
  const row=(await db.query('SELECT * FROM local_pricing_quotes WHERE id=$1 AND organization_id=$2',[id,s.organizationId])).rows[0];if(!row)throw new NotFoundException();const p=await this.access(db,s,row.property_id);
  if(!propertyConfigSchema.parse(p.config).modules.offlineBookings)throw new ForbiddenException();
  if(new Date(row.expires_at).getTime()<=Date.now()||p.version!==row.config_version)throw new ConflictException('QUOTE_REFRESH_REQUIRED');
  for(const e of row.entries){const rate=await resolveLocalRate(db,s.organizationId,row.property_id,e.resourceId,e.sport,e.date);if(!rate||rate.version!==e.rateVersion||rate.source!==(e.rateSource??'resource')||rate.amountMinor!==e.amountPerCellMinor)throw new ConflictException('QUOTE_REFRESH_REQUIRED');}
  return{id:row.id,propertyId:row.property_id,currency:row.currency,totalMinor:Number(row.total_minor),entries:row.entries,expiresAt:row.expires_at,inventoryReserved:false};
 },8000);}
}
