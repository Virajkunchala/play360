import {useEffect,useState} from 'react';
import {api,ApiError} from './api';
const bytes=(n:number|null|undefined)=>n==null?'Unavailable':n>=1073741824?(n/1073741824).toFixed(2)+' GB':(n/1048576).toFixed(1)+' MB';
const number=(n:number|null|undefined,suffix='')=>n==null?'Collecting / unavailable':n.toLocaleString('en-IN')+suffix;
const duration=(n:number)=>Math.floor(n/86400)+'d '+Math.floor(n%86400/3600)+'h '+Math.floor(n%3600/60)+'m';
export type OperationsSection = 'alerts' | 'reconciliation';
type OperationsLinks = { propertyName: string; open: (section: OperationsSection) => void };
type PartnerActivity = {
 provider: 'khelomore' | 'playo';
 requests: number;
 serverErrors: number;
 aborted: number;
 lastSuccessfulBookingAt: string | null;
};
const partnerNames = { khelomore: 'KheloMore', playo: 'Playo' };
const istDateTime = new Intl.DateTimeFormat('en-IN', {
 dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Kolkata'
});

function PartnerActivityPanel({ partners, operations }: { partners: PartnerActivity[]; operations?: OperationsLinks }) {
 return <section className="panel" aria-labelledby="partner-activity-heading">
  <h2 id="partner-activity-heading">Partner activity</h2>
  <p className="muted">Requests received by Play360 in the last five minutes. Booking success times are tracked since this API started.</p>
  <div className="monitor-cards">
   {partners.map(partner => <Metric key={partner.provider} title={partnerNames[partner.provider]}
     value={partner.requests === 0 ? 'No recent traffic' :
      partner.serverErrors > 0 || partner.aborted > 0 ? 'Errors or interruptions' : 'Recent traffic'}>
    <small>Requests {number(partner.requests)}</small>
    <small>Server errors (5xx) {number(partner.serverErrors)}</small>
    <small>Interrupted requests {number(partner.aborted)}</small>
    <small>Last successful booking request</small>
    <small>{partner.lastSuccessfulBookingAt ?
     <time dateTime={partner.lastSuccessfulBookingAt}>{istDateTime.format(new Date(partner.lastSuccessfulBookingAt))} IST</time> :
     'None observed since API startup'}</small>
   </Metric>)}
  </div>
  {operations && <>
   <p className="muted">Operations for {operations.propertyName}</p>
   <div className="button-row">
    <button type="button" className="secondary" onClick={() => operations.open('alerts')}>View open alerts</button>
    <button type="button" className="secondary" onClick={() => operations.open('reconciliation')}>View inventory reconciliation</button>
   </div>
  </>}
 </section>;
}

export function DeveloperMonitor({ operations }: { operations?: OperationsLinks }){
 const [data,setData]=useState<any>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
 useEffect(()=>{let live=true,timer:ReturnType<typeof setTimeout>;async function load(){if(!live)return;if(document.hidden){timer=setTimeout(load,10000);return;}setBusy(true);try{const result=await api('/developer/monitor');if(live){setData(result);setError('');}}catch(e){if(live){if(e instanceof ApiError&&e.status===403)setData(null);setError(e instanceof Error?e.message:'Monitoring could not be loaded.');}}finally{if(live){setBusy(false);timer=setTimeout(load,10000);}}}load();return()=>{live=false;clearTimeout(timer);};},[refresh]);
 return <div className="developer-monitor reports-page"><section className="panel"><div className="section-head"><h2>Server & application health</h2><button className="secondary" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Refresh monitoring</button></div><p className="muted">Developer access only. These figures cover the server and this API process, across properties. Refreshes every 10 seconds while this tab is visible.</p>{error&&<p role="alert" className="notice error">{error}{data?' Last successful results are shown below.':''}</p>}{!data&&busy&&<p role="status">Loading monitoring...</p>}{data&&<><p className="monitor-sample">Environment: <strong>{data.environment}</strong> | Updated {new Date(data.capturedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:true})} IST</p>{data.warnings.length>0&&<div className="notice error" role="status"><strong>Needs attention</strong><ul>{data.warnings.map((w:string)=><li key={w}>{w}</li>)}</ul></div>}<div className="monitor-cards"><Metric title="CPU usage" value={number(data.host.cpuPercent,'%')}><Meter label="CPU usage" value={data.host.cpuPercent}/><small>{data.host.cpuCores} available CPU cores; latest sample {number(data.host.cpuSampleMs,' ms')}</small></Metric><Metric title="Memory used" value={number(data.host.memory.usedPercent,'%')}><Meter label="Memory used" value={data.host.memory.usedPercent}/><small>{bytes(data.host.memory.availableBytes)} available of {bytes(data.host.memory.totalBytes)}</small><small>{data.host.memory.basis}</small></Metric><Metric title="Disk used" value={data.host.disk?number(data.host.disk.usedPercent,'%'):'Unavailable'}>{data.host.disk&&<><Meter label="Disk used" value={data.host.disk.usedPercent}/><small>{bytes(data.host.disk.availableBytes)} available of {bytes(data.host.disk.totalBytes)}</small></>}<small>Filesystem containing the application</small></Metric><Metric title="API memory" value={bytes(data.api.rssBytes)}><small>Heap used: {bytes(data.api.heapUsedBytes)}</small><small>Event-loop delay p95: {number(data.api.eventLoopP95Ms,' ms')}</small></Metric><Metric title="Database" value={data.database.healthy?'Responding':'Check failed'}><small>Check time: {number(data.database.latencyMs,' ms')}</small><small>Size: {bytes(data.database.sizeBytes)}</small><small>Active database connections: {number(data.database.activeConnections)}</small></Metric><Metric title="Worker" value={data.worker.healthy?'Recent heartbeat':'No recent heartbeat'}><small>Pending events: {number(data.worker.pending)}</small><small>Failed events: {number(data.worker.failed)}</small><small>Oldest pending: {number(data.worker.oldestPendingSeconds,' s')}</small></Metric></div><p className="muted">OS: {data.host.platform} | Server uptime: {duration(data.host.uptimeSeconds)} | API uptime: {duration(data.api.uptimeSeconds)}. API pool: {data.database.pool.total} total / {data.database.pool.idle} idle / {data.database.pool.waiting} waiting; configured maximum {data.database.pool.max}.</p></>}</section>{data&&<>{data.traffic.partners&&<PartnerActivityPanel partners={data.traffic.partners} operations={operations}/>}<section className="panel"><h2>API traffic - last five minutes</h2><p className="muted">Counts include successes, rejected requests and interrupted connections. This API process has {data.traffic.observedSeconds} seconds of window history. Static files and developer monitoring requests are excluded.</p><div className="monitor-cards"><Metric title="Requests" value={number(data.traffic.requests)}/><Metric title="Average requests / second" value={number(data.traffic.averageRps)}/><Metric title="Peak requests in one second" value={number(data.traffic.peakRps)}/><Metric title="Successful request p95" value={number(data.traffic.successfulP95Ms,' ms')}/><Metric title="Rejected / interrupted (4xx)" value={number(data.traffic.clientErrors)}/><Metric title="Server errors (5xx)" value={number(data.traffic.serverErrors)}/></div><p className="muted">p95 means 95% of the sampled requests finished within this time. All-request p95: {number(data.traffic.p95Ms,' ms')}. Latency uses {data.traffic.latencySamples} recent samples, capped at 5000; counts include all recorded requests in the window. Interrupted requests: {data.traffic.aborted}.</p><div className="booking-list-scroll"><table className="booking-data"><thead><tr><th>API route</th><th>Requests</th><th>4xx</th><th>5xx</th><th>All p95</th><th>Success p95</th></tr></thead><tbody>{data.traffic.routes.map((r:any)=><tr key={r.route}><td><code>{r.route}</code></td><td>{r.requests}</td><td>{r.clientErrors}</td><td>{r.serverErrors}</td><td>{number(r.p95Ms,' ms')}</td><td>{number(r.successfulP95Ms,' ms')}</td></tr>)}</tbody></table></div>{!data.traffic.routes.length&&<p className="empty">No API requests recorded in this window.</p>}</section><section className="panel"><h2>What to check before upgrading</h2><p>Look for CPU or memory pressure that stays high, slower requests, database waits or a growing event queue. A brief spike alone does not mean you need a bigger VPS.</p><p className="notice">Backup completion and HTTPS certificate expiry are not connected to this screen. Use separate backup and external uptime alerts. If this API stops, this screen cannot report the outage itself.</p><details><summary>Measurement limits</summary><ul>{data.limits.map((v:string)=><li key={v}>{v}</li>)}</ul><p>Worker heartbeat: {data.worker.lastHeartbeat?new Date(data.worker.lastHeartbeat).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:true})+' IST':'No heartbeat recorded'}. These are measurements, not a guarantee of provider uptime or successful settlement.</p></details></section></>}</div>;
}
function Metric({title,value,children}:{title:string;value:string;children?:React.ReactNode}){return <article><span>{title}</span><strong>{value}</strong>{children}</article>;}
function Meter({label,value}:{label:string;value:number|null}){return value===null?null:<meter aria-label={label} min={0} max={100} value={value}/>;}
