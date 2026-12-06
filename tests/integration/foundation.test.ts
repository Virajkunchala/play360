import 'reflect-metadata';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Pool } from 'pg';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { createPool, readConfig, transaction } from '../../packages/database/src/connection';
import { migrate } from '../../packages/database/src/migrate';
import { seed } from '../../packages/database/src/seed';
import { issueKey, authenticateKey, revokeKey } from '../../packages/database/src/keys';
import { createApplication } from '../../apps/api/src/bootstrap';

const firstProperty = '10000000-0000-4000-8000-000000000001';
const secondProperty = '20000000-0000-4000-8000-000000000001';
const kmIntegration = '10000000-0000-4000-8000-000000000010';
const playoIntegration = '10000000-0000-4000-8000-000000000011';
const secondIntegration = '20000000-0000-4000-8000-000000000011';
let pool: Pool;
let app: NestExpressApplication;
let base: string;
let key: { id: string; key: string };
let secondKey: { id: string; key: string };

before(async () => {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.startsWith('/play360_test')) {
    throw new Error('Use a dedicated TEST_DATABASE_URL database named play360_test*. Never use production.');
  }
  process.env.DATABASE_URL = url;
  process.env.APP_ENV = 'local';
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_SSL ??= 'false';
  pool = createPool(readConfig());
  await migrate(pool);
  await seed(pool, 'local');
  key = await issueKey(pool, { integrationId: kmIntegration, propertyIds: [firstProperty], environment: 'local', label: 'test-km' });
  secondKey = await issueKey(pool, { integrationId: secondIntegration, propertyIds: [secondProperty], environment: 'local', label: 'test-second' });
  app = await createApplication();
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
});
after(async () => {
  if (app) await app.close();
  if (pool) await pool.end();
});
async function get(path: string, apiKey?: string) {
  return fetch(base + path, { headers: apiKey ? { 'X-API-Key': apiKey } : {} });
}

test('live and migrated database readiness endpoints are reachable', async () => {
  assert.equal((await get('/health/live')).status, 200);
  const response = await get('/health/ready');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ready' });
});
test('migration/seed replay preserves configuration and does not duplicate resources', async () => {
  const migrations = await pool.query('SELECT name,checksum FROM schema_migrations ORDER BY name');
  await migrate(pool);
  await seed(pool, 'local');
  assert.equal((await pool.query('SELECT * FROM resources')).rowCount, 19);
  assert.deepEqual((await pool.query('SELECT name,checksum FROM schema_migrations ORDER BY name')).rows, migrations.rows);
});
test('missing, malformed and wrong-secret keys are rejected without credential leakage', async () => {
  for (const supplied of [undefined, 'bad-key', key.key.slice(0, -1) + (key.key.endsWith('A') ? 'B' : 'A')]) {
    const response = await get('/foundation/khelomore/properties', supplied);
    assert.equal(response.status, 401);
    const body = await response.text();
    assert.ok(!body.includes(key.key));
    assert.ok(!body.includes('verifier'));
  }
});
test('scoped key sees one property and its 17 resources without financial fields', async () => {
  const propertiesResponse = await get('/foundation/khelomore/properties', key.key);
  const properties = await propertiesResponse.json() as { properties: { id: string }[] };
  assert.deepEqual(properties.properties.map(p => p.id), [firstProperty]);
  const response = await get('/foundation/khelomore/properties/' + firstProperty + '/resources', key.key);
  assert.equal(response.status, 200);
  const body = await response.json() as { resources: Record<string, unknown>[] };
  assert.equal(body.resources.length, 17);
  assert.ok(body.resources.every(resource => !('rateMinor' in resource) && !('rate_minor' in resource) && !('price' in resource)));
});
test('foreign property, same-provider foreign key, and cross-provider key use fail', async () => {
  assert.equal((await get('/foundation/khelomore/properties/' + secondProperty + '/resources', key.key)).status, 403);
  assert.equal((await get('/foundation/playo/properties/' + firstProperty + '/resources', secondKey.key)).status, 403);
  assert.equal((await get('/foundation/playo/properties', key.key)).status, 403);
  assert.equal((await get('/foundation/khelomore/properties/not-a-uuid/resources', key.key)).status, 400);
});
test('different property settings and shared-sport resource remain distinct', async () => {
  const response = await get('/foundation/playo/properties/' + secondProperty + '/resources', secondKey.key);
  const body = await response.json() as { resources: { id: string; sports: string[]; slotMinutes: number }[] };
  const resource = body.resources.find(r => r.id === 'badminton-1')!;
  assert.equal(resource.slotMinutes, 30);
  assert.deepEqual(resource.sports, ['badminton', 'pickleball']);
});
test('credential scope cannot reference another tenant and failed issuance is atomic', async () => {
  const count = (await pool.query('SELECT count(*)::int AS count FROM partner_credentials')).rows[0].count;
  await assert.rejects(issueKey(pool, { integrationId: kmIntegration, propertyIds: [secondProperty], environment: 'local', label: 'invalid' }));
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM partner_credentials')).rows[0].count, count);
});
test('key permissions are enforced separately from property access', async () => {
  const inspect = await issueKey(pool, { integrationId: kmIntegration, propertyIds: [firstProperty], environment: 'local', label: 'inspect-only', permissions: ['integration:inspect'] });
  assert.equal((await get('/foundation/khelomore/properties', inspect.key)).status, 403);
  const response = await get('/foundation/khelomore/capabilities', inspect.key);
  assert.equal(response.status, 200);
  const body = await response.json() as { status: string; implementedCapabilities: unknown[] };
  assert.equal(body.status, 'implemented');
  assert.equal(body.implementedCapabilities.length,6);
  await assert.rejects(issueKey(pool, { integrationId: kmIntegration, propertyIds: [firstProperty], environment: 'local', label: 'invalid-permission', permissions: ['finance:read'] }));
});
test('rotation allows overlap; revoke takes effect immediately and repeated revoke is safe', async () => {
  const replacement = await issueKey(pool, { integrationId: kmIntegration, propertyIds: [firstProperty], environment: 'local', label: 'replacement' });
  assert.equal((await get('/foundation/khelomore/properties', replacement.key)).status, 200);
  assert.equal((await get('/foundation/khelomore/properties', key.key)).status, 200);
  assert.equal(await revokeKey(pool, replacement.id, 'sandbox'), false);
  assert.equal(await revokeKey(pool, replacement.id, 'local'), true);
  assert.equal(await revokeKey(pool, replacement.id, 'local'), true);
  assert.equal((await get('/foundation/khelomore/properties', replacement.key)).status, 401);
  assert.equal((await get('/foundation/khelomore/properties', key.key)).status, 200);
});

test('legacy scrypt credential upgrades only after a valid secret and still honors revocation',async()=>{
  const legacy=await issueKey(pool,{integrationId:kmIntegration,propertyIds:[firstProperty],environment:'local',label:'legacy-upgrade'});
  await pool.query('UPDATE partner_credentials SET fast_verifier=NULL WHERE id=$1',[legacy.id]);
  const wrong=legacy.key.slice(0,-1)+(legacy.key.endsWith('A')?'B':'A');
  assert.equal(await authenticateKey(pool,wrong,'local'),null);
  assert.equal((await pool.query('SELECT fast_verifier FROM partner_credentials WHERE id=$1',[legacy.id])).rows[0].fast_verifier,null);
  assert.ok(await authenticateKey(pool,legacy.key,'local'));
  const row=(await pool.query('SELECT fast_verifier FROM partner_credentials WHERE id=$1',[legacy.id])).rows[0];
  assert.match(row.fast_verifier,/^[a-f0-9]{64}$/);assert.ok(!row.fast_verifier.includes(legacy.key));
  await revokeKey(pool,legacy.id,'local');assert.equal(await authenticateKey(pool,legacy.key,'local'),null);
});
test('environment mismatch, expired credential and disabled integration fail authentication', async () => {
  assert.equal(await authenticateKey(pool, key.key, 'sandbox'), null);
  const expiring = await issueKey(pool, { integrationId: playoIntegration, propertyIds: [firstProperty], environment: 'local', label: 'expire-me' });
  const active = await issueKey(pool, { integrationId: playoIntegration, propertyIds: [firstProperty], environment: 'local', label: 'disable-me' });
  await pool.query("UPDATE partner_credentials SET expires_at=now()-interval '1 second' WHERE id=$1", [expiring.id]);
  assert.equal((await get('/foundation/playo/properties', expiring.key)).status, 401);
  await pool.query('UPDATE partner_integrations SET enabled=false WHERE id=$1', [playoIntegration]);
  try {
    assert.equal((await get('/foundation/playo/properties', active.key)).status, 401);
    await assert.rejects(issueKey(pool, { integrationId: playoIntegration, propertyIds: [firstProperty], environment: 'local', label: 'disabled' }));
  } finally { await pool.query('UPDATE partner_integrations SET enabled=true WHERE id=$1', [playoIntegration]); }
});
test('credential property subset remains narrower than a multi-property integration', async () => {
  const extraProperty = randomUUID();
  const org = '10000000-0000-4000-8000-000000000000';
  await pool.query('INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,$3,$4,$5)',
    [extraProperty, org, 'Additional scope test property', 'Asia/Kolkata', 'INR']);
  await pool.query('INSERT INTO integration_properties(organization_id,integration_id,property_id) VALUES($1,$2,$3)',
    [org, kmIntegration, extraProperty]);
  const narrowResponse = await get('/foundation/khelomore/properties', key.key);
  const narrowBody = await narrowResponse.json() as { properties: { id: string }[] };
  assert.deepEqual(narrowBody.properties.map(property => property.id), [firstProperty]);
  assert.equal((await get('/foundation/khelomore/properties/' + extraProperty + '/resources', key.key)).status, 403);
  const broadKey = await issueKey(pool, { integrationId: kmIntegration, propertyIds: [firstProperty, extraProperty], environment: 'local', label: 'multi-property' });
  const broadResponse = await get('/foundation/khelomore/properties', broadKey.key);
  const broadBody = await broadResponse.json() as { properties: { id: string }[] };
  assert.equal(broadBody.properties.length, 2);
  const stored = (await pool.query('SELECT verifier,salt FROM partner_credentials WHERE id=$1', [broadKey.id])).rows[0];
  assert.ok(!stored.verifier.includes(broadKey.key));
  assert.match(stored.verifier, /^[a-f0-9]{64}$/);
});
test('composite ownership constraint rejects a resource under the wrong tenant', async () => {
  await assert.rejects(pool.query('INSERT INTO resources(organization_id,property_id,id,name) VALUES($1,$2,$3,$4)',
    ['10000000-0000-4000-8000-000000000000', secondProperty, 'foreign', 'invalid']));
});
test('transaction failure rolls back prior writes', async () => {
  const id = randomUUID();
  await assert.rejects(transaction(pool, async client => {
    await client.query('INSERT INTO organizations(id,name) VALUES($1,$2)', [id, 'Rollback organization']);
    throw new Error('simulated failure');
  }));
  assert.equal((await pool.query('SELECT id FROM organizations WHERE id=$1', [id])).rowCount, 0);
});
test('production fixtures are refused and routes match implemented providers', async () => {
  await assert.rejects(seed(pool, 'production'));
  assert.equal((await get('/integrations/khelomore/v1/venues', key.key)).status, 200);
  assert.equal((await get('/integrations/playo/v1/availability', key.key)).status, 403);
});


