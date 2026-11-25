import {z} from 'zod';
import {amountMinor} from './khelomore';
const id=z.string().min(1).max(64);
const money=z.number().refine(value=>{try{amountMinor(value);return true;}catch{return false;}});
const fullTime=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/);
const entry=z.object({courtId:id,date:z.string().min(1),startTime:fullTime,endTime:fullTime.nullish(),price:money,paidAtPlayo:money,
  numTickets:z.number().int().positive().optional()});
const user={venueId:id,userName:z.string().min(1).max(200),userMobile:z.string().max(32).nullish(),userEmail:z.string().email().max(254).nullish()};
export const playoOrderCreate=z.object({...user,orders:z.array(entry.extend({playoOrderId:id})).min(1).max(100)});
export const playoDirectCreate=z.object({...user,bookings:z.array(entry.extend({playoOrderId:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),clubDiscount:money.optional()})).min(1).max(100)});
export const playoOrderIds=z.object({orderIds:z.array(id).min(1).max(100)});
export const playoCancel=z.object({bookingIds:z.array(z.object({playoOrderId:id,externalBookingId:id,price:money,refundAtPlayo:money})).min(1).max(100)});
export const playoMap=z.object({bookingIds:z.array(z.object({externalBookingId:id,playoBookingId:id})).min(1).max(100)});
export const playoSettings=z.object({holdSeconds:z.number().int().min(1).max(3600).optional(),missingEndTime:z.enum(['native_slot','require']),
  timezone:z.literal('Asia/Kolkata'),currency:z.literal('INR')});
export const playoId=id;
export type OrderCreate=z.infer<typeof playoOrderCreate>;
export type DirectCreate=z.infer<typeof playoDirectCreate>;
export type Cancel=z.infer<typeof playoCancel>;
export type Mapping=z.infer<typeof playoMap>;

