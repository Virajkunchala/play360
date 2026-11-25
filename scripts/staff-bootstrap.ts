import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,open} from 'node:fs/promises';
import {resolve,relative,isAbsolute} from 'node:path';
import {z} from 'zod';
import {createPool,readConfig} from '../packages/database/src/connection';
import {hashPassword} from '../packages/database/src/staff-password';
async function main(){const [org,email,output]=process.argv.slice(2);const organization=z.uuid().parse(org),address=z.email().parse(email).toLowerCase();
 const path=resolve(output??''),child=relative(resolve('.local'),path);if(!child||child.startsWith('..')||isAbsolute(child))throw new Error('Private output required');
 await mkdir(resolve('.local'),{recursive:true});const file=await open(path,'wx',0o600),pool=createPool(readConfig());
 try{const password=randomBytes(24).toString('base64url'),id=randomUUID();await file.writeFile(JSON.stringify({email:address,password}));
  await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,true)',[id,organization,address,await hashPassword(password)]);console.log('Owner created; credentials saved only to private output file.');
 }finally{await file.close();await pool.end();}}
main().catch(()=>{console.error('Staff bootstrap failed; verify arguments and database state.');process.exitCode=1;});
