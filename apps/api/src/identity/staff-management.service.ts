import {Inject,Injectable,ForbiddenException,NotFoundException,ConflictException} from '@nestjs/common';
import type {Pool} from 'pg';
import {DATABASE} from '../database.module';
import type {StaffScope} from './staff.service';
import {transaction} from '../../../../packages/database/src/connection';
@Injectable()
export class StaffManagementService{
 constructor(@Inject(DATABASE)private pool:Pool){}
 async list(scope:StaffScope,propertyId?:string,after?:string,limit=50,id?:string){
  const managed=scope.properties.filter(p=>p.role==='manager').map(p=>p.propertyId);
  if(!scope.owner&&!managed.length)throw new ForbiddenException();
  if(propertyId&&!scope.properties.some(p=>p.propertyId===propertyId&&(scope.owner||p.role==='manager')))throw new ForbiddenException();
  const rows=(await this.pool.query(`SELECT u.id,u.email,u.active,u.owner,u.access_version AS "accessVersion",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('propertyId',a.property_id,'role',a.role) ORDER BY a.property_id)
      FROM staff_assignments a WHERE a.user_id=u.id AND ($2::boolean OR a.property_id=ANY($3::uuid[]))),'[]'::jsonb) AS assignments
    FROM staff_users u WHERE u.organization_id=$1 AND ($2 OR EXISTS(SELECT 1 FROM staff_assignments a WHERE a.user_id=u.id AND a.property_id=ANY($3::uuid[])))
    AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM staff_assignments a WHERE a.user_id=u.id AND a.property_id=$4))
    AND ($5::uuid IS NULL OR u.id>$5) AND ($6::uuid IS NULL OR u.id=$6) ORDER BY u.id LIMIT $7`,[scope.organizationId,scope.owner,managed,propertyId??null,after??null,id??null,limit])).rows;
  if(id&&!rows.length)throw new NotFoundException();return id?rows[0]:{users:rows,nextCursor:rows.length===limit?rows[rows.length-1].id:null};
 }
 async assignment(scope:StaffScope,id:string,propertyId:string,version:number,role?:string){
  return transaction(this.pool,async db=>{
   // All access mutations serialize on organization before user rows, including legacy provisioning/deactivation.
   await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[scope.organizationId]);
   const actor=(await db.query(`SELECT u.owner FROM staff_users u JOIN staff_sessions s ON s.user_id=u.id
     WHERE u.id=$1 AND u.organization_id=$2 AND u.active AND s.token_hash=$3 AND s.revoked_at IS NULL AND s.expires_at>now() AND s.environment=$4 FOR UPDATE OF u`,[scope.userId,scope.organizationId,scope.sessionHash,process.env.APP_ENV??'local'])).rows[0];
   if(!actor)throw new ForbiddenException();
   const manager=(await db.query("SELECT 1 FROM staff_assignments WHERE user_id=$1 AND property_id=$2 AND role='manager'",[scope.userId,propertyId])).rowCount;
   if(!actor.owner&&(!manager||id===scope.userId||role==='manager'))throw new ForbiddenException();
   if(!(await db.query('SELECT id FROM properties WHERE id=$1 AND organization_id=$2',[propertyId,scope.organizationId])).rowCount)throw new NotFoundException();
   const target=(await db.query('SELECT active,owner,access_version FROM staff_users WHERE id=$1 AND organization_id=$2 FOR UPDATE',[id,scope.organizationId])).rows[0];
   if(!target)throw new NotFoundException();if(target.owner)throw new ForbiddenException();if(!target.active)throw new ConflictException();
   const old=(await db.query('SELECT role FROM staff_assignments WHERE user_id=$1 AND property_id=$2',[id,propertyId])).rows[0]?.role;
   if(!actor.owner&&old==='manager')throw new ForbiddenException();
   if(target.access_version!==version)throw new ConflictException();
   if(!role&&!old)throw new NotFoundException();
   if(role)await db.query(`INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)
     ON CONFLICT(user_id,property_id) DO UPDATE SET role=$4`,[scope.organizationId,id,propertyId,role]);
   else await db.query('DELETE FROM staff_assignments WHERE user_id=$1 AND property_id=$2',[id,propertyId]);
   const updated=(await db.query('UPDATE staff_users SET access_version=access_version+1 WHERE id=$1 RETURNING access_version',[id])).rows[0];
   await db.query('UPDATE staff_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[id]);
   await db.query(`INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id,old_role,new_role)
    VALUES($1,$2,$3,'assignment.changed',$4,$5,$6)`,[scope.organizationId,scope.userId,id,propertyId,old??null,role??null]);
   return{id,propertyId,role:role??null,accessVersion:updated.access_version};
  },8000);
 }
}
