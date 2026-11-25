import {Inject,Injectable,ForbiddenException,NotFoundException,ConflictException,UnprocessableEntityException} from '@nestjs/common';
import type {Pool,PoolClient} from 'pg';
import {DATABASE} from '../database.module';
import {transaction} from '../../../../packages/database/src/connection';
import type {StaffScope} from '../identity/staff.service';
import {businessToday,minute} from '../inventory/slot-grid';
type Change={expectedVersion:number;resourceIds:string[];openingTime:string;closingTime:string;slotMinutes:number;active:boolean;partnerAcknowledged:boolean};
@Injectable()
export class SchedulesService{
 constructor(@Inject(DATABASE)private pool:Pool){}
 private async access(db:PoolClient,s:StaffScope,p:string){
  await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[s.organizationId]);
  const actor=(await db.query(`SELECT u.owner,a.role FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id LEFT JOIN staff_assignments a ON a.user_id=u.id AND a.property_id=$3 WHERE u.id=$1 AND u.organization_id=$2 AND u.active AND ss.token_hash=$4 AND ss.revoked_at IS NULL AND ss.expires_at>now() AND ss.environment=$5`,[s.userId,s.organizationId,p,s.sessionHash,process.env.APP_ENV??'local'])).rows[0];
  if(!actor||(!actor.owner&&actor.role!=='manager'))throw new ForbiddenException();
  const property=(await db.query(`SELECT c.version,c.config,p.timezone,p.currency,p.inventory_mode FROM properties p JOIN property_configuration_versions c ON c.organization_id=p.organization_id AND c.property_id=p.id AND c.state='active' WHERE p.organization_id=$1 AND p.id=$2 FOR UPDATE OF p,c`,[s.organizationId,p])).rows[0];
  if(!property)throw new NotFoundException();if(property.timezone!=='Asia/Kolkata'||property.currency!=='INR'||property.inventory_mode!=='managed')throw new UnprocessableEntityException();return property;
 }
 private async rows(db:PoolClient,org:string,p:string,version:number){return(await db.query(`SELECT r.id,COALESCE(r.tracking_code,r.name) AS name,r.active,s.slot_minutes AS "slotMinutes",to_char(s.opening_time,'HH24:MI') AS "openingTime",to_char(s.closing_time,'HH24:MI') AS "closingTime",COALESCE((SELECT jsonb_agg(sport ORDER BY sport) FROM resource_sports rs WHERE rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id),'[]'::jsonb) AS sports,EXISTS(SELECT 1 FROM partner_resource_mappings m WHERE m.organization_id=r.organization_id AND m.property_id=r.property_id AND m.resource_id=r.id) AS mapped FROM resources r LEFT JOIN resource_schedules s ON s.organization_id=r.organization_id AND s.property_id=r.property_id AND s.resource_id=r.id AND s.configuration_version=$3 WHERE r.organization_id=$1 AND r.property_id=$2 ORDER BY r.tracking_code,r.id`,[org,p,version])).rows;}
 async get(s:StaffScope,p:string){return transaction(this.pool,async db=>{const property=await this.access(db,s,p);return{version:property.version,timezone:property.timezone,resources:await this.rows(db,s.organizationId,p,property.version)};},8000);}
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
