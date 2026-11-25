import { access, mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { createPool, readConfig } from '../packages/database/src/connection';
import { migrate } from '../packages/database/src/migrate';
import { seed } from '../packages/database/src/seed';

class LocalSetupError extends Error {}

async function main(): Promise<void> {
  const config = readConfig();
  if (config.environment !== 'local' || process.env.NODE_ENV === 'production') {
    throw new LocalSetupError('This helper is only for local development.');
  }
  const url = new URL(config.databaseUrl);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || config.databaseSsl) {
    throw new LocalSetupError('Use a localhost PostgreSQL URL and DATABASE_SSL=false for this helper.');
  }
  const user = decodeURIComponent(url.username);
  const password = decodeURIComponent(url.password);
  const database = decodeURIComponent(url.pathname.slice(1));
  const port = Number(url.port || 5432);
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(user) || !/^[a-z_][a-z0-9_]{0,62}$/.test(database)) {
    throw new LocalSetupError('Local database and username must use lowercase letters, digits and underscores.');
  }
  if (!password || password === 'REPLACE_LOCAL_PASSWORD') throw new LocalSetupError('Set a real local password in DATABASE_URL first.');
  // Refuse to take over an occupied port, including another PostgreSQL instance.
  const probe = createServer();
  await new Promise<void>((resolve, reject) => {
    probe.once('error', (error: NodeJS.ErrnoException) => reject(new LocalSetupError(error.code === 'EACCES'
      ? 'The database port is blocked/reserved by the OS. Try port 5433 in DATABASE_URL.'
      : 'Database port is already in use. Use the existing server or stop it first.')));
    probe.listen(port, '127.0.0.1', resolve);
  });
  await new Promise<void>((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const directory = resolve('.local', 'postgres-dev', String(port));
  await mkdir(directory, { recursive: true });
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const postgres = new EmbeddedPostgres({
    databaseDir: directory, user, password, port, persistent: true,
    authMethod: 'scram-sha-256', createPostgresUser: false,
    postgresFlags: ['-h', '127.0.0.1'], onLog: () => {}, onError: () => {},
  });
  try {
    const initialized = await access(resolve(directory, 'PG_VERSION')).then(() => true, () => false);
    if (!initialized) await postgres.initialise();
    await postgres.start();
    const admin = new Client({ host: '127.0.0.1', port, user, password, database: 'postgres', connectionTimeoutMillis: 3000 });
    try {
      await admin.connect();
      const found = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [database]);
      if (!found.rowCount) await admin.query('CREATE DATABASE "' + database + '"');
    } finally { await admin.end(); }
    console.log('Local PostgreSQL is ready on port ' + port + '. Keep this terminal open.');
    console.log('In another terminal: npm run db:migrate, npm run db:seed, then npm run dev.');
    if (process.argv.includes('--verify')) {
      const pool = createPool(config);
      try {
        await migrate(pool);
        await seed(pool, config.environment);
        console.log('Local migrations and fixture replay verified.');
      } finally { await pool.end(); }
    } else {
      await new Promise<void>(resolve => {
        process.once('SIGINT', resolve);
        process.once('SIGTERM', resolve);
      });
    }
  } finally {
    await postgres.stop();
    console.log('Local PostgreSQL stopped; data retained in .local/postgres-dev/.');
  }
}
main().catch(error => {
  console.error(error instanceof LocalSetupError ? error.message : 'Local database could not start. Check local-only configuration, password, free port and PostgreSQL binary prerequisites. Existing clusters keep their original username/password; this helper never resets them.');
  process.exitCode = 1;
});
