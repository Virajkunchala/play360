import { createApplication } from './bootstrap';
import { readConfig } from '../../../packages/database/src/connection';

async function main(): Promise<void> {
  const config = readConfig();
  const app = await createApplication();
  await app.listen(config.port, config.host);
  console.log('Play360 foundation API started.');
}
main().catch(() => { console.error('API startup failed. Validate environment and database configuration.'); process.exitCode = 1; });

