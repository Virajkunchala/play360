import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createPool,readConfig,transaction} from '../packages/database/src/connection';
import {hashPassword} from '../packages/database/src/staff-password';

async function main(){
 const config=readConfig();if(config.environment!=='local'||process.env.NODE_ENV==='production'||!['localhost','127.0.0.1'].includes(new URL(config.databaseUrl).hostname))throw new Error('Local only');
 const pool=createPool(config);await mkdir('.local',{recursive:true});const file=await open(resolve('.local/developer-login.json'),'wx',0o600);
 try{const email='developer@play360.test',password=randomBytes(24).toString('base64url'),id=randomUUID(),hash=await hashPassword(password);await file.writeFile(JSON.stringify({email,password,userId:id},null,2));await transaction(pool,async db=>{const org=(await db.query('SELECT organization_id FROM staff_users WHERE owner AND active ORDER BY id LIMIT 1')).rows[0];if(!org)throw new Error('Owner required');await db.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,true)',[id,org.organization_id,email,hash]);await db.query("INSERT INTO platform_super_admin_grants(user_id,environment) VALUES($1,'local')",[id]);});console.log('Developer account created. Add its userId to DEVELOPER_USER_IDS for monitoring. Credentials are in .local/developer-login.json.');}finally{await file.close();await pool.end();}
}
main().catch(()=>{console.error('Developer creation failed. Check database, account and private file.');process.exitCode=1;});
