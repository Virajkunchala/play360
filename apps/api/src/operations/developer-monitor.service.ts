import {Inject,Injectable,type OnModuleInit,type OnModuleDestroy} from '@nestjs/common';
import {cpus,totalmem,freemem,platform,uptime,availableParallelism} from 'node:os';
import {readFile,statfs} from 'node:fs/promises';
import {monitorEventLoopDelay,performance} from 'node:perf_hooks';
import {z} from 'zod';
import type {Pool} from 'pg';
import {DATABASE} from '../database.module';
import {RUNTIME_CONFIG} from '../configuration/runtime.module';
import type {RuntimeConfig} from '../../../../packages/database/src/connection';
import {RequestMetrics} from './request-metrics';
export function isDeveloper(userId:string){const values=(process.env.DEVELOPER_USER_IDS??'').split(',').map(v=>v.trim()).filter(Boolean);return values.length>0&&values.every(v=>z.uuid().safeParse(v).success)&&values.some(v=>v.toLowerCase()===userId.toLowerCase());}
function cpuTotals(){const all=cpus();return{idle:all.reduce((n,c)=>n+c.times.idle,0),total:all.reduce((n,c)=>n+Object.values(c.times).reduce((a,b)=>a+b,0),0)};}
@Injectable()
export class DeveloperMonitorService implements OnModuleInit,OnModuleDestroy{
 readonly traffic=new RequestMetrics();private timer?:NodeJS.Timeout;private previous=cpuTotals();private sampledAt=performance.now();private cpuPercent:number|null=null;private loop=monitorEventLoopDelay({resolution:20});private loopP95:number|null=null;private intervalMs:number|null=null;private pending?:Promise<any>;private cached?:any;private cachedAt=0;
 constructor(@Inject(DATABASE)private pool:Pool,@Inject(RUNTIME_CONFIG)private config:RuntimeConfig){}
 onModuleInit(){this.loop.enable();this.timer=setInterval(()=>{const next=cpuTotals(),delta=next.total-this.previous.total;this.cpuPercent=delta>0?Math.round(Math.max(0,Math.min(100,(1-(next.idle-this.previous.idle)/delta)*100))*10)/10:null;const now=performance.now();this.intervalMs=Math.round(now-this.sampledAt);this.sampledAt=now;this.previous=next;this.loopP95=this.loop.count?Math.round(this.loop.percentile(95)/1e5)/10:null;this.loop.reset();},5000);this.timer.unref();}
 onModuleDestroy(){if(this.timer)clearInterval(this.timer);this.loop.disable();}
 async snapshot(){if(this.cached&&Date.now()-this.cachedAt<5000)return{...this.cached,traffic:this.traffic.view()};if(this.pending)return this.pending;this.pending=this.collect().then(r=>{this.cached=r;this.cachedAt=Date.now();return r;}).finally(()=>{this.pending=undefined;});return this.pending;}
 private async collect(){
  const total=totalmem();let available=freemem(),memoryBasis='OS free memory';if(platform()==='linux'){try{const text=await readFile('/proc/meminfo','utf8'),match=text.match(/^MemAvailable:\s+(\d+) kB/m);if(match){available=Number(match[1])*1024;memoryBasis='Linux available memory (includes reclaimable cache)';}}catch{}}
  let disk:{totalBytes:number;availableBytes:number;usedPercent:number}|null=null;try{const fs=await statfs(process.cwd());const bytes=fs.blocks*fs.bsize,free=fs.bavail*fs.bsize;disk={totalBytes:bytes,availableBytes:free,usedPercent:Math.round((1-free/bytes)*1000)/10};}catch{}
  const start=performance.now();let database:any={healthy:false,latencyMs:null,sizeBytes:null,activeConnections:null,pool:{total:this.pool.totalCount,idle:this.pool.idleCount,waiting:this.pool.waitingCount,max:this.pool.options.max}};
  let worker:any={healthy:false,lastHeartbeat:null,pending:null,failed:null,oldestPendingSeconds:null};
  try{const db=(await this.pool.query(`SELECT pg_database_size(current_database())::text AS bytes,(SELECT count(*)::int FROM pg_stat_activity WHERE datname=current_database() AND state='active') AS active`)).rows[0];database={...database,healthy:true,latencyMs:Math.round((performance.now()-start)*10)/10,sizeBytes:Number(db.bytes),activeConnections:db.active};}catch{}
  try{const row=(await this.pool.query(`SELECT COALESCE(bool_or(status='running' AND heartbeat_at>now()-interval '30 seconds'),false) AS healthy,max(heartbeat_at) AS heartbeat FROM worker_instances WHERE environment=$1`,[this.config.environment])).rows[0];const queue=(await this.pool.query(`SELECT count(*) FILTER(WHERE e.delivered_at IS NULL AND e.failed_at IS NULL)::int AS pending,count(*) FILTER(WHERE e.failed_at IS NOT NULL)::int AS failed,COALESCE(max(extract(epoch FROM now()-e.created_at)) FILTER(WHERE e.delivered_at IS NULL AND e.failed_at IS NULL),0)::float AS age FROM inventory_events e JOIN inventory_operations o ON o.id=e.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id WHERE COALESCE(i.environment,o.staff_environment)=$1`,[this.config.environment])).rows[0];worker={healthy:row.healthy,lastHeartbeat:row.heartbeat,pending:queue.pending,failed:queue.failed,oldestPendingSeconds:Math.round(queue.age)};}catch{}
  const usedPercent=Math.round((1-available/total)*1000)/10;const warnings:string[]=[];
  if(this.cpuPercent!==null&&this.cpuPercent>=85)warnings.push('CPU usage is high in the latest sample. Check whether it stays high during normal traffic.');if(usedPercent>=85)warnings.push('Less than 15% of OS-reported memory is available.');if(disk&&disk.usedPercent>=85)warnings.push('Disk usage is above 85%. Review logs and backup storage.');if(!database.healthy)warnings.push('Database check failed.');if(!worker.healthy)warnings.push('No recent running worker heartbeat was found.');if(worker.failed>0)warnings.push('Some events need review after repeated processing failures.');
  const traffic=this.traffic.view();if(traffic.serverErrors)warnings.push('The API recorded server errors in the last five minutes.');
  const memory=process.memoryUsage();return{capturedAt:new Date().toISOString(),environment:this.config.environment,host:{platform:platform(),cpuCores:availableParallelism(),cpuPercent:this.cpuPercent,cpuSampleMs:this.intervalMs,memory:{totalBytes:total,availableBytes:available,usedPercent,basis:memoryBasis},disk,uptimeSeconds:Math.floor(uptime())},api:{uptimeSeconds:Math.floor(process.uptime()),rssBytes:memory.rss,heapUsedBytes:memory.heapUsed,eventLoopP95Ms:this.loopP95},database,worker,traffic,warnings,limits:['Resources describe the OS visible to this process; container quotas are not interpreted.','Traffic metrics cover this API process only and reset on restart. Latency keeps at most 5000 recent samples.','Backup completion, certificate expiry and external uptime are not checked here.']};
 }
}
