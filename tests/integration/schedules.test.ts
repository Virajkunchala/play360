import 'reflect-metadata';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {NestExpressApplication} from '@nestjs/platform-express';
import {createPool,readConfig} from '../../packages/database/src/connection';
import {migrate} from '../../packages/database/src/migrate';
import {seed} from '../../packages/database/src/seed';
import {hashPassword} from '../../packages/database/src/staff-password';
import {createApplication} from '../../apps/api/src/bootstrap';
import {ManagedInventoryBackend} from '../../apps/api/src/inventory/managed-inventory';
import {KheloMoreService} from '../../apps/api/src/integrations/khelomore/khelomore.service';
import {businessToday} from '../../apps/api/src/inventory/slot-grid';
const org='10000000-0000-4000-8000-000000000000',p=randomUUID(),integration='10000000-0000-4000-8000-000000000010',foreign='20000000-0000-4000-8000-000000000001';
let pool:Pool,app:NestExpressApplication,base:string,owner:Record<string,string>,reception:Record<string,string>,manager:Record<string,string>,engine:ManagedInventoryBackend;
const date=new Date(Date.parse(businessToday())+86400000).toISOString().slice(0,10),scope={organizationId:org,integrationId:integration,provider:'khelomore' as const,environment:'local' as const,propertyIds:[p],permissions:['inventory:read','inventory:write']};
before(async()=>{
 const url=process.env.TEST_DATABASE_URL;if(!url||!new URL(url).pathname.startsWith('/play360_test'))throw new Error('Dedicated test database required');process.env.DATABASE_URL=url;process.env.APP_ENV='local';process.env.NODE_ENV='test';pool=createPool(readConfig());await migrate(pool);await seed(pool,'local');
 await pool.query("INSERT INTO properties(id,organization_id,name,timezone,currency) VALUES($1,$2,'Schedule test','Asia/Kolkata','INR')",[p,org]);
 const config={version:1,modules:{offlineBookings:true,staffBlocks:true,memberships:false,reporting:true},bookingHorizonDays:30};await pool.query("INSERT INTO property_configuration_versions(organization_id,property_id,version,state,config,created_by) VALUES($1,$2,1,'active',$3,'test')",[org,p,config]);
 await pool.query('INSERT INTO integration_properties(organization_id,integration_id,property_id) VALUES($1,$2,$3)',[org,integration,p]);await pool.query('INSERT INTO partner_venue_mappings(organization_id,integration_id,external_venue_id,property_id) VALUES($1,$2,$3::text,$3::uuid)',[org,integration,p]);
 for(const id of ['a','b','c']){await pool.query('INSERT INTO resources(organization_id,property_id,id,name) VALUES($1,$2,$3::text,$3::text)',[org,p,id]);await pool.query('INSERT INTO resource_sports(organization_id,property_id,resource_id,sport) VALUES($1,$2,$3,$4)',[org,p,id,id==='c'?'cricket':'badminton']);await pool.query("INSERT INTO resource_schedules(organization_id,property_id,resource_id,configuration_version,slot_minutes,opening_time,closing_time,rate_minor) VALUES($1,$2,$3,1,60,'06:00','23:00',50000)",[org,p,id]);await pool.query('INSERT INTO partner_resource_mappings(organization_id,integration_id,property_id,external_venue_id,external_resource_id,resource_id) VALUES($1,$2,$3::uuid,$3::text,$4,$4)',[org,integration,p,id]);}
 app=await createApplication();await app.listen(0,'127.0.0.1');base=await app.getUrl();engine=app.get(ManagedInventoryBackend);
 async function user(role:string){const id=randomUUID(),email=randomUUID()+'@test.invalid',password='Synthetic-password-123';await pool.query('INSERT INTO staff_users(id,organization_id,email,password_hash,owner) VALUES($1,$2,$3,$4,$5)',[id,org,email,await hashPassword(password),role==='owner']);if(role!=='owner')await pool.query('INSERT INTO staff_assignments(organization_id,user_id,property_id,role) VALUES($1,$2,$3,$4)',[org,id,p,role]);const r=await request('/auth/login',{},'POST',{email,password});return{Cookie:r.headers.get('set-cookie')!.split(';')[0]!,'X-CSRF-Token':(await r.json() as any).csrfToken};}owner=await user('owner');reception=await user('receptionist');manager=await user('manager');
});
after(async()=>{await app?.close();await pool?.end();});
function request(path:string,headers=owner,method='GET',body?:unknown){return fetch(base+'/staff'+path,{method,headers:{Origin:'http://127.0.0.1:3000','Content-Type':'application/json',...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});}
const path='/properties/'+p+'/schedules';
const read=async()=>await(await request(path)).json() as any;
function change(version:number,ids=['a','b']){return{expectedVersion:version,resourceIds:ids,openingTime:'08:00',closingTime:'22:00',slotMinutes:60,active:true,partnerAcknowledged:true};}
test('schedule administration validates scopes, hours and acknowledgement',async()=>{
 assert.equal((await request(path,reception)).status,403);assert.equal((await request(path,reception,'PUT',change(1))).status,403);assert.equal((await request(path,manager)).status,200);assert.equal((await request('/properties/'+foreign+'/schedules')).status,404);
 assert.equal((await request(path,owner,'PUT',{...change(1),partnerAcknowledged:false})).status,409);
 assert.equal((await request(path,owner,'PUT',{...change(1),slotMinutes:45})).status,422);
 assert.equal((await request(path,owner,'PUT',{...change(1),openingTime:'23:00',closingTime:'06:00'})).status,422);
 assert.equal((await request(path,owner,'PUT',change(1,['a','foreign']))).status,404);assert.equal((await request(path,owner,'PUT',change(1,['a','a']))).status,422);assert.equal((await read()).version,1);
});
test('bulk update replaces free grids, stales quotes and keeps past cells unchanged',async()=>{
 await engine.availability(scope,p,date);const old=(await pool.query('SELECT id FROM inventory_cells WHERE property_id=$1 AND resource_id=$2 AND business_date=$3 AND start_minute=360',[p,'a',date])).rows[0].id;
 const actor=(await pool.query('SELECT id FROM staff_users WHERE organization_id=$1 AND owner ORDER BY id LIMIT 1',[org])).rows[0].id;
 await pool.query("INSERT INTO local_rate_versions(organization_id,property_id,resource_id,version,amount_minor,currency,actor_id) VALUES($1,$2,'a',1,50000,'INR',$3)",[org,p,actor]);
 const q=await(await request('/pricing/quotes',owner,'POST',{propertyId:p,entries:[{resourceId:'a',sport:'badminton',date,startTime:'08:00',endTime:'09:00'}]})).json() as any;
 await pool.query("INSERT INTO inventory_cells(organization_id,property_id,resource_id,business_date,start_minute,end_minute,configuration_version,price_minor) VALUES($1,$2,'a',current_date-2,360,420,1,50000)",[org,p]);
 const result=await request(path,manager,'PUT',change(1));assert.equal(result.status,200);assert.equal((await result.json() as any).changed,2);assert.equal((await pool.query('SELECT id FROM inventory_cells WHERE id=$1',[old])).rowCount,0);
 const cells=await engine.availability(scope,p,date);assert.equal(cells.filter(c=>c.resourceId==='a')[0]!.startTime,'08:00');assert.equal((await request('/pricing/quotes/'+q.id)).status,409);assert.equal((await pool.query('SELECT configuration_version FROM inventory_cells WHERE property_id=$1 AND business_date<current_date-1',[p])).rows[0].configuration_version,1);
 assert.equal((await request(path,owner,'PUT',change(1))).status,409);assert.equal((await request(path,owner,'PUT',change(2))).status,200);assert.equal((await read()).version,2);
});
test('unaffected committed allocations retain cell identity through another resource update',async()=>{
 const ref=randomUUID();const booked=await engine.createBooking({scope,externalReference:ref,slots:[{propertyId:p,resourceId:'b',date,startTime:'09:00',endTime:'10:00'}]});const before=(await pool.query('SELECT cell_id FROM inventory_allocations WHERE operation_id=$1 AND active',[booked.bookingId])).rows[0].cell_id;
 assert.equal((await request(path,owner,'PUT',{...change(2,['a']),openingTime:'09:00'})).status,200);assert.equal((await pool.query('SELECT cell_id FROM inventory_allocations WHERE operation_id=$1 AND active',[booked.bookingId])).rows[0].cell_id,before);assert.equal((await engine.availability(scope,p,date)).find(c=>c.resourceId==='b'&&c.startTime==='09:00')!.status,'booked');await engine.cancelBooking(scope,ref);
});
test('duration edits rebuild free cells; future history and active deactivation cannot be bypassed',async()=>{
 assert.equal((await request(path,owner,'PUT',{...change(3,['a']),openingTime:'09:00',slotMinutes:30})).status,200);assert.equal((await engine.availability(scope,p,date)).filter(c=>c.resourceId==='a').length,26);
 const ref=randomUUID();await engine.createBooking({scope,externalReference:ref,slots:[{propertyId:p,resourceId:'a',date,startTime:'09:00',endTime:'10:00'}]});
 assert.equal((await request(path,owner,'PUT',{...change(4),openingTime:'10:00'})).status,409);assert.equal((await read()).version,4);assert.equal((await request(path,owner,'PUT',{...change(4,['a']),openingTime:'09:00',slotMinutes:30,active:false})).status,409);
 await engine.cancelBooking(scope,ref);assert.equal((await request(path,owner,'PUT',{...change(4,['a']),openingTime:'10:00',slotMinutes:30})).status,409);
 assert.equal((await request(path,owner,'PUT',{...change(4,['a']),openingTime:'09:00',slotMinutes:30,active:false})).status,200);assert.ok((await engine.availability(scope,p,date)).filter(c=>c.resourceId==='a').every(c=>c.status==='closed'));
});
test('audit failure rolls config, active status and schedules back together',async()=>{
 await pool.query("CREATE FUNCTION reject_schedule_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action LIKE 'schedule.activated.%' THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$");await pool.query('CREATE TRIGGER schedules_test_audit BEFORE INSERT ON staff_access_audit FOR EACH ROW EXECUTE FUNCTION reject_schedule_audit()');
 try{assert.equal((await request(path,owner,'PUT',{...change(5,['a']),openingTime:'09:00',slotMinutes:30})).status,500);const current=await read();assert.equal(current.version,5);assert.equal(current.resources.find((r:any)=>r.id==='a').active,false);}finally{await pool.query('DROP TRIGGER schedules_test_audit ON staff_access_audit');await pool.query('DROP FUNCTION reject_schedule_audit()');}
});
test('partner booking racing an incompatible hours update cannot create inconsistent allocation',async()=>{
 const ref=randomUUID();const outcomes=await Promise.allSettled([request(path,owner,'PUT',{...change(5,['c']),openingTime:'08:00'}),engine.createBooking({scope,externalReference:ref,slots:[{propertyId:p,resourceId:'c',date,startTime:'06:00',endTime:'07:00'}]})]);
 const edit=outcomes[0];assert.equal(edit.status,'fulfilled');if(edit.status==='fulfilled'&&edit.value.status===200)assert.equal(outcomes[1].status,'rejected');else{assert.equal(edit.status==='fulfilled'&&edit.value.status,409);assert.equal(outcomes[1].status,'fulfilled');await engine.cancelBooking(scope,ref);}
});
test('a property can add a sport and book a new court while preserving partner court IDs',async()=>{
 const sport='pickleball';
 const body={sport,code:'PB-1',openingTime:'06:00',closingTime:'09:00',slotMinutes:60};
 const partner=app.get(KheloMoreService);
 const original=(await partner.discovery(scope)).venues[0]!.courts.map(court=>court.court_id);
 assert.ok((await read()).sports.includes('badminton'));
 assert.equal((await request(path+'/courts',owner,'POST',body)).status,404);
 assert.equal((await request(path+'/sports',reception,'POST',{sport})).status,403);
 assert.equal((await request('/properties/'+foreign+'/schedules/sports',owner,'POST',{sport})).status,404);
 assert.equal((await request(path+'/sports',owner,'POST',{sport})).status,201);
 assert.ok((await read()).sports.includes(sport));
 assert.equal((await request(path+'/courts',manager,'POST',body)).status,403);
 assert.equal((await request(path+'/courts',owner,'POST',{...body,slotMinutes:70})).status,422);
 const response=await request(path+'/courts',owner,'POST',body);
 assert.equal(response.status,201);
 const {id,code}=await response.json() as {id:string;code:string};
 assert.equal(code,'PB-1');
 assert.equal((await request(path+'/courts',owner,'POST',{...body,code:'pb-1'})).status,409);
 const catalog=await read();
 assert.deepEqual(catalog.resources.find((r:any)=>r.id===id)?.sports,[sport]);
 assert.equal(catalog.partnerMappings.some((mapping:any)=>mapping.resourceId===id),false);
 assert.deepEqual((await partner.discovery(scope)).venues[0]!.courts.map(court=>court.court_id),original);

 const quoteBody={propertyId:p,entries:[{resourceId:id,sport,date,startTime:'06:00',endTime:'07:00'}]};
 assert.equal((await request('/pricing/quotes',reception,'POST',quoteBody)).status,409);
 assert.equal((await request('/properties/'+p+'/sports/'+sport+'/rate',owner,'PUT',{expectedVersion:0,weekdayMinor:50000,weekendMinor:60000})).status,200);
 const quoteResponse=await request('/pricing/quotes',reception,'POST',quoteBody);
 assert.equal(quoteResponse.status,201);
 const quote=await quoteResponse.json() as {id:string;totalMinor:number};
 const booking=await request('/bookings',reception,'POST',{propertyId:p,reference:'COURT-'+randomUUID(),quoteId:quote.id,amountMinor:quote.totalMinor,currency:'INR',customer:{name:'Synthetic customer',mobile:'synthetic'}});
 assert.equal(booking.status,201);
 const cells=await engine.availability(scope,p,date);
 assert.equal(cells.find(cell=>cell.resourceId===id&&cell.startTime==='06:00')?.status,'booked');

 await pool.query('INSERT INTO partner_resource_mappings(organization_id,integration_id,property_id,external_venue_id,external_resource_id,resource_id) VALUES($1,$2,$3::uuid,$3::text,$4,$5)',[org,integration,p,'partner-pb-one',id]);
 assert.equal((await request(path+'/label',owner,'PUT',{resourceId:id,code:'PB-NEW',expectedCode:code})).status,200);
 assert.ok((await read()).partnerMappings.some((mapping:any)=>mapping.resourceId===id&&mapping.courtId==='partner-pb-one'));
 assert.deepEqual((await partner.discovery(scope)).venues[0]!.courts.map(court=>court.court_id),[...original,'partner-pb-one']);
});
