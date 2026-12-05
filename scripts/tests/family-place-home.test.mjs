import test from 'node:test';
import assert from 'node:assert/strict';
import { selectFamilyPlaceHome } from '../../src/lib/familyPlaceHome.js';

const oldBookTree = { id: 'old-book-tree', can_manage: true };
const sharedTree = { id: 'shared-tree', can_manage: false };
const anotherSharedTree = { id: 'another-shared-tree', can_manage: false };

test('a joined tree opens even when a legacy BOOK tree is listed first', () => {
  assert.equal(selectFamilyPlaceHome([oldBookTree, sharedTree]), sharedTree);
});

test('an owned tree requires a choice on a new browser', () => {
  assert.equal(selectFamilyPlaceHome([oldBookTree]), null);
  assert.equal(selectFamilyPlaceHome([oldBookTree], null, oldBookTree.id), oldBookTree);
});

test('an invitation or explicit switch takes priority over a previous choice', () => {
  assert.equal(selectFamilyPlaceHome([oldBookTree, sharedTree], sharedTree.id, oldBookTree.id), sharedTree);
  assert.equal(selectFamilyPlaceHome([oldBookTree, sharedTree], 'inaccessible', oldBookTree.id), null);
});

test('multiple joined trees require a choice unless an accessible selection was saved', () => {
  const households = [oldBookTree, sharedTree, anotherSharedTree];
  assert.equal(selectFamilyPlaceHome(households, null, 'revoked'), null);
  assert.equal(selectFamilyPlaceHome(households, null, anotherSharedTree.id), anotherSharedTree);
});
