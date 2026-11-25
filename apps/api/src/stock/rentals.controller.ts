import {Controller,Get,Post,Put,Param,Body,Query,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {rentalRateSchema,rentalIssueSchema,rentalReturnSchema} from '../../../../packages/contracts/src/rentals';
import {RentalsService} from './rentals.service';
function parse<T>(schema:z.ZodType<T>,value:unknown){const r=schema.safeParse(value);if(!r.success)throw new BadRequestException();return r.data;}
type StaffRequest=Request&{staff:StaffScope};
@Controller('staff/properties/:propertyId/equipment')@UseGuards(StaffGuard)
export class RentalsController{
 constructor(private service:RentalsService){}
 @Get('rates')rates(@Req()r:StaffRequest,@Param('propertyId')p:string){return this.service.rates(r.staff,parse(z.uuid(),p));}
 @Put('rates')rate(@Req()r:StaffRequest,@Param('propertyId')p:string,@Body()b:unknown){return this.service.saveRate(r.staff,parse(z.uuid(),p),parse(rentalRateSchema,b));}
 @Get('bookings')bookings(@Req()r:StaffRequest,@Param('propertyId')p:string,@Query('date')date:unknown){return this.service.bookings(r.staff,parse(z.uuid(),p),parse(z.string().regex(/^\d{4}-\d{2}-\d{2}$/),date));}
 @Post('rentals')issue(@Req()r:StaffRequest,@Param('propertyId')p:string,@Body()b:unknown){return this.service.issue(r.staff,parse(z.uuid(),p),parse(rentalIssueSchema,b));}
 @Get('rentals')list(@Req()r:StaffRequest,@Param('propertyId')p:string,@Query()q:unknown){const input=parse(z.object({after:z.uuid().optional(),open:z.enum(['true','false']).default('true')}).strict(),q);return this.service.register(r.staff,parse(z.uuid(),p),input.after??'',input.open==='true');}
 @Post('rentals/:id/return')returns(@Req()r:StaffRequest,@Param('propertyId')p:string,@Param('id')id:string,@Body()b:unknown){return this.service.returnEquipment(r.staff,parse(z.uuid(),p),parse(z.uuid(),id),parse(rentalReturnSchema,b));}
}
