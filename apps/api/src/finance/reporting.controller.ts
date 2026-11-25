import {Controller,Get,Query,Req,Res,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request,Response} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {ReportingService} from './reporting.service';
function decimal(minor:number){const v=BigInt(minor),abs=v<0n?-v:v;return(v<0n?'-':'')+(abs/100n).toString()+'.'+(abs%100n).toString().padStart(2,'0');}
@Controller('staff/reports')@UseGuards(StaffGuard)
export class ReportingController{
 constructor(private service:ReportingService){}
 @Get('staff-activity')async activity(@Req()req:Request&{staff:StaffScope},@Query()query:unknown,@Res({passthrough:true})res:Response){
 const q=z.object({propertyId:z.uuid(),from:z.string(),to:z.string(),actorId:z.uuid().optional(),kind:z.enum(['walk_in','goods_sale','goods_purchase','goods_adjustment','goods_opening','rental_issue','rental_return','membership_sale','membership_renewal']).optional(),format:z.enum(['json','csv']).default('json')}).strict().safeParse(query);if(!q.success)throw new BadRequestException();const p=q.data,r=await this.service.staffActivity(req.staff,p.propertyId,p.from,p.to,p.actorId,p.kind);if(p.format==='json')return r;
 const cell=(v:unknown)=>{let t=String(v??'');if(/^[\s]*[=+@-]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"';};
 res.type('text/csv');res.setHeader('Content-Disposition','attachment; filename="play360-staff-activity.csv"');return ['Recorded at,Staff,Action,Status,Reference,Quantity,Charge INR,Recorded membership payment INR,Unit or hourly INR,Stock after,Details',...r.entries.map(e=>[e.createdAt.toISOString(),e.staff,e.kind,e.state,e.reference,e.quantity,decimal(e.amountMinor),decimal(e.paidMinor),e.unitMinor===null?'':decimal(e.unitMinor),e.balanceAfter,JSON.stringify(e.details)].map(cell).join(','))].join('\r\n');
 }
 @Get()async report(@Req()req:Request&{staff:StaffScope},@Query()query:unknown,@Res({passthrough:true})res:Response){const p=z.object({propertyId:z.uuid(),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),format:z.enum(['json','csv']).default('json')}).strict().safeParse(query);if(!p.success)throw new BadRequestException();const r=await this.service.report(req.staff,p.data.propertyId,p.data.from,p.data.to);if(p.data.format==='json')return r;
  res.type('text/csv');res.setHeader('Content-Disposition','attachment; filename="play360-daily-report.csv"');return['Date,Walk-in booked INR,Walk-in cancellation value INR,Membership payments INR,Partner collections INR,Partner refunds INR,Confirmed bookings,Cancellations,District reported collections INR,District cancellation value INR,Goods sales INR,Goods purchases INR,Rental charges INR,Partner gross booking INR,Partner cancelled booking INR,Partner remaining booking INR,Partner cancellation adjustment INR,Partner net movement INR',...r.daily.map(d=>[d.date,decimal(d.walkInBookedMinor),decimal(d.walkInCancelledMinor),decimal(d.membershipPaymentsMinor),decimal(d.partnerCollectionsMinor),decimal(d.partnerRefundsMinor),d.bookings,d.cancellations,decimal(d.districtCollectionsMinor),decimal(d.districtCancelledValueMinor),decimal(d.goodsSalesMinor),decimal(d.goodsPurchasesMinor),decimal(d.rentalChargesMinor),decimal(d.partnerGrossBookedMinor),decimal(d.partnerCancelledBookedMinor),decimal(d.partnerRemainingBookedMinor),decimal(d.partnerCancellationAdjustmentsMinor),decimal(d.partnerNetMovementMinor)].join(','))].join('\r\n');
 }
}
