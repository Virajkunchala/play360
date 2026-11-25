import {Controller,Get,Put,Post,Param,Query,Body,Req,Res,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request,Response} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {CollectionsService} from './collections.service';
import {collectionSchema,closingSchema} from '../../../../packages/contracts/src/collections';
import {goodsCsvCell,decimalMinor} from '../../../../packages/contracts/src/goods';
function parse<T>(schema:z.ZodType<T>,v:unknown){const q=schema.safeParse(v);if(!q.success)throw new BadRequestException();return q.data;}
type Staff=Request&{staff:StaffScope};
@Controller('staff/properties/:propertyId/collections')@UseGuards(StaffGuard)
export class CollectionsController{
 constructor(private service:CollectionsService){}
 @Get('settings')settings(@Req()r:Staff,@Param('propertyId')p:string){return this.service.settingsView(r.staff,parse(z.uuid(),p));}
 @Put('settings')configure(@Req()r:Staff,@Param('propertyId')p:string,@Body()b:unknown){const q=parse(z.object({enabled:z.boolean()}).strict(),b);return this.service.setTracking(r.staff,parse(z.uuid(),p),q.enabled);}
 @Get()async register(@Req()r:Staff,@Param('propertyId')p:string,@Query()q:unknown,@Res({passthrough:true})res:Response){const v=parse(z.object({from:z.string(),to:z.string(),format:z.enum(['json','csv']).default('json')}).strict(),q);const result=await this.service.register(r.staff,parse(z.uuid(),p),v.from,v.to);if(v.format==='json')return result;res.type('text/csv');res.setHeader('Content-Disposition','attachment; filename="play360-collections.csv"');return['Receipt,Reference,Direction,Target,Target ID,Staff,Recorded at,Cash INR,UPI INR,UPI reference,Verification,Original receipt,Reason,Manual bank review,Balance staff',...result.receipts.map(e=>[e.id,e.reference,e.direction,e.targetKind,e.targetId,e.staff,e.createdAt.toISOString(),decimalMinor(e.cashMinor),decimalMinor(e.upiMinor),e.upiReference,e.verification,e.originalId,e.reason,e.bankReview??'',e.balanceStaff].map(goodsCsvCell).join(','))].join('\r\n');}
 @Post('receipts')record(@Req()r:Staff,@Param('propertyId')p:string,@Body()b:unknown){return this.service.record(r.staff,parse(z.uuid(),p),parse(collectionSchema,b));}
 @Post('closing')close(@Req()r:Staff,@Param('propertyId')p:string,@Body()b:unknown){return this.service.close(r.staff,parse(z.uuid(),p),parse(closingSchema,b));}
 @Post('closing/action')closingAction(@Req()r:Staff,@Param('propertyId')p:string,@Body()b:unknown){const q=parse(z.object({actorId:z.uuid(),date:z.string(),version:z.number().int().positive(),action:z.enum(['reopen','acknowledge'])}).strict(),b);return this.service.closingAction(r.staff,parse(z.uuid(),p),q.actorId,q.date,q.version,q.action);}
 @Post('receipts/:id/review')review(@Req()r:Staff,@Param('propertyId')p:string,@Param('id')id:string,@Body()b:unknown){return this.service.review(r.staff,parse(z.uuid(),p),parse(z.uuid(),id),parse(z.object({expectedVersion:z.number().int().min(0),state:z.enum(['checked','unresolved']),note:z.string().trim().min(1).max(500)}).strict(),b));}
}
