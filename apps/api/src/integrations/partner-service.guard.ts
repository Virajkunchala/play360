import { CanActivate,ExecutionContext,Inject,Injectable,ForbiddenException,ServiceUnavailableException,HttpException } from '@nestjs/common';
import type { Pool } from 'pg';
import { DATABASE } from '../database.module';
import type { ScopedRequest } from '../identity/api-key.guard';

@Injectable()
export class PartnerServiceGuard implements CanActivate {
  constructor(@Inject(DATABASE) private readonly pool:Pool) {}
  async canActivate(context:ExecutionContext):Promise<boolean>{
    const request=context.switchToHttp().getRequest<ScopedRequest>();
    const response=context.switchToHttp().getResponse<{setHeader(name:string,value:string):void}>();
    const scope=request.integrationScope!;
    // Certification/draft decisions are not yet signed off; production activation is a later explicit step.
    if(scope.environment==='production') throw new ServiceUnavailableException();
    const permission=request.method==='GET' ? (request.path.endsWith('/venues')?'catalog:read':'inventory:read') : 'inventory:write';
    if(!scope.permissions.includes(permission)) throw new ForbiddenException();
    if(!scope.credentialId) throw new ForbiddenException();
    const second=Math.floor(Date.now()/1000);
    const result=await this.pool.query<{request_count:number}>(`INSERT INTO credential_rate_windows(credential_id,window_second,request_count)
      VALUES($1,$2,1) ON CONFLICT(credential_id,window_second) DO UPDATE SET request_count=credential_rate_windows.request_count+1 RETURNING request_count`,
      [scope.credentialId,second]);
    // Bound persistent windows without a separate cleanup worker.
    await this.pool.query('DELETE FROM credential_rate_windows WHERE window_second<$1',[second-300]);
    if(result.rows[0]!.request_count>20){
      response.setHeader('Retry-After','1');
      throw new HttpException({error:{code:'RATE_LIMITED',message:'Rate limit exceeded'}},429);
    }
    return true;
  }
}
