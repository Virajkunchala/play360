import {Controller,Get,Post,Put,Param,Query,Body,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {salesPolicySchema} from '../../../../packages/contracts/src/channel-availability';
import {ChannelAvailabilityService} from './channel-availability.service';
const querySchema=z.object({channel:z.enum(['playo','khelomore','district']),integrationId:z.uuid().optional()}).strict();
function parse<T>(schema:z.ZodType<T>,v:unknown){const p=schema.safeParse(v);if(!p.success)throw new BadRequestException();return p.data;}
@Controller('staff/properties/:propertyId/channel-availability')@UseGuards(StaffGuard)
export class ChannelAvailabilityController{
 constructor(private service:ChannelAvailabilityService){}
 @Get('calendar-restrictions')calendar(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()q:unknown){const v=parse(z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict(),q);return this.service.calendarRestrictions(r.staff,parse(z.uuid(),p),v.date);}
 @Get('connections')connections(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string){return this.service.connections(r.staff,parse(z.uuid(),p));}
 @Get()get(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()q:unknown){const v=parse(querySchema,q);return this.service.get(r.staff,parse(z.uuid(),p),v.channel,v.integrationId);}
 @Put()save(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()q:unknown,@Body()body:unknown){const v=parse(querySchema,q);return this.service.savePolicy(r.staff,parse(z.uuid(),p),v.channel,parse(salesPolicySchema,body),v.integrationId);}
 @Get('preview')preview(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()q:unknown){const v=parse(querySchema.extend({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}),q);return this.service.previewPolicy(r.staff,parse(z.uuid(),p),v.channel,v.date,v.integrationId);}
 @Post('district-acknowledgement')ack(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){const v=parse(z.object({version:z.number().int().positive(),note:z.string().trim().min(1).max(500)}).strict(),body);return this.service.acknowledge(r.staff,parse(z.uuid(),p),v.version,v.note);}
}
