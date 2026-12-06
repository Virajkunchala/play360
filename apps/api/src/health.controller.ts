import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import type { Pool } from 'pg';
import { DATABASE } from './database.module';
@Controller('health')
export class HealthController {
  constructor(@Inject(DATABASE) private readonly pool: Pool) {}
  @Get('live')
  live() { return { status: 'ok' }; }
  @Get('ready')
  async ready() {
    try {
      // Missing migrations should fail readiness even if the TCP connection works.
      await this.pool.query('SELECT 1 FROM schema_migrations WHERE name=$1', ['034_membership_slot_reservations.sql']).then(result => {
        if (result.rowCount !== 1) throw new Error('Migrations missing');
      });
      return { status: 'ready' };
    } catch { throw new ServiceUnavailableException(); }
  }
}

