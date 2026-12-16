import {Controller,Get,Post,Put,Param,Query,Body,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {PricingService} from './pricing.service';
function parse<T>(schema:z.ZodType<T>,v:unknown){const result=schema.safeParse(v);if(!result.success)throw new BadRequestException();return result.data;}
const channelSchema=z.enum(['walk_in','khelomore','playo']);
const resource=z.string().min(1).max(64),time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const snookerMinor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable();
const snookerRate = z.object({
  expectedVersion: z.number().int().min(0),
  weekdayMinor: snookerMinor,
  weekendMinor: snookerMinor
}).strict().refine(input => (input.weekdayMinor === null) === (input.weekendMinor === null));
@Controller('staff')@UseGuards(StaffGuard)
export class PricingController{
 constructor(private service:PricingService){}
 @Get('properties/:propertyId/resources/:resourceId/snooker-rate')
 getSnookerRate(@Req() req: Request & {staff: StaffScope}, @Param('propertyId') propertyId: string, @Param('resourceId') resourceId: string) {
   return this.service.getSnookerRate(req.staff, parse(z.uuid(), propertyId), parse(resource, resourceId));
 }
 @Put('properties/:propertyId/resources/:resourceId/snooker-rate')
 setSnookerRate(@Req() req: Request & {staff: StaffScope}, @Param('propertyId') propertyId: string, @Param('resourceId') resourceId: string, @Body() body: unknown) {
   return this.service.setSnookerRate(req.staff, parse(z.uuid(), propertyId), parse(resource, resourceId), parse(snookerRate, body));
 }
 @Get('properties/:propertyId/sport-rates')sports(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query('channel')channel:unknown){return this.service.sports(req.staff,parse(z.uuid(),p),parse(channelSchema.default('walk_in'),channel));}
 @Put('properties/:propertyId/sports/:sport/rate')setSport(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Param('sport')sport:string,@Body()body:unknown,@Query('channel')channel:unknown){const input=parse(z.object({expectedVersion:z.number().int().min(0),weekdayMinor:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),weekendMinor:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),weekendDays:z.array(z.number().int().min(0).max(6)).min(1).max(6).default([0,6])}).strict(),body);return this.service.setSport(req.staff,parse(z.uuid(),p),parse(z.string().regex(/^[a-z_]+$/),sport),input,parse(channelSchema.default('walk_in'),channel));}
 @Put('properties/:propertyId/resources/:resourceId/rate')set(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Param('resourceId')r:string,@Body()body:unknown){const b=parse(z.object({expectedVersion:z.number().int().min(0),amountMinor:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),currency:z.literal('INR')}).strict(),body);return this.service.set(req.staff,parse(z.uuid(),p),parse(resource,r),b.expectedVersion,b.amountMinor,b.currency);}
 @Get('properties/:propertyId/rates')list(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()query:unknown){const q=parse(z.object({after:z.string().max(64).default(''),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict(),query);return this.service.list(req.staff,parse(z.uuid(),p),q.after,q.limit);}
 @Post('pricing/quotes')quote(@Req()req:Request&{staff:StaffScope},@Body()body:unknown){const b=parse(z.object({propertyId:z.uuid(),entries:z.array(z.object({resourceId:resource,sport:z.string().regex(/^[a-z_]+$/),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),startTime:time,endTime:time}).strict()).min(1).max(100)}).strict(),body);return this.service.quote(req.staff,b.propertyId,b.entries);}
 @Get('pricing/quotes/:id')get(@Req()req:Request&{staff:StaffScope},@Param('id')id:string){return this.service.get(req.staff,parse(z.uuid(),id));}
}
