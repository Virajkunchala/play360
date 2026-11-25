import {z} from 'zod';
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/),time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const salesRuleSchema=z.object({id:z.uuid(),kind:z.enum(['weekly','date']),resourceIds:z.array(z.string().min(1).max(64)).max(100),weekdays:z.array(z.number().int().min(0).max(6)).max(7),from:date.nullable(),to:date.nullable(),startTime:time,endTime:time,action:z.enum(['open','closed']),reason:z.string().trim().min(1).max(500)}).strict();
export const salesPolicySchema=z.object({expectedVersion:z.number().int().min(0),reason:z.string().trim().min(1).max(500),rules:z.array(salesRuleSchema).max(100)}).strict();
export type SalesRule=z.infer<typeof salesRuleSchema>;
