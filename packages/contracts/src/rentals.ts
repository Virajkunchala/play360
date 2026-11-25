import {splitSchema} from './collections';
import {z} from 'zod';
const reference=z.string().trim().min(1).max(64);
export const rentalRateSchema=z.object({itemId:z.uuid(),sport:z.enum(['badminton','table_tennis']),hourlyMinor:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),enabled:z.boolean(),expectedVersion:z.number().int().min(0)}).strict();
export const rentalIssueSchema=z.object({reference,itemId:z.uuid(),operationId:z.uuid(),resourceId:z.string().min(1).max(64),date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),quantity:z.number().int().min(1).max(1000000),expectedVersion:z.number().int().positive(),payment:splitSchema.optional()}).strict();
export const rentalReturnSchema=z.object({reference,quantity:z.number().int().min(1).max(1000000)}).strict();
export type RentalRate=z.infer<typeof rentalRateSchema>;
export type RentalIssue=z.infer<typeof rentalIssueSchema>;
export type RentalReturn=z.infer<typeof rentalReturnSchema>;
// Proportional booked minutes; round the final line once to the nearest paise.
export function rentalCharge(hourlyMinor:number,minutes:number,quantity:number){const total=(BigInt(hourlyMinor)*BigInt(minutes)*BigInt(quantity)+30n)/60n;if(total>BigInt(Number.MAX_SAFE_INTEGER))throw new RangeError('RENTAL_AMOUNT_TOO_LARGE');return Number(total);}
