import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workerConfig} from '../../apps/worker/src/config';
test('worker configuration bounds resource use and rejects invalid polling/ports',()=>{
  assert.equal(workerConfig({}).WORKER_BATCH_SIZE,50);assert.equal(workerConfig({}).WORKER_HEALTH_PORT,3001);
  assert.throws(()=>workerConfig({WORKER_BATCH_SIZE:'100000'}));assert.throws(()=>workerConfig({WORKER_POLL_MS:'0'}));
  assert.throws(()=>workerConfig({WORKER_HEALTH_PORT:'70000'}));
});
