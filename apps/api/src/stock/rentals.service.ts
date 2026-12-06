import {collectInline} from '../finance/collection-ledger';
import {Inject,Injectable,NotFoundException,ConflictException,UnprocessableEntityException} from '@nestjs/common';
import type {Pool,PoolClient} from 'pg';
import {randomUUID,createHash} from 'node:crypto';
import {DATABASE} from '../database.module';
import {GoodsService} from './goods.service';
import {transaction} from '../../../../packages/database/src/connection';
import {rentalCharge,type RentalRate,type RentalIssue,type RentalReturn} from '../../../../packages/contracts/src/rentals';
import type {CanonicalSlotRange} from '../../../../packages/contracts/src';
import type {WalkInItem} from '../../../../packages/contracts/src/walk-in-items';
import type {StaffScope} from '../identity/staff.service';
import {businessToday,InventoryError,validDate,minute} from '../inventory/slot-grid';
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
@Injectable()
export class RentalsService extends GoodsService{
 constructor(@Inject(DATABASE)pool:Pool){super(pool);}
 async recordWalkInItems(db:PoolClient,s:StaffScope,propertyId:string,bookingId:string,slots:readonly CanonicalSlotRange[],items:WalkInItem[]){
  const first=slots[0]!;
  const businessDate=businessToday();
  for(const [index,item] of items.entries()){
   const reference='WALKIN-ITEM-'+bookingId+'-'+index;
   try{
    if(item.kind==='sale'){
     await this.recordTransaction(db,s,propertyId,{...item,reference,businessDate,supplier:'',invoice:'',reason:''});
    }else{
     if(slots.some(slot=>slot.resourceId!==first.resourceId||slot.date!==first.date))throw new InventoryError('WALK_IN_RENTAL_SCOPE',422);
     const {kind,...rental}=item;
     await this.recordIssue(db,s,propertyId,{...rental,reference,operationId:bookingId,resourceId:first.resourceId,date:first.date});
    }
   }catch(error){
    if(error instanceof NotFoundException)throw new InventoryError('WALK_IN_ITEM_UNAVAILABLE',409);
    throw error;
   }
  }
 }
 private async booking(db:PoolClient,s:StaffScope,p:string,id:string){
  const row=(await db.query(`SELECT o.id,o.state,o.slots FROM inventory_operations o LEFT JOIN partner_integrations i ON i.id=o.integration_id
   WHERE o.id=$1 AND o.organization_id=$2 AND o.kind IN ('booking','hold') AND COALESCE(i.environment,o.staff_environment)=$3
   AND (o.integration_id IS NOT NULL OR o.staff_property_id=$4) FOR UPDATE OF o`,[id,s.organizationId,this.env,p])).rows[0];
  if(!row||!row.slots.some((x:any)=>x.propertyId===p))throw new NotFoundException();return row;
 }
 async rates(s:StaffScope,p:string){return transaction(this.pool,async db=>{await this.access(db,s,p);return{rates:(await db.query('SELECT item_id AS "itemId",sport,hourly_minor::text,enabled,version FROM equipment_rates WHERE organization_id=$1 AND property_id=$2 AND environment=$3 ORDER BY item_id',this.args(s,p))).rows.map(r=>({itemId:r.itemId,sport:r.sport,hourlyMinor:Number(r.hourly_minor),enabled:r.enabled,version:r.version}))};},8000);}
 async saveRate(s:StaffScope,p:string,input:RentalRate){return transaction(this.pool,async db=>{await this.access(db,s,p,true);
  if(!(await db.query('SELECT 1 FROM goods_items WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND id=$4',[...this.args(s,p),input.itemId])).rowCount)throw new NotFoundException();
  if(!(await db.query('SELECT 1 FROM resource_sports WHERE organization_id=$1 AND property_id=$2 AND sport=$3',[s.organizationId,p,input.sport])).rowCount)throw new UnprocessableEntityException('RENTAL_SPORT_UNAVAILABLE');
  const old=(await db.query('SELECT version FROM equipment_rates WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND item_id=$4',[...this.args(s,p),input.itemId])).rows[0];if((old?.version??0)!==input.expectedVersion)throw new ConflictException('RENTAL_RATE_CHANGED');
  await db.query(`INSERT INTO equipment_rates(organization_id,property_id,environment,item_id,sport,hourly_minor,enabled,version) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(organization_id,property_id,environment,item_id) DO UPDATE SET sport=EXCLUDED.sport,hourly_minor=EXCLUDED.hourly_minor,enabled=EXCLUDED.enabled,version=EXCLUDED.version`,[...this.args(s,p),input.itemId,input.sport,input.hourlyMinor,input.enabled,input.expectedVersion+1]);await this.audit(db,s,p,'equipment.rate.saved');return{version:input.expectedVersion+1};},8000);}
 async bookings(s:StaffScope,p:string,date:string){validDate(date);return transaction(this.pool,async db=>{await this.access(db,s,p);
  const rows=(await db.query(`SELECT o.id,o.slots,COALESCE(i.provider,o.staff_source) AS source FROM inventory_operations o LEFT JOIN partner_integrations i ON i.id=o.integration_id
   WHERE o.organization_id=$1 AND COALESCE(i.environment,o.staff_environment)=$3 AND o.state='confirmed' AND o.kind IN ('booking','hold')
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) x WHERE x->>'propertyId'=$2::text AND x->>'date'=$4)
   ORDER BY o.id LIMIT 501`,[...this.args(s,p),date])).rows;
  if(rows.length>500)throw new UnprocessableEntityException('RENTAL_BOOKING_LIST_TOO_LARGE');
  const sports=(await db.query(`SELECT resource_id,sport FROM resource_sports WHERE organization_id=$1 AND property_id=$2 AND sport IN ('badminton','table_tennis')`,[s.organizationId,p])).rows;
  return{bookings:rows.flatMap(r=>{const ids=[...new Set<string>(r.slots.filter((x:any)=>x.propertyId===p&&x.date===date).map((x:any)=>x.resourceId))];return ids.filter(id=>sports.some(x=>x.resource_id===id)).map(resourceId=>{const slots=r.slots.filter((x:any)=>x.propertyId===p&&x.date===date&&x.resourceId===resourceId);return{operationId:r.id,resourceId,date,source:r.source,minutes:slots.reduce((sum:number,x:any)=>sum+minute(x.endTime,true)-minute(x.startTime),0),slots};});})};},8000);}
 async issue(s:StaffScope,p:string,input:RentalIssue){return transaction(this.pool,db=>this.recordIssue(db,s,p,input),8000);}
 private async recordIssue(db:PoolClient,s:StaffScope,p:string,input:RentalIssue){validDate(input.date);const settings=await this.access(db,s,p),fingerprint=hash(input);
  const old=(await db.query('SELECT request_hash,response FROM equipment_rentals WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND reference=$4',[...this.args(s,p),input.reference])).rows[0];if(old){if(old.request_hash!==fingerprint)throw new ConflictException('RENTAL_REFERENCE_CONFLICT');return{...old.response,replay:true};}this.enabled(settings);
  const booking=await this.booking(db,s,p,input.operationId);if(booking.state!=='confirmed')throw new ConflictException('RENTAL_BOOKING_NOT_CONFIRMED');
  const slots=booking.slots.filter((x:any)=>x.propertyId===p&&x.resourceId===input.resourceId&&x.date===input.date);if(!slots.length)throw new NotFoundException();
  const rate=(await db.query(`SELECT e.*,g.name,g.sku,g.active,g.available FROM equipment_rates e JOIN goods_items g ON g.id=e.item_id AND g.organization_id=e.organization_id AND g.property_id=e.property_id AND g.environment=e.environment WHERE e.organization_id=$1 AND e.property_id=$2 AND e.environment=$3 AND e.item_id=$4 FOR UPDATE OF g`,[...this.args(s,p),input.itemId])).rows[0];
  if(!rate)throw new NotFoundException();if(rate.version!==input.expectedVersion)throw new ConflictException('RENTAL_RATE_CHANGED');if(!rate.enabled||!rate.active)throw new ConflictException('RENTAL_ITEM_DISABLED');
  if(!(await db.query('SELECT 1 FROM resource_sports WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3 AND sport=$4',[s.organizationId,p,input.resourceId,rate.sport])).rowCount)throw new UnprocessableEntityException('RENTAL_SPORT_MISMATCH');
  if(rate.available<input.quantity)throw new ConflictException('GOODS_INSUFFICIENT_STOCK');const minutes=slots.reduce((sum:number,x:any)=>sum+minute(x.endTime,true)-minute(x.startTime),0);if(minutes<1||minutes>1440)throw new UnprocessableEntityException('RENTAL_DURATION_INVALID');
  let totalMinor:number;try{totalMinor=rentalCharge(Number(rate.hourly_minor),minutes,input.quantity);}catch{throw new UnprocessableEntityException('RENTAL_AMOUNT_TOO_LARGE');}
  const id=randomUUID(),snapshot={sku:rate.sku,name:rate.name,sport:rate.sport,rateVersion:rate.version,slots,policy:'booked_minutes_proportional',currency:'INR'},response={id,totalMinor,minutes,quantity:input.quantity,hourlyMinor:Number(rate.hourly_minor),currency:'INR'};
  await db.query('UPDATE goods_items SET available=available-$5,rental_out=rental_out+$5 WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND id=$4',[...this.args(s,p),input.itemId,input.quantity]);
  await db.query(`INSERT INTO equipment_rentals(id,organization_id,property_id,environment,reference,request_hash,response,operation_id,resource_id,booking_date,item_id,quantity,minutes,hourly_minor,total_minor,snapshot,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,[id,...this.args(s,p),input.reference,fingerprint,response,input.operationId,input.resourceId,input.date,input.itemId,input.quantity,minutes,rate.hourly_minor,totalMinor,snapshot,s.userId]);await collectInline(db,s,p,'rental',id,totalMinor,input.payment);await this.audit(db,s,p,'equipment.issued');return{...response,replay:false};}
 async register(s:StaffScope,p:string,after:string,open:boolean){return transaction(this.pool,async db=>{await this.access(db,s,p,!open);const rows=(await db.query(`SELECT id,operation_id AS "operationId",resource_id AS "resourceId",booking_date::text AS date,quantity,returned,minutes,hourly_minor::text,total_minor::text,snapshot,created_at FROM equipment_rentals WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND ($4::uuid IS NULL OR id>$4::uuid) AND (NOT $5::boolean OR returned<quantity) ORDER BY id LIMIT 51`,[...this.args(s,p),after||null,open])).rows;return{rentals:rows.slice(0,50).map(r=>({...r,hourlyMinor:Number(r.hourly_minor),totalMinor:Number(r.total_minor),hourly_minor:undefined,total_minor:undefined})),nextCursor:rows.length>50?rows[49].id:null};},8000);}
 async returnEquipment(s:StaffScope,p:string,id:string,input:RentalReturn){return transaction(this.pool,async db=>{await this.access(db,s,p);const fingerprint=hash({id,...input});const old=(await db.query('SELECT request_hash,response FROM equipment_returns WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND reference=$4',[...this.args(s,p),input.reference])).rows[0];if(old){if(old.request_hash!==fingerprint)throw new ConflictException('RENTAL_REFERENCE_CONFLICT');return{...old.response,replay:true};}
  const row=(await db.query('SELECT * FROM equipment_rentals WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND id=$4 FOR UPDATE',[...this.args(s,p),id])).rows[0];if(!row)throw new NotFoundException();if(input.quantity>row.quantity-row.returned)throw new ConflictException('RENTAL_ALREADY_RETURNED');
  await db.query('UPDATE goods_items SET available=available+$5,rental_out=rental_out-$5 WHERE organization_id=$1 AND property_id=$2 AND environment=$3 AND id=$4',[...this.args(s,p),row.item_id,input.quantity]);await db.query('UPDATE equipment_rentals SET returned=returned+$2 WHERE id=$1',[id,input.quantity]);const response={id,returned:row.returned+input.quantity,outstanding:row.quantity-row.returned-input.quantity};
  await db.query('INSERT INTO equipment_returns(organization_id,property_id,environment,reference,rental_id,quantity,request_hash,response,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[...this.args(s,p),input.reference,id,input.quantity,fingerprint,response,s.userId]);await this.audit(db,s,p,'equipment.returned');return{...response,replay:false};},8000);}
}
