import { ArgumentsHost,Catch,HttpException,type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { InventoryError } from '../../inventory/slot-grid';

@Catch()
export class KheloMoreFilter implements ExceptionFilter {
  catch(error:unknown,host:ArgumentsHost):void{
    const response=host.switchToHttp().getResponse<Response>();
    const raw=typeof error==='object' && error!==null ? error as {status?:number;type?:string;code?:string;response?:unknown} : {};
    let status=error instanceof HttpException ? error.getStatus() : error instanceof InventoryError ? error.status :
      raw.type==='entity.parse.failed'?400:raw.type==='entity.too.large'?413:500;
    // User-approved mapping: keep the documented KheloMore 400/BAD_REQUEST pair.
    if(status===413)status=400;
    const codes:Record<number,string>={400:'BAD_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'VENUE_NOT_FOUND',409:'SLOT_UNAVAILABLE',422:'INVALID_SLOT',429:'RATE_LIMITED'};
    let code=error instanceof InventoryError ? error.code : codes[status] ?? 'INTERNAL_ERROR';
    if(status>=500){code='INTERNAL_ERROR';status=503;}
    if(['PROPERTY_NOT_FOUND'].includes(code))code='VENUE_NOT_FOUND';
    if(code==='RESOURCE_NOT_FOUND')code='COURT_NOT_FOUND';
    if(['INVALID_GRID','BACKEND_UNSUPPORTED','GRID_MIGRATION_REQUIRED','HOLD_POLICY_REQUIRED'].includes(code)){code='INTERNAL_ERROR';status=503;}
    const payload=error instanceof HttpException ? error.getResponse() : raw.response;
    if(typeof payload==='object' && payload!==null && 'error' in payload){
      const data=(payload as {error:{code?:string;message?:string;details?:unknown}}).error;
      response.status(status).json({error:{code:data.code??code,message:data.message??'Request failed',...(data.details?{details:data.details}:{})}});return;
    }
    response.status(status).json({error:{code,message:status>=500?'Service unavailable':code.replaceAll('_',' ').toLowerCase()}});
  }
}

