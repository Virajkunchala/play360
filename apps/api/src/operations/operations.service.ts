import {Inject,Injectable,ForbiddenException,NotFoundException,ConflictException} from '@nestjs/common';
import type {Pool} from 'pg';
import type {OperationsScope} from '../../../../packages/database/src/operations-keys';
import {DATABASE} from '../database.module';
import {reconciliationRows} from './reconciliation';
import {transaction} from '../../../../packages/database/src/connection';
export type OperationsReadScope=Pick<OperationsScope,'organizationId'|'propertyIds'|'environment'>;
@Injectable()
export class OperationsService{
  constructor(@Inject(DATABASE)private readonly pool:Pool){}
  private properties(scope:OperationsReadScope,propertyId?:string){
    if(propertyId&&!scope.propertyIds.includes(propertyId))throw new ForbiddenException();
    return propertyId?[propertyId]:scope.propertyIds;
  }
  async status(scope:OperationsReadScope,propertyId?:string){
    const properties=this.properties(scope,propertyId);
    const worker=(await this.pool.query<{healthy:boolean;last_heartbeat:Date|null}>(`SELECT COALESCE(bool_or(status='running' AND heartbeat_at>now()-interval '30 seconds'),false) AS healthy,max(heartbeat_at) AS last_heartbeat
      FROM worker_instances WHERE environment=$1`,[scope.environment])).rows[0]!;
    const queue=(await this.pool.query(`SELECT count(DISTINCT e.id) FILTER(WHERE e.delivered_at IS NULL AND e.failed_at IS NULL)::int AS pending,
      count(DISTINCT e.id) FILTER(WHERE e.failed_at IS NOT NULL)::int AS failed,
      COALESCE(max(extract(epoch from now()-e.created_at)) FILTER(WHERE e.delivered_at IS NULL AND e.failed_at IS NULL),0)::float AS oldest_pending_seconds
      FROM inventory_events e JOIN inventory_operations o ON o.id=e.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id
      WHERE o.organization_id=$1 AND COALESCE(i.environment,o.staff_environment)=$2
        AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE (s->>'propertyId')=ANY($3::text[]))
        AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE NOT COALESCE((s->>'propertyId')=ANY($3::text[]),false))`,[scope.organizationId,scope.environment,properties])).rows[0];
    return{worker:{healthy:worker.healthy,lastHeartbeat:worker.last_heartbeat},queue,
      alerts:worker.healthy?[]:[{kind:'WORKER_UNAVAILABLE',severity:'critical',state:'open'}]};
  }
  async activity(scope:OperationsReadScope,propertyId:string|undefined,afterId:string,limit:number,afterPropertyId?:string){
    const properties=this.properties(scope,propertyId);
    const rows=(await this.pool.query(`SELECT event_id::text AS "eventId",property_id AS "propertyId",operation_id AS "operationId",event_type AS "eventType",
      current_state AS "stateAtProcessing",source_provider AS "sourceProvider",occurred_at AS "occurredAt",processed_at AS "processedAt"
      FROM operational_activity a JOIN inventory_operations o ON o.id=a.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id
      WHERE a.organization_id=$1 AND a.property_id=ANY($2::uuid[]) AND COALESCE(i.environment,o.staff_environment)=$3
        AND (a.event_id>$4::bigint OR (a.event_id=$4::bigint AND $6::uuid IS NOT NULL AND a.property_id>$6::uuid))
      ORDER BY a.event_id,a.property_id LIMIT $5`,[scope.organizationId,properties,scope.environment,afterId,limit,afterPropertyId??null])).rows;
    return{activity:rows,nextAfterId:rows.length?rows[rows.length-1].eventId:afterId,nextAfterPropertyId:rows.length?rows[rows.length-1].propertyId:afterPropertyId??null};
  }
  async alerts(scope:OperationsReadScope,propertyId:string|undefined,state:string|undefined,limit:number){
    const properties=this.properties(scope,propertyId);
    return{alerts:(await this.pool.query(`SELECT id,property_id AS "propertyId",operation_id AS "operationId",kind,severity,state,first_seen_at AS "firstSeenAt",last_seen_at AS "lastSeenAt",resolved_at AS "resolvedAt"
      FROM operational_issues WHERE organization_id=$1 AND property_id=ANY($2::uuid[]) AND environment=$3 AND ($4::text IS NULL OR state=$4)
      ORDER BY last_seen_at DESC,id LIMIT $5`,[scope.organizationId,properties,scope.environment,state??null,limit])).rows};
  }
  async events(scope:OperationsReadScope,propertyId:string|undefined,afterId:string,limit:number){
    const properties=this.properties(scope,propertyId);
    return{events:(await this.pool.query(`SELECT e.id::text AS "eventId",e.operation_id AS "operationId",e.event_type AS "eventType",
      e.attempts,e.next_attempt_at AS "nextAttemptAt",e.failed_at AS "failedAt",e.last_error_code AS "lastErrorCode"
      FROM inventory_events e JOIN inventory_operations o ON o.id=e.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id
      WHERE e.delivered_at IS NULL AND e.id>$4::bigint AND o.organization_id=$1 AND COALESCE(i.environment,o.staff_environment)=$2
      AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE (s->>'propertyId')=ANY($3::text[]))
      AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE NOT COALESCE((s->>'propertyId')=ANY($3::text[]),false))
      ORDER BY e.id LIMIT $5`,[scope.organizationId,scope.environment,properties,afterId,limit])).rows};
  }
  async reconciliation(scope:OperationsReadScope,propertyId:string|undefined,limit:number){
    const rows=await reconciliationRows(this.pool,scope.environment,scope.organizationId,this.properties(scope,propertyId),limit);
    return{issues:rows.map(row=>({operationId:row.id,sourceProvider:row.provider,kind:row.kind,state:row.state,slots:row.slots.map(raw=>{
      const slot=raw as {propertyId:string;resourceId?:string;date?:string;startTime?:string;endTime?:string};
      return{propertyId:slot.propertyId,resourceId:slot.resourceId,date:slot.date,startTime:slot.startTime,endTime:slot.endTime};
    }),
      expectedCells:row.expected_count,activeCells:row.actual_count,matchedCells:row.matched_count,overdueHold:row.overdue})),
      limitation:'Local consistency only; marketplace payment/refund state is not known.'};
  }
  async acknowledge(scope:OperationsScope,id:string){
    const row=await transaction(this.pool,async client=>{
      const updated=(await client.query("UPDATE operational_issues SET state='acknowledged',acknowledged_by=$4 WHERE id=$1 AND organization_id=$2 AND property_id=ANY($3::uuid[]) AND environment=$5 AND state IN ('open','acknowledged') RETURNING id,state",
        [id,scope.organizationId,scope.propertyIds,scope.credentialId,scope.environment])).rows[0];
      if(updated)await client.query("INSERT INTO operations_actions(credential_id,organization_id,environment,action,issue_id) VALUES($1,$2,$3,'issue.acknowledged',$4)",[scope.credentialId,scope.organizationId,scope.environment,id]);
      return updated;
    },8000);
    if(row)return row;
    const exists=(await this.pool.query('SELECT state FROM operational_issues WHERE id=$1 AND organization_id=$2 AND property_id=ANY($3::uuid[]) AND environment=$4',[id,scope.organizationId,scope.propertyIds,scope.environment])).rows[0];
    if(exists?.state==='resolved')throw new ConflictException();throw new NotFoundException();
  }
  async retry(scope:OperationsScope,id:string){
    return transaction(this.pool,async client=>{
      const row=(await client.query<{delivered_at:Date|null;failed_at:Date|null}>(`SELECT e.delivered_at,e.failed_at FROM inventory_events e JOIN inventory_operations o ON o.id=e.operation_id LEFT JOIN partner_integrations i ON i.id=o.integration_id
        WHERE e.id=$1 AND o.organization_id=$2 AND COALESCE(i.environment,o.staff_environment)=$3 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE NOT COALESCE((s->>'propertyId')=ANY($4::text[]),false)) FOR UPDATE OF e`,[id,scope.organizationId,scope.environment,scope.propertyIds])).rows[0];
      if(!row)throw new NotFoundException();if(row.delivered_at||!row.failed_at)throw new ConflictException();
      await client.query('UPDATE inventory_events SET attempts=0,failed_at=NULL,next_attempt_at=now(),last_error_code=NULL WHERE id=$1',[id]);
      await client.query("INSERT INTO operations_actions(credential_id,organization_id,environment,action,event_id) VALUES($1,$2,$3,'event.retry_requested',$4)",[scope.credentialId,scope.organizationId,scope.environment,id]);
      return{eventId:id,status:'pending'};
    },8000);
  }
}
