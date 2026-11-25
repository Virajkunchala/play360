import { resolve, relative, isAbsolute } from 'node:path';
import { z } from 'zod';
import { createPool, readConfig } from './connection';
import { migrate } from './migrate';
import { seed } from './seed';
import { issueKey, revokeKey } from './keys';
import { databaseFailureHint } from './diagnostics';

async function main(): Promise<void> {
  const config = readConfig();
  const pool = createPool(config);
  try {
    const [command, ...args] = process.argv.slice(2);
    if (command === 'migrate') { await migrate(pool); console.log('Migrations applied.'); }
    else if (command === 'seed') { await seed(pool, config.environment, args[0]); console.log('Sample property fixtures applied (no keys issued).'); }
    else if (command === 'key:issue') {
      const [integrationId, propertyCsv, label, outputFile, permissionsCsv] = args;
      const integration = z.string().uuid().parse(integrationId);
      const properties = z.array(z.string().uuid()).min(1).parse(propertyCsv?.split(','));
      if (!label || !outputFile) throw new Error('Usage: key:issue integration-id property-id[,property-id] label .local/output.json');
      // Local secret artifact must stay under .local, which is excluded from git.
      const base = resolve('.local');
      const destination = resolve(outputFile);
      const child = relative(base, destination);
      if (!child || child.startsWith('..') || isAbsolute(child)) throw new Error('Key output must be under .local/');
      // Exclusive creation prevents overwriting an existing key artifact.
      const handle = await import('node:fs/promises').then(fs => fs.open(destination, 'wx', 0o600));
      try {
        const result = await issueKey(pool, { integrationId: integration, propertyIds: properties, label, environment: config.environment, permissions: permissionsCsv?.split(',') });
        await handle.writeFile(JSON.stringify(result, null, 2));
        console.log('Credential created; raw key saved only to the requested private file.');
      } finally { await handle.close(); }
    } else if (command === 'key:revoke') {
      const id = z.string().uuid().parse(args[0]);
      if (!(await revokeKey(pool, id, config.environment))) throw new Error('Credential not found in this environment');
      console.log('Credential revoked.');
    } else throw new Error('Command must be migrate, seed, key:issue or key:revoke');
  } finally { await pool.end(); }
}
main().catch(error => { console.error('Database command failed. ' + databaseFailureHint(error)); process.exitCode = 1; });

