import { z } from 'zod';

export const opaqueId = z.string().min(1).max(64);
export const kmSlotSchema = z.object({
  court_id:opaqueId, date:z.string().min(1), start_time:z.string().min(1), end_time:z.string().min(1),
});
export function amountMinor(value:number):number {
  const text=String(value);
  if (!Number.isFinite(value) || !/^\d+(\.\d{1,2})?$/.test(text)) throw new Error('Invalid money');
  const [whole,fraction='']=text.split('.');
  const result=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'));
  if (result>BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Money out of range');
  return Number(result);
}
const money=z.number().refine(value=>{try{amountMinor(value);return true;}catch{return false;}});
export const kmBookingSchema=z.object({
  km_booking_ref:opaqueId, venue_id:opaqueId,
  slots:z.array(kmSlotSchema).min(1).max(100),
  customer:z.object({name:z.string().min(1).max(200),mobile:z.string().regex(/^\+[1-9]\d{7,14}$/),email:z.string().email().max(254).nullish()}),
  payment:z.object({collected_by:z.literal('khelomore'),amount:money,currency:z.literal('INR').default('INR')}),
});
export const kmBlocksSchema=z.object({venue_id:opaqueId,reason:z.string().max(1000).nullish(),slots:z.array(kmSlotSchema).min(1).max(100)});
export const kmReleaseSchema=z.object({venue_id:opaqueId,slots:z.array(kmSlotSchema.extend({block_id:z.string().min(1).max(20).nullish()})).min(1).max(100)});
export const kmCancelSchema=z.object({reason:z.string().max(1000).nullish()});
export type KmSlot=z.infer<typeof kmSlotSchema>;
export type KmBooking=z.infer<typeof kmBookingSchema>;
export type KmBlocks=z.infer<typeof kmBlocksSchema>;
export type KmRelease=z.infer<typeof kmReleaseSchema>;

