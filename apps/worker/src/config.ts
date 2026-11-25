import {z} from 'zod';
export function workerConfig(env:NodeJS.ProcessEnv=process.env){
  return z.object({
    WORKER_POLL_MS:z.coerce.number().int().min(100).max(10000).default(2000),
    WORKER_BATCH_SIZE:z.coerce.number().int().min(1).max(100).default(50),
    WORKER_SCAN_MS:z.coerce.number().int().min(1000).max(60000).default(30000),
    WORKER_HEALTH_PORT:z.coerce.number().int().min(0).max(65535).default(3001),
  }).parse(env);
}
