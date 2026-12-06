import {Inject,Injectable,ForbiddenException,NotFoundException,ConflictException,UnprocessableEntityException} from '@nestjs/common';
import type {Pool,PoolClient} from 'pg';
import {DATABASE} from '../database.module';
import {transaction} from '../../../../packages/database/src/connection';
import type {StaffScope} from '../identity/staff.service';
import {businessToday,minute} from '../inventory/slot-grid';
import {randomUUID} from 'node:crypto';
type Change={expectedVersion:number;resourceIds:string[];openingTime:string;closingTime:string;slotMinutes:number;active:boolean;partnerAcknowledged:boolean};
type NewCourt={sport:string;code:string;openingTime:string;closingTime:string;slotMinutes:number};
@Injectable()
export class SchedulesService{
 constructor(@Inject(DATABASE)private pool:Pool){}
 private async access(db:PoolClient,s:StaffScope,p:string,ownerOnly=false){
  await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[s.organizationId]);
  const actor=(await db.query(`SELECT u.owner,a.role FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id LEFT JOIN staff_assignments a ON a.user_id=u.id AND a.property_id=$3 WHERE u.id=$1 AND u.organization_id=$2 AND u.active AND ss.token_hash=$4 AND ss.revoked_at IS NULL AND ss.expires_at>now() AND ss.environment=$5`,[s.userId,s.organizationId,p,s.sessionHash,process.env.APP_ENV??'local'])).rows[0];
  if(!actor||(!actor.owner&&(ownerOnly||actor.role!=='manager')))throw new ForbiddenException();
  const property=(await db.query(`SELECT c.version,c.config,p.timezone,p.currency,p.inventory_mode FROM properties p JOIN property_configuration_versions c ON c.organization_id=p.organization_id AND c.property_id=p.id AND c.state='active' WHERE p.organization_id=$1 AND p.id=$2 FOR UPDATE OF p,c`,[s.organizationId,p])).rows[0];
  if(!property)throw new NotFoundException();if(property.timezone!=='Asia/Kolkata'||property.currency!=='INR'||property.inventory_mode!=='managed')throw new UnprocessableEntityException();return property;
 }
 private async rows(db:PoolClient,org:string,p:string,version:number){return(await db.query(`SELECT r.id,COALESCE(r.tracking_code,r.name) AS name,r.active,s.slot_minutes AS "slotMinutes",to_char(s.opening_time,'HH24:MI') AS "openingTime",to_char(s.closing_time,'HH24:MI') AS "closingTime",COALESCE((SELECT jsonb_agg(sport ORDER BY sport) FROM resource_sports rs WHERE rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id),'[]'::jsonb) AS sports,EXISTS(SELECT 1 FROM partner_resource_mappings m WHERE m.organization_id=r.organization_id AND m.property_id=r.property_id AND m.resource_id=r.id) AS mapped FROM resources r LEFT JOIN resource_schedules s ON s.organization_id=r.organization_id AND s.property_id=r.property_id AND s.resource_id=r.id AND s.configuration_version=$3 WHERE r.organization_id=$1 AND r.property_id=$2 ORDER BY r.tracking_code,r.id`,[org,p,version])).rows;}
 async get(s:StaffScope,p:string){return transaction(this.pool,async db=>{
  const property=await this.access(db,s,p);
  const sports=(await db.query<{sport:string}>(`SELECT sport FROM property_sports WHERE organization_id=$1 AND property_id=$2
    UNION SELECT sport FROM resource_sports WHERE organization_id=$1 AND property_id=$2 ORDER BY sport`,[s.organizationId,p])).rows.map(r=>r.sport);
  const resources=await this.rows(db,s.organizationId,p,property.version);
  const partnerMappings=(await db.query(`SELECT m.resource_id AS "resourceId",i.provider,m.external_venue_id AS "venueId",
    m.external_resource_id AS "courtId" FROM partner_resource_mappings m JOIN partner_integrations i
    ON i.organization_id=m.organization_id AND i.id=m.integration_id
    WHERE m.organization_id=$1 AND m.property_id=$2 AND i.environment=$3
    ORDER BY i.provider,m.external_venue_id,m.external_resource_id`,[s.organizationId,p,process.env.APP_ENV??'local'])).rows;
  return{version:property.version,timezone:property.timezone,sports,resources,partnerMappings};
 },8000);}
 async addSport(s:StaffScope,p:string,sport:string){return transaction(this.pool,async db=>{
  await this.access(db,s,p,true);
  const added=await db.query('INSERT INTO property_sports(organization_id,property_id,sport) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[s.organizationId,p,sport]);
  if(added.rowCount)await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'sport.created',$3)",[s.organizationId,s.userId,p]);
  return{sport};
 },8000);}
 async addCourt(s:StaffScope,p:string,input:NewCourt){return transaction(this.pool,async db=>{
  const property=await this.access(db,s,p,true);
  const sportExists=await db.query(`SELECT 1 FROM property_sports WHERE organization_id=$1 AND property_id=$2 AND sport=$3
    UNION ALL SELECT 1 FROM resource_sports WHERE organization_id=$1 AND property_id=$2 AND sport=$3 LIMIT 1`,[s.organizationId,p,input.sport]);
  if(!sportExists.rowCount)throw new NotFoundException('SPORT_NOT_CONFIGURED');
  const duration=minute(input.closingTime,true)-minute(input.openingTime);
  if(duration<=0||duration%input.slotMinutes)throw new UnprocessableEntityException('INVALID_SCHEDULE_GRID');
  const code=input.code.trim().toUpperCase();
  if((await db.query('SELECT 1 FROM resources WHERE organization_id=$1 AND property_id=$2 AND upper(tracking_code)=$3',[s.organizationId,p,code])).rowCount)throw new ConflictException('RESOURCE_LABEL_EXISTS');
  const id=randomUUID();
  const added=await db.query(`INSERT INTO resources(organization_id,property_id,id,name,tracking_code)
    VALUES($1,$2,$3,$4::text,$4::text) ON CONFLICT DO NOTHING`,[s.organizationId,p,id,code]);
  if(!added.rowCount)throw new ConflictException('RESOURCE_LABEL_EXISTS');
  await db.query('INSERT INTO resource_sports(organization_id,property_id,resource_id,sport) VALUES($1,$2,$3,$4)',[s.organizationId,p,id,input.sport]);
  // The active calendar can generate this resource's cells on demand. Walk-in pricing uses its own rate table.
  await db.query(`INSERT INTO resource_schedules(organization_id,property_id,resource_id,configuration_version,slot_minutes,opening_time,closing_time,rate_minor)
    VALUES($1,$2,$3,$4,$5,$6,$7,0)`,[s.organizationId,p,id,property.version,input.slotMinutes,input.openingTime,input.closingTime]);
  await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'court.created',$3)",[s.organizationId,s.userId,p]);
  return{id,code};
 },8000);}
 async label(s:StaffScope,p:string,input:{resourceId:string;code:string;expectedCode:string|null}){return transaction(this.pool,async db=>{await this.access(db,s,p);const actor=(await db.query('SELECT owner FROM staff_users WHERE id=$1 AND organization_id=$2 AND active',[s.userId,s.organizationId])).rows[0];if(!actor?.owner)throw new ForbiddenException();const old=(await db.query('SELECT tracking_code FROM resources WHERE organization_id=$1 AND property_id=$2 AND id=$3 FOR UPDATE',[s.organizationId,p,input.resourceId])).rows[0];if(!old)throw new NotFoundException();if(old.tracking_code!==input.expectedCode)throw new ConflictException('RESOURCE_LABEL_CHANGED');const code=input.code.trim().toUpperCase();if((await db.query('SELECT 1 FROM resources WHERE organization_id=$1 AND property_id=$2 AND upper(tracking_code)=upper($3) AND id<>$4',[s.organizationId,p,code,input.resourceId])).rowCount)throw new ConflictException('RESOURCE_LABEL_EXISTS');await db.query('UPDATE resources SET tracking_code=$4 WHERE organization_id=$1 AND property_id=$2 AND id=$3',[s.organizationId,p,input.resourceId,code]);await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'resource.label.changed',$3)",[s.organizationId,s.userId,p]);return{code};},8000);}
 async set(s:StaffScope,p:string,input:Change){return transaction(this.pool,async db=>{
  const property=await this.access(db,s,p);if(property.version!==input.expectedVersion)throw new ConflictException('SCHEDULE_VERSION_CHANGED');
  if(new Set(input.resourceIds).size!==input.resourceIds.length)throw new UnprocessableEntityException('DUPLICATE_RESOURCES');
  const duration=minute(input.closingTime,true)-minute(input.openingTime);if(duration<=0||duration%input.slotMinutes)throw new UnprocessableEntityException('INVALID_SCHEDULE_GRID');
  const resources=await this.rows(db,s.organizationId,p,property.version);if(resources.some(r=>!r.slotMinutes))throw new ConflictException('SCHEDULE_CONFIGURATION_INCOMPLETE');
  const selected=input.resourceIds.map(id=>resources.find(r=>r.id===id));if(selected.some(r=>!r))throw new NotFoundException();
  const changed=selected.filter(r=>r!.openingTime!==input.openingTime||r!.closingTime!==input.closingTime||r!.slotMinutes!==input.slotMinutes||r!.active!==input.active);
  if(!changed.length)return{version:property.version,changed:0};
  if(changed.some(r=>r!.mapped)&&!input.partnerAcknowledged)throw new ConflictException('PARTNER_COORDINATION_REQUIRED');
  const grid=changed.filter(r=>r!.openingTime!==input.openingTime||r!.closingTime!==input.closingTime||r!.slotMinutes!==input.slotMinutes).map(r=>r!.id);
  const unsafeForLivePlay=input.active?grid:input.resourceIds;
  if(unsafeForLivePlay.length&&(await db.query(`SELECT 1 FROM snooker_sessions WHERE organization_id=$1 AND property_id=$2
    AND resource_id=ANY($3::text[]) AND ended_at IS NULL LIMIT 1`,[s.organizationId,p,unsafeForLivePlay])).rowCount)throw new ConflictException('RESOURCE_HAS_ACTIVE_ALLOCATIONS');
  if(grid.length&&(await db.query(`SELECT 1 FROM inventory_cells c JOIN inventory_allocations a ON a.cell_id=c.id WHERE c.organization_id=$1 AND c.property_id=$2 AND c.resource_id=ANY($3::text[]) AND c.business_date>=$4 LIMIT 1`,[s.organizationId,p,grid,businessToday()])).rowCount)throw new ConflictException('SCHEDULE_HAS_ALLOCATION_HISTORY');
  if(!input.active&&(await db.query(`SELECT 1 FROM inventory_cells c JOIN inventory_allocations a ON a.cell_id=c.id AND a.active WHERE c.organization_id=$1 AND c.property_id=$2 AND c.resource_id=ANY($3::text[]) AND c.business_date>=$4 LIMIT 1`,[s.organizationId,p,input.resourceIds,businessToday()])).rowCount)throw new ConflictException('RESOURCE_HAS_ACTIVE_ALLOCATIONS');
  if((await db.query('SELECT 1 FROM inventory_cells WHERE organization_id=$1 AND property_id=$2 AND business_date>=$3 AND configuration_version<>$4 LIMIT 1',[s.organizationId,p,businessToday(),property.version])).rowCount)throw new ConflictException('SCHEDULE_CONFIGURATION_INCOMPLETE');
  const version=(await db.query('SELECT max(version)+1 AS next FROM property_configuration_versions WHERE organization_id=$1 AND property_id=$2',[s.organizationId,p])).rows[0].next;
  await db.query("UPDATE property_configuration_versions SET state='superseded' WHERE organization_id=$1 AND property_id=$2 AND version=$3",[s.organizationId,p,property.version]);
  await db.query(`INSERT INTO property_configuration_versions(organization_id,property_id,version,state,config,created_by) VALUES($1,$2,$3,'active',$4,$5)`,[s.organizationId,p,version,JSON.stringify({...property.config,version}),s.userId]);
  await db.query(`INSERT INTO resource_schedules(organization_id,property_id,resource_id,configuration_version,slot_minutes,opening_time,closing_time,rate_minor) SELECT organization_id,property_id,resource_id,$4,slot_minutes,opening_time,closing_time,rate_minor FROM resource_schedules WHERE organization_id=$1 AND property_id=$2 AND configuration_version=$3`,[s.organizationId,p,property.version,version]);
  await db.query('UPDATE resource_schedules SET opening_time=$5::time,closing_time=$6::time,slot_minutes=$7 WHERE organization_id=$1 AND property_id=$2 AND configuration_version=$3 AND resource_id=ANY($4::text[])',[s.organizationId,p,version,input.resourceIds,input.openingTime,input.closingTime,input.slotMinutes]);
  await db.query('UPDATE resources SET active=$4 WHERE organization_id=$1 AND property_id=$2 AND id=ANY($3::text[])',[s.organizationId,p,input.resourceIds,input.active]);
  await db.query('DELETE FROM inventory_cells WHERE organization_id=$1 AND property_id=$2 AND resource_id=ANY($3::text[]) AND business_date>=$4',[s.organizationId,p,grid,businessToday()]);
  await db.query('UPDATE inventory_cells SET configuration_version=$3 WHERE organization_id=$1 AND property_id=$2 AND business_date>=$4',[s.organizationId,p,version,businessToday()]);
  const after=changed.map(r=>({id:r!.id,openingTime:input.openingTime,closingTime:input.closingTime,slotMinutes:input.slotMinutes,active:input.active}));
  await db.query('INSERT INTO resource_schedule_changes(organization_id,property_id,configuration_version,actor_id,before_values,after_values,partner_acknowledged) VALUES($1,$2,$3,$4,$5,$6,$7)',[s.organizationId,p,version,s.userId,JSON.stringify(changed),JSON.stringify(after),input.partnerAcknowledged]);
  await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,$3,$4)",[s.organizationId,s.userId,'schedule.activated.v'+version,p]);return{version,changed:changed.length};
 },8000);}
}
