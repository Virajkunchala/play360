import {Inject,Injectable} from '@nestjs/common';
import type {Pool,PoolClient} from 'pg';
import {transaction} from '../../../../../packages/database/src/connection';
import type {BookingCommand,CanonicalSlotRange,IntegrationScope} from '../../../../../packages/contracts/src';
import {amountMinor} from '../../../../../packages/contracts/src/khelomore';
import {playoSettings,type OrderCreate,type DirectCreate,type Cancel,type Mapping} from '../../../../../packages/contracts/src/playo';
import {DATABASE} from '../../database.module';
import {ManagedInventoryBackend} from '../../inventory/managed-inventory';
import {InventoryError,minute,time,validDate} from '../../inventory/slot-grid';

type Identity={operation_id:string;property_id:string;playo_order_id:string;external_order_id:string|null;external_booking_id:string|null;playo_booking_id:string|null;refund_receipt:unknown;state:string};
type Court={external_resource_id:string;resource_id:string;name:string;slot_minutes:number;sports:string[]};
type Venue={property_id:string;flow:'order'|'direct';settings:unknown};
type Entry={courtId:string;date:string;startTime:string;endTime?:string|null;price:number;paidAtPlayo:number;playoOrderId:string|number;numTickets?:number;clubDiscount?:number};
type User={userName:string;userMobile?:string|null;userEmail?:string|null};

@Injectable()
export class PlayoService{
  constructor(@Inject(DATABASE)private readonly pool:Pool,private readonly inventory:ManagedInventoryBackend){}
  private async venue(scope:IntegrationScope,id:string):Promise<Venue>{
    const row=(await this.pool.query<Venue>(`SELECT m.property_id,i.flow,i.settings FROM partner_venue_mappings m JOIN partner_integrations i ON i.id=m.integration_id
      WHERE m.organization_id=$1 AND m.integration_id=$2 AND m.external_venue_id=$3 AND m.property_id=ANY($4::uuid[])`,
      [scope.organizationId,scope.integrationId,id,scope.propertyIds])).rows[0];
    if(!row)throw new InventoryError('VENUE_NOT_FOUND',404);
    if(!playoSettings.safeParse(row.settings).success)throw new InventoryError('INTEGRATION_SETTINGS_REQUIRED',503);
    return row;
  }
  private async courts(scope:IntegrationScope,venueId:string):Promise<Court[]>{
    return (await this.pool.query<Court>(`SELECT m.external_resource_id,m.resource_id,r.name,s.slot_minutes,
      ARRAY(SELECT sport FROM resource_sports rs WHERE rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id ORDER BY sport) AS sports
      FROM partner_resource_mappings m JOIN resources r ON r.organization_id=m.organization_id AND r.property_id=m.property_id AND r.id=m.resource_id
      JOIN property_configuration_versions c ON c.organization_id=r.organization_id AND c.property_id=r.property_id AND c.state='active'
      JOIN resource_schedules s ON s.organization_id=r.organization_id AND s.property_id=r.property_id AND s.resource_id=r.id AND s.configuration_version=c.version
      WHERE m.organization_id=$1 AND m.integration_id=$2 AND m.external_venue_id=$3 ORDER BY m.external_resource_id`,
      [scope.organizationId,scope.integrationId,venueId])).rows;
  }
  async availability(scope:IntegrationScope,venueId:string,sportId:string,date:string){
    const venue=await this.venue(scope,venueId);
    const sport=(await this.pool.query<{sport:string}>('SELECT sport FROM partner_sport_mappings WHERE organization_id=$1 AND integration_id=$2 AND external_venue_id=$3 AND external_sport_id=$4',
      [scope.organizationId,scope.integrationId,venueId,sportId])).rows[0]?.sport;
    if(!sport)throw new InventoryError('SPORT_NOT_FOUND',404);
    const courts=(await this.courts(scope,venueId)).filter(court=>court.sports.includes(sport));
    if(!courts.length)throw new InventoryError('SPORT_NOT_FOUND',404);
    const cells=await this.inventory.availability(scope,venue.property_id,date,true);
    return {courts:courts.map(court=>({courtId:court.external_resource_id,courtName:court.name,
      slots:cells.filter(cell=>cell.resourceId===court.resource_id).map(cell=>({startTime:cell.startTime+':00',endTime:cell.endTime+':00',
        available:cell.status==='available',ticketsAvailable:0}))})),requestStatus:'1',message:'Success'};
  }
  private canonical(entry:Entry,venue:Venue,courts:readonly Court[]):CanonicalSlotRange{
    if(entry.numTickets!==undefined)throw new InventoryError('TICKETING_UNSUPPORTED',422);
    const court=courts.find(court=>court.external_resource_id===entry.courtId);
    if(!court)throw new InventoryError('COURT_NOT_FOUND',404);
    validDate(entry.date);
    if(!entry.startTime.endsWith(':00')||entry.endTime&&!entry.endTime.endsWith(':00'))throw new InventoryError('INVALID_SLOT',422);
    const start=minute(entry.startTime.slice(0,5));
    let end:string;
    if(entry.endTime)end=entry.endTime.slice(0,5);
    else{
      if(playoSettings.parse(venue.settings).missingEndTime!=='native_slot')throw new InventoryError('END_TIME_REQUIRED',422);
      if(start+court.slot_minutes>1440)throw new InventoryError('INVALID_SLOT',422);
      end=time(start+court.slot_minutes);
    }
    return {propertyId:venue.property_id,resourceId:court.resource_id,date:entry.date,startTime:entry.startTime.slice(0,5),endTime:end};
  }
  private command(scope:IntegrationScope,user:User,entry:Entry,slot:CanonicalSlotRange,holdSeconds?:number):BookingCommand{
    return {scope,externalReference:String(entry.playoOrderId),slots:[slot],...(holdSeconds?{holdSeconds}:{}),
      customer:{name:user.userName,mobile:user.userMobile??'9999999999',...(user.userEmail?{email:user.userEmail}:{})},
      payment:{amountMinor:amountMinor(entry.paidAtPlayo),currency:'INR',collectedBy:'playo'},
      providerMetadata:{priceMinor:amountMinor(entry.price),paidAtPlayoMinor:amountMinor(entry.paidAtPlayo),
        ...(entry.clubDiscount===undefined?{}:{clubDiscountMinor:amountMinor(entry.clubDiscount)}),
        genericContact:!user.userMobile||user.userMobile==='9999999999'||user.userEmail==='playo@playo.co'}};
  }
  private async create(scope:IntegrationScope,input:OrderCreate|DirectCreate,kind:'hold'|'booking'){
    const venue=await this.venue(scope,input.venueId),expected=kind==='hold'?'order':'direct';
    if(venue.flow!==expected)throw new InventoryError('FLOW_NOT_ENABLED',409);
    const settings=playoSettings.parse(venue.settings);
    if(kind==='hold'&&!settings.holdSeconds)throw new InventoryError('HOLD_POLICY_REQUIRED',422);
    const entries:Entry[]='orders' in input?input.orders:input.bookings;
    const courts=await this.courts(scope,input.venueId);
    const commands=entries.map(entry=>this.command(scope,input,entry,this.canonical(entry,venue,courts),kind==='hold'?settings.holdSeconds:undefined));
    const receipts=await this.inventory.createProviderEntries<{playoOrderId:string;externalOrderId?:string;externalBookingId?:string}>(commands,kind,async(client,id,command)=>{
      const orderId=kind==='hold'?'PO-'+id:null,bookingId=kind==='booking'?'PB-'+id:null;
      await client.query(`INSERT INTO playo_entry_identities(organization_id,integration_id,property_id,operation_id,playo_order_id,external_order_id,external_booking_id)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,[scope.organizationId,scope.integrationId,venue.property_id,id,command.externalReference,orderId,bookingId]);
      return kind==='hold'?{externalOrderId:orderId!,playoOrderId:command.externalReference}:{externalBookingId:bookingId!,playoOrderId:command.externalReference};
    });
    return {...(kind==='hold'?{orderIds:receipts.map(receipt=>receipt.receipt)}:{bookingIds:receipts.map(receipt=>receipt.receipt)}),requestStatus:'1',message:'Success'};
  }
  createOrder(scope:IntegrationScope,input:OrderCreate){return this.create(scope,input,'hold');}
  createBooking(scope:IntegrationScope,input:DirectCreate){return this.create(scope,input,'booking');}
  private async identities(scope:IntegrationScope,ids:readonly string[],kind:'order'|'booking',client?:PoolClient):Promise<Identity[]>{
    if(new Set(ids).size!==ids.length)throw new InventoryError('BAD_REQUEST',400);
    const column=kind==='order'?'external_order_id':'external_booking_id';
    const rows=(await (client??this.pool).query<Identity>(`SELECT e.*,o.state FROM playo_entry_identities e JOIN inventory_operations o ON o.id=e.operation_id
      WHERE e.organization_id=$1 AND e.integration_id=$2 AND e.${column}=ANY($3::text[]) ORDER BY e.operation_id`,
      [scope.organizationId,scope.integrationId,ids])).rows;
    return ids.map(id=>{
      const row=rows.find(row=>(kind==='order'?row.external_order_id:row.external_booking_id)===id);
      if(!row)throw new InventoryError('BOOKING_NOT_FOUND',404);
      if(!scope.propertyIds.includes(row.property_id))throw new InventoryError('FORBIDDEN',403);
      return row;
    });
  }
  async confirm(scope:IntegrationScope,ids:readonly string[]){
    const entries=await this.identities(scope,ids,'order');
    return this.inventory.transitionProviderEntries(scope,entries.map(entry=>entry.operation_id),'confirm',async(client,operationIds)=>{
      const bookingIds=[];
      for(let index=0;index<entries.length;index++){
        const entry=entries[index]!,id=operationIds[index]!;
        const updated=(await client.query<{external_booking_id:string}>(`UPDATE playo_entry_identities SET external_booking_id=COALESCE(external_booking_id,$2)
          WHERE operation_id=$1 AND organization_id=$3 AND integration_id=$4 RETURNING external_booking_id`,[id,'PB-'+id,scope.organizationId,scope.integrationId])).rows[0]!;
        bookingIds.push({externalBookingId:updated.external_booking_id,playoOrderId:entry.playo_order_id});
      }
      return {bookingIds,requestStatus:'1',message:'Success'};
    });
  }
  async cancelOrder(scope:IntegrationScope,ids:readonly string[]){
    const entries=await this.identities(scope,ids,'order');
    await this.inventory.cancelOrder(scope,entries.map(entry=>entry.operation_id));
    return {requestStatus:'1',message:'Success'};
  }
  async cancelBooking(scope:IntegrationScope,input:Cancel){
    const entries=await this.identities(scope,input.bookingIds.map(entry=>entry.externalBookingId),'booking');
    if(entries.some((entry,index)=>entry.playo_order_id!==input.bookingIds[index]!.playoOrderId))throw new InventoryError('ID_MAPPING_CONFLICT',409);
    return this.inventory.transitionProviderEntries(scope,entries.map(entry=>entry.playo_order_id),'cancelBooking',async(client)=>{
      for(const entry of [...entries].sort((a,b)=>a.operation_id.localeCompare(b.operation_id))){
        const request=input.bookingIds.find(item=>item.externalBookingId===entry.external_booking_id)!;
        const refund={refundableMinor:amountMinor(request.price),refundAtPlayoMinor:amountMinor(request.refundAtPlayo)};
        const current=(await client.query<Identity>('SELECT * FROM playo_entry_identities WHERE operation_id=$1 FOR UPDATE',[entry.operation_id])).rows[0]!;
        if(current.refund_receipt){
          const old=current.refund_receipt as typeof refund;
          if(old.refundableMinor!==refund.refundableMinor||old.refundAtPlayoMinor!==refund.refundAtPlayoMinor)throw new InventoryError('IDEMPOTENCY_CONFLICT',409);
        }else{
          await client.query('UPDATE playo_entry_identities SET refund_receipt=$2 WHERE operation_id=$1',[entry.operation_id,JSON.stringify(refund)]);
          await client.query("INSERT INTO inventory_events(organization_id,operation_id,event_type) VALUES($1,$2,'refund.reported')",[scope.organizationId,entry.operation_id]);
        }
      }
      return {requestStatus:'1',message:'Success'};
    });
  }
  async map(scope:IntegrationScope,input:Mapping){
    const entries=await this.identities(scope,input.bookingIds.map(entry=>entry.externalBookingId),'booking');
    if(new Set(input.bookingIds.map(entry=>entry.playoBookingId)).size!==entries.length)throw new InventoryError('ID_MAPPING_CONFLICT',409);
    try{await transaction(this.pool,async client=>{
      const current=(await client.query<Identity>('SELECT * FROM playo_entry_identities WHERE operation_id=ANY($1::uuid[]) ORDER BY operation_id FOR UPDATE',[entries.map(entry=>entry.operation_id)])).rows;
      for(const entry of current){
        const target=input.bookingIds.find(item=>item.externalBookingId===entry.external_booking_id)!.playoBookingId;
        if(entry.playo_booking_id&&entry.playo_booking_id!==target)throw new InventoryError('ID_MAPPING_CONFLICT',409);
        await client.query('UPDATE playo_entry_identities SET playo_booking_id=$2 WHERE operation_id=$1',[entry.operation_id,target]);
      }
    },8000);}catch(error){
      if(typeof error==='object'&&error!==null&&'code' in error&&error.code==='23505')throw new InventoryError('ID_MAPPING_CONFLICT',409);
      throw error;
    }
    return {requestStatus:'1',message:'Success'};
  }
}

