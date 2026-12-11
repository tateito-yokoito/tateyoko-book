import assert from 'node:assert/strict';
import test from 'node:test';
import { canFinalizeBookAsSupportRole, canPayForBookAsSupportRole } from '../../src/lib/supportRole.js';

test('all three production roles can finalize, while the supporter cannot pay', () => {
  assert.equal(canFinalizeBookAsSupportRole('facilitator'), true);
  assert.equal(canFinalizeBookAsSupportRole('co_manager'), true);
  assert.equal(canFinalizeBookAsSupportRole('supporter'), true);
  assert.equal(canFinalizeBookAsSupportRole('helper'), true);
  assert.equal(canFinalizeBookAsSupportRole(null), false);
  assert.equal(canPayForBookAsSupportRole('facilitator'), true);
  assert.equal(canPayForBookAsSupportRole('co_manager'), true);
  assert.equal(canPayForBookAsSupportRole('helper'), false);
  assert.equal(canPayForBookAsSupportRole('supporter'), false);
  assert.equal(canPayForBookAsSupportRole(null), false);
});
