import type {PoolClient} from 'pg';
export async function resolveLocalRate(db:PoolClient,org:string,p:string,r:string,sport:string,date:string){
 const category=(await db.query("SELECT * FROM sport_rate_versions WHERE organization_id=$1 AND property_id=$2 AND sport=$3 AND channel='walk_in' ORDER BY version DESC LIMIT 1",[org,p,sport])).rows[0];
 if(category){const weekend=category.weekend_days.includes(new Date(date+'T12:00:00Z').getUTCDay());return{source:'sport',version:category.version,amountMinor:Number(weekend?category.weekend_minor:category.weekday_minor),dayType:weekend?'weekend':'weekday',slotMinutes:category.slot_minutes};}
 const legacy=(await db.query('SELECT version,amount_minor FROM local_rate_versions WHERE organization_id=$1 AND property_id=$2 AND resource_id=$3 ORDER BY version DESC LIMIT 1',[org,p,r])).rows[0];
 return legacy?{source:'resource',version:legacy.version,amountMinor:Number(legacy.amount_minor),dayType:'legacy',slotMinutes:undefined}:null;
}
