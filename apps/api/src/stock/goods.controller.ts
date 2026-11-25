import {Controller,Get,Post,Put,Param,Body,Query,Req,Res,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import type {Request,Response} from 'express';
import {StaffGuard} from '../identity/staff.controller';
import type {StaffScope} from '../identity/staff.service';
import {goodsItemSchema,goodsCommandSchema} from '../../../../packages/contracts/src/goods';
import {GoodsService} from './goods.service';
function parse<T>(schema:z.ZodType<T>,value:unknown){const r=schema.safeParse(value);if(!r.success)throw new BadRequestException();return r.data;}
@Controller('staff/properties/:propertyId/goods')@UseGuards(StaffGuard)
export class GoodsController{
 constructor(private service:GoodsService){}
 @Get()list(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()query:unknown){const q=parse(z.object({q:z.string().max(100).default(''),after:z.string().max(64).default(''),limit:z.coerce.number().int().min(1).max(100).default(50)}).strict(),query);return this.service.list(r.staff,parse(z.uuid(),p),q.q,q.after,q.limit);}
 @Get('my-transactions')mine(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()query:unknown){const q=parse(z.object({from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),to:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)}).strict(),query);return this.service.myTransactions(r.staff,parse(z.uuid(),p),q.from,q.to);}
 @Put('settings')settings(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){return this.service.settings(r.staff,parse(z.uuid(),p),parse(z.object({enabled:z.boolean(),expectedVersion:z.number().int().min(0)}).strict(),body));}
 @Put('items')item(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){return this.service.save(r.staff,parse(z.uuid(),p),parse(goodsItemSchema,body));}
 @Post('transactions')command(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){return this.service.command(r.staff,parse(z.uuid(),p),parse(goodsCommandSchema,body));}
 @Get('transactions')history(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query()query:unknown){const q=parse(z.object({after:z.string().regex(/^\d{1,18}$/).optional(),limit:z.coerce.number().int().min(1).max(100).default(30)}).strict(),query);return this.service.history(r.staff,parse(z.uuid(),p),q.after??'',q.limit);}
 @Post('import/preview')preview(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Body()body:unknown){const b=parse(z.object({csv:z.string().min(1).max(60000)}).strict(),body);return this.service.preview(r.staff,parse(z.uuid(),p),b.csv);}
 @Post('import/:id/commit')commit(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Param('id')id:string){return this.service.commit(r.staff,parse(z.uuid(),p),parse(z.uuid(),id));}
 @Get('export')async export(@Req()r:Request&{staff:StaffScope},@Param('propertyId')p:string,@Query('kind')kind:unknown,@Res({passthrough:true})res:Response){const type=parse(z.enum(['catalog','transactions']),kind);const csv=await this.service.export(r.staff,parse(z.uuid(),p),type);res.type('text/csv');res.setHeader('Content-Disposition','attachment; filename="play360-goods-'+type+'.csv"');return csv;}
}
