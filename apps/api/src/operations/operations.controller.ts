import {Controller,Get,Post,HttpCode,Param,Query,Req,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {OperationsGuard,type OperationsRequest} from './operations.guard';
import {OperationsService} from './operations.service';
const params=z.object({property_id:z.string().uuid().optional(),limit:z.coerce.number().int().min(1).max(100).default(50),
  after_id:z.string().regex(/^\d{1,18}$/).default('0'),after_property_id:z.string().uuid().optional(),state:z.enum(['open','acknowledged','resolved']).optional()});
function parse(input:unknown){const value=params.safeParse(input);if(!value.success)throw new BadRequestException();return value.data;}
@Controller('operations')@UseGuards(OperationsGuard)
export class OperationsController{
  constructor(private readonly service:OperationsService){}
  @Get('status')status(@Req()req:OperationsRequest,@Query()query:unknown){const p=parse(query);return this.service.status(req.operationsScope!,p.property_id);}
  @Get('activity')activity(@Req()req:OperationsRequest,@Query()query:unknown){const p=parse(query);return this.service.activity(req.operationsScope!,p.property_id,p.after_id,p.limit,p.after_property_id);}
  @Get('alerts')alerts(@Req()req:OperationsRequest,@Query()query:unknown){const p=parse(query);return this.service.alerts(req.operationsScope!,p.property_id,p.state,p.limit);}
  @Get('events')events(@Req()req:OperationsRequest,@Query()query:unknown){const p=parse(query);return this.service.events(req.operationsScope!,p.property_id,p.after_id,p.limit);}
  @Get('reconciliation')reconciliation(@Req()req:OperationsRequest,@Query()query:unknown){const p=parse(query);return this.service.reconciliation(req.operationsScope!,p.property_id,p.limit);}
  @Post('alerts/:id/acknowledge')@HttpCode(200)
  acknowledge(@Req()req:OperationsRequest,@Param('id')id:string){if(!z.string().uuid().safeParse(id).success)throw new BadRequestException();return this.service.acknowledge(req.operationsScope!,id);}
  @Post('events/:id/retry')@HttpCode(200)
  retry(@Req()req:OperationsRequest,@Param('id')id:string){if(!/^\d{1,18}$/.test(id))throw new BadRequestException();return this.service.retry(req.operationsScope!,id);}
}
