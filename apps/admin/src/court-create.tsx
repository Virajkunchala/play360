import {useEffect,useState,type FormEvent} from 'react';
import {api,ApiError} from './api';
import {TimeField} from './time-field';

type CourtCatalog={
 sports:string[];
 resources:{id:string;name:string;sports:string[]}[];
 partnerMappings:{resourceId:string;provider:'playo'|'khelomore';venueId:string;courtId:string}[];
};

const sportName=(sport:string)=>sport.replaceAll('_',' ').replace(/\b\w/g,letter=>letter.toUpperCase());
const partnerNames={playo:'Playo',khelomore:'KheloMore'};
const courtErrors:Record<string,string>={
 RESOURCE_LABEL_EXISTS:'This court code is already in use at this property.',
 SPORT_NOT_CONFIGURED:'Select a sport configured for this property.',
};

export function CourtCreate({propertyId,resourcesRevision,refresh}:{propertyId:string;resourcesRevision:readonly unknown[];refresh:()=>Promise<void>}){
 const [catalog,setCatalog]=useState<CourtCatalog|null>(null);
 const [sport,setSport]=useState(''),[newSport,setNewSport]=useState(''),[code,setCode]=useState('');
 const [opening,setOpening]=useState('06:00'),[closing,setClosing]=useState('23:00'),[minutes,setMinutes]=useState('60');
 const [message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const path='/properties/'+propertyId+'/schedules';

 useEffect(()=>{
  let current=true;
  api<CourtCatalog>(path).then(data=>{if(current)setCatalog(data);})
   .catch(()=>{if(current)setError('Could not load sports and courts. Refresh the page to retry.');});
  return()=>{current=false;};
 },[path,resourcesRevision]);

 async function save(event:FormEvent,action:()=>Promise<void>){
  event.preventDefault();
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{await action();}
  catch(e){setError((e instanceof ApiError&&courtErrors[e.code])||(e instanceof Error?e.message:'Unable to save.'));}
  finally{setBusy(false);}
 }

 async function addSport(){
  if(!catalog)return;
  const key=newSport.trim().toLowerCase().replace(/\s+/g,'_');
  if(!/^[a-z]+(?:_[a-z]+)*$/.test(key)||key.length<2||key.length>40)throw new Error('Enter a sport name with 2 to 40 letters and spaces.');
  await api(path+'/sports','POST',{sport:key});
  setCatalog({...catalog,sports:[...new Set([...catalog.sports,key])].sort()});
  setSport(key);setNewSport('');setMessage(sportName(key)+' is ready for court setup.');
 }

 async function addCourt(){
  if(!catalog)return;
  const result=await api<{id:string;code:string}>(path+'/courts','POST',{sport,code,openingTime:opening,closingTime:closing,slotMinutes:Number(minutes)});
  setCatalog({...catalog,resources:[...catalog.resources,{id:result.id,name:result.code,sports:[sport]}]});
  setCode('');setMessage(result.code+' added. Set the walk-in price in Pricing & plans before taking bookings.');
  try{await refresh();}
  catch{setError('The court was saved. Refresh the page to update the calendar and hours list.');}
 }

 const courts=catalog?.resources.filter(resource=>!sport||resource.sports.includes(sport))??[];
 return <section className="panel">
  <h2>Sports and courts</h2>
  <div className="two-columns">
   <form onSubmit={event=>save(event,addSport)}>
    <label>New sport name<input required maxLength={40} value={newSport} onChange={event=>setNewSport(event.target.value)} placeholder="For example, Badminton" disabled={busy}/></label>
    <button disabled={busy||!catalog}>Add sport</button>
   </form>
   <form onSubmit={event=>save(event,addCourt)}>
    <label>Sport<select aria-label="Sport" required value={sport} onChange={event=>setSport(event.target.value)} disabled={busy}>
     <option value="">Select sport</option>
     {catalog?.sports.map(key=><option key={key} value={key}>{sportName(key)}</option>)}
    </select></label>
    <label>Court or table code<input required maxLength={16} value={code} onChange={event=>setCode(event.target.value)} placeholder="For example, C1" disabled={busy}/></label>
    <div className="form-grid">
     <TimeField label="Opening time (IST)" required value={opening} onChange={setOpening} disabled={busy}/>
     <TimeField label="Closing time (IST)" required value={closing} onChange={setClosing} disabled={busy}/>
    </div>
    <small>Closing at 12:00 AM means the end of the booking day.</small>
    <label>Slot length in minutes<input type="number" min="1" max="1440" required value={minutes} onChange={event=>setMinutes(event.target.value)} disabled={busy}/></label>
    <button disabled={busy||!sport||!catalog}>Add court or table</button>
   </form>
  </div>
  {error&&<p role="alert" className="notice error">{error}</p>}
  {message&&<p role="status" className="notice">{message}</p>}
  {catalog&&<><h3>{sport?sportName(sport)+' courts and tables':'All courts and tables'}</h3>
   {courts.length>0?<div className="booking-list-scroll"><table className="booking-data">
    <thead><tr><th>Court or table</th><th>Sport</th><th>Play360 court ID</th><th>Partner court IDs</th></tr></thead>
    <tbody>{courts.map(court=>{
     const mappings=catalog.partnerMappings.filter(mapping=>mapping.resourceId===court.id);
     return <tr key={court.id}><td>{court.name}</td><td>{court.sports.map(sportName).join(', ')}</td>
      <td className="booking-reference">{court.id}</td><td>{mappings.length?mappings.map((mapping,i)=><div key={i}>{partnerNames[mapping.provider]} · {mapping.courtId}<small>Venue {mapping.venueId}</small></div>):'No partner mapping'}</td>
     </tr>;
    })}</tbody>
   </table></div>:<p className="empty">No courts or tables for this selection.</p>}
  </>}
 </section>;
}
