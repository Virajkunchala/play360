import {useEffect,useState,type FormEvent} from 'react';
import {api,ApiError,displayDate,displayTime} from './api';
import './membership-reservations.css';

type Slot={resourceId:string;date:string;startTime:string;endTime:string};
type Resource={id:string;name:string;trackingCode?:string;active?:boolean};
type CalendarCell=Omit<Slot,'date'>&{status:string};
type Options={enabled:boolean;plans:{id:string;name:string}[]};
type Detail={planName:string;notes:string;status:string;districtClosedAt:string|null;slots:Slot[]};
type Attempt={propertyId:string;requestId:string;planId:string;notes:string;slots:Slot[]};
type Task={id:string;planName:string;slots:Slot[];action:'close'|'review_release'};
type ReservationActions={
 propertyId:string;busy:boolean;act:(task:()=>Promise<void>)=>Promise<string|void>;
 onBack:()=>void;onPendingChange:(pending:boolean)=>void;onSaved:(message:string)=>Promise<void>;
};
const base='/bookings/membership-reservations';
const maxSlots=100;

function slotKey(slot:Pick<Slot,'resourceId'|'startTime'|'endTime'>){
 return JSON.stringify([slot.resourceId,slot.startTime,slot.endTime]);
}
function resourceName(resources:Resource[],id:string){
 const resource=resources.find(item=>item.id===id);
 return resource?.trackingCode??resource?.name??id;
}
function slotTime(slot:Slot|CalendarCell){
 return displayTime(slot.startTime)+' – '+displayTime(slot.endTime);
}

export function MembershipReservation({
 propertyId,slots,reservationId,resources=[],busy,act,onBack,onPendingChange,onSaved,selectionBlocked=false,onConflict,
}:ReservationActions&{
 slots:Slot[];reservationId?:string;resources?:Resource[];selectionBlocked?:boolean;
 onConflict?:(details:unknown)=>void;
}){
 const [options,setOptions]=useState<Options|null>(null);
 const [detail,setDetail]=useState<Detail|null>(null);
 const [loadError,setLoadError]=useState('');
 const [planId,setPlanId]=useState('');
 const [notes,setNotes]=useState('');
 const [attempt,setAttempt]=useState<Attempt|null>(null);

 useEffect(()=>{
  let live=true;
  const query='?propertyId='+propertyId;
  const read=reservationId
   ? api<Detail>(base+'/'+reservationId+query).then(data=>{if(live)setDetail(data);})
   : api<Options>(base+'/options'+query).then(data=>{if(live)setOptions(data);});
  read.catch(e=>{if(live)setLoadError(e instanceof Error?e.message:'Could not load membership details.');});
  return()=>{live=false;};
 },[propertyId,reservationId]);

 function reserve(event:FormEvent){
  event.preventDefault();
  if(!planId||busy||selectionBlocked||!slots.length)return;
  const body=attempt??{propertyId,planId,notes,slots,requestId:crypto.randomUUID()};
  setAttempt(body);
  onPendingChange(true);
  void act(async()=>{
   let result:{status:string};
   try{result=await api(base,'POST',body);}
   catch(e){
    if(e instanceof ApiError&&e.status<500){setAttempt(null);onPendingChange(false);}
    if(onConflict&&e instanceof ApiError&&e.code==='SLOT_UNAVAILABLE'){
     onConflict(e.details);
     throw new Error('Some selected slots are unavailable. Review the selection before confirming.');
    }
    if(onConflict&&e instanceof ApiError&&['INVALID_SLOT','GRID_MIGRATION_REQUIRED'].includes(e.code)){
     onConflict(undefined);
     throw new Error('The court schedule changed. Review the refreshed slots before confirming.');
    }
    throw e;
   }
   setAttempt(null);
   onPendingChange(false);
   const count=body.slots.length;
   await onSaved(result.status==='blocked'
    ? (count===1?'Membership slot reserved.':count+' membership slots reserved.')
    : 'This reservation was already released.');
  });
 }

 if(loadError)return <><p role="alert" className="notice error">{loadError}</p>
  {!reservationId&&<button type="button" className="secondary" onClick={onBack}>Back</button>}</>;

 if(reservationId){
  if(!detail)return <p role="status">Loading membership reservation…</p>;
  const count=detail.slots.length;
  const isBatch=count>1;
  return <div>
   <h3>{detail.planName}</h3>
   {isBatch&&<><p>{count} slots in this reservation</p><ul className="membership-slot-list">
    {detail.slots.map(slot=><li key={slotKey(slot)}>{resourceName(resources,slot.resourceId)} · {slotTime(slot)}</li>)}
   </ul></>}
   {detail.notes&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{detail.notes}</p>}
   {detail.status==='blocked'&&<>
    <p className="muted">{detail.districtClosedAt?'District check recorded.':'Close any matching slots in District and mark them checked in District bookings.'}</p>
    <button type="button" className="danger" disabled={busy} onClick={()=>{
     if(window.confirm(isBatch?'Release all '+count+' slots in this membership reservation?':'Release this membership slot?'))void act(async()=>{
      await api(base+'/'+reservationId+'/release','POST',{});
      await onSaved('Membership reservation released.');
     });
    }}>{isBatch?'Release all '+count+' slots':'Release membership reservation'}</button>
   </>}
   {detail.status==='released'&&<p>This reservation was released. Refresh the calendar.</p>}
  </div>;
 }

 return <div>
  <h3>Reserve for membership</h3>
  {!options&&<p role="status">Loading membership types…</p>}
  {options&&!options.enabled&&<p className="notice">Memberships are off. Ask an owner or manager to enable them in Pricing &amp; plans.</p>}
  {options?.enabled&&!options.plans.length&&<p className="notice">Ask an owner or manager to add an active membership plan in Pricing &amp; plans.</p>}
  {!!options?.plans.length&&<form onSubmit={reserve}>
   <label>Membership type<select aria-label="Membership type" required value={planId} disabled={busy||!!attempt} onChange={e=>setPlanId(e.target.value)}>
    <option value="">Select membership type</option>
    {options.plans.map(plan=><option key={plan.id} value={plan.id}>{plan.name}</option>)}
   </select></label>
   <label>Notes (optional)<textarea rows={2} maxLength={500} value={notes} disabled={busy||!!attempt} onChange={e=>setNotes(e.target.value)} placeholder="Names or session details"/></label>
   <div className="button-row"><button disabled={busy||!planId||selectionBlocked||!slots.length}>{attempt?'Retry reservation':'Confirm reservation'}</button>
    <button type="button" className="secondary" disabled={busy||!!attempt} onClick={onBack}>Back</button></div>
  </form>}
  {!options?.plans.length&&<button type="button" className="secondary" onClick={onBack}>Back</button>}
 </div>;
}

export function BulkMembershipReservation({date,resources,...actions}:ReservationActions&{date:string;resources:Resource[]}){
 const {propertyId,busy}=actions;
 const [courtId,setCourtId]=useState(resources.find(resource=>resource.active)?.id??'');
 const [calendar,setCalendar]=useState<CalendarCell[]>([]);
 const [selected,setSelected]=useState<Slot[]>([]);
 const [loading,setLoading]=useState(true);
 const [loadError,setLoadError]=useState('');
 const [revision,setRevision]=useState(0);
 const [pending,setPending]=useState(false);
 const [rejected,setRejected]=useState<Set<string>>(new Set());

 useEffect(()=>{
  let live=true;
  setLoadError('');
  setLoading(true);
  api<{cells:CalendarCell[]}>('/bookings/calendar?propertyId='+propertyId+'&date='+date)
   .then(result=>{if(live)setCalendar(result.cells);})
   .catch(e=>{if(live)setLoadError(e instanceof Error?e.message:'Could not load available slots.');})
   .finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[propertyId,date,revision]);

 const availableSlots=new Set(calendar.filter(cell=>cell.status==='available').map(slotKey));
 const unavailable=(slot:Slot)=>rejected.has(slotKey(slot))||!availableSlots.has(slotKey(slot));
 const activeSelection=new Set(selected.map(slotKey));
 const availableForCourt=calendar.filter(cell=>cell.resourceId===courtId&&cell.status==='available'&&!rejected.has(slotKey(cell)));
 const locked=busy||pending;
 function choose(cell:CalendarCell){
  const key=slotKey(cell);
  setSelected(items=>items.some(item=>slotKey(item)===key)
   ? items.filter(item=>slotKey(item)!==key)
   : items.length<maxSlots?[...items,{resourceId:cell.resourceId,startTime:cell.startTime,endTime:cell.endTime,date}]:items);
 }
 function refresh(){
  setRejected(new Set());
  setRevision(value=>value+1);
 }
 function markConflicts(details:unknown){
  const raw=(details as {unavailableSlots?:Slot[]}|null)?.unavailableSlots;
  if(Array.isArray(raw))setRejected(new Set(raw.map(slotKey)));
  setRevision(value=>value+1);
 }
 return <div>
  <h2>{displayDate(date)}</h2>
  <div className="button-row">
   <label>Court or table<select aria-label="Court or table" value={courtId} disabled={locked} onChange={e=>setCourtId(e.target.value)}>
    {!courtId&&<option value="">Choose a court or table</option>}
    {resources.filter(resource=>resource.active).map(resource=><option key={resource.id} value={resource.id}>{resourceName(resources,resource.id)}</option>)}
   </select></label>
   <button type="button" className="secondary" disabled={locked||loading} onClick={refresh}>Refresh slots</button>
  </div>
  {loading&&<p role="status">Loading available slots…</p>}
  {loadError&&<p role="alert" className="notice error">{loadError}</p>}
  {!loading&&!loadError&&<fieldset className="membership-slot-picker" disabled={locked}>
   <legend>Available time slots</legend>
   {availableForCourt.length===0&&<p className="muted">No available slots for this court.</p>}
   {availableForCourt.map(cell=>{
    const key=slotKey(cell),checked=activeSelection.has(key);
    return <label key={key}><input type="checkbox" checked={checked} disabled={!checked&&selected.length>=maxSlots}
     onChange={()=>choose(cell)}/><span>{slotTime(cell)}</span></label>;
   })}
  </fieldset>}
  {selected.length>0&&<section aria-labelledby="selected-membership-slots">
   <h3 id="selected-membership-slots">Selected slots ({selected.length})</h3>
   <ul className="membership-slot-list">
    {selected.map(slot=>{
     const description=resourceName(resources,slot.resourceId)+' · '+slotTime(slot);
     return <li key={slotKey(slot)}><span>{description}{!loading&&!loadError&&unavailable(slot)&&<strong> · Unavailable</strong>}</span>
      <button type="button" className="secondary" disabled={locked} aria-label={'Remove '+description}
       onClick={()=>setSelected(items=>items.filter(item=>slotKey(item)!==slotKey(slot)))}>Remove</button></li>;
    })}
   </ul>
  </section>}
  <MembershipReservation {...actions} slots={selected} selectionBlocked={!pending&&(loading||!!loadError||selected.some(unavailable))}
   onConflict={markConflicts} onPendingChange={value=>{setPending(value);actions.onPendingChange(value);}}/>
 </div>;
}

export function MembershipDistrictChecklist({propertyId,resources}:{
 propertyId:string;resources:{id:string;name:string;trackingCode?:string}[];
}){
 const [tasks,setTasks]=useState<Task[]>([]);
 const [error,setError]=useState('');
 const [working,setWorking]=useState<string|null>(null);
 useEffect(()=>{
  let live=true;
  api<{tasks:Task[]}>(base+'/district?propertyId='+propertyId)
   .then(result=>{if(live)setTasks(result.tasks);})
   .catch(()=>{if(live)setError('Could not load the District membership checklist.');});
  return()=>{live=false;};
 },[propertyId]);
 async function check(task:Task){
  setWorking(task.id);
  setError('');
  try{
   await api(base+'/'+task.id+'/district','POST',{propertyId,action:task.action});
   const result=await api<{tasks:Task[]}>(base+'/district?propertyId='+propertyId);
   setTasks(result.tasks);
  }catch(e){setError(e instanceof Error?e.message:'Could not save the District check.');}
  finally{setWorking(null);}
 }
 if(!tasks.length&&!error)return null;
 return <section className="panel">
  <h2>District membership checklist</h2>
  <p className="muted">Check these slots in the District app if the court is listed there. Play360 records your check.</p>
  {error&&<p role="alert" className="notice error">{error}</p>}
  {tasks.map(task=><div className="district-record" key={task.id}>
    <strong>{task.planName} · {displayDate(task.slots[0]!.date)}</strong>
    <ul className="membership-slot-list">{task.slots.map(slot=><li key={slotKey(slot)}>
     {resourceName(resources,slot.resourceId)} · {slotTime(slot)}
    </li>)}</ul>
    <p>{task.action==='close'?'Close the listed slots in District.':'Check the current Play360 calendar before reopening the listed slots in District.'}</p>
    <button type="button" className="secondary" disabled={working!==null} onClick={()=>void check(task)}>Mark District checked</button>
   </div>)}
 </section>;
}
