import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { mkdir, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';

async function unusedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not reserve test port');
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return address.port;
}
async function main(): Promise<void> {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const port = await unusedPort();
  const password = randomBytes(24).toString('hex');
  const directory = resolve('.local', 'postgres-tests', randomUUID());
  await mkdir(directory, { recursive: true });
  const postgres = new EmbeddedPostgres({
    databaseDir: directory, user: 'play360_test', password, port, persistent: true,
    authMethod: 'scram-sha-256', createPostgresUser: false,
    postgresFlags: ['-h', '127.0.0.1'], onLog: () => {}, onError: () => {},
  });
  try {
    await postgres.initialise();
    await postgres.start();
    await postgres.createDatabase('play360_test');
    console.log('Temporary real PostgreSQL started; running API/database integration checks.');
    const suite=process.argv.find(arg=>arg.startsWith('--suite='))?.slice('--suite='.length);
    if(suite && !/^[a-z][a-z-]*$/.test(suite))throw new Error('Invalid test suite name');
    const testFiles = (await readdir('dist/tests/integration')).filter(name => name.endsWith('.test.js') && (suite?name===suite+'.test.js':!['security-load.test.js','admin-ui.test.js'].includes(name))).sort().map(name => 'dist/tests/integration/' + name);
    if(!testFiles.length)throw new Error('No matching test suite');
    const child = spawn(process.execPath, ['--test', '--test-concurrency=1', ...testFiles], {
      stdio: 'inherit',
      env: { ...process.env, APP_ENV: 'local', NODE_ENV: 'test', DATABASE_SSL: 'false',RUN_UI_TESTS:suite==='admin-ui'?'true':'false',
        TEST_DATABASE_URL: 'postgresql://play360_test:' + password + '@127.0.0.1:' + port + '/play360_test' },
    });
    process.exitCode = await new Promise<number>((resolve, reject) => {
      child.once('error', reject); child.once('exit', code => resolve(code ?? 1));
    });
  } finally {
    await postgres.stop();
    console.log('Temporary PostgreSQL stopped. Test data remains under ignored .local/postgres-tests/.');
  }
}
// The Windows embedded-binary package can retain handles after stop. All child tests
// and PostgreSQL shutdown have been awaited before explicitly finishing this runner.
main().then(() => process.exit(process.exitCode ?? 0)).catch(() => {
  console.error('Local PostgreSQL verification failed. Check binary prerequisites, or use TEST_DATABASE_URL with Docker PostgreSQL.');
  process.exit(1);
});

