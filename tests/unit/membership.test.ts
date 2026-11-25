import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addCalendarMonths} from '../../apps/api/src/memberships/membership.service';
test('calendar-month validity clamps month end and handles leap/year boundaries',()=>{
 assert.equal(addCalendarMonths('2024-01-31',1),'2024-02-29');assert.equal(addCalendarMonths('2025-01-31',1),'2025-02-28');
 assert.equal(addCalendarMonths('2024-02-29',12),'2025-02-28');assert.equal(addCalendarMonths('2026-12-15',2),'2027-02-15');
});
