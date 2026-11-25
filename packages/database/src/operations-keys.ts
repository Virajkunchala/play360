import {createHash,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import type {Pool} from 'pg';
import {transaction} from './connection';
import type {AppEnvironment} from '../../contracts/src';

export interface OperationsScope{credentialId:string;organizationId:string;environment:AppEnvironment;propertyIds:string[];permissions:string[];}
const hash=(secret:string,salt:string)=>createHash('sha256').update('play360-operations-v1:').update(salt).update(':').update(secret).digest('hex');
export async function issueOperationsKey(pool:Pool,input:{organizationId:string;environment:AppEnvironment;propertyIds:string[];label:string;permissions?:string[];expiresAt?:Date}){
  const permissions=input.permissions??['operations:read'];
  if(!input.propertyIds.length||input.propertyIds.length>100||new Set(input.propertyIds).size!==input.propertyIds.length||!input.label.trim()||input.label.length>100)throw new Error('Invalid operations scope');
  if(!permissions.length||permissions.some(permission=>!['operations:read','operations:manage'].includes(permission)))throw new Error('Invalid operations permission');
  if(input.expiresAt&&(!Number.isFinite(input.expiresAt.getTime())||input.expiresAt<=new Date()))throw new Error('Expiry must be future');
  const id=randomUUID(),selector=randomBytes(12).toString('hex'),secret=randomBytes(32).toString('base64url'),salt=randomBytes(16).toString('hex');
  await transaction(pool,async client=>{
    await client.query('INSERT INTO operations_credentials(id,organization_id,environment,selector,salt,verifier,permissions,label,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id,input.organizationId,input.environment,selector,salt,hash(secret,salt),permissions,input.label,input.expiresAt??null]);
    for(const property of input.propertyIds)await client.query('INSERT INTO operations_credential_properties(credential_id,organization_id,property_id) VALUES($1,$2,$3)',[id,input.organizationId,property]);
  });
  return{id,key:'p360ops_'+selector+'.'+secret};
}
export async function authenticateOperationsKey(pool:Pool,raw:string,environment:AppEnvironment):Promise<OperationsScope|null>{
  const match=/^p360ops_([a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/.exec(raw);if(!match)return null;
  const row=(await pool.query<{id:string;organization_id:string;salt:string;verifier:string;permissions:string[];property_ids:string[]}>(
    `SELECT c.id,c.organization_id,c.salt,c.verifier,c.permissions,ARRAY(SELECT p.property_id::text FROM operations_credential_properties p WHERE p.credential_id=c.id ORDER BY p.property_id) AS property_ids
     FROM operations_credentials c WHERE c.selector=$1 AND c.environment=$2 AND c.revoked_at IS NULL AND (c.expires_at IS NULL OR c.expires_at>now())`,[match[1],environment])).rows[0];
  if(!row)return null;
  const candidate=Buffer.from(hash(match[2]!,row.salt),'hex'),expected=Buffer.from(row.verifier,'hex');
  if(candidate.length!==expected.length||!timingSafeEqual(candidate,expected))return null;
  return{credentialId:row.id,organizationId:row.organization_id,environment,propertyIds:row.property_ids,permissions:row.permissions};
}
export async function revokeOperationsKey(pool:Pool,id:string,environment:AppEnvironment):Promise<boolean>{
  return (await pool.query('UPDATE operations_credentials SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1 AND environment=$2',[id,environment])).rowCount===1;
}
