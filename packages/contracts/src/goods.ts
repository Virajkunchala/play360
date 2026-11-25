import {splitSchema} from './collections';
import {z} from 'zod';
const money=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const goodsItemSchema=z.object({id:z.uuid(),expectedVersion:z.number().int().min(0),sku:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/),name:z.string().trim().min(1).max(160),category:z.string().trim().min(1).max(80),unit:z.string().trim().min(1).max(24),saleMinor:money,reorderLevel:z.number().int().min(0).max(1000000000),active:z.boolean(),openingQuantity:z.number().int().min(0).max(1000000).default(0)}).strict();
export const goodsCommandSchema=z.object({reference:z.string().trim().min(1).max(64),itemId:z.uuid(),expectedVersion:z.number().int().positive(),kind:z.enum(['purchase','sale','adjustment']),quantity:z.number().int().min(-1000000).max(1000000).refine(n=>n!==0),unitMinor:money,businessDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),supplier:z.string().trim().max(160).default(''),invoice:z.string().trim().max(100).default(''),reason:z.string().trim().max(500).default(''),payment:splitSchema.optional()}).strict().superRefine((v,c)=>{if(v.payment&&v.kind!=='sale')c.addIssue({code:'custom',message:'Payment applies to sales only'});if(v.kind!=='adjustment'&&v.quantity<1)c.addIssue({code:'custom',message:'Positive quantity required'});if(v.kind==='adjustment'&&(!v.reason||v.unitMinor!==0))c.addIssue({code:'custom',message:'Adjustment needs reason and zero price'});});
export type GoodsItemInput=z.infer<typeof goodsItemSchema>;
export type GoodsCommand=z.infer<typeof goodsCommandSchema>;
export const goodsHeaders=['sku','name','category','unit','sale_price_inr','reorder_level','opening_quantity','active'];
export function parseGoodsCsv(csv:string):string[][]{
 const rows:string[][]=[];let row:string[]=[],value='',quoted=false,closed=false;
 csv=csv.replace(/^\uFEFF/,'');
 for(let i=0;i<csv.length;i++){const ch=csv[i]!;
  if(quoted){if(ch==='"'){if(csv[i+1]==='"'){value+='"';i++;}else{quoted=false;closed=true;}}else value+=ch;continue;}
  if(ch==='"'){if(value||closed)throw new Error('Invalid CSV quote');quoted=true;continue;}
  if(ch===','||ch==='\n'||ch==='\r'){row.push(value);value='';closed=false;if(ch!==','){if(ch==='\r'&&csv[i+1]==='\n')i++;if(row.some(x=>x!==''))rows.push(row);row=[];if(rows.length>101)throw new Error('Maximum 100 items per import');}continue;}
  if(closed)throw new Error('Unexpected text after CSV quote');value+=ch;
 }
 if(quoted)throw new Error('Unclosed CSV quote');row.push(value);if(row.some(x=>x!==''))rows.push(row);if(rows.length>101)throw new Error('Maximum 100 items per import');return rows;
}
export function csvPrice(value:string):number{
 if(!/^\d+(\.\d{1,2})?$/.test(value))throw new Error('Invalid price');const [whole,fraction='']=value.split('.');const amount=BigInt(whole!)*100n+BigInt(fraction.padEnd(2,'0'));if(amount>BigInt(Number.MAX_SAFE_INTEGER))throw new Error('Price too large');return Number(amount);
}
export function goodsCsvCell(value:unknown):string{let text=String(value??'');if(/^[\s]*[=+\-@]/.test(text)||/^[\t\r]/.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';}
export function decimalMinor(value:unknown):string{const n=BigInt(String(value));return(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');}
