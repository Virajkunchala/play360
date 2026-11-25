import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessToday, canonicalSlots, fingerprint, minute, time, validDate } from '../../apps/api/src/inventory/slot-grid';

const range = { propertyId: 'test-property', resourceId: 'court', date: '2026-12-12', startTime: '23:00', endTime: '00:00' };
test('midnight is the end of date and real calendar dates are validated', () => {
  assert.equal(minute('00:00', true), 1440);
  assert.equal(time(1440), '00:00');
  assert.equal(canonicalSlots([range]).length, 1);
  assert.throws(() => canonicalSlots([{ ...range, endTime: '01:00' }]));
  assert.throws(() => validDate('2026-02-30'));
  assert.throws(() => minute('24:00'));
  assert.equal(businessToday(new Date('2026-10-10T20:00:00Z')), '2026-10-11');
});
test('slot fingerprint ignores entry ordering but rejects overlap and changed ranges', () => {
  const other = { ...range, resourceId: 'court-2' };
  assert.equal(fingerprint('booking', [range, other]), fingerprint('booking', [other, range]));
  assert.notEqual(fingerprint('booking', [range]), fingerprint('booking', [{ ...range, startTime: '22:00' }]));
  assert.throws(() => canonicalSlots([range, range]));
  assert.throws(() => canonicalSlots([range, { ...range, startTime: '23:30' }]));
});

