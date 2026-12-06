import {Controller,Get,Post,Put,Delete,Query,Body,Req,Res,Param,UseGuards,Injectable,CanActivate,ExecutionContext,ForbiddenException,BadRequestException} from '@nestjs/common';
import type {Request,Response} from 'express';
import {z} from 'zod';
import {StaffService,type StaffScope} from './staff.service';
import {tokenHash} from '../../../../packages/database/src/staff-password';
import {StaffManagementService} from './staff-management.service';
import {StaffLifecycleService} from './staff-lifecycle.service';
import {StaffRecoveryService} from './staff-recovery.service';
type StaffRequest=Request&{staff:StaffScope};
function origin(req:Request){const expected=process.env.STAFF_ORIGIN??(process.env.APP_ENV==='local'||!process.env.APP_ENV?'http://127.0.0.1:3000':undefined);if(!expected||req.headers.origin!==expected)throw new ForbiddenException('STAFF_ORIGIN_MISMATCH');}
function readOrigin(req:Request){if(req.headers.origin){origin(req);return;}const expected=process.env.STAFF_ORIGIN??(process.env.APP_ENV==='local'||!process.env.APP_ENV?'http://127.0.0.1:3000':undefined);if(!expected||req.headers['sec-fetch-site']!=='same-origin'||new URL(expected).host!==req.headers.host)throw new ForbiddenException();}
@Injectable()
export class StaffGuard implements CanActivate{
 constructor(private service:StaffService){}
 async canActivate(context:ExecutionContext){const req=context.switchToHttp().getRequest<StaffRequest>();
  const cookie=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('p360_staff='))?.slice(11)??'';
  req.staff=await this.service.authenticate(cookie);
  if(req.method!=='GET'){origin(req);if(typeof req.headers['x-csrf-token']!=='string'||tokenHash(req.headers['x-csrf-token'])!==req.staff.csrfHash)throw new ForbiddenException('CSRF_INVALID');}return true;
 }
}
const credentials=z.object({email:z.email().max(254).transform(x=>x.toLowerCase()),password:z.string().min(12).max(128)}).strict();
function parse<T>(schema:z.ZodType<T>,body:unknown):T{const result=schema.safeParse(body);if(!result.success)throw new BadRequestException();return result.data;}
@Controller('staff')
export class StaffController{
 constructor(private service:StaffService,private management:StaffManagementService,private lifecycle:StaffLifecycleService,private recovery:StaffRecoveryService){}
 @Get('properties')@UseGuards(StaffGuard)catalog(@Req()req:StaffRequest){return this.lifecycle.catalog(req.staff);}
 @Get('super-admin/access')@UseGuards(StaffGuard)superAccess(@Req()req:StaffRequest){return this.service.superAccess(req.staff);}
 @Get('super-admin/users')@UseGuards(StaffGuard)superUsers(@Req()req:StaffRequest){return this.service.superUsers(req.staff);}
 @Post('super-admin/users')@UseGuards(StaffGuard)superCreate(@Req()req:StaffRequest,@Body()body:unknown){const p=parse(z.object({email:z.email().max(254).transform(x=>x.toLowerCase()),password:z.string().min(12).max(128),role:z.enum(['owner','manager','receptionist']),propertyId:z.uuid().optional()}).strict(),body);return this.service.superCreate(req.staff,p);}
 @Put('super-admin/users/:id')@UseGuards(StaffGuard)superUpdate(@Req()req:StaffRequest,@Param('id')id:string,@Body()body:unknown){const p=parse(z.object({password:z.string().min(12).max(128).optional(),active:z.boolean().optional()}).strict().refine(v=>v.password!==undefined||v.active!==undefined),body);return this.service.superUpdate(req.staff,parse(z.uuid(),id),p);}
 @Post('invitations')@UseGuards(StaffGuard)invite(@Req()req:StaffRequest,@Body()body:unknown){return this.recovery.issue(req.staff,parse(z.object({email:z.email().max(254).transform(x=>x.toLowerCase()),propertyId:z.uuid(),role:z.enum(['manager','receptionist'])}).strict(),body));}
 @Post('users/:id/password-reset')@UseGuards(StaffGuard)resetIssue(@Req()req:StaffRequest,@Param('id')id:string){return this.recovery.issue(req.staff,{targetId:parse(z.uuid(),id)});}
 @Post('invitations/accept')accept(@Req()req:Request,@Body()body:unknown){origin(req);const p=parse(z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),password:z.string().min(12).max(128)}).strict(),body);return this.recovery.redeem(p.token,p.password,'invite');}
 @Post('auth/password/reset')reset(@Req()req:Request,@Body()body:unknown){origin(req);const p=parse(z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),password:z.string().min(12).max(128)}).strict(),body);return this.recovery.redeem(p.token,p.password,'reset');}
 @Post('auth/password/change')@UseGuards(StaffGuard)password(@Req()req:StaffRequest,@Body()body:unknown){const p=parse(z.object({currentPassword:z.string().min(12).max(128),newPassword:z.string().min(12).max(128)}).strict(),body);return this.lifecycle.password(req.staff,p.currentPassword,p.newPassword);}
 @Post('auth/sessions/revoke')@UseGuards(StaffGuard)revokeOwn(@Req()req:StaffRequest){return this.lifecycle.revoke(req.staff);}
 @Post('users/:id/sessions/revoke')@UseGuards(StaffGuard)revokeTarget(@Req()req:StaffRequest,@Param('id')id:string){return this.lifecycle.revoke(req.staff,parse(z.uuid(),id));}
 @Get('auth/csrf')@UseGuards(StaffGuard)csrf(@Req()req:StaffRequest){readOrigin(req);return this.lifecycle.csrf(req.staff);}
 @Get('access-audit')@UseGuards(StaffGuard)audit(@Req()req:StaffRequest,@Query()query:unknown){const p=parse(z.object({after:z.string().regex(/^\d{1,18}$/).default('0'),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict(),query);return this.lifecycle.audit(req.staff,p.after,p.limit);}
 @Get('users')@UseGuards(StaffGuard)list(@Req()req:StaffRequest,@Query()query:unknown){const p=parse(z.object({propertyId:z.uuid().optional(),after:z.uuid().optional(),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict(),query);return this.management.list(req.staff,p.propertyId,p.after,p.limit);}
 @Get('users/:id')@UseGuards(StaffGuard)detail(@Req()req:StaffRequest,@Param('id')id:string){return this.management.list(req.staff,undefined,undefined,1,parse(z.uuid(),id));}
 @Put('users/:id/assignments/:propertyId')@UseGuards(StaffGuard)assign(@Req()req:StaffRequest,@Param('id')id:string,@Param('propertyId')property:string,@Body()body:unknown){const p=parse(z.object({role:z.enum(['manager','receptionist']),expectedAccessVersion:z.number().int().positive()}).strict(),body);return this.management.assignment(req.staff,parse(z.uuid(),id),parse(z.uuid(),property),p.expectedAccessVersion,p.role);}
 @Delete('users/:id/assignments/:propertyId')@UseGuards(StaffGuard)remove(@Req()req:StaffRequest,@Param('id')id:string,@Param('propertyId')property:string,@Body()body:unknown){const p=parse(z.object({expectedAccessVersion:z.number().int().positive()}).strict(),body);return this.management.assignment(req.staff,parse(z.uuid(),id),parse(z.uuid(),property),p.expectedAccessVersion);}
 @Post('auth/login')async login(@Req()req:Request,@Res({passthrough:true})res:Response,@Body()body:unknown){origin(req);const p=parse(credentials,body);const result=await this.service.login(p.email,p.password);
  res.cookie('p360_staff',result.token,{httpOnly:true,secure:process.env.APP_ENV!=='local'&&process.env.NODE_ENV!=='test',sameSite:'strict',path:'/staff',maxAge:8*3600000});return{csrfToken:result.csrf};}
 @Get('auth/me')@UseGuards(StaffGuard)me(@Req()req:StaffRequest){const s=req.staff;return{userId:s.userId,organizationId:s.organizationId,owner:s.owner,properties:s.properties};}
 @Post('auth/logout')@UseGuards(StaffGuard)async logout(@Req()req:StaffRequest,@Res({passthrough:true})res:Response){const result=await this.service.logout(req.staff);res.clearCookie('p360_staff',{path:'/staff'});return result;}
 @Post('users')@UseGuards(StaffGuard)create(@Req()req:StaffRequest,@Body()body:unknown){const p=parse(credentials.extend({propertyId:z.uuid(),role:z.enum(['manager','receptionist'])}),body);return this.service.create(req.staff,p.email,p.password,p.propertyId,p.role);}
 @Post('users/:id/deactivate')@UseGuards(StaffGuard)deactivate(@Req()req:StaffRequest,@Param('id')id:string){return this.service.deactivate(req.staff,parse(z.uuid(),id));}
}
