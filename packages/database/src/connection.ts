import { Pool, type PoolClient } from 'pg';
import { environmentSchema, type AppEnvironment } from '../../contracts/src';
import { z } from 'zod';

export interface RuntimeConfig {
  databaseUrl: string;
  poolMax: number;
  databaseSsl: boolean;
  environment: AppEnvironment;
  host: string;
  port: number;
}
export function readConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const data = z.object({
    DATABASE_URL: z.string().url(),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
    DATABASE_SSL: z.enum(['true', 'false']).default('false'),
    APP_ENV: environmentSchema.default('local'),
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  }).parse(env);
  const databaseUrl = new URL(data.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) throw new Error('DATABASE_URL must use PostgreSQL');
  if (env.NODE_ENV === 'production' && data.APP_ENV === 'local') throw new Error('Production cannot use local APP_ENV');
  // TLS policy comes from DATABASE_SSL, not conflicting URL driver parameters.
  if (['sslmode', 'sslcert', 'sslkey', 'sslrootcert'].some(key => databaseUrl.searchParams.has(key))) {
    throw new Error('Configure TLS through DATABASE_SSL, not DATABASE_URL parameters');
  }
  return {
    databaseUrl: data.DATABASE_URL, poolMax: data.DATABASE_POOL_MAX,
    databaseSsl: data.DATABASE_SSL === 'true', environment: data.APP_ENV,
    host: data.HOST, port: data.PORT,
  };
}
export function createPool(config: RuntimeConfig): Pool {
  return new Pool({
    connectionString: config.databaseUrl, max: config.poolMax,
    connectionTimeoutMillis: 3000, idleTimeoutMillis: 10000,
    statement_timeout: 5000,
    query_timeout: 6000,
    ssl: config.databaseSsl ? { rejectUnauthorized: true } : false,
  });
}
export async function transaction<T>(pool: Pool, work: (client: PoolClient) => Promise<T>, budgetMs?: number): Promise<T> {
  const client = await pool.connect();
  const deadline=budgetMs===undefined?undefined:Date.now()+budgetMs;
  const remaining=()=>{
    const left=deadline===undefined?5000:deadline-Date.now();
    if(left<=0){const error=new Error('Transaction deadline exceeded') as Error & {code:string};error.code='57014';throw error;}
    return Math.min(5000,left);
  };
  const bounded=budgetMs===undefined?client:new Proxy(client,{get(target,property){
    if(property==='query')return async (...args:unknown[])=>{
      // An aborted statement must recover its savepoint before SET LOCAL can run.
      if(typeof args[0]==='string' && /^ROLLBACK TO SAVEPOINT [a-z_]+$/i.test(args[0])){
        return (target.query.bind(target) as (...args:unknown[])=>Promise<unknown>)(...args);
      }
      const left=remaining();
      await target.query('SET LOCAL statement_timeout='+left+'; SET LOCAL lock_timeout='+Math.min(2500,left));
      return (target.query.bind(target) as (...args:unknown[])=>Promise<unknown>)(...args);
    };
    const value=Reflect.get(target,property);return typeof value==='function'?value.bind(target):value;
  }});
  try {
    await client.query('BEGIN');
    const result = await work(bounded);
    if(budgetMs!==undefined)await client.query('SET LOCAL statement_timeout='+remaining());
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

