import { Inject,Injectable,HttpException } from '@nestjs/common';
import type { Pool } from 'pg';
import type { AvailabilityCell,CanonicalSlotRange,IntegrationScope } from '../../../../../packages/contracts/src';
import { amountMinor,type KmBooking,type KmBlocks,type KmRelease,type KmSlot } from '../../../../../packages/contracts/src/khelomore';
import { DATABASE } from '../../database.module';
import { ManagedInventoryBackend } from '../../inventory/managed-inventory';
import { InventoryError,canonicalSlots,validDate,minute } from '../../inventory/slot-grid';

type Court={court_id:string;resource_id:string;name:string;active:boolean;slot_minutes:number;opening_time:string;closing_time:string;sport:string};
type Venue={venue_id:string;property_id:string;name:string;timezone:string};
@Injectable()
export class KheloMoreService {
  constructor(@Inject(DATABASE) private readonly pool:Pool,private readonly inventory:ManagedInventoryBackend){}
  private async venues(scope:IntegrationScope):Promise<Venue[]>{
    return (await this.pool.query<Venue>(`SELECT m.external_venue_id AS venue_id,m.property_id,p.name,p.timezone
      FROM partner_venue_mappings m JOIN properties p ON p.id=m.property_id AND p.organization_id=m.organization_id
      WHERE m.organization_id=$1 AND m.integration_id=$2 AND m.property_id=ANY($3::uuid[]) ORDER BY m.external_venue_id`,
      [scope.organizationId,scope.integrationId,scope.propertyIds])).rows;
  }
  private async venue(scope:IntegrationScope,id:string):Promise<Venue>{
    const venue=(await this.venues(scope)).find(venue=>venue.venue_id===id);
    // Do not reveal whether a venue outside this key's scope exists.
    if(!venue)throw new InventoryError('VENUE_NOT_FOUND',404);
    return venue;
  }
  private async courts(scope:IntegrationScope,venue:Venue):Promise<Court[]>{
    return (await this.pool.query<Court>(`SELECT m.external_resource_id AS court_id,m.resource_id,r.name,r.active,s.slot_minutes,
      to_char(s.opening_time,'HH24:MI') AS opening_time,to_char(s.closing_time,'HH24:MI') AS closing_time,
      (SELECT sport FROM resource_sports rs WHERE rs.organization_id=r.organization_id AND rs.property_id=r.property_id AND rs.resource_id=r.id ORDER BY sport LIMIT 1) AS sport
      FROM partner_resource_mappings m JOIN resources r ON r.organization_id=m.organization_id AND r.property_id=m.property_id AND r.id=m.resource_id
      JOIN property_configuration_versions c ON c.organization_id=r.organization_id AND c.property_id=r.property_id AND c.state='active'
      JOIN resource_schedules s ON s.organization_id=r.organization_id AND s.property_id=r.property_id AND s.resource_id=r.id AND s.configuration_version=c.version
      WHERE m.organization_id=$1 AND m.integration_id=$2 AND m.external_venue_id=$3 ORDER BY m.external_resource_id`,
      [scope.organizationId,scope.integrationId,venue.venue_id])).rows;
  }
  async discovery(scope:IntegrationScope){
    const venues=await this.venues(scope);
    if(venues.some(venue=>venue.timezone!=='Asia/Kolkata'))throw new InventoryError('BACKEND_UNSUPPORTED',422);
    return {venues:await Promise.all(venues.map(async venue=>({
      venue_id:venue.venue_id,name:venue.name,timezone:venue.timezone,
      courts:(await this.courts(scope,venue)).map(({resource_id,...court})=>court),
    })))};
  }
  private mappedSlot(slot:KmSlot,venue:Venue,courts:readonly Court[]):CanonicalSlotRange{
    const court=courts.find(court=>court.court_id===slot.court_id);
    if(!court)throw new InventoryError('COURT_NOT_FOUND',404);
    return {propertyId:venue.property_id,resourceId:court.resource_id,date:slot.date,startTime:slot.start_time,endTime:slot.end_time};
  }
  private wireCell(cell:AvailabilityCell){
    const status=cell.status==='held'?'blocked':cell.status;
    const owned=['booked','blocked'].includes(status);
    const held_by=cell.sourceChannel==='khelomore'?'khelomore':'partner';
    return {start_time:cell.startTime,end_time:cell.endTime,status,
      ...(cell.priceMinor!==undefined?{price:cell.priceMinor/100}:{}),
      ...(owned?{held_by,...(held_by==='khelomore'?{khelomore_ref:cell.externalReference}:{})}:{})};
  }
  async availability(scope:IntegrationScope,venueId:string,date:string,filter?:string){
    const venue=await this.venue(scope,venueId),courts=await this.courts(scope,venue);
    const requested=filter===undefined?undefined:filter.split(',');
    if(requested && (!requested.length || requested.some(id=>!id || !courts.some(court=>court.court_id===id))))throw new InventoryError('COURT_NOT_FOUND',404);
    const cells=await this.inventory.availability(scope,venue.property_id,date,true);
    const rates=(await this.pool.query(`SELECT DISTINCT ON(sport) sport,slot_minutes,weekday_minor::text,weekend_minor::text,weekend_days FROM sport_rate_versions WHERE organization_id=$1 AND property_id=$2 AND channel='khelomore' ORDER BY sport,version DESC`,[scope.organizationId,venue.property_id])).rows;
    const sports=(await this.pool.query('SELECT resource_id,array_agg(sport) AS sports FROM resource_sports WHERE organization_id=$1 AND property_id=$2 GROUP BY resource_id',[scope.organizationId,venue.property_id])).rows;
    const weekendDay=new Date(date+'T12:00:00Z').getUTCDay();
    const priced=new Map<string,number>();
    for(const court of courts.filter(c=>!requested||requested.includes(c.court_id))){
      if(!cells.some(cell=>cell.resourceId===court.resource_id&&cell.status==='available'))continue;
      const categories=sports.find(r=>r.resource_id===court.resource_id)?.sports??[];
      if(categories.length!==1)throw new InventoryError('CHANNEL_PRICE_AMBIGUOUS',503);
      const rate=rates.find(r=>r.sport===categories[0]);
      if(!rate)throw new InventoryError('CHANNEL_RATE_NOT_CONFIGURED',503);
      if(rate.slot_minutes!==court.slot_minutes)throw new InventoryError('CHANNEL_RATE_DURATION_CHANGED',503);
      priced.set(court.resource_id,Number(rate.weekend_days.includes(weekendDay)?rate.weekend_minor:rate.weekday_minor));
    }
    return {venue_id:venueId,date,courts:courts.filter(court=>!requested||requested.includes(court.court_id)).map(court=>({
      court_id:court.court_id,slot_minutes:court.slot_minutes,slots:cells.filter(cell=>cell.resourceId===court.resource_id).map(cell=>{const wire=this.wireCell(cell);if(cell.status==='available')wire.price=priced.get(court.resource_id)!/100;else delete wire.price;return wire;}),
    }))};
  }
  async create(scope:IntegrationScope,input:KmBooking){
    const venue=await this.venue(scope,input.venue_id),courts=await this.courts(scope,venue);
    const slots=input.slots.map(slot=>this.mappedSlot(slot,venue,courts));
    try{
      return await this.inventory.createBookingReceipt({
        scope,externalReference:input.km_booking_ref,slots,
        customer:{name:input.customer.name,mobile:input.customer.mobile,...(input.customer.email?{email:input.customer.email}:{})},
        payment:{amountMinor:amountMinor(input.payment.amount),currency:input.payment.currency,collectedBy:input.payment.collected_by},
      },id=>({status:'confirmed',km_booking_ref:input.km_booking_ref,partner_booking_id:id,
        slots:input.slots.map((slot,index)=>({...slot,partner_slot_booking_id:id+'-'+(index+1)}))}));
    }catch(error){
      if(error instanceof InventoryError && error.code==='SLOT_UNAVAILABLE'){
        const details=await this.unavailable(scope,venue,courts,input.slots,error.slots);
        throw new HttpException({error:{code:'SLOT_UNAVAILABLE',message:'One or more slots are not available',details:{unavailable_slots:details}}},409);
      }
      throw error;
    }
  }
  async cancel(scope:IntegrationScope,reference:string){
    const result=await this.inventory.cancelBooking(scope,reference,{rememberUnknownBooking:true});
    return {status:'cancelled',km_booking_ref:reference,partner_booking_id:result.bookingId};
  }
  private async unavailable(scope:IntegrationScope,venue:Venue,courts:readonly Court[],slots:readonly KmSlot[],conflicts?:InventoryError['slots']){
    const dates=[...new Set(slots.map(slot=>slot.date))];
    const views=new Map<string,readonly AvailabilityCell[]>();
    if(!conflicts || conflicts.some(range=>!range.status))for(const date of dates)views.set(date,await this.inventory.availability(scope,venue.property_id,date));
    return slots.filter(slot=>!conflicts || conflicts.some(range=>range.resourceId===this.mappedSlot(slot,venue,courts).resourceId&&range.date===slot.date&&range.startTime===slot.start_time&&range.endTime===slot.end_time)).map(slot=>{
      const resource=this.mappedSlot(slot,venue,courts);
      const snapshot=conflicts?.find(range=>range.resourceId===resource.resourceId&&range.date===slot.date&&range.startTime===slot.start_time&&range.endTime===slot.end_time);
      if(snapshot?.status)return {...slot,status:snapshot.status==='held'?'blocked':snapshot.status,held_by:snapshot.sourceChannel==='khelomore'?'khelomore':'partner'};
      const start=slot.start_time,end=slot.end_time==='00:00'?'24:00':slot.end_time;
      const cell=(views.get(slot.date)??[]).find(cell=>cell.resourceId===resource.resourceId&&cell.startTime>=start&&cell.startTime<end&&cell.status!=='available');
      const wire=cell?this.wireCell(cell):{status:'blocked',held_by:'partner'};
      return {...slot,status:wire.status,...('held_by' in wire?{held_by:wire.held_by}:{held_by:'partner'})};
    });
  }
  async block(scope:IntegrationScope,input:KmBlocks){
    const venue=await this.venue(scope,input.venue_id),courts=await this.courts(scope,venue);
    const ranges=input.slots.map(slot=>this.mappedSlot(slot,venue,courts));
    canonicalSlots(ranges);
    try{
      const results=await this.inventory.block(scope,ranges);
      const bad=await this.unavailable(scope,venue,courts,input.slots.filter((_,index)=>results[index]!.result==='unavailable'),
        results.filter(result=>result.result==='unavailable').map(result=>({...result.slot,status:result.status,sourceChannel:result.sourceChannel})));
      let badIndex=0;
      return {slots:results.map((result,index)=>result.result==='blocked'
        ?{...input.slots[index],result:'blocked',block_id:result.blockId}
        :{...bad[badIndex++],result:'unavailable'})};
    }catch(error){
      if(error instanceof InventoryError&&error.code==='SLOT_UNAVAILABLE')throw new HttpException({error:{code:'SLOT_UNAVAILABLE',message:'No slots could be blocked',
        details:{unavailable_slots:await this.unavailable(scope,venue,courts,input.slots,error.slots)}}},409);
      throw error;
    }
  }
  async release(scope:IntegrationScope,input:KmRelease){
    const venue=await this.venue(scope,input.venue_id),courts=await this.courts(scope,venue);
    const slots=input.slots.map(slot=>{
      validDate(slot.date);minute(slot.start_time);minute(slot.end_time,true);
      return {...this.mappedSlot(slot,venue,courts),...(slot.block_id?{blockId:slot.block_id}:{})};
    });
    const result=await this.inventory.release(scope,slots);
    return {status:'released',released:result.released,not_found:result.notFound};
  }
}

