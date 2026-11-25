import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, UnauthorizedException, HttpException } from '@nestjs/common';
import type { Request } from 'express';
import type { Pool } from 'pg';
import { authenticateKey } from '../../../../packages/database/src/keys';
import { providerSchema, type IntegrationScope } from '../../../../packages/contracts/src';
import type { RuntimeConfig } from '../../../../packages/database/src/connection';
import { DATABASE } from '../database.module';
import { RUNTIME_CONFIG } from '../configuration/runtime.module';
import { Reflector } from '@nestjs/core';

export interface ScopedRequest extends Request { integrationScope?: IntegrationScope; }
@Injectable()
export class ApiKeyGuard implements CanActivate {
  private inFlight=0;
  constructor(@Inject(DATABASE) private readonly pool: Pool, @Inject(RUNTIME_CONFIG) private readonly config: RuntimeConfig, private readonly reflector: Reflector) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ScopedRequest>();
    const rawKey = request.headers['x-api-key'];
    if (typeof rawKey !== 'string' || rawKey.length > 128) throw new UnauthorizedException();
    if(this.inFlight>=16){
      context.switchToHttp().getResponse<{setHeader(name:string,value:string):void}>().setHeader('Retry-After','1');
      throw new HttpException('Authentication capacity exceeded',429);
    }
    this.inFlight++;
    let scope:IntegrationScope|null;
    try{scope=await authenticateKey(this.pool,rawKey,this.config.environment);}finally{this.inFlight--;}
    if (!scope) throw new UnauthorizedException();
    const requestedProvider = providerSchema.safeParse(request.params.provider ?? this.reflector.getAllAndOverride('provider', [context.getHandler(), context.getClass()]));
    if (!requestedProvider.success || requestedProvider.data !== scope.provider) throw new ForbiddenException();
    request.integrationScope = scope;
    return true;
  }
}

