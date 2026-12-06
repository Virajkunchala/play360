import {useEffect,useState,type Dispatch,type SetStateAction} from 'react';
import type {WalkInItem} from '../../../packages/contracts/src/walk-in-items';
import {rentalCharge} from '../../../packages/contracts/src/rental-charge';
import {api,minor,money} from './api';
import {PaymentFields} from './collections';
import {buildInlinePayment,type InlinePaymentDraft} from './inline-payment';

type Item={id:string;sku:string;name:string;available:number;version:number;saleMinor:number;active:boolean};
type Rate={itemId:string;sport:string;hourlyMinor:number;enabled:boolean;version:number};
export type WalkInItemDraft={
 id:string;kind:'sale'|'rental';itemId:string;quantity:string;unitPrice:string;
 item?:Item;rate?:Rate;payment:InlinePaymentDraft;
};

const maxItems=20;
function quantityOf(value:string){
 const count=Number(value);
 return /^\d+$/.test(value)&&Number.isInteger(count)&&count>=1&&count<=1000000?count:0;
}
function lineTotal(line:WalkInItemDraft,minutes:number){
 const quantity=quantityOf(line.quantity);
 if(!line.item||!quantity)return null;
 try{
  if(line.kind==='sale'){
   const total=minor(line.unitPrice)*quantity;
   return Number.isSafeInteger(total)?total:null;
  }
  return line.rate?rentalCharge(line.rate.hourlyMinor,minutes,quantity):null;
 }catch{return null;}
}

export function buildWalkInItems(drafts:WalkInItemDraft[],minutes:number,collectionsEnabled:boolean):WalkInItem[]{
 return drafts.map(line=>{
  if(!line.item)throw Error('Choose an item for each row or remove the empty row.');
  const quantity=quantityOf(line.quantity);
  if(!quantity)throw Error('Enter a valid quantity for '+line.item.name+'.');
  if(line.kind==='sale'){
   const unitMinor=minor(line.unitPrice);
   if(unitMinor<line.item.saleMinor)throw Error(line.item.name+' must be at least '+money(line.item.saleMinor)+' each.');
   const total=unitMinor*quantity;
   if(!Number.isSafeInteger(total))throw Error('The sale charge is too large.');
   return{kind:'sale',itemId:line.item.id,quantity,expectedVersion:line.item.version,unitMinor,
    payment:buildInlinePayment(total,collectionsEnabled,line.payment)};
  }
  if(!line.rate)throw Error(line.item.name+' needs an enabled rental rate for this court.');
  const total=lineTotal(line,minutes);
  if(total===null)throw Error('Check the rental charge for '+line.item.name+'.');
  return{kind:'rental',itemId:line.item.id,quantity,expectedVersion:line.rate.version,
   payment:buildInlinePayment(total,collectionsEnabled,line.payment)};
 });
}

export function WalkInItems({propertyId,sports,minutes,drafts,setDrafts,disabled,collectionsEnabled}:{
 propertyId:string;sports:string[];minutes:number;drafts:WalkInItemDraft[];setDrafts:Dispatch<SetStateAction<WalkInItemDraft[]>>;
 disabled:boolean;collectionsEnabled:boolean;
}){
 const [open,setOpen]=useState(false);
 const [opened,setOpened]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [enabled,setEnabled]=useState(false);
 const [items,setItems]=useState<Item[]>([]);
 const [rates,setRates]=useState<Rate[]>([]);
 const [revision,setRevision]=useState(0);
 const root='/properties/'+propertyId;
 const canRent=sports.some(sport=>sport==='badminton'||sport==='table_tennis');

 useEffect(()=>{
  if(!opened)return;
  let live=true;
  setBusy(true);
  setError('');
  const rentalRates=canRent?api<{rates:Rate[]}>(root+'/equipment/rates'):Promise.resolve({rates:[]});
  Promise.all([api<{items:Item[];settings:{enabled:boolean}}>(root+'/goods?limit=100'),rentalRates])
   .then(([goods,rentals])=>{
    if(!live)return;
    const active=goods.items.filter(item=>item.active);
    const applicable=rentals.rates.filter(rate=>rate.enabled&&sports.includes(rate.sport));
    setItems(active);
    setRates(applicable);
    setEnabled(goods.settings.enabled);
    setDrafts(previous=>previous.map(line=>({...line,item:active.find(item=>item.id===line.itemId),
     rate:applicable.find(rate=>rate.itemId===line.itemId)})));
   })
   .catch(reason=>{if(live)setError(reason instanceof Error?reason.message:'Items could not be loaded.');})
   .finally(()=>{if(live)setBusy(false);});
  return()=>{live=false;};
 },[opened,root,canRent,sports,revision,setDrafts]);

 function update(id:string,values:Partial<WalkInItemDraft>){
  setDrafts(previous=>previous.map(line=>line.id===id?{...line,...values}:line));
 }
 function add(kind:WalkInItemDraft['kind']){
  setDrafts(previous=>[...previous,{id:crypto.randomUUID(),kind,itemId:'',quantity:'1',unitPrice:'',
   payment:{mode:'later',cash:'',reference:'',qrProfileId:''}}]);
 }
 function selectItem(line:WalkInItemDraft,id:string){
  const item=items.find(entry=>entry.id===id);
  update(line.id,{itemId:id,item,unitPrice:item?String(item.saleMinor/100):'',rate:rates.find(rate=>rate.itemId===id)});
 }

 const locked=disabled||busy;
 return <details className="booking-items walk-in-items" open={open} onToggle={event=>{
  setOpen(event.currentTarget.open);
  if(event.currentTarget.open)setOpened(true);
 }}>
  <summary>Items and rentals{drafts.length?' ('+drafts.length+')':''}</summary>
  {open&&<>
   {busy&&<p role="status">Loading items…</p>}
   {error&&<p role="alert" className="notice error">{error}</p>}
   {!busy&&!error&&!enabled&&<p className="notice">Enable goods transactions in Stock &amp; goods to add items.</p>}
   {collectionsEnabled&&drafts.length>0&&<p className="muted">Set each item payment separately. The court payment covers the court only.</p>}
   <div className="button-row">
    <button type="button" className="secondary" disabled={locked||!enabled||!!error||drafts.length>=maxItems} onClick={()=>add('sale')}>Add item to sell</button>
    <button type="button" className="secondary" disabled={locked||!enabled||!!error||!canRent||drafts.length>=maxItems} onClick={()=>add('rental')}>Add rental</button>
    {(drafts.length>0||error)&&<button type="button" className="secondary" disabled={locked} onClick={()=>setRevision(value=>value+1)}>Refresh items</button>}
   </div>
   {drafts.map((line,index)=>{
    const heading=(line.kind==='sale'?'Sale':'Rental')+' '+(index+1);
    const total=lineTotal(line,minutes);
    const setPayment=(payment:Partial<InlinePaymentDraft>)=>update(line.id,{payment:{...line.payment,...payment}});
    return <fieldset key={line.id} className="walk-in-item">
     <legend>{heading}</legend>
     <div className="form-grid">
      <label>Item<select aria-label={heading+' item'} disabled={locked} value={line.itemId} onChange={event=>selectItem(line,event.target.value)}>
       <option value="">Choose an item</option>
       {items.map(item=><option key={item.id} value={item.id}>{item.name} · {item.available} available</option>)}
      </select></label>
      <label>Quantity<input type="number" min="1" max="1000000" disabled={locked} value={line.quantity}
       onChange={event=>update(line.id,{quantity:event.target.value})}/></label>
      {line.kind==='sale'&&<label>Unit sale price (₹)<input inputMode="decimal" disabled={locked} value={line.unitPrice}
       onChange={event=>update(line.id,{unitPrice:event.target.value})}/></label>}
     </div>
     {line.kind==='rental'&&line.item&&!line.rate&&<p className="muted">This item needs an enabled rental rate for this court.</p>}
     {total!==null&&<p className="quote">{line.kind==='rental'?minutes+' booked minutes':'Sale total'}<strong>{money(total)}</strong></p>}
     {collectionsEnabled&&line.item&&<details className="walk-in-item-payment">
      <summary>Payment for {heading.toLowerCase()}</summary>
      <PaymentFields propertyId={propertyId} mode={line.payment.mode} setMode={mode=>setPayment({mode})}
       cash={line.payment.cash} setCash={cash=>setPayment({cash})} reference={line.payment.reference} setReference={reference=>setPayment({reference})}
       qrProfileId={line.payment.qrProfileId} setQrProfileId={qrProfileId=>setPayment({qrProfileId})} disabled={locked} allowLater/>
     </details>}
     <button type="button" className="secondary" aria-label={'Remove '+heading.toLowerCase()} disabled={disabled}
      onClick={()=>setDrafts(previous=>previous.filter(entry=>entry.id!==line.id))}>Remove</button>
    </fieldset>;
   })}
  </>}
 </details>;
}
