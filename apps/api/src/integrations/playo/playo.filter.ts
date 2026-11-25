import {ArgumentsHost,Catch,HttpException,type ExceptionFilter} from '@nestjs/common';
import type {Response} from 'express';
import {InventoryError} from '../../inventory/slot-grid';
@Catch()
export class PlayoFilter implements ExceptionFilter{
  catch(error:unknown,host:ArgumentsHost):void{
    const response=host.switchToHttp().getResponse<Response>();
    const raw=typeof error==='object'&&error!==null?error as {type?:string}:{};
    let status=error instanceof HttpException?error.getStatus():error instanceof InventoryError?error.status:
      raw.type==='entity.parse.failed'?400:raw.type==='entity.too.large'?413:503;
    let code=error instanceof InventoryError?error.code:({400:'BAD_REQUEST',401:'UNAUTHORIZED',403:'FORBIDDEN',404:'NOT_FOUND',429:'RATE_LIMITED'} as Record<number,string>)[status]??'INTERNAL_ERROR';
    if(status>=500){status=503;code='INTERNAL_ERROR';}
    response.status(status).json({requestStatus:'0',message:code});
  }
}

