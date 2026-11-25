import {mkdir,open} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {z} from 'zod';
import {createPool,readConfig} from '../packages/database/src/connection';
import {issueOperationsKey,revokeOperationsKey} from '../packages/database/src/operations-keys';
import {databaseFailureHint} from '../packages/database/src/diagnostics';

async function main(){
  const runtime=readConfig(),pool=createPool(runtime);
  try{
    const [action,...args]=process.argv.slice(2);
    if(action==='issue'){
      const [organizationId,propertiesCsv,label,output,permissionsCsv]=args;
      const organization=z.string().uuid().parse(organizationId),properties=z.array(z.string().uuid()).min(1).max(100).parse(propertiesCsv?.split(','));
      if(!label||!output)throw new Error('Usage: ops:key:issue organization-id properties label .local/file.json [operations:read,operations:manage]');
      const destination=resolve(output),child=relative(resolve('.local'),destination);
      if(!child||child.startsWith('..')||isAbsolute(child))throw new Error('Private output must be under .local');
      await mkdir(resolve('.local'),{recursive:true});const file=await open(destination,'wx',0o600);
      try{const key=await issueOperationsKey(pool,{organizationId:organization,propertyIds:properties,label,environment:runtime.environment,permissions:permissionsCsv?.split(',')});
        await file.writeFile(JSON.stringify(key,null,2));console.log('Operations credential saved only to the requested private file.');}
      finally{await file.close();}
    }else if(action==='revoke'){
      if(!await revokeOperationsKey(pool,z.string().uuid().parse(args[0]),runtime.environment))throw new Error('Credential not found');console.log('Operations credential revoked.');
    }else if(action==='configure'){
      const [organizationId,propertyId,lagSeconds,expirySeconds,pendingCount]=args;
      const settings=z.object({org:z.string().uuid(),property:z.string().uuid(),lag:z.coerce.number().int().min(1).max(86400),expiry:z.coerce.number().int().min(1).max(3600),pending:z.coerce.number().int().min(1).max(100000)}).parse({org:organizationId,property:propertyId,lag:lagSeconds,expiry:expirySeconds,pending:pendingCount});
      await pool.query(`INSERT INTO property_operations_settings(organization_id,property_id,outbox_lag_seconds,expiry_lag_seconds,pending_event_limit) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT(organization_id,property_id) DO UPDATE SET outbox_lag_seconds=$3,expiry_lag_seconds=$4,pending_event_limit=$5`,[settings.org,settings.property,settings.lag,settings.expiry,settings.pending]);
      console.log('Property operational thresholds configured.');
    }else throw new Error('Unknown operations command');
  }finally{await pool.end();}
}
main().catch(error=>{console.error('Operations command failed. '+databaseFailureHint(error));process.exitCode=1;});
