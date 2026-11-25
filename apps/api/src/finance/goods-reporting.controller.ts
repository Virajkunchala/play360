import {Controller,Get,Query,Req,Res,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request,Response} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {goodsCsvCell,decimalMinor} from '../../../../packages/contracts/src/goods';
import {GoodsReportingService} from './goods-reporting.service';
@Controller('staff/reports/goods')@UseGuards(StaffGuard)
export class GoodsReportingController{
 constructor(private service:GoodsReportingService){}
 @Get()async report(@Req()req:Request&{staff:StaffScope},@Query()query:unknown,@Res({passthrough:true})res:Response){const parsed=z.object({propertyId:z.uuid(),kind:z.enum(['purchases','sales','rentals']),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),after:z.uuid().optional(),format:z.enum(['json','csv']).default('json')}).strict().safeParse(query);if(!parsed.success)throw new BadRequestException();const q=parsed.data,result=await this.service.goodsReport(req.staff,q.propertyId,q.kind,q.from,q.to,q.after??'',q.format==='csv');if(q.format==='json')return result;
  res.type('text/csv');res.setHeader('Content-Disposition','attachment; filename="play360-'+q.kind+'-report.csv"');const rental=q.kind==='rentals';const headers=['Date','SKU','Item','Quantity',rental?'Hourly rate INR':'Unit price INR','Amount INR',...(rental?['Booked minutes','Returned now','Outstanding now','Booking ID','Resource']:[])];return[headers,...result.rows.map(r=>[r.date,r.sku,r.name,r.quantity,decimalMinor(r.unitMinor),decimalMinor(r.amountMinor),...(rental?[r.minutes,r.returned,r.outstanding,r.bookingId,r.resourceId]:[])])].map(row=>row.map(goodsCsvCell).join(',')).join('\r\n');
 }
}
