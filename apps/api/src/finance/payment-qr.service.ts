import {Inject,Injectable,ConflictException,NotFoundException,UnprocessableEntityException} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {DATABASE} from '../database.module';
import type {StaffScope} from '../identity/staff.service';
import {transaction} from '../../../../packages/database/src/connection';
import {GoodsService} from '../stock/goods.service';

export type QrInput={id?:string;name:string;imageData:string;sportKeys:string[];generalDefault:boolean;enabled:boolean;expectedVersion:number};
const sports=new Set(['badminton','table_tennis','cricket','snooker']);
const pngSignature=Buffer.from([137,80,78,71,13,10,26,10]);
const jpegSignature=Buffer.from([255,216,255]);
function validateQrImage(imageData:string){
 const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(imageData);
 if(!match)throw new UnprocessableEntityException('UPI_QR_IMAGE_INVALID');
 const encoded=match[2]!;
 const image=Buffer.from(encoded,'base64');
 const signature=match[1]==='png'?pngSignature:jpegSignature;
 if(image.length>500000||image.toString('base64')!==encoded||!image.subarray(0,signature.length).equals(signature)){
  throw new UnprocessableEntityException('UPI_QR_IMAGE_INVALID');
 }
}
@Injectable() export class PaymentQrService extends GoodsService {
 constructor(@Inject(DATABASE) pool:Pool){super(pool);}
 private row(r:any){return{id:r.id,name:r.name,imageData:r.image_data,sportKeys:r.sport_keys,generalDefault:r.general_default,enabled:r.enabled,version:r.version};}
 async listProfiles(s:StaffScope,p:string){return transaction(this.pool,async db=>{const access=await this.access(db,s,p);const rows=(await db.query('SELECT * FROM payment_qr_profiles WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND ($4 OR enabled) ORDER BY general_default DESC,name,id',[...this.args(s,p),access.manage])).rows;return{manage:access.manage,profiles:rows.map(r=>this.row(r))};},8000);}
 async saveProfile(s:StaffScope,p:string,input:QrInput){return transaction(this.pool,async db=>{await this.access(db,s,p,true);const id=input.id??randomUUID(), keys=[...new Set(input.sportKeys)].sort();if(!input.name.trim()||input.name.length>80||keys.some(k=>!sports.has(k)))throw new UnprocessableEntityException('UPI_QR_PROFILE_INVALID');validateQrImage(input.imageData);const old=(await db.query('SELECT version FROM payment_qr_profiles WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND id=$4 FOR UPDATE',[...this.args(s,p),id])).rows[0];if((old?.version??0)!==input.expectedVersion)throw new ConflictException('UPI_QR_PROFILE_CHANGED');if(input.generalDefault)await db.query('UPDATE payment_qr_profiles SET general_default=false,version=version+1,updated_at=now() WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND general_default AND id<>$4',[...this.args(s,p),id]);if(old)await db.query('UPDATE payment_qr_profiles SET name=$5,image_data=$6,sport_keys=$7,general_default=$8,enabled=$9,version=version+1,actor_id=$10,updated_at=now() WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND id=$4',[...this.args(s,p),id,input.name.trim(),input.imageData,keys,input.generalDefault,input.enabled,s.userId]);else await db.query('INSERT INTO payment_qr_profiles(id,organization_id,property_id,environment,name,image_data,sport_keys,general_default,enabled,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[id,...this.args(s,p),input.name.trim(),input.imageData,keys,input.generalDefault,input.enabled,s.userId]);await this.audit(db,s,p,'payment_qr.saved');const row=(await db.query('SELECT * FROM payment_qr_profiles WHERE id=$1',[id])).rows[0];return this.row(row);},8000);}
 async remove(s:StaffScope,p:string,id:string,expectedVersion:number){return transaction(this.pool,async db=>{await this.access(db,s,p,true);const used=(await db.query('SELECT 1 FROM collection_receipts WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND upi_qr_profile_id=$4 LIMIT 1',[...this.args(s,p),id])).rowCount;if(used)throw new ConflictException('UPI_QR_PROFILE_USED');const r=await db.query('DELETE FROM payment_qr_profiles WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND id=$4 AND version=$5',[...this.args(s,p),id,expectedVersion]);if(!r.rowCount)throw new NotFoundException();await this.audit(db,s,p,'payment_qr.deleted');return{deleted:true};},8000);}
}
