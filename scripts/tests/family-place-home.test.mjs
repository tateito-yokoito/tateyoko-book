import test from 'node:test';
import assert from 'node:assert/strict';
import { selectFamilyPlaceHome } from '../../src/lib/familyPlaceHome.js';

const oldBookTree = { id: 'old-book-tree', can_manage: true };
const sharedTree = { id: 'shared-tree', can_manage: false };
const anotherSharedTree = { id: 'another-shared-tree', can_manage: false };

test('a legacy BOOK tree and a joined tree both appear in the picker', () => {
  assert.equal(selectFamilyPlaceHome([oldBookTree, sharedTree]), null);
});

test('an owned tree requires a choice on a new browser', () => {
  assert.equal(selectFamilyPlaceHome([oldBookTree]), null);
  assert.equal(selectFamilyPlaceHome([oldBookTree], null, oldBookTree.id), oldBookTree);
});

test('an invitation or explicit switch takes priority over a previous choice', () => {
  assert.equal(selectFamilyPlaceHome([oldBookTree, sharedTree], sharedTree.id, oldBookTree.id), sharedTree);
  assert.equal(selectFamilyPlaceHome([oldBookTree, sharedTree], 'inaccessible', oldBookTree.id), null);
});

test('multiple joined trees show the picker even when a previous selection was saved', () => {
  const households = [oldBookTree, sharedTree, anotherSharedTree];
  assert.equal(selectFamilyPlaceHome(households, null, 'revoked'), null);
  assert.equal(selectFamilyPlaceHome(households, null, anotherSharedTree.id), null);
});
