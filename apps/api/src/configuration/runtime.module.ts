import { Global, Module } from '@nestjs/common';
import { readConfig } from '../../../../packages/database/src/connection';

export const RUNTIME_CONFIG = Symbol('RUNTIME_CONFIG');
@Global()
@Module({
  providers: [{ provide: RUNTIME_CONFIG, useFactory: () => readConfig() }],
  exports: [RUNTIME_CONFIG],
})
export class RuntimeModule {}

