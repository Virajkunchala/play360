import {Inject,Injectable,ForbiddenException,NotFoundException,ConflictException,HttpException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {DATABASE} from '../database.module';
import {transaction} from '../../../../packages/database/src/connection';
import {hashPassword,tokenHash} from '../../../../packages/database/src/staff-password';
import type {StaffScope} from './staff.service';
@Injectable()
export class StaffRecoveryService{
 private inFlight=0;
 constructor(@Inject(DATABASE)private pool:Pool){}
 private async issuer(db:PoolClient,org:string,id:string,property?:string,role?:string){
  const user=(await db.query('SELECT owner,active FROM staff_users WHERE id=$1 AND organization_id=$2 FOR UPDATE',[id,org])).rows[0];
  if(!user?.active)throw new ForbiddenException();
  if(!user.owner&&(!property||role!=='receptionist'||!(await db.query("SELECT 1 FROM staff_assignments WHERE user_id=$1 AND property_id=$2 AND role='manager'",[id,property])).rowCount))throw new ForbiddenException();
  return user;
 }
 async issue(s:StaffScope,input:{email?:string;propertyId?:string;role?:string;targetId?:string}){return transaction(this.pool,async db=>{
  await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[s.organizationId]);
  if(!(await db.query('SELECT 1 FROM staff_sessions WHERE token_hash=$1 AND user_id=$2 AND revoked_at IS NULL AND expires_at>now() AND environment=$3',[s.sessionHash,s.userId,process.env.APP_ENV??'local'])).rowCount)throw new ForbiddenException();
  await this.issuer(db,s.organizationId,s.userId,input.propertyId,input.role);
  if(input.targetId){if(!(await db.query('SELECT 1 FROM staff_users WHERE id=$1 AND organization_id=$2 AND active AND NOT owner',[input.targetId,s.organizationId])).rowCount)throw new NotFoundException();}
  else{
   if(!(await db.query('SELECT 1 FROM properties WHERE id=$1 AND organization_id=$2',[input.propertyId,s.organizationId])).rowCount)throw new NotFoundException();
   if((await db.query('SELECT 1 FROM staff_users WHERE email=$1',[input.email])).rowCount)throw new ConflictException('Account unavailable');
  }
  const purpose=input.targetId?'reset':'invite',id=randomUUID();
  await db.query(`UPDATE staff_recovery_tokens SET revoked_at=now() WHERE organization_id=$1 AND purpose=$2 AND environment=$3 AND consumed_at IS NULL
   AND (($4::uuid IS NOT NULL AND target_id=$4) OR ($5::text IS NOT NULL AND email=$5))`,[s.organizationId,purpose,process.env.APP_ENV??'local',input.targetId??null,input.email??null]);
  await db.query(`INSERT INTO staff_recovery_tokens(id,organization_id,issuer_id,target_id,email,property_id,role,purpose,environment,expires_at)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()+CASE WHEN $8='invite' THEN interval '48 hours' ELSE interval '30 minutes' END)`,[id,s.organizationId,s.userId,input.targetId??null,input.email??null,input.propertyId??null,input.role??null,purpose,process.env.APP_ENV??'local']);
  return{id,status:'pending_delivery',purpose};
 },8000);}
 async redeem(token:string,password:string,purpose:'invite'|'reset'){
  if(this.inFlight>=4)throw new HttpException('Too many requests',429);this.inFlight++;
  try{
   const found=(await this.pool.query('SELECT organization_id FROM staff_recovery_tokens WHERE token_hash=$1 AND purpose=$2 AND environment=$3 AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>now()',[tokenHash(token),purpose,process.env.APP_ENV??'local'])).rows[0];
   if(!found)throw new ForbiddenException();const verifier=await hashPassword(password);
   return await transaction(this.pool,async db=>{
    await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[found.organization_id]);
    const t=(await db.query('SELECT * FROM staff_recovery_tokens WHERE token_hash=$1 AND purpose=$2 AND environment=$3 AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>now() FOR UPDATE',[tokenHash(token),purpose,process.env.APP_ENV??'local'])).rows[0];if(!t)throw new ForbiddenException();
    await this.issuer(db,t.organization_id,t.issuer_id,t.property_id??undefined,t.role??undefined);
    let id=t.target_id;
    if(purpose==='invite'){
     if((await db.query('SELECT 1 FROM staff_users WHERE email=$1',[t.email])).rowCount)throw new ConflictException('Account unavailable');
     id=randomUUID();await db.query('INSERT INTO staff_users(id,organization_id,email,password_hash) VALUES($1,$2,$3,$4)',[id,t.organization_id,t.email,verifier]);
     await db.query('INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)',[t.organization_id,id,t.property_id,t.role]);
    }else{
     if(!(await db.query('UPDATE staff_users SET password_hash=$3 WHERE id=$1 AND organization_id=$2 AND active AND NOT owner RETURNING id',[id,t.organization_id,verifier])).rowCount)throw new ForbiddenException();
     await db.query('UPDATE staff_sessions SET revoked_at=now() WHERE user_id=$1',[id]);
    }
    await db.query('UPDATE staff_recovery_tokens SET consumed_at=now() WHERE id=$1',[t.id]);
    await db.query(`UPDATE staff_recovery_tokens SET revoked_at=now() WHERE target_id=$1 AND consumed_at IS NULL AND purpose='reset'`,[id]);
    await db.query('INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$3,$4,$5)',[t.organization_id,t.issuer_id,id,purpose==='invite'?'invitation.accepted':'password.reset',t.property_id]);return{status:purpose==='invite'?'accepted':'password_reset',loginRequired:true};
   },8000);
  }finally{this.inFlight--;}
 }
}
