import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RequestMetrics,percentile} from '../../apps/api/src/operations/request-metrics';
test('request telemetry excludes static/developer traffic, bounds samples and expires old buckets',()=>{
 const m=new RequestMetrics(),now=Date.now();m.record('GET',undefined,200,1,now);m.record('GET','/staff/developer/monitor',200,1,now);assert.equal(m.view(now).requests,0);
 for(let i=0;i<5100;i++)m.record('GET','/integrations/playo/v1/availability',200,i%100,now);
 m.record('POST','/integrations/khelomore/v1/bookings',409,50,now);m.record('GET',undefined,503,20,now);m.record('GET',undefined,499,12,now);
 const v=m.view(now);assert.equal(v.requests,5103);assert.equal(v.latencySamples,5000);assert.equal(v.clientErrors,2);assert.equal(v.serverErrors,1);assert.equal(v.aborted,1);assert.ok(v.p95Ms!==null);assert.equal(m.view(now+302000).requests,0);assert.equal(m.view(now+302000).p95Ms,null);
 assert.equal(percentile([],0.95),null);assert.equal(percentile([1,2,3,4,5],.95),5);
});
test('request telemetry caps route cardinality',()=>{const m=new RequestMetrics();for(let i=0;i<200;i++)m.record('GET','/registered-'+i,200,2);assert.ok(m.view().routes.length<=101);});

test('partner activity counts recent errors independently and retains the last completed booking after the window', () => {
 const metrics = new RequestMetrics();
 const now = Date.now();
 for (let index = 0; index < 100; index++) metrics.record('GET', '/registered-' + index, 200, 2, now);
 metrics.record('POST', '/integrations/khelomore/v1/bookings', 201, 5, now);
 metrics.record('POST', '/integrations/khelomore/v1/bookings/:reference/cancel', 200, 5, now + 1000);
 metrics.record('GET', '/integrations/khelomore/v1/venues/:venueId/availability', 503, 5, now + 1000);
 metrics.record('POST', '/integrations/playo/v1/order/create', 200, 5, now + 1000);
 metrics.record('POST', '/integrations/playo/v1/order/confirm', 499, 5, now + 1000);
 assert.deepEqual(metrics.view(now + 1000).partners, [
  { provider: 'khelomore', requests: 3, serverErrors: 1, aborted: 0, lastSuccessfulBookingAt: new Date(now).toISOString() },
  { provider: 'playo', requests: 2, serverErrors: 0, aborted: 1, lastSuccessfulBookingAt: null }
 ]);
 metrics.record('POST', '/integrations/playo/v1/order/confirm', 200, 5, now + 2000);
 metrics.record('POST', '/integrations/playo/v1/booking/create', 200, 5, now + 3000);
 metrics.record('POST', '/integrations/playo/v1/booking/cancel', 200, 5, now + 4000);
 metrics.record('POST', '/integrations/playo/v1/booking/create', 503, 5, now + 4000);
 assert.deepEqual(metrics.view(now + 306000).partners, [
  { provider: 'khelomore', requests: 0, serverErrors: 0, aborted: 0, lastSuccessfulBookingAt: new Date(now).toISOString() },
  { provider: 'playo', requests: 0, serverErrors: 0, aborted: 0, lastSuccessfulBookingAt: new Date(now + 3000).toISOString() }
 ]);
});
