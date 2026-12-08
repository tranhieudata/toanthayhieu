import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDiscountValue } from '../src/utils/tuitionDiscount.js';

test('Vietnamese tuition inputs preserve the intended per-session discount', () => {
  assert.equal(parseDiscountValue('fixed', '20.000'), 20000);
  assert.equal(parseDiscountValue('fixed', '20 000 ₫'), 20000);
  assert.equal(parseDiscountValue('fixed', '20000'), 20000);
  assert.equal(parseDiscountValue('fixed', '20.50'), null);
  assert.equal(parseDiscountValue('fixed', '-20000'), null);
  assert.equal(parseDiscountValue('percent', '12,5%'), 12.5);
  assert.equal(parseDiscountValue('percent', '100'), 100);
  assert.equal(parseDiscountValue('percent', '100,1'), null);
  assert.equal(parseDiscountValue('percent', ''), 0);
});
