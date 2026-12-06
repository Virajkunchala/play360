import {Body,Controller,Get,Post,HttpCode,Query,Req,SetMetadata,UseFilters,UseGuards,BadRequestException} from '@nestjs/common';
import {z} from 'zod';
import {playoOrderCreate,playoDirectCreate,playoOrderIds,playoCancel,playoMap,playoId} from '../../../../../packages/contracts/src/playo';
import {ApiKeyGuard,type ScopedRequest} from '../../identity/api-key.guard';
import {PartnerServiceGuard} from '../partner-service.guard';
import {PlayoFilter} from './playo.filter';
import {PlayoService} from './playo.service';
function parse<T>(schema:z.ZodType<T>,input:unknown):T{const result=schema.safeParse(input);if(!result.success)throw new BadRequestException();return result.data;}
@Controller('integrations/playo/v1')
@SetMetadata('provider','playo')
@UseGuards(ApiKeyGuard,PartnerServiceGuard)
@UseFilters(PlayoFilter)
export class PlayoController{
  constructor(private readonly service:PlayoService){}
  @Get('availability')
  availability(@Req() req:ScopedRequest,@Query('venue_id')venue:unknown,@Query('sport_id')sport:unknown,@Query('date')date:unknown){
    return this.service.availability(req.integrationScope!,parse(playoId,venue),parse(playoId,sport),parse(z.string().min(1),date));
  }
  @Post('order/create')@HttpCode(200)
  order(@Req() req:ScopedRequest,@Body()body:unknown){return this.service.createOrder(req.integrationScope!,parse(playoOrderCreate,body));}
  @Post('order/confirm')@HttpCode(200)
  confirm(@Req() req:ScopedRequest,@Body()body:unknown){return this.service.confirm(req.integrationScope!,parse(playoOrderIds,body).orderIds);}
  @Post('order/cancel')@HttpCode(200)
  cancelOrder(@Req() req:ScopedRequest,@Body()body:unknown){return this.service.cancelOrder(req.integrationScope!,parse(playoOrderIds,body).orderIds);}
  @Post('booking/create')@HttpCode(200)
  booking(@Req() req:ScopedRequest,@Body()body:unknown){return this.service.createBooking(req.integrationScope!,parse(playoDirectCreate,body));}
  @Post('booking/cancel')@HttpCode(200)
  cancelBooking(@Req() req:ScopedRequest,@Body()body:unknown){return this.service.cancelBooking(req.integrationScope!,parse(playoCancel,body));}
  @Post('booking/map')@HttpCode(200)
  map(@Req() req:ScopedRequest,@Body()body:unknown){return this.service.map(req.integrationScope!,parse(playoMap,body));}
}

