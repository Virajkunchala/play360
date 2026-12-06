import {useEffect,useState,type ComponentType,type InputHTMLAttributes,type ReactNode} from 'react';
import {useInlinePayment} from './inline-payment';
import {api,ApiError,minor,money,today} from './api';

type Item={id:string;sku:string;name:string;unit:string;saleMinor:number;available:number;active:boolean;version:number};
type Rate={itemId:string;sport:string;hourlyMinor:number;enabled:boolean;version:number};
type Booking={operationId:string;resourceId:string;minutes:number};
type Mode='sale'|'rental';
type Payment=ReturnType<ReturnType<typeof useInlinePayment>['draft']>;
type CommonEntry={reference:string;itemId:string;quantity:number;expectedVersion:number;payment:Payment};
type Entry=
 |{mode:'sale';body:CommonEntry&{kind:'sale';unitMinor:number;businessDate:string}}
 |{mode:'rental';body:CommonEntry&{operationId:string;resourceId:string;date:string}};
type Props={
 propertyId:string;operationId:string;resourceId:string;bookingDate:string;busy:boolean;
 act:(task:()=>Promise<void>)=>Promise<string|void>;onPendingChange:(pending:boolean)=>void;
 Form:ComponentType<{children:ReactNode;onSubmit:()=>void|Promise<string|void>}>;
 Field:ComponentType<InputHTMLAttributes<HTMLInputElement>&{label:string}>;
};

export function BookingItems({propertyId,operationId,resourceId,bookingDate,busy,act,onPendingChange,Form,Field}:Props){
 const root='/properties/'+propertyId;
 const [mode,setMode]=useState<Mode|null>(null);
 const [loading,setLoading]=useState(false);
 const [loadError,setLoadError]=useState('');
 const [message,setMessage]=useState('');
 const [revision,setRevision]=useState(0);
 const [items,setItems]=useState<Item[]>([]);
 const [enabled,setEnabled]=useState(false);
 const [rates,setRates]=useState<Rate[]>([]);
 const [booking,setBooking]=useState<Booking|null>(null);
 const [itemId,setItemId]=useState('');
 const [quantity,setQuantity]=useState('1');
 const [unitPrice,setUnitPrice]=useState('');
 const [attempt,setAttempt]=useState<Entry|null>(null);
 const payment=useInlinePayment(propertyId,busy||!!attempt);
 const selected=items.find(item=>item.id===itemId);
 const rate=rates.find(value=>value.itemId===itemId&&value.enabled);
 const parsedQuantity=/^\d+$/.test(quantity)?Number(quantity):0;
 const count=Number.isSafeInteger(parsedQuantity)&&parsedQuantity>0?parsedQuantity:0;
 const rentalTotal=rate&&booking&&count
  ? Number((BigInt(rate.hourlyMinor)*BigInt(booking.minutes)*BigInt(count)+30n)/60n)
  : null;
 const locked=busy||!!attempt;

 useEffect(()=>{
  if(!mode)return;
  let current=true;
  setLoading(true);
  setLoadError('');
  const rentals=mode==='rental'
   ? Promise.all([
    api<{rates:Rate[]}>(root+'/equipment/rates'),
    api<{bookings:Booking[]}>(root+'/equipment/bookings?date='+bookingDate),
   ])
   : Promise.resolve(null);
  Promise.all([api<{items:Item[];settings:{enabled:boolean}}>(root+'/goods?limit=100'),rentals])
   .then(([goods,rentalData])=>{
    if(!current)return;
    setItems(goods.items.filter(item=>item.active));
    setEnabled(goods.settings.enabled);
    setRates(rentalData?.[0].rates??[]);
    setBooking(rentalData?.[1].bookings.find(value=>value.operationId===operationId&&value.resourceId===resourceId)??null);
   })
   .catch(error=>{if(current)setLoadError(error instanceof Error?error.message:'Items could not be loaded.');})
   .finally(()=>{if(current)setLoading(false);});
  return()=>{current=false;};
 },[root,mode,operationId,resourceId,bookingDate,revision]);
 useEffect(()=>{onPendingChange(!!attempt);return()=>onPendingChange(false);},[attempt,onPendingChange]);

 function choose(id:string){
  setItemId(id);
  const item=items.find(value=>value.id===id);
  setUnitPrice(item?String(item.saleMinor/100):'');
 }
 function chooseMode(next:Mode){
  if(mode===next)return;
  setMessage('');
  choose('');
  setQuantity('1');
  payment.reset();
  setLoading(true);
  setMode(next);
 }
 function buildEntry():Entry {
  if(!selected||!count)throw Error('Choose an item and enter a valid quantity.');
  if(mode==='sale'){
   const price=minor(unitPrice);
   return{mode:'sale',body:{reference:'BOOKING-SALE-'+crypto.randomUUID(),itemId,expectedVersion:selected.version,
    kind:'sale',quantity:count,unitMinor:price,businessDate:today(),payment:payment.draft(price*count)}};
  }
  if(!rate||!booking||rentalTotal===null)throw Error('Choose an item with an enabled rental rate for this booking.');
  return{mode:'rental',body:{reference:'BOOKING-RENTAL-'+crypto.randomUUID(),itemId,operationId,resourceId,date:bookingDate,
   quantity:count,expectedVersion:rate.version,payment:payment.draft(rentalTotal)}};
 }
 async function save(){
  const entry=attempt??buildEntry();
  setAttempt(entry);
  setMessage('');
  const sale=entry.mode==='sale';
  try{
   const result=await api<{totalMinor:number;replay:boolean}>(root+(sale?'/goods/transactions':'/equipment/rentals'),'POST',entry.body);
   setAttempt(null);
   payment.reset();
   setQuantity('1');
   choose('');
   setRevision(value=>value+1);
   setMessage((sale?(result.replay?'Original goods sale recovered.':'Goods sale recorded.'):
    (result.replay?'Original equipment issue recovered.':'Equipment issued.'))+
    ' '+money(result.totalMinor)+(entry.body.payment?' paid.':' charged.'));
  }catch(error){
   if(error instanceof ApiError&&error.status>=400&&error.status<500)setAttempt(null);
   throw error;
  }
 }

 return <section className="booking-items" aria-label="Booking accessories">
  <div className="button-row">
   <button type="button" className={mode==='sale'?'':'secondary'} aria-pressed={mode==='sale'}
    disabled={locked} onClick={()=>chooseMode('sale')}>Sell items</button>
   <button type="button" className={mode==='rental'?'':'secondary'} aria-pressed={mode==='rental'}
    disabled={locked} onClick={()=>chooseMode('rental')}>Rent equipment</button>
  </div>
  {message&&<p role="status" className="notice">{message}</p>}
  {mode&&loading&&<p role="status">Loading items…</p>}
  {mode&&loadError&&<div><p role="alert" className="notice error">{loadError}</p>
   <button type="button" className="secondary" disabled={locked||loading} onClick={()=>setRevision(value=>value+1)}>Retry loading items</button></div>}
  {mode&&!loading&&!loadError&&<>
   {!enabled&&<p className="notice">Goods transactions are off. Ask an owner or manager to enable them in Stock &amp; goods.</p>}
   {mode==='rental'&&!booking&&<p className="notice">Equipment rental is unavailable for this booking.</p>}
   <Form onSubmit={()=>act(save)}>
    <label>Item<select aria-label="Booking item" required value={itemId} disabled={locked} onChange={event=>choose(event.target.value)}>
     <option value="">Choose an item</option>
     {items.map(item=><option key={item.id} value={item.id}>{item.sku} · {item.name} · {item.available} available</option>)}
    </select></label>
    {selected&&<p className="quote">{selected.name}<strong>{selected.available} {selected.unit} available</strong></p>}
    <div className="form-grid">
     <Field label="Quantity" type="number" required min="1" max="1000000" disabled={locked}
      value={quantity} onChange={event=>setQuantity(event.target.value)}/>
     {mode==='sale'&&<Field label="Unit sale price (₹)" inputMode="decimal" required disabled={locked}
      value={unitPrice} onChange={event=>setUnitPrice(event.target.value)}/>}
    </div>
    {mode==='sale'&&selected&&<p className="muted">Minimum {money(selected.saleMinor)} each. The sale is recorded today.</p>}
    {mode==='rental'&&booking&&rate&&<p className="quote">
     {booking.minutes} booked minutes · {money(rate.hourlyMinor)} / hour
     <strong>{rentalTotal===null?'—':money(rentalTotal)}</strong>
    </p>}
    {mode==='rental'&&booking&&selected&&!rate&&<p className="notice">This item needs an enabled rental rate. Set it up in Stock &amp; goods.</p>}
    {payment.fields}
    <button disabled={busy||(!attempt&&(!enabled||!selected||(mode==='rental'&&(!booking||!rate))))}>
     {attempt?'Retry original entry':mode==='sale'?'Record goods sale':'Issue rental equipment'}
    </button>
   </Form>
  </>}
 </section>;
}
