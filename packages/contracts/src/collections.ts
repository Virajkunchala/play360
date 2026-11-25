import {z} from 'zod';
const amount=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const splitSchema=z.object({cashMinor:amount,upiMinor:amount,upiReference:z.string().trim().max(100).optional()}).strict().refine(v=>Number.isSafeInteger(v.cashMinor+v.upiMinor));
export const collectionSchema=z.object({reference:z.string().trim().min(1).max(64),targetKind:z.enum(['walk_in','goods_sale','rental','membership']),targetId:z.uuid(),direction:z.enum(['collection','refund','reversal']).default('collection'),originalId:z.uuid().optional(),cashMinor:amount,upiMinor:amount,upiReference:z.string().trim().max(100).optional(),reason:z.string().trim().max(500).default('')}).strict().refine(v=>Number.isSafeInteger(v.cashMinor+v.upiMinor)&&v.cashMinor+v.upiMinor>0);
export const closingSchema=z.object({expectedVersion:z.number().int().min(0).default(0),openingMinor:amount,countedMinor:amount,handoverMinor:amount,note:z.string().trim().max(500).default('')}).strict();
