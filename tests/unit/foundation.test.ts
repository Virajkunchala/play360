import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixtureSchema } from '../../packages/contracts/src';
import { readConfig } from '../../packages/database/src/connection';
import { ProviderRegistry } from '../../apps/api/src/integrations/registry/provider-registry';

test('config rejects non-PostgreSQL URL, invalid environment and oversized pools', () => {
  const valid = { DATABASE_URL: 'postgresql://user:pass@localhost/play360' };
  assert.equal(readConfig(valid).poolMax, 5);
  assert.throws(() => readConfig({ ...valid, DATABASE_URL: 'mysql://localhost/db' }));
  assert.throws(() => readConfig({ ...valid, APP_ENV: 'other' }));
  assert.throws(() => readConfig({ ...valid, DATABASE_POOL_MAX: '500' }));
  assert.throws(() => readConfig({ ...valid, NODE_ENV: 'production' }));
  assert.throws(() => readConfig({ ...valid, DATABASE_URL: valid.DATABASE_URL + '?sslmode=no-verify' }));
});

test('fixtures isolate resource settings and allow one physical court to serve multiple sports', async () => {
  const fixture = fixtureSchema.parse(JSON.parse(await readFile('packages/database/fixtures/local.json', 'utf8')));
  const first = fixture.organizations[0]!.properties[0]!;
  const second = fixture.organizations[1]!.properties[0]!;
  assert.equal(first.resources.length, 17);
  assert.equal(second.resources.length, 2);
  assert.notEqual(first.config.modules.offlineBookings, second.config.modules.offlineBookings);
  assert.notEqual(first.resources[0]!.slotMinutes, second.resources[0]!.slotMinutes);
  assert.deepEqual(second.resources[0]!.sports, ['badminton', 'pickleball']);
  assert.equal(first.config.modules.memberships, false);
  assert.throws(() => fixtureSchema.parse({ ...fixture, fixtureVersion: 2 }));
});

test('contract metadata cannot activate unimplemented or uncertified operations', () => {
  const registry = new ProviderRegistry();
  assert.equal(registry.describe('khelomore').status, 'implemented');
  assert.equal(registry.describe('playo').implementedCapabilities.length,7);
  assert.throws(() => registry.assertReady('playo', { implementedCapabilities: new Set(['reserve']) }, ['createBooking'], false));
  assert.throws(() => registry.assertReady('khelomore', { implementedCapabilities: new Set() }, [], true));
});

