const WINDOW_MS=300_000;
type Counts={requests:number;clientErrors:number;serverErrors:number;aborted:number};
type Bucket=Counts&{routes:Map<string,Counts>};
type Sample={at:number;ms:number;route:string;status:number};
const empty=():Counts=>({requests:0,clientErrors:0,serverErrors:0,aborted:0});
export function percentile(values:number[],fraction:number){if(!values.length)return null;const sorted=[...values].sort((a,b)=>a-b);return Math.round(sorted[Math.max(0,Math.ceil(sorted.length*fraction)-1)]!*10)/10;}
export class RequestMetrics{
 private buckets=new Map<number,Bucket>();private samples:Sample[]=[];private routes=new Set<string>();private started=Date.now();
 record(method:string,template:string|undefined,status:number,ms:number,at=Date.now()){
  if(template?.startsWith('/staff/developer'))return;
  if(!template&&status<400)return; // Static files are served before the API router.
  const verb=['GET','POST','PUT','PATCH','DELETE','OPTIONS','HEAD'].includes(method)?method:'OTHER';
  let route=template?verb+' '+template.slice(0,180):verb+' unmatched';
  if(!this.routes.has(route)){if(this.routes.size>=100)route='OTHER routes';else this.routes.add(route);}
  this.prune(at);const key=Math.floor(at/1000);let bucket=this.buckets.get(key);if(!bucket){bucket={...empty(),routes:new Map()};this.buckets.set(key,bucket);}
  let r=bucket.routes.get(route);if(!r){r=empty();bucket.routes.set(route,r);}for(const count of [bucket,r]){count.requests++;if(status>=400&&status<500)count.clientErrors++;if(status>=500)count.serverErrors++;if(status===499)count.aborted++;}
  if(Number.isFinite(ms)&&ms>=0){this.samples.push({at,ms,route,status});if(this.samples.length>5000)this.samples.splice(0,this.samples.length-5000);}
 }
 private prune(now:number){for(const key of this.buckets.keys())if(key*1000<now-WINDOW_MS)this.buckets.delete(key);this.samples=this.samples.filter(s=>s.at>=now-WINDOW_MS);}
 view(now=Date.now()){
  this.prune(now);const totals=empty(),routes=new Map<string,Counts>();let peakRps=0;
  for(const b of this.buckets.values()){for(const k of Object.keys(totals) as (keyof Counts)[])totals[k]+=b[k];peakRps=Math.max(peakRps,b.requests);for(const [name,c]of b.routes){const r=routes.get(name)??empty();for(const k of Object.keys(r) as (keyof Counts)[])r[k]+=c[k];routes.set(name,r);}}
  const elapsed=Math.max(1,Math.min(300,(now-this.started)/1000));
  return{windowSeconds:300,observedSeconds:Math.round(elapsed),...totals,averageRps:Math.round(totals.requests/elapsed*100)/100,peakRps,latencySamples:this.samples.length,p95Ms:percentile(this.samples.map(s=>s.ms),.95),successfulP95Ms:percentile(this.samples.filter(s=>s.status<400).map(s=>s.ms),.95),routes:[...routes.entries()].map(([route,c])=>{const samples=this.samples.filter(s=>s.route===route);return{route,...c,samples:samples.length,p95Ms:percentile(samples.map(s=>s.ms),.95),successfulP95Ms:percentile(samples.filter(s=>s.status<400).map(s=>s.ms),.95)};}).sort((a,b)=>b.requests-a.requests)};
 }
}
