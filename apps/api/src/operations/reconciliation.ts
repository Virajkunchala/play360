import type {Pool,PoolClient} from 'pg';

// One statement snapshot compares declared native cells and actual ownership. No finance/customer fields.
export async function reconciliationRows(db:Pool|PoolClient,environment:string,organizationId?:string,propertyIds?:readonly string[],limit=100){
  return (await db.query<{id:string;organization_id:string;integration_id:string;provider:string;kind:string;state:string;slots:{propertyId:string}[];actual_count:number;expected_count:number;matched_count:number;overdue:boolean}>(
    `SELECT o.id,o.organization_id,o.integration_id,COALESCE(i.provider,CASE WHEN o.staff_source='district' THEN 'district' ELSE 'staff' END) AS provider,o.kind,o.state,o.slots,
      actual.total::int AS actual_count,expected.total::int AS expected_count,expected.matched::int AS matched_count,
      (o.state='held' AND o.expires_at<now()-(COALESCE((SELECT min(ps.expiry_lag_seconds) FROM property_operations_settings ps
        WHERE ps.organization_id=o.organization_id AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE s->>'propertyId'=ps.property_id::text)),30)*interval '1 second')) AS overdue
     FROM inventory_operations o LEFT JOIN partner_integrations i ON i.id=o.integration_id
     LEFT JOIN LATERAL(SELECT count(*) AS total FROM inventory_allocations a WHERE a.operation_id=o.id AND a.active) actual ON true
     LEFT JOIN LATERAL(
       SELECT count(DISTINCT c.id) AS total,count(DISTINCT a.cell_id) AS matched FROM jsonb_array_elements(o.slots) s
       JOIN inventory_cells c ON c.organization_id=o.organization_id AND c.property_id::text=s->>'propertyId' AND c.resource_id=s->>'resourceId' AND c.business_date::text=s->>'date'
       AND c.start_minute>=split_part(s->>'startTime',':',1)::int*60+split_part(s->>'startTime',':',2)::int
       AND c.end_minute<=CASE WHEN s->>'endTime'='00:00' THEN 1440 ELSE split_part(s->>'endTime',':',1)::int*60+split_part(s->>'endTime',':',2)::int END
       LEFT JOIN inventory_allocations a ON a.cell_id=c.id AND a.operation_id=o.id AND a.active
     ) expected ON true
     WHERE COALESCE(i.environment,o.staff_environment)=$1 AND ($2::uuid IS NULL OR o.organization_id=$2)
       AND ($3::text[] IS NULL OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE NOT COALESCE((s->>'propertyId')=ANY($3),false)))
       AND (actual.total>0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE s->>'date'>=to_char(now() AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD')))
       AND ((o.state IN ('cancelled','expired','released') AND actual.total>0)
         OR (o.state IN ('held','confirmed','blocked') AND (actual.total=0 OR actual.total<>expected.total OR expected.matched<>expected.total))
         OR (o.state='held' AND o.expires_at<now()-(COALESCE((SELECT min(ps.expiry_lag_seconds) FROM property_operations_settings ps
           WHERE ps.organization_id=o.organization_id AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.slots) s WHERE s->>'propertyId'=ps.property_id::text)),30)*interval '1 second')))
     ORDER BY o.id LIMIT $4`,[environment,organizationId??null,propertyIds??null,limit])).rows;
}
