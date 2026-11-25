import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rentalCharge} from '../../packages/contracts/src/rentals';
test('rental charges use booked duration and quantity with one paise rounding',()=>{assert.equal(rentalCharge(5000,120,2),20000);assert.equal(rentalCharge(5000,90,1),7500);assert.equal(rentalCharge(1,30,1),1);assert.equal(rentalCharge(1,30,2),1);assert.equal(rentalCharge(0,60,2),0);assert.throws(()=>rentalCharge(Number.MAX_SAFE_INTEGER,1440,1000000),RangeError);});
