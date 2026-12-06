import {ConflictException,UnprocessableEntityException} from '@nestjs/common';
import {randomUUID,createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import type {StaffScope} from '../identity/staff.service';
import {businessToday} from '../inventory/slot-grid';
import {matchingPaymentQrs} from '../../../../packages/contracts/src/payment-qr-routing';
type QrRow={id:string;name:string;sport_keys:string[];general_default:boolean};
export type Split={cashMinor:number;upiMinor:number;upiReference?:string;upiQrProfileId?:string};
export function exact(value:unknown){const n=Number(value);if(!Number.isSafeInteger(n))throw new UnprocessableEntityException('COLLECTION_AMOUNT_INVALID');return n;}
export async function tracking(db:PoolClient,s:StaffScope,p:string){return!!(await db.query('SELECT 1 FROM collection_windows WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND ended_at IS NULL',[s.organizationId,p,process.env.APP_ENV??'local'])).rowCount;}
export async function ledgerInsert(db:PoolClient,s:StaffScope,p:string,input:Split&{reference:string;targetKind:string;targetId:string;direction?:string;originalId?:string;reason?:string}){
 const env=process.env.APP_ENV??'local',hash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
 const old=(await db.query('SELECT * FROM collection_receipts WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND reference=$4',[s.organizationId,p,env,input.reference])).rows[0];if(old){if(old.request_hash!==hash)throw new ConflictException('COLLECTION_REFERENCE_CONFLICT');return old;}
 if(!Number.isSafeInteger(input.cashMinor)||!Number.isSafeInteger(input.upiMinor)||input.cashMinor<0||input.upiMinor<0||!Number.isSafeInteger(input.cashMinor+input.upiMinor)||input.cashMinor+input.upiMinor<1)throw new UnprocessableEntityException('COLLECTION_AMOUNT_INVALID');
 const balanceActor=input.direction==='reversal'?(await db.query('SELECT balance_actor_id FROM collection_receipts WHERE id=$1 AND organization_id=$2 AND property_id=$3 AND environment=$4',[input.originalId,s.organizationId,p,env])).rows[0]?.balance_actor_id:s.userId;if(!balanceActor)throw new ConflictException('COLLECTION_REFERENCE_CONFLICT');
 if((await db.query('SELECT 1 FROM cash_closings WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND actor_id=$4 AND business_date=$5 AND reopened_at IS NULL',[s.organizationId,p,env,balanceActor,businessToday()])).rowCount)throw new ConflictException('CASH_DAY_CLOSED');
 const ref=input.upiReference?.trim()||null;if(ref&&(!input.upiMinor||ref.length>100))throw new UnprocessableEntityException('COLLECTION_AMOUNT_INVALID');
 let qr:QrRow|undefined;
 if(input.upiMinor>0&&(!input.direction||input.direction==='collection')){
  const {rows:profiles}=await db.query<QrRow>(`SELECT id,name,sport_keys,general_default FROM payment_qr_profiles
   WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND enabled`,[s.organizationId,p,env]);
  if(profiles.length){
   const sports=input.targetKind==='walk_in'?(await db.query<{sport:string}>(`SELECT DISTINCT entry->>'sport' AS sport
    FROM staff_booking_prices pr JOIN inventory_operations o ON o.id=pr.operation_id,
    LATERAL jsonb_array_elements(pr.entries) entry
    WHERE o.id=$1 AND o.organization_id=$2 AND o.staff_property_id=$3 AND o.staff_environment=$4
    AND entry->>'sport' IS NOT NULL`,[input.targetId,s.organizationId,p,env])).rows.map(row=>row.sport):[];
   const matching=matchingPaymentQrs(profiles.map(row=>({...row,sportKeys:row.sport_keys,generalDefault:row.general_default})),sports);
   if(!matching.length)throw new UnprocessableEntityException('UPI_QR_NOT_CONFIGURED');
   if(!input.upiQrProfileId)throw new UnprocessableEntityException('UPI_QR_PROFILE_REQUIRED');
   qr=matching.find(row=>row.id===input.upiQrProfileId);
  }
  if(input.upiQrProfileId&&!qr)throw new UnprocessableEntityException('UPI_QR_PROFILE_INVALID');
 }
 else if(input.upiQrProfileId)throw new UnprocessableEntityException('UPI_QR_PROFILE_INVALID');
 if(ref&&(!input.direction||input.direction==='collection')&&(await db.query("SELECT 1 FROM collection_receipts WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND upi_reference=$4 AND direction='collection'",[s.organizationId,p,env,ref])).rowCount)throw new ConflictException('UPI_REFERENCE_USED');
 return(await db.query(`INSERT INTO collection_receipts(id,organization_id,property_id,environment,reference,target_kind,target_id,direction,original_id,cash_minor,upi_minor,upi_reference,upi_qr_profile_id,upi_qr_snapshot,reason,request_hash,actor_id,balance_actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,[randomUUID(),s.organizationId,p,env,input.reference,input.targetKind,input.targetId,input.direction??'collection',input.originalId??null,input.cashMinor,input.upiMinor,ref,qr?.id??null,qr?{id:qr.id,name:qr.name,sportKeys:qr.sport_keys,generalDefault:qr.general_default}:null,input.reason??'',hash,s.userId,balanceActor])).rows[0];
}

export async function collectInline(db:PoolClient,s:StaffScope,p:string,kind:'walk_in'|'goods_sale'|'rental',id:string,total:number,payment?:Split){
 if(!payment)return;
 if(!await tracking(db,s,p))throw new ConflictException('COLLECTIONS_DISABLED');
 const sum=payment.cashMinor+payment.upiMinor;if(!Number.isSafeInteger(sum)||sum<0||sum>total)throw new UnprocessableEntityException('COLLECTION_EXCEEDS_BALANCE');if(total===0&&sum===0)return;
 await ledgerInsert(db,s,p,{...payment,reference:'AUTO-'+id,targetKind:kind,targetId:id});
 await db.query("INSERT INTO staff_access_audit(organization_id,actor_id,target_id,action,property_id) VALUES($1,$2,$2,'collection.recorded',$3)",[s.organizationId,s.userId,p]);
}
