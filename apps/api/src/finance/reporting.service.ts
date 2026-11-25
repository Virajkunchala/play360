import {Inject,Injectable,ForbiddenException,NotFoundException,UnprocessableEntityException} from '@nestjs/common';
import type {Pool} from 'pg';
import {DATABASE} from '../database.module';
import {transaction} from '../../../../packages/database/src/connection';
import type {StaffScope} from '../identity/staff.service';
import {validDate} from '../inventory/slot-grid';
const keys=['partnerGrossBookedMinor','partnerCancelledBookedMinor','partnerCancellationAdjustmentsMinor','walkInBookedMinor','walkInCancelledMinor','membershipPaymentsMinor','partnerCollectionsMinor','partnerRefundsMinor','districtCollectionsMinor','districtCancelledValueMinor','goodsSalesMinor','goodsPurchasesMinor','rentalChargesMinor'] as const;
type Values=Record<typeof keys[number],bigint>;
function zero():Values{return{partnerGrossBookedMinor:0n,partnerCancelledBookedMinor:0n,partnerCancellationAdjustmentsMinor:0n,walkInBookedMinor:0n,walkInCancelledMinor:0n,membershipPaymentsMinor:0n,partnerCollectionsMinor:0n,partnerRefundsMinor:0n,districtCollectionsMinor:0n,districtCancelledValueMinor:0n,goodsSalesMinor:0n,goodsPurchasesMinor:0n,rentalChargesMinor:0n};}
function money(v:unknown){return BigInt(String(v??0));}
function safe(v:bigint){const n=Number(v);if(!Number.isSafeInteger(n))throw new UnprocessableEntityException('REPORT_TOTAL_TOO_LARGE');return n;}
function values(v:Values){return Object.fromEntries(keys.map(k=>[k,safe(v[k])])) as Record<typeof keys[number],number>;}
@Injectable()
export class ReportingService{
 constructor(@Inject(DATABASE)private pool:Pool){}
 async report(s:StaffScope,p:string,from:string,to:string){validDate(from);validDate(to);const days=(Date.parse(to)-Date.parse(from))/86400000;if(days<0||days>365)throw new UnprocessableEntityException('INVALID_REPORT_RANGE');
  return transaction(this.pool,async db=>{
   await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const role=(await db.query(`SELECT u.owner,a.role FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id LEFT JOIN staff_assignments a ON a.user_id=u.id AND a.property_id=$3
    WHERE u.id=$1 AND u.organization_id=$2 AND u.active AND ss.token_hash=$4 AND ss.revoked_at IS NULL AND ss.expires_at>now() AND ss.environment=$5`,[s.userId,s.organizationId,p,s.sessionHash,process.env.APP_ENV??'local'])).rows[0];
   if(!role||(!role.owner&&role.role!=='manager'))throw new ForbiddenException();
   const property=(await db.query(`SELECT p.name,p.currency,p.timezone,c.config FROM properties p JOIN property_configuration_versions c ON c.organization_id=p.organization_id AND c.property_id=p.id AND c.state='active' WHERE p.id=$1 AND p.organization_id=$2`,[p,s.organizationId])).rows[0];
   if(!property)throw new NotFoundException();if(!property.config.modules.reporting)throw new ForbiddenException('REPORTING_DISABLED');if(property.currency!=='INR'||property.timezone!=='Asia/Kolkata')throw new UnprocessableEntityException();
   const rows=(await db.query(`SELECT o.id,o.external_reference,o.kind,o.state,o.expires_at,COALESCE(i.provider,CASE WHEN o.staff_source='district' THEN 'district' ELSE 'staff' END) AS channel,
    to_char(o.created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS created_day,
    to_char(ev.confirmed AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS confirmed_day,
    to_char(ev.cancelled AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS cancelled_day,
    to_char(ev.refunded AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS refunded_day,
    CASE WHEN i.provider='playo' THEN o.provider_metadata->>'priceMinor' ELSE o.payment->>'amountMinor' END AS partner_value,prices.charged_minor::text AS charged,COALESCE(o.payment->>'amountMinor',district.reported_minor::text) AS collected,
    COALESCE((SELECT sum((pi.refund_receipt->>'refundAtPlayoMinor')::numeric)::text FROM playo_entry_identities pi WHERE pi.operation_id=o.id), '0') AS refunded,
    NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId' IS DISTINCT FROM $2::text) AS wholly_scoped
    FROM inventory_operations o LEFT JOIN partner_integrations i ON i.id=o.integration_id LEFT JOIN staff_booking_prices prices ON prices.operation_id=o.id LEFT JOIN district_booking_details district ON district.operation_id=o.id
    LEFT JOIN LATERAL(SELECT min(created_at) FILTER(WHERE event_type='booking.confirmed') AS confirmed,min(created_at) FILTER(WHERE event_type='booking.cancelled') AS cancelled,min(created_at) FILTER(WHERE event_type='refund.reported') AS refunded FROM inventory_events WHERE operation_id=o.id) ev ON true
    WHERE o.organization_id=$1 AND COALESCE(i.environment,o.staff_environment)=$3 AND o.kind IN ('booking','hold')
    AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId'=$2::text)
    AND ((o.created_at>=($4::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND o.created_at<(($5::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
      OR o.id IN(SELECT operation_id FROM inventory_events WHERE organization_id=$1 AND created_at>=($4::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND created_at<(($5::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata') AND event_type IN ('booking.confirmed','booking.cancelled','refund.reported')))
    ORDER BY o.id`,[s.organizationId,p,process.env.APP_ENV??'local',from,to])).rows;
   const totals=zero(),daily=new Map<string,Values&{bookings:number;cancellations:number}>();for(let n=0;n<=days;n++){const day=new Date(Date.parse(from)+n*86400000).toISOString().slice(0,10);daily.set(day,{...zero(),bookings:0,cancellations:0});}
   const channel=new Map<string,{source:string;confirmed:number;cancelled:number;reserved:number;collections:bigint;refunds:bigint;gross:bigint;cancelledValue:bigint;adjustments:bigint}>();const partnerBookings:any[]=[];let excluded=0,districtUnreportedBookings=0,partnerUnknownValues=0;
   const add=(key:typeof keys[number],day:string|null,value:unknown)=>{if(day&&daily.has(day)){const v=money(value);totals[key]+=v;daily.get(day)![key]+=v;}};
   for(const row of rows){if(!row.wholly_scoped){excluded++;continue;}const c=channel.get(row.channel)??{source:row.channel,confirmed:0,cancelled:0,reserved:0,collections:0n,refunds:0n,gross:0n,cancelledValue:0n,adjustments:0n};channel.set(row.channel,c);
    const confirmedDay=row.confirmed_day??(row.kind==='booking'?row.created_day:null);
    if(['playo','khelomore'].includes(row.channel)&&confirmedDay){
     const value=money(row.partner_value),cancelled=!!row.cancelled_day||row.state==='cancelled';
     if(row.partner_value===null)partnerUnknownValues++;
     if(daily.has(confirmedDay)){add('partnerGrossBookedMinor',confirmedDay,value);c.gross+=value;if(cancelled){add('partnerCancelledBookedMinor',confirmedDay,value);c.cancelledValue+=value;}}
     if(cancelled&&row.cancelled_day&&daily.has(row.cancelled_day)){add('partnerCancellationAdjustmentsMinor',row.cancelled_day,value);c.adjustments+=value;}
     partnerBookings.push({bookingId:row.id,reference:row.external_reference,source:row.channel,confirmedDate:confirmedDay,cancelledDate:row.cancelled_day,status:row.state,originalBookedMinor:row.partner_value===null?null:safe(value),remainingBookedMinor:row.partner_value===null?null:cancelled?0:safe(value),includedInConfirmationCohort:daily.has(confirmedDay)});
    }
    if(confirmedDay&&daily.has(confirmedDay)){daily.get(confirmedDay)!.bookings++;c.confirmed++;if(row.channel==='staff')add('walkInBookedMinor',confirmedDay,row.charged);else if(row.channel==='district'){if(row.collected===null)districtUnreportedBookings++;add('districtCollectionsMinor',confirmedDay,row.collected);c.collections+=money(row.collected);}else{add('partnerCollectionsMinor',confirmedDay,row.collected);c.collections+=money(row.collected);}}
    if(row.cancelled_day&&daily.has(row.cancelled_day)){daily.get(row.cancelled_day)!.cancellations++;c.cancelled++;if(row.channel==='staff')add('walkInCancelledMinor',row.cancelled_day,row.charged);else if(row.channel==='district')add('districtCancelledValueMinor',row.cancelled_day,row.collected);}
    if(row.state==='held'&&new Date(row.expires_at).getTime()>Date.now()&&daily.has(row.created_day))c.reserved++;
    if(row.refunded_day&&daily.has(row.refunded_day)){add('partnerRefundsMinor',row.refunded_day,row.refunded);c.refunds+=money(row.refunded);}
   }
   const members=(await db.query(`SELECT state,paid_minor::text,to_char(completed_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS completed_day FROM membership_transactions
    WHERE organization_id=$1 AND property_id=$2 AND ((completed_at>=($3::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND completed_at<(($4::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')) OR (created_at>=($3::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND created_at<(($4::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')))`,[s.organizationId,p,from,to])).rows;
   let completedMemberships=0,pendingMemberships=0,rejectedMemberships=0;for(const m of members){if(m.state==='completed'&&daily.has(m.completed_day)){add('membershipPaymentsMinor',m.completed_day,m.paid_minor);completedMemberships++;}else if(m.state==='pending')pendingMemberships++;else if(m.state==='rejected')rejectedMemberships++;}
   const goods=(await db.query("SELECT kind,business_date::text AS day,sum(total_minor)::text AS amount FROM goods_transactions WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND business_date BETWEEN $4::date AND $5::date AND kind IN ('sale','purchase') GROUP BY kind,business_date",[s.organizationId,p,process.env.APP_ENV??'local',from,to])).rows;
   for(const g of goods)add(g.kind==='sale'?'goodsSalesMinor':'goodsPurchasesMinor',g.day,g.amount);
   const rentals=(await db.query("SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS day,sum(total_minor)::text AS amount FROM equipment_rentals WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND created_at>=($4::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND created_at<(($5::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata') GROUP BY day",[s.organizationId,p,process.env.APP_ENV??'local',from,to])).rows;
   for(const r of rentals)add('rentalChargesMinor',r.day,r.amount);
   const resources=(await db.query(`SELECT r.id,COALESCE(r.tracking_code,r.name) AS code,r.name,
    COALESCE(sum(c.end_minute-c.start_minute),0)::text AS capacity,
    COALESCE(sum(c.end_minute-c.start_minute) FILTER(WHERE o.state='confirmed'),0)::text AS booked,
    COALESCE(sum(c.end_minute-c.start_minute) FILTER(WHERE o.state='held' AND o.expires_at>clock_timestamp()),0)::text AS held,
    COALESCE(sum(c.end_minute-c.start_minute) FILTER(WHERE o.state='blocked'),0)::text AS blocked
    FROM resources r LEFT JOIN inventory_cells c ON c.organization_id=r.organization_id AND c.property_id=r.property_id AND c.resource_id=r.id AND c.business_date BETWEEN $3::date AND $4::date
    LEFT JOIN inventory_allocations a ON a.cell_id=c.id AND a.active LEFT JOIN inventory_operations o ON o.id=a.operation_id AND (o.staff_environment=$5 OR o.integration_id IN(SELECT id FROM partner_integrations WHERE organization_id=$1 AND environment=$5))
    WHERE r.organization_id=$1 AND r.property_id=$2 GROUP BY r.id,r.tracking_code,r.name ORDER BY r.tracking_code,r.id`,[s.organizationId,p,from,to,process.env.APP_ENV??'local'])).rows.map(r=>({resourceId:r.id,code:r.code,name:r.name,generatedMinutes:safe(money(r.capacity)),bookedMinutes:safe(money(r.booked)),heldMinutes:safe(money(r.held)),blockedMinutes:safe(money(r.blocked)),utilizationPercent:Number(r.capacity)?Math.round(Number(r.booked)/Number(r.capacity)*1000)/10:0}));
   return{propertyId:p,propertyName:property.name,currency:'INR',from,to,totals:{...values(totals),partnerRemainingBookedMinor:safe(totals.partnerGrossBookedMinor-totals.partnerCancelledBookedMinor),partnerNetMovementMinor:safe(totals.partnerGrossBookedMinor-totals.partnerCancellationAdjustmentsMinor),partnerUnknownValues,netWalkInBookedMinor:safe(totals.walkInBookedMinor-totals.walkInCancelledMinor),completedMemberships,pendingMemberships,rejectedMemberships,districtUnreportedBookings},
    daily:[...daily].map(([date,v])=>({date,...values(v),partnerRemainingBookedMinor:safe(v.partnerGrossBookedMinor-v.partnerCancelledBookedMinor),partnerNetMovementMinor:safe(v.partnerGrossBookedMinor-v.partnerCancellationAdjustmentsMinor),bookings:v.bookings,cancellations:v.cancellations})),channels:[...channel.values()].map(c=>({source:c.source,confirmed:c.confirmed,cancelled:c.cancelled,reserved:c.reserved,reportedCollectionsMinor:safe(c.collections),reportedRefundsMinor:safe(c.refunds),grossBookedMinor:safe(c.gross),cancelledBookedMinor:safe(c.cancelledValue),remainingBookedMinor:safe(c.gross-c.cancelledValue),cancellationAdjustmentsMinor:safe(c.adjustments),netMovementMinor:safe(c.gross-c.adjustments)})),resources,
    partnerBookings,excludedCrossPropertyOperations:excluded,definitions:{rentals:'Equipment rental charges recorded at issue, based on booked duration; not verified cash collection. Returns do not reverse charges. No deposit or overtime.',goods:'Goods purchases and sales use their entered business dates. Opening stock and stock corrections are excluded.',district:'Known manually reported prepaid District amounts only; new entries may omit amounts and are excluded from monetary totals; cancellation value is not an issued or verified refund. No marketplace synchronization or settlement inferred.',walkIns:'Committed booking value, not recorded cash collection; cancellation is a value adjustment, not an issued refund.',memberships:'Staff-reported completed payments, recognized at completion; pending/rejected excluded.',partners:'Gross, cancelled and remaining booking values group bookings by confirmation date; cancelled bookings contribute zero remaining value, including cancellations after the selected period. Values use Playo price and KheloMore payment.amount; missing values are flagged, not replaced with collection amounts. Cancellation adjustments use actual cancellation dates; net movement can be negative when an earlier-month booking is cancelled. Customer collections/refunds remain separate facts and do not determine property cancellation adjustments. Remaining value is before commissions/deductions, not actual settlement. All figures reflect current booking status.',utilization:'Current allocation snapshot divided by generated native capacity; ungenerated days are not included.'}};
  },15000);
 }

 async staffActivity(s:StaffScope,p:string,from:string,to:string,actorId?:string,kind?:string){
  validDate(from);validDate(to);if(to<from||(Date.parse(to)-Date.parse(from))/86400000>365)throw new UnprocessableEntityException('INVALID_REPORT_RANGE');
  return transaction(this.pool,async db=>{
   await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
   const role=(await db.query(`SELECT u.owner,a.role FROM staff_users u JOIN staff_sessions ss ON ss.user_id=u.id LEFT JOIN staff_assignments a ON a.user_id=u.id AND a.property_id=$3
    WHERE u.id=$1 AND u.organization_id=$2 AND u.active AND ss.token_hash=$4 AND ss.revoked_at IS NULL AND ss.expires_at>now() AND ss.environment=$5`,[s.userId,s.organizationId,p,s.sessionHash,process.env.APP_ENV??'local'])).rows[0];
   if(!role||(!role.owner&&role.role!=='manager'))throw new ForbiddenException();
   const property=(await db.query(`SELECT p.name,p.currency,p.timezone,c.config FROM properties p JOIN property_configuration_versions c ON c.organization_id=p.organization_id AND c.property_id=p.id AND c.state='active' WHERE p.id=$1 AND p.organization_id=$2`,[p,s.organizationId])).rows[0];
   if(!property)throw new NotFoundException();if(!property.config.modules.reporting)throw new ForbiddenException('REPORTING_DISABLED');if(property.currency!=='INR'||property.timezone!=='Asia/Kolkata')throw new UnprocessableEntityException();

   const env=process.env.APP_ENV??'local',args=[s.organizationId,p,env,from,to];
   const rows=(await db.query(`WITH activity AS (
    SELECT o.id::text AS id,o.staff_actor_id AS actor,o.created_at,'walk_in'::text AS kind,o.state,o.external_reference AS reference,
     1::integer AS quantity,pr.charged_minor AS amount,0::bigint AS paid,NULL::bigint AS unit,NULL::integer AS balance,
     jsonb_build_object('slots',o.slots,'customer',o.customer->>'name') AS details
    FROM inventory_operations o JOIN staff_booking_prices pr ON pr.operation_id=o.id
    WHERE o.organization_id=$1 AND o.staff_property_id=$2 AND o.staff_environment=$3 AND o.staff_source='walk_in' AND o.kind='booking'
     AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId' IS DISTINCT FROM $2::text)
    UNION ALL
    SELECT g.id::text,g.actor_id,g.created_at,'goods_'||g.kind,'recorded',g.reference,g.quantity,g.total_minor,0,g.unit_minor,
     (g.response->>'balanceAfter')::integer,jsonb_build_object('item',g.item_snapshot->>'name','sku',g.item_snapshot->>'sku','businessDate',g.business_date,'stockChange',g.stock_delta)
    FROM goods_transactions g WHERE g.organization_id=$1 AND g.property_id=$2 AND g.environment=$3
    UNION ALL
    SELECT r.id::text,r.actor_id,r.created_at,'rental_issue',CASE WHEN r.returned=r.quantity THEN 'returned' WHEN r.returned>0 THEN 'part_returned' ELSE 'outstanding' END,r.reference,r.quantity,r.total_minor,0,r.hourly_minor,NULL,
     jsonb_build_object('item',r.snapshot->>'name','sku',r.snapshot->>'sku','bookingId',r.operation_id,'resource',r.resource_id,'serviceDate',r.booking_date,'minutes',r.minutes,'returned',r.returned)
    FROM equipment_rentals r WHERE r.organization_id=$1 AND r.property_id=$2 AND r.environment=$3
    UNION ALL
    SELECT e.reference,e.actor_id,e.created_at,'rental_return','recorded',e.reference,e.quantity,0,0,NULL,NULL,
     jsonb_build_object('item',r.snapshot->>'name','sku',r.snapshot->>'sku','rentalId',r.id,'bookingId',r.operation_id)
    FROM equipment_returns e JOIN equipment_rentals r ON r.id=e.rental_id AND r.organization_id=e.organization_id AND r.property_id=e.property_id AND r.environment=e.environment
    WHERE e.organization_id=$1 AND e.property_id=$2 AND e.environment=$3
    UNION ALL
    SELECT t.id::text,t.requester_id,t.created_at,'membership_'||t.action,t.state,t.reference,1,t.amount_minor,CASE WHEN t.state='completed' THEN t.paid_minor ELSE 0 END,NULL,NULL,
     jsonb_build_object('plan',pl.name,'planNameIsCurrent',true,'approverId',t.approver_id,'completedAt',t.completed_at,'validFrom',t.valid_from,'validUntil',t.valid_until)
    FROM membership_transactions t JOIN membership_plans pl ON pl.id=t.plan_id AND pl.organization_id=t.organization_id AND pl.property_id=t.property_id
    WHERE t.organization_id=$1 AND t.property_id=$2 AND t.environment=$3
   ) SELECT a.*,u.email AS staff FROM activity a JOIN staff_users u ON u.id=a.actor AND u.organization_id=$1
   WHERE a.created_at>=($4::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND a.created_at<(($5::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')
   ORDER BY a.created_at DESC,a.kind,a.id LIMIT 5001`,args)).rows;
   if(rows.length>5000)throw new UnprocessableEntityException('REPORT_EXPORT_TOO_LARGE');
   const unknown=(await db.query(`SELECT count(*)::int AS count FROM membership_transactions WHERE organization_id=$1 AND property_id=$2 AND environment IS NULL AND created_at>=($3::date::timestamp AT TIME ZONE 'Asia/Kolkata') AND created_at<(($4::date+1)::timestamp AT TIME ZONE 'Asia/Kolkata')`,[s.organizationId,p,from,to])).rows[0].count;
   const staff=[...new Map(rows.map(r=>[r.actor,{id:r.actor,label:r.staff}])).values()];
   const entries=rows.filter(r=>(!actorId||r.actor===actorId)&&(!kind||r.kind===kind)).map(r=>({id:r.id,actorId:r.actor,staff:r.staff,createdAt:r.created_at,kind:r.kind,state:r.state,reference:r.reference,quantity:r.quantity,amountMinor:safe(money(r.amount)),paidMinor:safe(money(r.paid)),unitMinor:r.unit===null?null:safe(money(r.unit)),balanceAfter:r.balance,details:r.details}));
   const sums=new Map<string,any>();
   for(const e of entries){const key=e.actorId+':'+e.kind;let v=sums.get(key);if(!v){v={actorId:e.actorId,staff:e.staff,kind:e.kind,actions:0,quantity:0,amountMinor:0n,paidMinor:0n};sums.set(key,v);}v.actions++;v.quantity+=e.quantity;v.amountMinor+=BigInt(e.amountMinor);v.paidMinor+=BigInt(e.paidMinor);}
   return{from,to,staff,entries,summaries:[...sums.values()].map(v=>({...v,amountMinor:safe(v.amountMinor),paidMinor:safe(v.paidMinor)})),unknownEnvironmentMemberships:unknown,definitions:'Recorded action dates in IST. Staff is the original creator/requester; current cancellation, return and approval states can change later. Charges are not verified cash. Membership paid amounts count completed receipts only, attributed to request date here. Plan names are current; prices are transaction snapshots. Unknown historical stock balances remain blank. No later cancellation actor is inferred.'};
  },15000);
 }
}
