import {Inject,Injectable,ForbiddenException,UnauthorizedException,NotFoundException} from '@nestjs/common';
import {randomBytes} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {DATABASE} from '../database.module';
import type {StaffScope} from './staff.service';
import {transaction} from '../../../../packages/database/src/connection';
import {hashPassword,verifyPassword,tokenHash} from '../../../../packages/database/src/staff-password';
@Injectable()
export class StaffLifecycleService{
 constructor(@Inject(DATABASE)private pool:Pool){}
 async catalog(s:StaffScope){
  const properties=(await this.pool.query(`SELECT p.id,p.name,p.currency,p.timezone,c.config,
   COALESCE(ms.enabled,(c.config->'modules'->>'memberships')::boolean,false) AS memberships
   FROM properties p JOIN property_configuration_versions c ON c.organization_id=p.organization_id AND c.property_id=p.id AND c.state='active'
   LEFT JOIN membership_settings ms ON ms.organization_id=p.organization_id AND ms.property_id=p.id
   WHERE p.organization_id=$1 AND ($2 OR p.id=ANY($3::uuid[])) ORDER BY p.name,p.id LIMIT 100`,[s.organizationId,s.owner,s.properties.map(p=>p.propertyId)])).rows;
  const output=[];for(const p of properties){const resources=(await this.pool.query(`SELECT r.id,r.name,r.tracking_code AS "trackingCode",r.active,ss.slot_minutes AS "slotMinutes",to_char(ss.opening_time,'HH24:MI') AS "openingTime",to_char(ss.closing_time,'HH24:MI') AS "closingTime",
   COALESCE((SELECT jsonb_agg(rs.sport ORDER BY rs.sport) FROM resource_sports rs WHERE rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id),'[]'::jsonb) AS sports
   FROM resources r JOIN resource_schedules ss ON ss.organization_id=r.organization_id AND ss.property_id=r.property_id AND ss.resource_id=r.id
   JOIN property_configuration_versions c ON c.organization_id=r.organization_id AND c.property_id=r.property_id AND c.version=ss.configuration_version AND c.state='active'
   WHERE r.organization_id=$1 AND r.property_id=$2 ORDER BY r.name,r.id`,[s.organizationId,p.id])).rows;
   const integrations=s.owner||s.properties.some(a=>a.propertyId===p.id&&a.role==='manager')?(await this.pool.query(`SELECT i.provider,i.enabled,i.environment FROM partner_integrations i JOIN integration_properties ip ON ip.organization_id=i.organization_id AND ip.integration_id=i.id
    WHERE i.organization_id=$1 AND ip.property_id=$2 AND i.environment=$3 ORDER BY i.provider`,[s.organizationId,p.id,process.env.APP_ENV??'local'])).rows:undefined;
   output.push({id:p.id,name:p.name,currency:p.currency,timezone:p.timezone,modules:{offlineBookings:p.config.modules.offlineBookings,staffBlocks:p.config.modules.staffBlocks,memberships:p.memberships,reporting:p.config.modules.reporting},resources,...(integrations?{integrations}:{})});}
  return{properties:output};
 }
 private async actor(db:PoolClient,s:StaffScope){
  await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[s.organizationId]);
  const row=(await db.query(`SELECT u.owner,u.password_hash FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id
   WHERE u.id=$1 AND u.organization_id=$2 AND u.active AND ss.token_hash=$3 AND ss.revoked_at IS NULL
   AND ss.expires_at>now() AND ss.environment=$4 FOR UPDATE OF u`,[s.userId,s.organizationId,s.sessionHash,process.env.APP_ENV??'local'])).rows[0];
  if(!row)throw new UnauthorizedException();return row;
 }
 async password(s:StaffScope,current:string,next:string){
  const nextHash=await hashPassword(next);
  return transaction(this.pool,async db=>{const actor=await this.actor(db,s);if(!await verifyPassword(current,actor.password_hash))throw new UnauthorizedException();
   await db.query('UPDATE staff_users SET password_hash=$2 WHERE id=$1',[s.userId,nextHash]);
   await db.query('UPDATE staff_sessions SET revoked_at=now() WHERE user_id=$1',[s.userId]);
   await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action) VALUES($1,$2,$2,'password.changed')",[s.organizationId,s.userId]);return{status:'password_changed',loginRequired:true};
  },8000);
 }
 async revoke(s:StaffScope,id=s.userId){return transaction(this.pool,async db=>{const actor=await this.actor(db,s);
  if(id!==s.userId){if(!actor.owner)throw new ForbiddenException();if(!(await db.query('SELECT id FROM staff_users WHERE id=$1 AND organization_id=$2 AND NOT owner FOR UPDATE',[id,s.organizationId])).rowCount)throw new NotFoundException();}
  await db.query('UPDATE staff_sessions SET revoked_at=now() WHERE user_id=$1',[id]);
  await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action) VALUES($1,$2,$3,'sessions.revoked')",[s.organizationId,s.userId,id]);return{status:'sessions_revoked'};
 },8000);}
 async csrf(s:StaffScope){const token=randomBytes(32).toString('base64url');return transaction(this.pool,async db=>{await this.actor(db,s);await db.query('UPDATE staff_sessions SET csrf_hash=$2 WHERE token_hash=$1',[s.sessionHash,tokenHash(token)]);return{csrfToken:token};},8000);}
 async audit(s:StaffScope,after:string,limit:number){const managed=s.properties.filter(p=>p.role==='manager').map(p=>p.propertyId);if(!s.owner&&!managed.length)throw new ForbiddenException();
  return{events:(await this.pool.query(`SELECT id::text,actor_id AS "actorId",target_id AS "targetId",action,property_id AS "propertyId",old_role AS "oldRole",new_role AS "newRole",created_at AS "createdAt"
   FROM staff_access_audit WHERE organization_id=$1 AND ($2 OR property_id=ANY($3::uuid[])) AND id>$4::bigint ORDER BY id LIMIT $5`,[s.organizationId,s.owner,managed,after,limit])).rows};
 }
}
