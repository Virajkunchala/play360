import {test} from 'node:test';
import assert from 'node:assert/strict';
import {playoOrderCreate,playoDirectCreate,playoOrderIds,playoCancel,playoMap} from '../../packages/contracts/src/playo';
const entry={courtId:'C',date:'2026-12-12',startTime:'06:00:00',price:600,paidAtPlayo:600};
test('Playo keeps order IDs string, direct IDs safe integer and ignores unknown fields',()=>{
  const order=playoOrderCreate.parse({venueId:'V',userName:'Test',orders:[{...entry,playoOrderId:'001',extra:1}],extra:1});
  assert.equal(order.orders[0]!.playoOrderId,'001');assert.equal(order.orders[0]!.endTime,undefined);
  assert.ok(!('extra' in order));assert.ok(!('extra' in order.orders[0]!));
  assert.throws(()=>playoOrderCreate.parse({...order,orders:[{...entry,playoOrderId:1}]}));
  assert.throws(()=>playoDirectCreate.parse({venueId:'V',userName:'Test',bookings:[{...entry,playoOrderId:'1'}]}));
  assert.throws(()=>playoDirectCreate.parse({venueId:'V',userName:'Test',bookings:[{...entry,playoOrderId:Number.MAX_SAFE_INTEGER+1}]}));
});
test('Playo confirmation/map keys and refund fields follow supplied contract',()=>{
  assert.deepEqual(playoOrderIds.parse({orderIds:['O']}),{orderIds:['O']});
  assert.throws(()=>playoOrderIds.parse({bookingIds:['O']}));
  assert.throws(()=>playoCancel.parse({bookingIds:[{externalBookingId:'B',playoOrderId:'1'}]}));
  assert.equal(playoMap.parse({bookingIds:[{externalBookingId:'B',playoBookingId:'P'}]}).bookingIds[0]!.playoBookingId,'P');
});
