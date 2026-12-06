import {z} from 'zod';
import {splitSchema} from './collections';

const item=z.object({
 itemId:z.uuid(),
 quantity:z.number().int().min(1).max(1000000),
 expectedVersion:z.number().int().positive(),
 payment:splitSchema.optional(),
}).strict();

export const walkInItemsSchema=z.array(z.discriminatedUnion('kind',[
 item.extend({kind:z.literal('sale'),unitMinor:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)}),
 item.extend({kind:z.literal('rental')}),
])).min(1).max(20);

export type WalkInItem=z.infer<typeof walkInItemsSchema>[number];
