import {randomBytes} from 'node:crypto';
import {mkdir,open} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {z} from 'zod';
import {createPool,readConfig,transaction} from '../packages/database/src/connection';
import {tokenHash} from '../packages/database/src/staff-password';
async function main(){const [rawId,output]=process.argv.slice(2),id=z.uuid().parse(rawId),path=resolve(output??''),child=relative(resolve('.local'),path);
 if(!child||child.startsWith('..')||isAbsolute(child))throw new Error('Private output required');const config=readConfig();if(config.environment!=='local')throw new Error('Local delivery only');
 await mkdir(resolve('.local'),{recursive:true});const file=await open(path,'wx',0o600),pool=createPool(config);
 try{const token=randomBytes(32).toString('base64url');await transaction(pool,async db=>{const row=(await db.query("UPDATE staff_recovery_tokens SET token_hash=$2 WHERE id=$1 AND environment='local' AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now() RETURNING purpose",[id,tokenHash(token)])).rows[0];if(!row)throw new Error('Unavailable token');await file.writeFile(JSON.stringify({id,purpose:row.purpose,token}));});console.log('Token saved only to requested private file; previous token invalidated.');}
 finally{await file.close();await pool.end();}}
main().catch(()=>{console.error('Local token delivery failed; verify request and database.');process.exitCode=1;});
