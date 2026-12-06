import {Inject,Injectable,UnauthorizedException,ForbiddenException,HttpException} from '@nestjs/common';
import {randomBytes,randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {DATABASE} from '../database.module';
import {hashPassword,verifyPassword,tokenHash} from '../../../../packages/database/src/staff-password';
import {transaction} from '../../../../packages/database/src/connection';
export interface StaffScope{userId:string;organizationId:string;owner:boolean;properties:{propertyId:string;role:string}[];sessionHash:string;csrfHash:string;}
@Injectable()
export class StaffService{
 private inFlight=0;
 private dummy=hashPassword(randomBytes(24).toString('hex'));
 constructor(@Inject(DATABASE)private pool:Pool){}
 async login(email:string,password:string){
  if(this.inFlight>=4)throw new HttpException('Too many requests',429);this.inFlight++;
  try{
   const rate=(await this.pool.query(`INSERT INTO staff_login_attempts(identity_hash,attempts,window_start) VALUES($1,1,now())
    ON CONFLICT(identity_hash) DO UPDATE SET attempts=CASE WHEN staff_login_attempts.window_start<now()-interval '15 minutes' THEN 1 ELSE staff_login_attempts.attempts+1 END,
    window_start=CASE WHEN staff_login_attempts.window_start<now()-interval '15 minutes' THEN now() ELSE staff_login_attempts.window_start END RETURNING attempts`,[tokenHash(email)])).rows[0];
   if(rate.attempts>10)throw new HttpException('Too many requests',429);
   const user=(await this.pool.query('SELECT id,password_hash,active FROM staff_users WHERE email=$1',[email])).rows[0];
   if(!await verifyPassword(password,user?.password_hash??await this.dummy)||!user?.active)throw new UnauthorizedException();
   const token=randomBytes(32).toString('base64url'),csrf=randomBytes(32).toString('base64url');
   const saved=await this.pool.query(`INSERT INTO staff_sessions(token_hash,user_id,csrf_hash,environment,expires_at)
    SELECT $1,id,$3,$4,now()+interval '8 hours' FROM staff_users WHERE id=$2 AND active RETURNING token_hash`,[tokenHash(token),user.id,tokenHash(csrf),process.env.APP_ENV??'local']);
   if(!saved.rowCount)throw new UnauthorizedException();return{token,csrf};
  }finally{this.inFlight--;}
 }
 async authenticate(token:string):Promise<StaffScope>{
  if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw new UnauthorizedException();
  const row=(await this.pool.query(`SELECT u.id,u.organization_id,u.owner,s.csrf_hash FROM staff_sessions s JOIN staff_users u ON u.id=s.user_id
   WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND s.environment=$2 AND u.active`,[tokenHash(token),process.env.APP_ENV??'local'])).rows[0];
  if(!row)throw new UnauthorizedException();
  const properties=row.owner?(await this.pool.query("SELECT id AS \"propertyId\",'owner' AS role FROM properties WHERE organization_id=$1",[row.organization_id])).rows:
   (await this.pool.query('SELECT property_id AS "propertyId",role FROM staff_assignments WHERE user_id=$1 AND organization_id=$2',[row.id,row.organization_id])).rows;
  return{userId:row.id,organizationId:row.organization_id,owner:row.owner,properties,sessionHash:tokenHash(token),csrfHash:row.csrf_hash};
 }
 async logout(scope:StaffScope){await this.pool.query('UPDATE staff_sessions SET revoked_at=now() WHERE token_hash=$1',[scope.sessionHash]);return{status:'logged_out'};}
 async superAccess(scope:StaffScope){const r=await this.pool.query('SELECT 1 FROM platform_super_admin_grants WHERE user_id=$1 AND environment=$2 AND revoked_at IS NULL',[scope.userId,process.env.APP_ENV??'local']);return{enabled:!!r.rowCount};}
 async superUsers(scope:StaffScope){if(!(await this.superAccess(scope)).enabled)throw new ForbiddenException();return{users:(await this.pool.query('SELECT id,email,owner,active FROM staff_users WHERE organization_id=$1 ORDER BY email LIMIT 100',[scope.organizationId])).rows};}
 async superCreate(scope:StaffScope,input:{email:string;password:string;role:'owner'|'manager'|'receptionist';propertyId?:string}){const hash=await hashPassword(input.password),id=randomUUID();return transaction(this.pool,async db=>{await this.lockedActor(db,scope);if(!(await db.query('SELECT 1 FROM platform_super_admin_grants WHERE user_id=$1 AND environment=$2 AND revoked_at IS NULL FOR UPDATE',[scope.userId,process.env.APP_ENV??'local'])).rowCount)throw new ForbiddenException();if(input.role!=='owner'&&(!input.propertyId||!(await db.query('SELECT 1 FROM properties WHERE id=$1 AND organization_id=$2',[input.propertyId,scope.organizationId])).rowCount))throw new ForbiddenException();await db.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,scope.organizationId,input.email,hash,input.role==='owner']);if(input.role!=='owner')await db.query('INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)',[scope.organizationId,id,input.propertyId,input.role]);await db.query("INSERT INTO platform_super_admin_audit(environment,actor_id,target_organization_id,target_user_id,action) VALUES($1,$2,$3,$4,'user.created')",[process.env.APP_ENV??'local',scope.userId,scope.organizationId,id]);return{id,email:input.email};},8000);}
 async superUpdate(scope:StaffScope,id:string,input:{password?:string;active?:boolean}){const passwordHash=input.password?await hashPassword(input.password):undefined;return transaction(this.pool,async db=>{await this.lockedActor(db,scope);const grant=await db.query('SELECT 1 FROM platform_super_admin_grants WHERE user_id=$1 AND environment=$2 AND revoked_at IS NULL FOR UPDATE',[scope.userId,process.env.APP_ENV??'local']);if(!grant.rowCount)throw new ForbiddenException();const target=(await db.query('SELECT owner,active FROM staff_users WHERE id=$1 AND organization_id=$2 FOR UPDATE',[id,scope.organizationId])).rows[0];if(!target||id===scope.userId)throw new ForbiddenException();if(input.active===false&&target.owner){const owners=await db.query('SELECT id FROM staff_users WHERE organization_id=$1 AND owner AND active FOR UPDATE',[scope.organizationId]);if(owners.rowCount===1)throw new ForbiddenException();}if(input.active===false&&(await db.query('SELECT 1 FROM platform_super_admin_grants WHERE user_id=$1 AND environment=$2 AND revoked_at IS NULL',[id,process.env.APP_ENV??'local'])).rowCount)throw new ForbiddenException();await db.query('UPDATE staff_users SET password_hash=COALESCE($3,password_hash),active=COALESCE($4,active),access_version=access_version+1 WHERE id=$1 AND organization_id=$2',[id,scope.organizationId,passwordHash??null,input.active??null]);await db.query('UPDATE staff_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[id]);if(passwordHash)await db.query("INSERT INTO platform_super_admin_audit(environment,actor_id,target_organization_id,target_user_id,action) VALUES($1,$2,$3,$4,'user.password_reset')",[process.env.APP_ENV??'local',scope.userId,scope.organizationId,id]);if(input.active!==undefined)await db.query('INSERT INTO platform_super_admin_audit(environment,actor_id,target_organization_id,target_user_id,action) VALUES($1,$2,$3,$4,$5)',[process.env.APP_ENV??'local',scope.userId,scope.organizationId,id,input.active?'user.activated':'user.deactivated']);return{status:'updated'};},8000);}
 private async lockedActor(db:PoolClient,scope:StaffScope){
  await db.query('SELECT id FROM organizations WHERE id=$1 FOR UPDATE',[scope.organizationId]);
  const actor=(await db.query(`SELECT u.owner FROM staff_users u JOIN staff_sessions s ON s.user_id=u.id WHERE u.id=$1 AND u.organization_id=$2 AND u.active
   AND s.token_hash=$3 AND s.revoked_at IS NULL AND s.expires_at>now() AND s.environment=$4 FOR UPDATE OF u`,[scope.userId,scope.organizationId,scope.sessionHash,process.env.APP_ENV??'local'])).rows[0];
  if(!actor)throw new ForbiddenException();return actor;
 }
 async create(scope:StaffScope,email:string,password:string,propertyId:string,role:string){
  if(!scope.owner&&!scope.properties.some(p=>p.propertyId===propertyId&&p.role==='manager'&&role==='receptionist'))throw new ForbiddenException();
  if(!scope.properties.some(p=>p.propertyId===propertyId))throw new ForbiddenException();
  const passwordHash=await hashPassword(password),id=randomUUID();
  return transaction(this.pool,async db=>{
   const actor=await this.lockedActor(db,scope);
   if(!actor.owner&&(role!=='receptionist'||!(await db.query("SELECT 1 FROM staff_assignments WHERE user_id=$1 AND property_id=$2 AND role='manager'",[scope.userId,propertyId])).rowCount))throw new ForbiddenException();
   if(!(await db.query('SELECT 1 FROM properties WHERE id=$1 AND organization_id=$2',[propertyId,scope.organizationId])).rowCount)throw new ForbiddenException();
   await db.query('INSERT INTO staff_users(id,organization_id,email,password_hash) VALUES($1,$2,$3,$4)',[id,scope.organizationId,email,passwordHash]);
   await db.query('INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)',[scope.organizationId,id,propertyId,role]);
   await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$3,'staff.created',$4)",[scope.organizationId,scope.userId,id,propertyId]);return{id,email,propertyId,role};
  });
 }
 async deactivate(scope:StaffScope,id:string){
  if(!scope.owner||id===scope.userId)throw new ForbiddenException();
  return transaction(this.pool,async db=>{
   if(!(await this.lockedActor(db,scope)).owner)throw new ForbiddenException();
   const row=await db.query('UPDATE staff_users SET active=false WHERE id=$1 AND organization_id=$2 AND NOT owner RETURNING id',[id,scope.organizationId]);
   if(!row.rowCount)throw new ForbiddenException();
   await db.query('UPDATE staff_sessions SET revoked_at=now() WHERE user_id=$1',[id]);
   await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action) VALUES($1,$2,$3,'staff.deactivated')",[scope.organizationId,scope.userId,id]);return{status:'deactivated'};
  });
 }
}
