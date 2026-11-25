import {Controller,Get,Put,Param,Body,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {SchedulesService} from './schedules.service';
@Controller('staff/properties/:propertyId/schedules')@UseGuards(StaffGuard)
export class SchedulesController{
 constructor(private service:SchedulesService){}
 @Get()get(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string){if(!z.uuid().safeParse(p).success)throw new BadRequestException();return this.service.get(req.staff,p);}
 @Put()set(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);const parsed=z.object({expectedVersion:z.number().int().positive(),resourceIds:z.array(z.string().min(1).max(64)).min(1).max(100),openingTime:time,closingTime:time,slotMinutes:z.number().int().min(1).max(1440),active:z.boolean(),partnerAcknowledged:z.boolean()}).strict().safeParse(body);if(!parsed.success||!z.uuid().safeParse(p).success)throw new BadRequestException();return this.service.set(req.staff,p,parsed.data);}
}
