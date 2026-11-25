import {splitSchema} from '../../../../packages/contracts/src/collections';
import {Controller,Get,Post,Put,Query,Param,Body,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {MembershipService} from './membership.service';
function parse<T>(schema:z.ZodType<T>,value:unknown){const result=schema.safeParse(value);if(!result.success)throw new BadRequestException();return result.data;}
const money=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),property=z.object({propertyId:z.uuid()}).strict();
type StaffRequest=Request&{staff:StaffScope};
@Controller('staff/memberships')@UseGuards(StaffGuard)
export class MembershipController{
 constructor(private service:MembershipService){}
 @Get('settings')getSettings(@Req()r:StaffRequest,@Query()query:unknown){return this.service.getSettings(r.staff,parse(property,query).propertyId);}
 @Put('settings')settings(@Req()r:StaffRequest,@Body()body:unknown){const p=parse(property.extend({enabled:z.boolean(),expectedVersion:z.number().int().min(0)}),body);return this.service.settings(r.staff,p.propertyId,p.enabled,p.expectedVersion);}
 @Put('plans')plan(@Req()r:StaffRequest,@Body()body:unknown){const p=parse(property.extend({id:z.uuid().optional(),name:z.string().min(1).max(120),months:z.number().int().min(1).max(36).default(1),durationDays:z.number().int().min(1).max(3660).nullable().default(null),baseMinor:money,expectedVersion:z.number().int().min(0),active:z.boolean().default(true)}),body);return this.service.plan(r.staff,p.propertyId,p);}
 @Get('plans')plans(@Req()r:StaffRequest,@Query()query:unknown){return this.service.plans(r.staff,parse(property,query).propertyId);}
 @Post('members')member(@Req()r:StaffRequest,@Body()body:unknown){const p=parse(property.extend({name:z.string().min(1).max(120),mobile:z.string().min(5).max(25)}),body);return this.service.member(r.staff,p.propertyId,p.name,p.mobile);}
 @Get('members')members(@Req()r:StaffRequest,@Query()query:unknown){const p=parse(property.extend({search:z.string().max(120).default(''),after:z.uuid().optional()}),query);return this.service.members(r.staff,p.propertyId,p.search,p.after);}
 @Get('members/:id')subscriptions(@Req()r:StaffRequest,@Param('id')id:string,@Query()query:unknown){return this.service.subscription(r.staff,parse(property,query).propertyId,parse(z.uuid(),id));}
 @Post('transactions')sale(@Req()r:StaffRequest,@Body()body:unknown){const p=parse(property.extend({memberId:z.uuid(),planId:z.uuid(),reference:z.string().min(1).max(64),action:z.enum(['sale','renewal']),expectedPlanVersion:z.number().int().positive(),amountMinor:money,paidMinor:money,payment:splitSchema.optional(),currency:z.literal('INR')}),body);return this.service.sale(r.staff,p);}
 @Get('approvals')pending(@Req()r:StaffRequest,@Query()query:unknown){return this.service.pending(r.staff,parse(property,query).propertyId);}
 @Post('transactions/:id/decision')decide(@Req()r:StaffRequest,@Param('id')id:string,@Body()body:unknown){return this.service.decide(r.staff,parse(z.uuid(),id),parse(z.object({approve:z.boolean()}).strict(),body).approve);}
 @Put('subscriptions/:id/price')agreement(@Req()r:StaffRequest,@Param('id')id:string,@Body()body:unknown){const p=parse(property.extend({amountMinor:money,expectedAgreementVersion:z.number().int().min(0)}),body);return this.service.agreement(r.staff,p.propertyId,parse(z.uuid(),id),p.amountMinor,p.expectedAgreementVersion);}
}
