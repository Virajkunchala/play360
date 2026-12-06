import {splitSchema} from '../../../../packages/contracts/src/collections';
import {walkInItemsSchema} from '../../../../packages/contracts/src/walk-in-items';
import {Controller,Get,Post,Query,Param,Body,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {ManagedInventoryBackend} from '../inventory/managed-inventory';
import {InventoryError} from '../inventory/slot-grid';
import {RentalsService} from '../stock/rentals.service';
const propertyInput=z.object({propertyId:z.uuid()}).strict();
const slotRange=z.object({resourceId:z.string().min(1).max(64),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),startTime:z.string(),endTime:z.string()}).strict();
const walkInInput=propertyInput.extend({
 reference:z.string().min(1).max(64),
 quoteId:z.uuid(),
 amountMinor:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
 currency:z.literal('INR'),
 payment:splitSchema.optional(),
 items:walkInItemsSchema.optional(),
 customer:z.object({name:z.string().min(1).max(120),mobile:z.string().min(5).max(25)}).strict(),
});
const walkInErrors:Readonly<Record<string,string>>=Object.freeze({
 'customer.name':'WALK_IN_NAME_INVALID',
 'customer.mobile':'WALK_IN_MOBILE_INVALID',
 payment:'WALK_IN_PAYMENT_INVALID',
 amountMinor:'WALK_IN_CHARGE_INVALID',
 quoteId:'WALK_IN_QUOTE_INVALID',
 items:'WALK_IN_ITEMS_INVALID',
});
@Controller('staff/bookings')@UseGuards(StaffGuard)
export class StaffBookingsController{
 constructor(private backend:ManagedInventoryBackend,private rentals:RentalsService){}
 @Post()create(@Req()req:Request&{staff:StaffScope},@Body()body:unknown){
  const result=walkInInput.safeParse(body);
  if(!result.success){
   const path=result.error.issues[0]?.path??[];
   const field=path[0]==='customer'?path.join('.'):String(path[0]??'');
   throw new InventoryError(walkInErrors[field]??'WALK_IN_REQUEST_INVALID',400);
  }
  const input=result.data;
  return this.backend.createStaffBooking(req.staff,input,(db,bookingId,slots)=>
   this.rentals.recordWalkInItems(db,req.staff,input.propertyId,bookingId,slots,input.items??[]));
 }
 @Get()register(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=z.object({propertyId:z.uuid(),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),resourceId:z.string().max(64).default(''),source:z.enum(['','staff','playo','khelomore','district']).default(''),status:z.enum(['','confirmed','held','cancelled','expired']).default(''),reference:z.string().trim().max(100).default(''),page:z.coerce.number().int().min(1).max(10000).default(1),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict().safeParse(query);if(!p.success)throw new BadRequestException();return this.backend.staffBookingRegister(req.staff,p.data);}
 @Get('recent')recent(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=z.object({propertyId:z.uuid(),limit:z.coerce.number().int().min(1).max(20).default(8)}).strict().safeParse(query);if(!p.success)throw new BadRequestException();return this.backend.staffRecentBookings(req.staff,p.data.propertyId,p.data.limit);}
 @Get('calendar')calendar(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=z.object({propertyId:z.uuid(),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict().safeParse(query);if(!p.success)throw new BadRequestException();return this.backend.staffCalendar(req.staff,p.data.propertyId,p.data.date);}
 @Get('snooker')snooker(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){
  const p=z.object({propertyId:z.uuid()}).strict().safeParse(query);
  if(!p.success)throw new BadRequestException();
  return this.backend.snookerSessions(req.staff,p.data.propertyId);
 }
 @Post('snooker')startSnooker(@Req()req:Request&{staff:StaffScope},@Body()body:unknown){
  const p=z.object({propertyId:z.uuid(),resourceId:z.string().min(1).max(64),requestId:z.uuid()}).strict().safeParse(body);
  if(!p.success)throw new BadRequestException();
  return this.backend.startSnooker(req.staff,p.data);
 }
 @Post('snooker/:id')updateSnooker(@Req()req:Request&{staff:StaffScope},@Param('id')id:string,@Body()body:unknown){
  const common={propertyId:z.uuid(),expectedExtensions:z.number().int().min(0).max(46)};
  const p=z.discriminatedUnion('action',[
   z.object({...common,action:z.literal('extend'),requestId:z.uuid()}).strict(),
   z.object({...common,action:z.literal('finish'),payment:splitSchema.optional()}).strict()
  ]).safeParse(body);
  if(!p.success||!z.uuid().safeParse(id).success)throw new BadRequestException();
  return this.backend.updateSnooker(req.staff,id,p.data);
 }
 @Get('membership-reservations/options')membershipOptions(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){
  const p=propertyInput.safeParse(query);
  if(!p.success)throw new BadRequestException();
  return this.backend.membershipReservationOptions(req.staff,p.data.propertyId);
 }
 @Get('membership-reservations/district')membershipDistrictTasks(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){
  const p=propertyInput.safeParse(query);
  if(!p.success)throw new BadRequestException();
  return this.backend.membershipDistrictTasks(req.staff,p.data.propertyId);
 }
 @Get('membership-reservations/:id')membershipReservation(@Req()req:Request&{staff:StaffScope},@Param('id')id:string,@Query()query:unknown){
  const p=propertyInput.safeParse(query);
  if(!p.success||!z.uuid().safeParse(id).success)throw new BadRequestException();
  return this.backend.membershipReservation(req.staff,p.data.propertyId,id);
 }
 @Post('membership-reservations')reserveMembershipSlot(@Req()req:Request&{staff:StaffScope},@Body()body:unknown){
  const fields=propertyInput.extend({requestId:z.uuid(),planId:z.uuid(),notes:z.string().trim().max(500).default('')});
  const p=z.union([fields.extend({slot:slotRange}),fields.extend({slots:z.array(slotRange).min(1).max(100)})]).safeParse(body);
  if(!p.success)throw new BadRequestException();
  const {propertyId,requestId,planId,notes}=p.data;
  const slots=('slots' in p.data?p.data.slots:[p.data.slot]).map(slot=>({...slot,propertyId}));
  return this.backend.staffBlock(req.staff,{propertyId,reference:'MEMBER-SLOT-'+requestId,slots},{planId,notes});
 }
 @Post('membership-reservations/:id/release')releaseMembershipSlot(@Req()req:Request&{staff:StaffScope},@Param('id')id:string){
  if(!z.uuid().safeParse(id).success)throw new BadRequestException();
  return this.backend.staffCleanup(req.staff,id,'membership');
 }
 @Post('membership-reservations/:id/district')checkMembershipDistrictTask(@Req()req:Request&{staff:StaffScope},@Param('id')id:string,@Body()body:unknown){
  const p=propertyInput.extend({action:z.enum(['close','review_release'])}).safeParse(body);
  if(!p.success||!z.uuid().safeParse(id).success)throw new BadRequestException();
  return this.backend.checkMembershipDistrictTask(req.staff,p.data.propertyId,id,p.data.action);
 }
 @Post('blocks')block(@Req()req:Request&{staff:StaffScope},@Body()body:unknown){const p=z.object({propertyId:z.uuid(),reference:z.string().min(1).max(64),slots:z.array(z.object({propertyId:z.uuid(),resourceId:z.string().min(1).max(64),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),startTime:z.string(),endTime:z.string()}).strict()).min(1).max(100)}).strict().safeParse(body);if(!p.success)throw new BadRequestException();return this.backend.staffBlock(req.staff,p.data);}
 @Post('blocks/:id/release')release(@Req()req:Request&{staff:StaffScope},@Param('id')id:string){if(!z.uuid().safeParse(id).success)throw new BadRequestException();return this.backend.staffCleanup(req.staff,id,'block');}
 @Post('district')district(@Req()req:Request&{staff:StaffScope},@Body()body:unknown){const p=z.object({propertyId:z.uuid(),reference:z.string().trim().min(1).max(64),slots:z.array(z.object({resourceId:z.string().min(1).max(64),date:z.string(),startTime:z.string(),endTime:z.string()}).strict()).min(1).max(100),customer:z.object({name:z.string().trim().min(1).max(120),mobile:z.string().min(5).max(25)}).strict(),reportedMinor:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable().default(null),notificationSource:z.enum(['app','email'])}).strict().safeParse(body);if(!p.success)throw new BadRequestException();return this.backend.createDistrictBooking(req.staff,p.data);}
 @Get('district')districtList(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=z.object({propertyId:z.uuid(),after:z.uuid().optional(),limit:z.coerce.number().int().min(1).max(100).default(30)}).strict().safeParse(query);if(!p.success)throw new BadRequestException();return this.backend.districtList(req.staff,p.data.propertyId,p.data.after??'',p.data.limit);}
 @Post('district/:id/review')review(@Req()req:Request&{staff:StaffScope},@Param('id')id:string,@Body()body:unknown){const p=z.object({expectedVersion:z.number().int().min(0),state:z.enum(['needs_review','checked','unresolved']),note:z.string().max(1000)}).strict().safeParse(body);if(!p.success||!z.uuid().safeParse(id).success)throw new BadRequestException();return this.backend.districtReview(req.staff,id,p.data);}
 @Post(':id/cancel')cancel(@Req()req:Request&{staff:StaffScope},@Param('id')id:string,@Body()body:unknown){const p=z.object({reason:z.string().trim().min(1).max(1000).optional()}).strict().safeParse(body??{});if(!p.success||!z.uuid().safeParse(id).success)throw new BadRequestException();return this.backend.staffCleanup(req.staff,id,'booking',p.data.reason);}
 @Get(':id')detail(@Req()req:Request&{staff:StaffScope},@Param('id')id:string){if(!z.uuid().safeParse(id).success)throw new BadRequestException();return this.backend.staffBookingDetail(req.staff,id);}
}
