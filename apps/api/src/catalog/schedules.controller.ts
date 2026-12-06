import {Controller,Get,Post,Put,Param,Body,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {SchedulesService} from './schedules.service';
@Controller('staff/properties/:propertyId/schedules')@UseGuards(StaffGuard)
export class SchedulesController{
 constructor(private service:SchedulesService){}
 @Get()get(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string){if(!z.uuid().safeParse(p).success)throw new BadRequestException();return this.service.get(req.staff,p);}
 @Post('sports')sport(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){const v=z.object({sport:z.string().regex(/^[a-z_]{2,40}$/)}).strict().safeParse(body);if(!v.success||!z.uuid().safeParse(p).success)throw new BadRequestException();return this.service.addSport(req.staff,p,v.data.sport);}
 @Post('courts')court(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){const t=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);const v=z.object({sport:z.string().regex(/^[a-z_]{2,40}$/),code:z.string().trim().min(1).max(16).regex(/^[A-Za-z0-9 -]+$/),openingTime:t,closingTime:t,slotMinutes:z.number().int().min(1).max(1440)}).strict().safeParse(body);if(!v.success||!z.uuid().safeParse(p).success)throw new BadRequestException();return this.service.addCourt(req.staff,p,v.data);}
 @Put('label')label(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){const parsed=z.object({resourceId:z.string().min(1).max(64),code:z.string().trim().min(1).max(16).regex(/^[A-Za-z0-9 -]+$/),expectedCode:z.string().nullable()}).strict().safeParse(body);if(!parsed.success||!z.uuid().safeParse(p).success)throw new BadRequestException();return this.service.label(req.staff,p,parsed.data);}
 @Put()set(@Req()req:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);const parsed=z.object({expectedVersion:z.number().int().positive(),resourceIds:z.array(z.string().min(1).max(64)).min(1).max(100),openingTime:time,closingTime:time,slotMinutes:z.number().int().min(1).max(1440),active:z.boolean(),partnerAcknowledged:z.boolean()}).strict().safeParse(body);if(!parsed.success||!z.uuid().safeParse(p).success)throw new BadRequestException();return this.service.set(req.staff,p,parsed.data);}
}
