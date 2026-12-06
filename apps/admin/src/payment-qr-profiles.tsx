import {useEffect,useRef,useState,type ChangeEvent,type FormEvent} from 'react';
import {api,ApiError} from './api';

type Profile={id:string;name:string;imageData:string;sportKeys:string[];generalDefault:boolean;enabled:boolean;version:number};
const sportLabels=[
 {key:'badminton',label:'Badminton'}, {key:'cricket',label:'Cricket / Turf'},
 {key:'table_tennis',label:'Table Tennis'}, {key:'snooker',label:'Snooker'},
];
const messages:Record<string,string>={
 UPI_QR_IMAGE_INVALID:'Choose a valid PNG or JPEG image up to 500 KB.',
 UPI_QR_PROFILE_CHANGED:'This QR profile changed. Refresh the page and try again.',
 PAYLOAD_TOO_LARGE:'Choose a QR image up to 500 KB.',
};

export function PaymentQrProfiles({propertyId,act,busy,done}:{propertyId:string;act:(task:()=>Promise<void>)=>Promise<unknown>;busy:boolean;done:(v:string)=>void}){
 const [profiles,setProfiles]=useState<Profile[]|null>(null),[error,setError]=useState('');
 const [name,setName]=useState(''),[imageData,setImageData]=useState(''),[sportKeys,setSportKeys]=useState<string[]>([]);
 const [generalDefault,setGeneralDefault]=useState(false),[enabled,setEnabled]=useState(true),[editing,setEditing]=useState<Profile|null>(null);
 const [reading,setReading]=useState(false),[fileError,setFileError]=useState('');
 const fileInput=useRef<HTMLInputElement>(null);
 const path='/properties/'+propertyId+'/payment-qr-profiles';

 useEffect(()=>{
  let active=true;
  api<{profiles:Profile[]}>(path).then(result=>{if(active)setProfiles(result.profiles);})
   .catch(()=>{if(active)setError('QR codes could not be loaded. Refresh the page to retry.');});
  return()=>{active=false;};
 },[path]);

 function edit(profile:Profile|null){
  setEditing(profile);setName(profile?.name??'');setImageData(profile?.imageData??'');
  setSportKeys(profile?.sportKeys??[]);setGeneralDefault(profile?.generalDefault??false);setEnabled(profile?.enabled??true);
  setError('');setFileError('');
  if(fileInput.current)fileInput.current.value='';
 }

 function selectImage(event:ChangeEvent<HTMLInputElement>){
  const image=event.target.files?.[0];
  setFileError('');
  if(!image)return;
  if(!['image/png','image/jpeg'].includes(image.type)||!image.size||image.size>500000){
   setFileError('Choose a PNG or JPEG image up to 500 KB.');
   event.target.value='';
   return;
  }
  setReading(true);
  const reader=new FileReader();
  reader.onload=()=>setImageData(String(reader.result));
  reader.onerror=()=>setFileError('This image could not be opened. Choose it again.');
  reader.onloadend=()=>setReading(false);
  reader.readAsDataURL(image);
 }

 async function save(event:FormEvent){
  event.preventDefault();
  setError('');
  if(!imageData){setFileError('Choose a QR image.');return;}
  await act(async()=>{
   let saved:Profile;
   try{
    saved=await api<Profile>(path,'PUT',{...(editing?{id:editing.id}:{}),expectedVersion:editing?.version??0,name,imageData,sportKeys,generalDefault,enabled});
   }catch(e){
    setError((e instanceof ApiError&&messages[e.code])||'Could not save this UPI QR code. Try again.');
    return;
   }
   setProfiles(current=>[...(current??[]).filter(profile=>profile.id!==saved.id),saved]);
   edit(null);
   done('UPI QR code saved.');
   try{setProfiles((await api<{profiles:Profile[]}>(path)).profiles);}
   catch{setError('The QR code was saved. Refresh the page for the latest list.');}
  });
 }

 return <details className="panel qr-profiles">
  <summary>UPI QR codes</summary>
  <p className="muted">Upload the QR images staff can display when taking UPI payments.</p>
  {error&&<p role="alert" className="notice error">{error}</p>}
  {profiles?.map(profile=><div key={profile.id} className="staff-row">
   <div><strong>{profile.name}</strong><small>{profile.enabled?'Enabled':'Disabled'}{profile.generalDefault?' · General QR':''}</small></div>
   <button type="button" className="secondary" disabled={busy||reading} onClick={()=>edit(profile)}>Edit {profile.name}</button>
  </div>)}
  <form onSubmit={save}>
   <fieldset disabled={busy||reading||profiles===null}>
    <legend>{editing?'Edit QR code':'Add QR code'}</legend>
    <label>QR name<input required maxLength={80} value={name} onChange={event=>setName(event.target.value)} placeholder="For example, Badminton QR"/></label>
    <label>QR image<input ref={fileInput} required={!editing} type="file" accept="image/png,image/jpeg" onChange={selectImage}/></label>
    {fileError&&<p role="alert" className="notice error">{fileError}</p>}
    {imageData&&<img className="payment-qr" src={imageData} alt="QR preview"/>}
    <fieldset className="qr-sport-options">
     <legend>Sports</legend>
     {sportLabels.map(({key,label})=><label key={key}><input type="checkbox" checked={sportKeys.includes(key)} onChange={event=>setSportKeys(current=>event.target.checked?[...current,key]:current.filter(value=>value!==key))}/>{label}</label>)}
    </fieldset>
    <label className="qr-checkbox"><input type="checkbox" checked={generalDefault} onChange={event=>setGeneralDefault(event.target.checked)}/>Use as the general QR for memberships, goods and rentals</label>
    <label className="qr-checkbox"><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/>QR code is available to staff</label>
    <div className="button-row">
     <button disabled={!!fileError}>Save QR code</button>
     {editing&&<button type="button" className="secondary" onClick={()=>edit(null)}>Cancel edit</button>}
    </div>
   </fieldset>
  </form>
 </details>;
}
