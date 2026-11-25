import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import { type Pool } from 'pg';
import { createPool, type RuntimeConfig } from '../../../packages/database/src/connection';
import { RUNTIME_CONFIG, RuntimeModule } from './configuration/runtime.module';

export const DATABASE = Symbol('DATABASE');
@Injectable()
class DatabaseLifecycle implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly pool: Pool) {}
  async onApplicationShutdown(): Promise<void> { await this.pool.end(); }
}
@Global()
@Module({
  imports: [RuntimeModule],
  providers: [
    { provide: DATABASE, inject: [RUNTIME_CONFIG], useFactory: (config: RuntimeConfig) => {
      const pool = createPool(config);
      pool.on('error', () => console.error('Database connection failed; details suppressed.'));
      return pool;
    }},
    DatabaseLifecycle,
  ],
  exports: [DATABASE],
})
export class DatabaseModule {}

