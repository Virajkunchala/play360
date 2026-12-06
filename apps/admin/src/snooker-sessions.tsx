import {useEffect,useRef,useState} from 'react';
import {api,ApiError,money} from './api';
import {useInlinePayment} from './inline-payment';
import './snooker-sessions.css';

type Table = {id:string;name:string;trackingCode?:string;active:boolean;slotMinutes:number};
type Session = {
 id:string;resourceId:string;startedAt:string;authorizedUntil:string;endedAt:string|null;
 extensions:number;totalMinor:number;extensionMinor:number;
};
type Snapshot = {sessions:Session[];serverTime:string};
type Command = {path:string;body:object;kind:'start'|'extend'|'finish'};
const clock = new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit',hour12:true});

export function SnookerSessions({propertyId,tables,enabled,focusTable,refreshCalendar,navigate}:{
 propertyId:string;tables:Table[];enabled:boolean;
 focusTable:{resourceId:string}|null;refreshCalendar:()=>Promise<void>;navigate:(page:string)=>void;
}) {
 const [selected,setSelected]=useState(tables.find(table=>table.active)?.id??'');
 const [data,setData]=useState<Snapshot|null>(null);
 const [offset,setOffset]=useState(0);
 const [now,setNow]=useState(Date.now);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [checkout,setCheckout]=useState<string|null>(null);
 const [pending,setPending]=useState<Command|null>(null);
 const section=useRef<HTMLElement>(null);
 const delta=useRef(0);
 const payment=useInlinePayment(propertyId,busy||!!pending,'snooker');
 const table=tables.find(item=>item.id===selected);
 const current=data?.sessions.find(item=>item.resourceId===selected);
 const remaining=current?Math.max(0,Math.ceil((Date.parse(current.authorizedUntil)-now-offset)/1000)):0;
 const timeUp=current!==undefined&&remaining===0;

 useEffect(()=>{
  let live=true;
  async function load(){
   const version=delta.current;
   try {
    const snapshot=await api<Snapshot>('/bookings/snooker?propertyId='+propertyId);
    if(live && version===delta.current){
     setData(snapshot);
     setOffset(Date.parse(snapshot.serverTime)-Date.now());
    }
   } catch(e) {
    if(live && version===delta.current) setError(e instanceof Error?e.message:'Could not load snooker sessions.');
   }
  }
  void load();
  const refreshTimer=window.setInterval(load,20000);
  const clockTimer=window.setInterval(()=>setNow(Date.now()),1000);
  return()=>{live=false;clearInterval(refreshTimer);clearInterval(clockTimer);};
 },[propertyId]);

 useEffect(()=>{
  if(focusTable && !pending && !busy){
   setSelected(focusTable.resourceId);
   setCheckout(null);
   section.current?.focus({preventScroll:true});
   section.current?.scrollIntoView({block:'nearest'});
  }
 },[focusTable]);

 async function send(command:Command) {
  setError('');
  setMessage('');
  setBusy(true);
  setPending(command);
  try {
   const result=await api<Session>(command.path,'POST',command.body);
   delta.current++;
   setData(previous=>({serverTime:previous?.serverTime??new Date().toISOString(),
    sessions:[...(previous?.sessions??[]).filter(row=>row.resourceId!==result.resourceId),...(result.endedAt?[]:[result])]}));
   setPending(null);
   setCheckout(null);
   payment.reset();
   setMessage(result.endedAt?('Play ended. Total '+money(result.totalMinor)+'.'):
    command.kind==='extend'?'Extended by 30 minutes.':'Play started.');
   try { await refreshCalendar(); }
   catch { setError('Saved. Refresh the calendar to see the latest slots.'); }
  } catch(e) {
   if(e instanceof ApiError && e.status<500){
    setPending(null);
    if(e.status===409 && ['SNOOKER_ALREADY_IN_PLAY','SNOOKER_SESSION_CHANGED'].includes(e.code)){
     setCheckout(null);
     const snapshot=await api<Snapshot>('/bookings/snooker?propertyId='+propertyId).catch(()=>null);
     if(snapshot) { delta.current++; setData(snapshot); setOffset(Date.parse(snapshot.serverTime)-Date.now()); }
    }
   }
   setError(e instanceof Error?e.message:'Could not save the snooker session.');
  } finally { setBusy(false); }
 }

 function start(){
  if(!table) return;
  void send({path:'/bookings/snooker',kind:'start',
   body:{propertyId,resourceId:table.id,requestId:crypto.randomUUID()}});
 }
 function change(kind:'extend'|'finish'){
  if(!current) return;
  try {
   const body={propertyId,expectedExtensions:current.extensions,
    ...(kind==='extend'?{action:'extend',requestId:crypto.randomUUID()}:{action:'finish',payment:payment.draft(current.totalMinor)})};
   void send({path:'/bookings/snooker/'+current.id,kind,body});
  } catch(e) {
   setError(e instanceof Error?e.message:'Check the payment details.');
  }
 }

 return <section className="panel snooker-panel" ref={section} tabIndex={-1} aria-labelledby="snooker-heading">
  <div className="section-head"><h2 id="snooker-heading">Snooker sessions</h2>
   {!!data?.sessions.length&&<span className="tag">{data.sessions.length} in play</span>}
  </div>
  <div className="snooker-controls">
   <label>Table<select aria-label="Snooker table" value={selected} disabled={busy||!!pending} onChange={e=>{
    setSelected(e.target.value);setCheckout(null);setMessage('');setError('');payment.reset();
   }}>
    <option value="">Select table</option>
    {tables.map(item=><option key={item.id} value={item.id} disabled={!item.active&&!data?.sessions.some(row=>row.resourceId===item.id)}>
     {item.trackingCode??item.name}{data?.sessions.some(row=>row.resourceId===item.id)?' · In play':''}
    </option>)}
   </select></label>
   {data&&table&&!current&&<button type="button" disabled={busy||!!pending||!enabled||!table.active||table.slotMinutes!==60} onClick={start}>Start play · 1 hour</button>}
   {current&&<div className="snooker-time">
    <span className={'snooker-status'+(timeUp?' time-up':'')}>{timeUp?'Time up':'In play'}</span>
    <span>{clock.format(new Date(current.startedAt))} – {clock.format(new Date(current.authorizedUntil))}</span>
    {!timeUp&&<span className="snooker-countdown">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,'0')} left</span>}
    <strong>{money(current.totalMinor)}</strong>
   </div>}
  </div>
  {!data&&!error&&<p role="status">Loading sessions…</p>}
  {data&&!current&&!enabled&&<p className="muted">Walk-in bookings are disabled for this property.</p>}
  {data&&!current&&table?.slotMinutes!==undefined&&table.slotMinutes!==60&&<p className="muted">Set this table’s slot length to 60 minutes to start timed play.</p>}
  {current&&checkout!==current.id&&<div className="snooker-buttons">
   <button type="button" className="secondary" disabled={busy||!!pending} onClick={()=>change('extend')}>Extend 30 min · {money(current.extensionMinor)}</button>
   <button type="button" disabled={busy||!!pending} onClick={()=>{setError('');setMessage('');setCheckout(current.id);}}>End play</button>
  </div>}
  {current&&checkout===current.id&&<form onSubmit={e=>{e.preventDefault();change('finish');}}>
   <p className="quote">Session total <strong>{money(current.totalMinor)}</strong></p>
   {current.totalMinor>0&&payment.fields}
   <div className="snooker-buttons">
    <button disabled={busy||!!pending}>Confirm end play</button>
    <button type="button" className="secondary" disabled={busy||!!pending} onClick={()=>{setCheckout(null);setError('');payment.reset();}}>Back</button>
   </div>
  </form>}
  {error&&<p role="alert" className="notice error">{error}</p>}
  {pending&&!busy&&<button type="button" onClick={()=>void send(pending)}>Retry same request</button>}
  {message&&<p role="status" className="notice">{message} {message.startsWith('Play ended.')&&<button type="button" className="secondary" onClick={()=>navigate('Collections')}>Open Collections</button>}</p>}
 </section>;
}
