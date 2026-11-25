import {Inject,Injectable,ForbiddenException,UnprocessableEntityException} from '@nestjs/common';
import type {Pool} from 'pg';
import {DATABASE} from '../database.module';
import {GoodsService} from '../stock/goods.service';
import type {StaffScope} from '../identity/staff.service';
import {transaction} from '../../../../packages/database/src/connection';
import {validDate} from '../inventory/slot-grid';
export type GoodsReportKind='purchases'|'sales'|'rentals';
function safe(value:unknown){const n=Number(value??0);if(!Number.isSafeInteger(n))throw new UnprocessableEntityException('REPORT_TOTAL_TOO_LARGE');return n;}
@Injectable()
export class GoodsReportingService extends GoodsService{
 constructor(@Inject(DATABASE)pool:Pool){super(pool);}
 async goodsReport(s:StaffScope,p:string,kind:GoodsReportKind,from:string,to:string,after:string,csv:boolean){validDate(from);validDate(to);const days=(Date.parse(to)-Date.parse(from))/86400000;if(days<0||days>365)throw new UnprocessableEntityException('INVALID_REPORT_RANGE');
  return transaction(this.pool,async db=>{await this.access(db,s,p,true);
   const config=(await db.query("SELECT config FROM property_configuration_versions WHERE organization_id=$1 AND property_id=$2 AND state='active'",[s.organizationId,p])).rows[0];if(!config?.config.modules.reporting)throw new ForbiddenException('REPORTING_DISABLED');
   const source=kind==='rentals'?`SELECT id,to_char(created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS date,snapshot->>'sku' AS sku,snapshot->>'name' AS name,quantity,hourly_minor AS unit_minor,total_minor AS amount_minor,minutes,returned,quantity-returned AS outstanding,operation_id AS booking_id,resource_id FROM equipment_rentals WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND created_at>=($4::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND created_at<(($5::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')`:
    `SELECT id,business_date::text AS date,item_snapshot->>'sku' AS sku,item_snapshot->>'name' AS name,quantity,unit_minor,total_minor AS amount_minor,0 AS minutes,0 AS returned,0 AS outstanding,NULL::uuid AS booking_id,NULL::text AS resource_id FROM goods_transactions WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND business_date BETWEEN $4::date AND $5::date AND kind='${kind==='purchases'?'purchase':'sale'}'`;
   const args=[s.organizationId,p,this.env,from,to];
   const summary=(await db.query(`WITH entries AS (${source}) SELECT count(*)::text AS entries,COALESCE(sum(quantity),0)::text AS quantity,COALESCE(sum(amount_minor),0)::text AS amount,COALESCE(sum(returned),0)::text AS returned,COALESCE(sum(outstanding),0)::text AS outstanding FROM entries`,args)).rows[0];
   const limit=csv?1000:100,rows=(await db.query(`WITH entries AS (${source}) SELECT id,date,sku,name,quantity,unit_minor::text,amount_minor::text,minutes,returned,outstanding,booking_id,resource_id FROM entries WHERE ($6::uuid IS NULL OR id>$6::uuid) ORDER BY id LIMIT $7`,[...args,csv?null:after||null,limit+1])).rows;
   if(csv&&rows.length>limit)throw new UnprocessableEntityException('REPORT_EXPORT_TOO_LARGE');
   return{propertyId:p,kind,from,to,currency:'INR',summary:{entries:safe(summary.entries),quantity:safe(summary.quantity),amountMinor:safe(summary.amount),returned:safe(summary.returned),outstanding:safe(summary.outstanding)},rows:rows.slice(0,limit).map(r=>({id:r.id,date:r.date,sku:r.sku,name:r.name,quantity:r.quantity,unitMinor:safe(r.unit_minor),amountMinor:safe(r.amount_minor),minutes:r.minutes,returned:r.returned,outstanding:r.outstanding,bookingId:r.booking_id,resourceId:r.resource_id})),nextCursor:rows.length>limit?rows[limit-1].id:null,definition:kind==='rentals'?'Charges recorded on issue date (IST), based on booked duration. Returns/outstanding are current status, not historical as-of values. Returns do not reverse charges.': 'Recorded '+kind+' on entered business dates. Opening stock and stock corrections are excluded. Amounts are not verified cash payments.'};
  },15000);
 }
}
