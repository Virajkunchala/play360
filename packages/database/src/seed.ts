import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { fixtureSchema, type AppEnvironment } from '../../contracts/src';
import { transaction } from './connection';

export async function seed(pool: Pool, environment: AppEnvironment, fixturePath = resolve('packages/database/fixtures/local.json')): Promise<void> {
  if (environment === 'production') throw new Error('Sample fixtures are forbidden in production');
  const fixture = fixtureSchema.parse(JSON.parse(await readFile(fixturePath, 'utf8')));
  // Hash semantic data so harmless JSON whitespace does not invalidate a receipt.
  const checksum = createHash('sha256').update(JSON.stringify({ environment, fixture })).digest('hex');
  const name = 'foundation-fixture-v1';
  await transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(360002)');
    const receipt = await client.query<{ checksum: string }>('SELECT checksum FROM fixture_receipts WHERE name=$1', [name]);
    if (receipt.rows[0]) {
      if (receipt.rows[0].checksum !== checksum) throw new Error('Fixture changed after application; use a new database or an explicit data migration, not destructive re-seeding');
      return;
    }
    for (const org of fixture.organizations) {
      await client.query('INSERT INTO organizations(id,name) VALUES($1,$2)', [org.id, org.name]);
      for (const property of org.properties) {
        await client.query('INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,$3,$4,$5)',
          [property.id, org.id, property.name, property.timezone, property.currency]);
        await client.query(`INSERT INTO property_configuration_versions(organization_id,property_id,version,state,config,created_by)
          VALUES($1,$2,$3,'active',$4,'local-fixture')`, [org.id, property.id, property.config.version, property.config]);
        for (const resource of property.resources) {
          await client.query('INSERT INTO resources(organization_id,property_id,id,name,active) VALUES($1,$2,$3,$4,$5)',
            [org.id, property.id, resource.id, resource.name, resource.active]);
          for (const sport of resource.sports) {
            await client.query('INSERT INTO resource_sports(organization_id,property_id,resource_id,sport) VALUES($1,$2,$3,$4)',
              [org.id, property.id, resource.id, sport]);
          }
          await client.query(`INSERT INTO resource_schedules(organization_id,property_id,resource_id,configuration_version,slot_minutes,opening_time,closing_time,rate_minor)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
            [org.id, property.id, resource.id, property.config.version, resource.slotMinutes, resource.openingTime, resource.closingTime, resource.rateMinor]);
        }
        // Explicit synthetic KheloMore category tariffs for fresh test fixtures only.
        // Existing fixture receipts return above; no deployed/customer data is inferred or rewritten.
        for(const sport of new Set(property.resources.flatMap(r=>r.sports))){
          const matching=property.resources.filter(r=>r.sports.includes(sport));
          if(new Set(matching.map(r=>r.slotMinutes)).size!==1)continue;
          const sample=matching[0]!;
          await client.query(`INSERT INTO sport_rate_versions(organization_id,property_id,channel,sport,version,slot_minutes,weekday_minor,weekend_minor,weekend_days,provenance) VALUES($1,$2,'khelomore',$3,1,$4,$5,$5,ARRAY[0,6],'local_fixture')`,[org.id,property.id,sport,sample.slotMinutes,sample.rateMinor]);
        }
        for (const integration of property.integrations) {
          await client.query('INSERT INTO partner_integrations(id,organization_id,provider,environment,enabled,flow) VALUES($1,$2,$3,$4,$5,$6)',
            [integration.id, org.id, integration.provider, environment, integration.enabled, integration.flow]);
          await client.query('INSERT INTO integration_properties(organization_id,integration_id,property_id) VALUES($1,$2,$3)',
            [org.id, integration.id, property.id]);
          await client.query('INSERT INTO partner_venue_mappings(organization_id,integration_id,external_venue_id,property_id) VALUES($1,$2,$3::text,$3::uuid)',
            [org.id,integration.id,property.id]);
          if(integration.provider==='playo'&&environment==='local')await client.query('UPDATE partner_integrations SET settings=$2 WHERE id=$1',
            [integration.id,{holdSeconds:300,missingEndTime:'native_slot',timezone:'Asia/Kolkata',currency:'INR'}]);
          if(integration.provider==='playo')for(const sport of new Set(property.resources.flatMap(resource=>resource.sports)))await client.query(
            'INSERT INTO partner_sport_mappings(organization_id,integration_id,external_venue_id,external_sport_id,sport) VALUES($1,$2,$3,$4::text,$4::text)',[org.id,integration.id,property.id,sport]);
          for (const resource of property.resources) {
            await client.query(`INSERT INTO partner_resource_mappings(organization_id,integration_id,property_id,external_venue_id,external_resource_id,resource_id)
              VALUES($1,$2,$3,$4,$5,$6)`, [org.id, integration.id, property.id, property.id, resource.id, resource.id]);
          }
        }
      }
    }
    await client.query('INSERT INTO fixture_receipts(name,checksum) VALUES($1,$2)', [name, checksum]);
  });
}

