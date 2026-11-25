import {Controller,Get,Req,UseGuards,ForbiddenException} from '@nestjs/common';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {DeveloperMonitorService,isDeveloper} from './developer-monitor.service';
@Controller('staff/developer')@UseGuards(StaffGuard)
export class DeveloperMonitorController{
 constructor(private service:DeveloperMonitorService){}
 @Get('access')access(@Req()r:Request&{staff:StaffScope}){return{enabled:isDeveloper(r.staff.userId)};}
 @Get('monitor')monitor(@Req()r:Request&{staff:StaffScope}){if(!isDeveloper(r.staff.userId))throw new ForbiddenException();return this.service.snapshot();}
}
