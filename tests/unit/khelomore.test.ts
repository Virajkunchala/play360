import {test} from 'node:test';
import assert from 'node:assert/strict';
import {amountMinor,kmBookingSchema} from '../../packages/contracts/src/khelomore';
test('KheloMore money converts decimal INR without floating point multiplication drift',()=>{
  assert.equal(amountMinor(.29),29);assert.equal(amountMinor(1200.01),120001);
  assert.throws(()=>amountMinor(1.001));assert.throws(()=>amountMinor(-1));assert.throws(()=>amountMinor(Number.MAX_SAFE_INTEGER));
});
test('unknown nested fields are ignored; required payment/customer fields remain required',()=>{
  const input={venue_id:'V',km_booking_ref:'REF',extra:'ignored',slots:[{court_id:'C',date:'2026-12-12',start_time:'06:00',end_time:'07:00',extra:1}],
    customer:{name:'Synthetic',mobile:'+919999999999',email:null,extra:1},payment:{collected_by:'khelomore',amount:1,currency:'INR',extra:1}};
  const parsed=kmBookingSchema.parse(input);
  assert.ok(!('extra' in parsed));assert.ok(!('extra' in parsed.customer));assert.ok(!('extra' in parsed.slots[0]!));
  assert.throws(()=>kmBookingSchema.parse({...input,payment:{amount:1}}));
  assert.equal(kmBookingSchema.parse({...input,payment:{collected_by:'khelomore',amount:1}}).payment.currency,'INR');
  for(const currency of ['USD','',null])assert.throws(()=>kmBookingSchema.parse({...input,payment:{...input.payment,currency}}));
});
