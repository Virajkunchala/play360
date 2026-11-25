import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {transaction,type RuntimeConfig} from '../../../packages/database/src/connection';
import {ManagedInventoryBackend} from '../../api/src/inventory/managed-inventory';
import {reconciliationRows} from '../../api/src/operations/reconciliation';
import {workerConfig} from './config';

const events=new Set(['hold.created','hold.expired','booking.confirmed','booking.cancelled','block.created','block.released','refund.reported']);
const propertySlots=z.array(z.object({propertyId:z.string().uuid()})).min(1);
export class WorkerService{
  readonly id=randomUUID();
  private lastSuccess=0;
  private lastScan=0;
  private healthy=false;
  private readonly inventory:ManagedInventoryBackend;
  constructor(private readonly pool:Pool,private readonly runtime:RuntimeConfig,private readonly settings=workerConfig(),private readonly clock=Date.now){
    this.inventory=new ManagedInventoryBackend(pool,runtime);
  }
  ready():boolean{return this.healthy&&this.clock()-this.lastSuccess<Math.max(30000,this.settings.WORKER_POLL_MS*3);}
  async register(){await this.pool.query("INSERT INTO worker_instances(id,environment,status,last_error_code) VALUES($1,$2,'error','WORKER_STARTING')",[this.id,this.runtime.environment]);}
  async stop(){this.healthy=false;await this.pool.query("UPDATE worker_instances SET status='stopped',heartbeat_at=now() WHERE id=$1",[this.id]);}
  private async project(client:PoolClient,event:{id:string;organization_id:string;operation_id:string;event_type:string;created_at:Date}){
    if(!events.has(event.event_type))throw new Error('UNSUPPORTED_EVENT');
    const row=(await client.query<{organization_id:string;state:string;provider:string;environment:string;slots:unknown}>(
      "SELECT o.organization_id,o.state,o.slots,COALESCE(i.provider,CASE WHEN o.staff_source='district' THEN 'district' ELSE 'staff' END) AS provider,COALESCE(i.environment,o.staff_environment) AS environment FROM inventory_operations o LEFT JOIN partner_integrations i ON i.id=o.integration_id WHERE o.id=$1",[event.operation_id])).rows[0];
    if(!row||row.organization_id!==event.organization_id||row.environment!==this.runtime.environment)throw new Error('EVENT_SCOPE_INVALID');
    const properties=[...new Set(propertySlots.parse(row.slots).map(slot=>slot.propertyId))];
    for(const property of properties)await client.query(`INSERT INTO operational_activity(event_id,organization_id,property_id,operation_id,event_type,current_state,source_provider,occurred_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(event_id,property_id) DO NOTHING`,
      [event.id,event.organization_id,property,event.operation_id,event.event_type,row.state,row.provider,event.created_at]);
  }
  async processEvents():Promise<{processed:number;failed:number}>{
    return transaction(this.pool,async client=>{
      const rows=(await client.query<{id:string;organization_id:string;operation_id:string;event_type:string;created_at:Date;attempts:number}>(
        `SELECT e.id::text,e.organization_id,e.operation_id,e.event_type,e.created_at,e.attempts FROM inventory_events e
         JOIN inventory_operations o ON o.id=e.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id
         WHERE COALESCE(i.environment,o.staff_environment)=$1 AND e.delivered_at IS NULL AND e.failed_at IS NULL AND e.next_attempt_at<=now()
         ORDER BY e.id LIMIT $2 FOR UPDATE OF e SKIP LOCKED`,[this.runtime.environment,this.settings.WORKER_BATCH_SIZE])).rows;
      let processed=0,failed=0;
      for(const event of rows){
        await client.query('SAVEPOINT event_projection');
        try{
          await this.project(client,event);
          await client.query('UPDATE inventory_events SET delivered_at=now(),last_error_code=NULL WHERE id=$1',[event.id]);
          await client.query('RELEASE SAVEPOINT event_projection');processed++;
        }catch(error){
          await client.query('ROLLBACK TO SAVEPOINT event_projection');await client.query('RELEASE SAVEPOINT event_projection');
          const code=error instanceof Error&&['UNSUPPORTED_EVENT','EVENT_SCOPE_INVALID'].includes(error.message)?error.message:'EVENT_PROJECTION_FAILED';
          const attempt=event.attempts+1;
          await client.query(`UPDATE inventory_events SET attempts=$2,last_error_code=$3,
            next_attempt_at=now()+($4::int*interval '1 second'),failed_at=CASE WHEN $2>=5 THEN now() ELSE NULL END WHERE id=$1`,
            [event.id,attempt,code,Math.min(60,2**attempt)]);failed++;
        }
      }
      return{processed,failed};
    },8000);
  }
  private async issue(client:PoolClient,organization:string,property:string,fingerprint:string,kind:string,severity:string,operation:string|null){
    await client.query(`INSERT INTO operational_issues(id,organization_id,property_id,environment,fingerprint,kind,severity,operation_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(organization_id,property_id,environment,fingerprint) DO UPDATE
      SET last_seen_at=now(),state=CASE WHEN operational_issues.state='resolved' THEN 'open' ELSE operational_issues.state END,
        resolved_at=NULL,acknowledged_by=CASE WHEN operational_issues.state='resolved' THEN NULL ELSE operational_issues.acknowledged_by END`,
      [randomUUID(),organization,property,this.runtime.environment,fingerprint,kind,severity,operation]);
  }
  async scan():Promise<number>{
    return transaction(this.pool,async client=>{
      const lock=(await client.query<{locked:boolean}>('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',['operations-scan:'+this.runtime.environment])).rows[0]!.locked;
      if(!lock)return 0;
      const seen=new Set<string>();let count=0;
      const record=async(org:string,property:string,fingerprint:string,kind:string,severity:string,operation:string|null)=>{
        seen.add([org,property,fingerprint].join('|'));await this.issue(client,org,property,fingerprint,kind,severity,operation);count++;
      };
      const mismatches=await reconciliationRows(client,this.runtime.environment,undefined,undefined,1000);
      for(const row of mismatches){
        const kind=row.overdue?'EXPIRED_HOLD':'ALLOCATION_STATE_MISMATCH';
        for(const property of new Set(row.slots.map(slot=>slot.propertyId)))await record(row.organization_id,property,kind+':'+row.id,kind,row.overdue?'warning':'critical',row.id);
      }
      const queue=(await client.query<{organization_id:string;property_id:string;oldest:number;pending:number;failed:number;lag_limit:number;count_limit:number}>(
        `SELECT o.organization_id,s->>'propertyId' AS property_id,
           COALESCE(max(extract(epoch from now()-e.created_at)) FILTER(WHERE e.delivered_at IS NULL AND e.failed_at IS NULL),0)::float AS oldest,
           count(DISTINCT e.id) FILTER(WHERE e.delivered_at IS NULL AND e.failed_at IS NULL)::int AS pending,
           count(DISTINCT e.id) FILTER(WHERE e.failed_at IS NOT NULL)::int AS failed,
           COALESCE(max(ps.outbox_lag_seconds),60)::int AS lag_limit,COALESCE(max(ps.pending_event_limit),100)::int AS count_limit
         FROM inventory_events e JOIN inventory_operations o ON o.id=e.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id
         CROSS JOIN LATERAL jsonb_array_elements(o.slots) s LEFT JOIN property_operations_settings ps ON ps.organization_id=o.organization_id AND ps.property_id::text=s->>'propertyId'
         WHERE COALESCE(i.environment,o.staff_environment)=$1 GROUP BY o.organization_id,s->>'propertyId'`,[this.runtime.environment])).rows;
      for(const row of queue){
        if(row.failed)await record(row.organization_id,row.property_id,'OUTBOX_FAILED','OUTBOX_FAILED','critical',null);
        if(row.pending&&(row.oldest>row.lag_limit||row.pending>row.count_limit))await record(row.organization_id,row.property_id,'OUTBOX_LAG','OUTBOX_LAG','warning',null);
      }
      // Resolve only worker-managed kinds; preserve manually opened/future external-reconciliation cases.
      const existing=(await client.query<{id:string;organization_id:string;property_id:string;fingerprint:string}>(
        "SELECT id,organization_id,property_id,fingerprint FROM operational_issues WHERE environment=$1 AND state<>'resolved' AND kind IN ('EXPIRED_HOLD','ALLOCATION_STATE_MISMATCH','OUTBOX_FAILED','OUTBOX_LAG')",[this.runtime.environment])).rows;
      // A limited anomaly scan must never resolve rows omitted by the limit.
      if(mismatches.length<1000)for(const row of existing)if(!seen.has([row.organization_id,row.property_id,row.fingerprint].join('|')))
        await client.query("UPDATE operational_issues SET state='resolved',resolved_at=now() WHERE id=$1",[row.id]);
      return count;
    },8000);
  }
  async tick(){
    try{
      const expired=await this.inventory.expireHolds(this.settings.WORKER_BATCH_SIZE);
      const events=await this.processEvents();
      if(this.clock()-this.lastScan>=this.settings.WORKER_SCAN_MS){await this.scan();this.lastScan=this.clock();}
      await this.pool.query("UPDATE worker_instances SET status='running',heartbeat_at=now(),processed_events=processed_events+$2,expired_holds=expired_holds+$3,last_error_code=NULL WHERE id=$1",[this.id,events.processed,expired]);
      this.lastSuccess=this.clock();this.healthy=true;return{expired,...events};
    }catch{
      this.healthy=false;
      await this.pool.query("UPDATE worker_instances SET status='error',heartbeat_at=now(),last_error_code='WORKER_CYCLE_FAILED' WHERE id=$1",[this.id]).catch(()=>{});
      throw new Error('WORKER_CYCLE_FAILED');
    }
  }
}
