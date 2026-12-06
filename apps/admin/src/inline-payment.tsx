import {useEffect,useState} from 'react';
import {api} from './api';
import {PaymentFields,splitPayment} from './collections';
export type InlinePaymentDraft={mode:string;cash:string;reference:string;qrProfileId:string};
export function buildInlinePayment(amount:number,enabled:boolean,{mode,cash,reference,qrProfileId}:InlinePaymentDraft){
 if(mode==='later')return undefined;
 if(!enabled)throw Error('Enable collections tracking before recording a payment.');
 if(!Number.isSafeInteger(amount)||amount<0)throw Error('Check the charge and quantity.');
 const n=BigInt(amount);
 return splitPayment(mode,(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0'),cash,reference,qrProfileId);
}
export function useInlinePayment(propertyId:string,disabled:boolean,sport?:string,heading='Payment'){
 const [enabled,setEnabled]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[mode,setMode]=useState('later'),[cash,setCash]=useState(''),[reference,setReference]=useState(''),[qrProfileId,setQrProfileId]=useState('');
 useEffect(()=>{let live=true;setLoading(true);api('/properties/'+propertyId+'/collections/settings').then(r=>{if(live){setEnabled(r.enabled);setError('');}}).catch(()=>{if(live)setError('Payment tracking settings could not be loaded. Refresh the page.');}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[propertyId]);
 function draft(amount:number){return buildInlinePayment(amount,enabled,{mode,cash,reference,qrProfileId});}
 return{draft,enabled,reset:()=>{setMode('later');setCash('');setReference('');setQrProfileId('');},fields:<div className="inline-payment"><h3>{heading}</h3>{error&&<p role="alert" className="notice error">{error}</p>}{!loading&&!enabled&&<p className="notice">Payment recording is off. Ask an owner or manager to turn it on in Collections, then reopen this form.</p>}<PaymentFields propertyId={propertyId} sports={sport?[sport]:[]} mode={mode} setMode={setMode} cash={cash} setCash={setCash} reference={reference} setReference={setReference} qrProfileId={qrProfileId} setQrProfileId={setQrProfileId} disabled={disabled||loading||!enabled} allowLater/>{enabled&&<p className="muted">Choose Cash or UPI to record full payment now. Choose Record later if payment is still due. To record part of the payment, use Collections.</p>}</div>};
}
