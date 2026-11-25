import 'reflect-metadata';
import {createServer} from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {createPool,readConfig} from '../../../packages/database/src/connection';
import {workerConfig} from './config';
import {WorkerService} from './worker.service';

async function main(){
  const runtime=readConfig(),settings=workerConfig();
  const pool=createPool({...runtime,poolMax:Math.min(runtime.poolMax,2)});
  pool.on('error',()=>console.error('Worker database connection error; details suppressed.'));
  const worker=new WorkerService(pool,runtime,settings),stop=new AbortController();
  const signal=()=>stop.abort();process.once('SIGINT',signal);process.once('SIGTERM',signal);
  const ipc=(message:unknown)=>{if(message==='shutdown')signal();};process.on('message',ipc);
  const server=createServer((request,response)=>{
    response.setHeader('Content-Type','application/json');response.setHeader('Cache-Control','no-store');
    if(request.method!=='GET'||!['/health/live','/health/ready'].includes(request.url??'')){response.writeHead(404);response.end('{"status":"not_found"}');return;}
    const ready=request.url==='/health/live'||worker.ready();response.writeHead(ready?200:503);response.end(JSON.stringify({status:ready?'ok':'not_ready'}));
  });
  try{
    const migrated=await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1',['009_operations_actions.sql']);if(migrated.rowCount!==1)throw new Error('Migrations required');
    await worker.register();
    await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(settings.WORKER_HEALTH_PORT,'127.0.0.1',resolve);});
    console.log('Play360 worker started (health on localhost).');
    do{
      try{const result=await worker.tick();if(result.expired||result.processed||result.failed)console.log(JSON.stringify({component:'worker',...result}));}
      catch{console.error('Worker cycle failed; retrying without exposing database details.');if(process.argv.includes('--once'))throw new Error('WORKER_CYCLE_FAILED');}
      if(process.argv.includes('--once'))break;
      await delay(settings.WORKER_POLL_MS,undefined,{signal:stop.signal}).catch(error=>{if(error.name!=='AbortError')throw error;});
    }while(!stop.signal.aborted);
  }finally{
    await worker.stop().catch(()=>{});
    if(server.listening)await new Promise<void>(resolve=>server.close(()=>resolve()));
    await pool.end();process.removeListener('SIGINT',signal);process.removeListener('SIGTERM',signal);process.removeListener('message',ipc);
    if(process.connected)process.disconnect();
  }
}
main().catch(()=>{console.error('Worker startup failed. Check migrations, database and health port.');process.exitCode=1;});
