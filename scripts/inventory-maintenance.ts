import 'reflect-metadata';
import { z } from 'zod';
import { createPool, readConfig } from '../packages/database/src/connection';
import { ManagedInventoryBackend } from '../apps/api/src/inventory/managed-inventory';
import { propertyConfigSchema, type ProviderKey } from '../packages/contracts/src';
import { businessToday } from '../apps/api/src/inventory/slot-grid';
import { databaseFailureHint } from '../packages/database/src/diagnostics';

async function main(): Promise<void> {
  const config = readConfig(), pool = createPool(config);
  try {
    const backend = new ManagedInventoryBackend(pool, config);
    const [action, integrationId, propertyId] = process.argv.slice(2);
    if (action === 'expire') {
      console.log('Expired holds: ' + await backend.expireHolds());
      return;
    }
    if (action !== 'generate') throw new Error('Unknown inventory maintenance action');
    const integration = z.string().uuid().parse(integrationId);
    const property = z.string().uuid().parse(propertyId);
    const row = (await pool.query<{ organization_id: string; provider: ProviderKey; config: unknown }>(
      `SELECT i.organization_id,i.provider,c.config FROM partner_integrations i
      JOIN integration_properties ip ON ip.integration_id=i.id AND ip.organization_id=i.organization_id
      JOIN property_configuration_versions c ON c.property_id=ip.property_id AND c.organization_id=ip.organization_id AND c.state='active'
      WHERE i.id=$1 AND ip.property_id=$2 AND i.environment=$3 AND i.enabled`, [integration,property,config.environment])).rows[0];
    if (!row) throw new Error('Integration/property not configured');
    const horizon = propertyConfigSchema.parse(row.config).bookingHorizonDays;
    const firstDay = Date.parse(businessToday());
    for (let offset = 0; offset < horizon; offset++) {
      await backend.availability({ organizationId: row.organization_id, integrationId: integration, provider: row.provider,
        environment: config.environment, propertyIds: [property], permissions: ['inventory:read'] },
        property, new Date(firstDay + offset * 86400000).toISOString().slice(0,10));
    }
    console.log('Generated native inventory for ' + horizon + ' configured days.');
  } finally { await pool.end(); }
}
main().catch(error => { console.error('Inventory maintenance failed. ' + databaseFailureHint(error)); process.exitCode=1; });

