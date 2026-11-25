import {Controller,Get,Query,Req,UseGuards,Inject,ForbiddenException,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {RUNTIME_CONFIG} from '../configuration/runtime.module';
import type {RuntimeConfig} from '../../../../packages/database/src/connection';
import {OperationsService,type OperationsReadScope} from './operations.service';
@Controller('staff/operations')@UseGuards(StaffGuard)
export class StaffOperationsController{
 constructor(private service:OperationsService,@Inject(RUNTIME_CONFIG)private config:RuntimeConfig){}
 private input(req:Request&{staff:StaffScope},query:unknown){const q=z.object({propertyId:z.uuid()}).strict().safeParse(query);if(!q.success)throw new BadRequestException();const ids=req.staff.properties.filter(p=>req.staff.owner||p.role==='manager').map(p=>p.propertyId);if(!ids.includes(q.data.propertyId))throw new ForbiddenException();return{property:q.data.propertyId,scope:{organizationId:req.staff.organizationId,environment:this.config.environment,propertyIds:ids} satisfies OperationsReadScope};}
 @Get('status')status(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=this.input(req,query);return this.service.status(p.scope,p.property);}
 @Get('activity')activity(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=this.input(req,query);return this.service.activity(p.scope,p.property,'0',50);}
 @Get('alerts')alerts(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=this.input(req,query);return this.service.alerts(p.scope,p.property,'open',50);}
 @Get('reconciliation')reconciliation(@Req()req:Request&{staff:StaffScope},@Query()query:unknown){const p=this.input(req,query);return this.service.reconciliation(p.scope,p.property,50);}
}
