import { Body,Controller,Get,Post,Param,Query,Req,Res,SetMetadata,UseFilters,UseGuards,BadRequestException } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { kmBookingSchema,kmBlocksSchema,kmCancelSchema,kmReleaseSchema,opaqueId } from '../../../../../packages/contracts/src/khelomore';
import { ApiKeyGuard,type ScopedRequest } from '../../identity/api-key.guard';
import { KheloMoreGuard } from './khelomore.guard';
import { KheloMoreFilter } from './khelomore.filter';
import { KheloMoreService } from './khelomore.service';

function parse<T>(schema:z.ZodType<T>,input:unknown):T{
  const parsed=schema.safeParse(input);
  if(!parsed.success)throw new BadRequestException();
  return parsed.data;
}
@Controller('integrations/khelomore/v1')
@SetMetadata('provider','khelomore')
@UseGuards(ApiKeyGuard,KheloMoreGuard)
@UseFilters(KheloMoreFilter)
export class KheloMoreController{
  constructor(private readonly service:KheloMoreService){}
  @Get('venues')
  discovery(@Req() request:ScopedRequest){return this.service.discovery(request.integrationScope!);}
  @Get('venues/:venueId/availability')
  availability(@Req() request:ScopedRequest,@Param('venueId') venueId:string,@Query('date') date:unknown,@Query('court_ids') courtIds:unknown){
    return this.service.availability(request.integrationScope!,parse(opaqueId,venueId),parse(z.string().min(1),date),
      courtIds===undefined?undefined:parse(z.string().max(6500),courtIds));
  }
  @Post('bookings')
  async create(@Req() request:ScopedRequest,@Body() body:unknown,@Res({passthrough:true}) response:Response){
    const result=await this.service.create(request.integrationScope!,parse(kmBookingSchema,body));
    response.status(result.replay?200:201);return result.response;
  }
  @Post('bookings/:reference/cancel')
  async cancel(@Req() request:ScopedRequest,@Param('reference') reference:string,@Body() body:unknown,@Res({passthrough:true}) response:Response){
    parse(kmCancelSchema,body??{});response.status(200);
    return this.service.cancel(request.integrationScope!,parse(opaqueId,reference));
  }
  @Post('blocks')
  async block(@Req() request:ScopedRequest,@Body() body:unknown,@Res({passthrough:true}) response:Response){
    response.status(200);return this.service.block(request.integrationScope!,parse(kmBlocksSchema,body));
  }
  @Post('blocks/release')
  async release(@Req() request:ScopedRequest,@Body() body:unknown,@Res({passthrough:true}) response:Response){
    response.status(200);return this.service.release(request.integrationScope!,parse(kmReleaseSchema,body));
  }
}

