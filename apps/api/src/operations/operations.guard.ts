import {CanActivate,ExecutionContext,Inject,Injectable,UnauthorizedException,ForbiddenException,HttpException} from '@nestjs/common';
import type {Request} from 'express';
import type {Pool} from 'pg';
import {authenticateOperationsKey,type OperationsScope} from '../../../../packages/database/src/operations-keys';
import type {RuntimeConfig} from '../../../../packages/database/src/connection';
import {DATABASE} from '../database.module';
import {RUNTIME_CONFIG} from '../configuration/runtime.module';
export interface OperationsRequest extends Request{operationsScope?:OperationsScope;}
@Injectable()
export class OperationsGuard implements CanActivate{
  private inFlight=0;
  constructor(@Inject(DATABASE)private readonly pool:Pool,@Inject(RUNTIME_CONFIG)private readonly runtime:RuntimeConfig){}
  async canActivate(context:ExecutionContext){
    const request=context.switchToHttp().getRequest<OperationsRequest>();
    const key=request.headers['x-operations-key'];if(typeof key!=='string'||key.length>128)throw new UnauthorizedException();
    const response=context.switchToHttp().getResponse<{setHeader(name:string,value:string):void}>();
    const throttle=()=>{response.setHeader('Retry-After','1');throw new HttpException('Operations rate limit',429);};
    if(this.inFlight>=16)throttle();this.inFlight++;
    let scope:OperationsScope|null;
    try{scope=await authenticateOperationsKey(this.pool,key,this.runtime.environment);}finally{this.inFlight--;}
    if(!scope)throw new UnauthorizedException();
    const permission=request.method==='GET'?'operations:read':'operations:manage';
    if(!scope.permissions.includes(permission))throw new ForbiddenException();
    const second=Math.floor(Date.now()/1000);
    const row=(await this.pool.query<{request_count:number}>(`INSERT INTO operations_rate_windows(credential_id,window_second,request_count) VALUES($1,$2,1)
      ON CONFLICT(credential_id,window_second) DO UPDATE SET request_count=operations_rate_windows.request_count+1 RETURNING request_count`,[scope.credentialId,second])).rows[0]!;
    await this.pool.query('DELETE FROM operations_rate_windows WHERE window_second<$1',[second-300]);
    if(row.request_count>20)throttle();request.operationsScope=scope;return true;
  }
}
