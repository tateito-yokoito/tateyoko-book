import assert from 'node:assert/strict';
import test from 'node:test';
import { claimedManagedGiftProject, giftPurchaseMode, giftReceiptOrderId, loadGiftPurchaseReceipt } from '../../src/lib/giftPurchaseMode.js';

test('a persisted gift mode survives loss of the browser purchase intent', () => {
  assert.equal(giftPurchaseMode({ metadata: { gift_mode: 'family_managed' } }), 'family_managed');
  assert.equal(giftPurchaseMode({ metadata: { gift_mode: 'recipient_led' } }, {
    purchaseFor: 'gift', giftMode: 'family_managed', recipientName: '伸子'
  }, '伸子'), 'recipient_led');
});

test('legacy gift orders use only a matching same-browser intent', () => {
  const intent = { purchaseFor: 'gift', giftMode: 'family_managed', recipientName: '伸子' };
  assert.equal(giftPurchaseMode({ metadata: {} }, intent, '伸子'), 'family_managed');
  assert.equal(giftPurchaseMode({ metadata: {} }, intent, '別の人'), 'recipient_led');
  assert.equal(giftPurchaseMode({ metadata: {} }), 'recipient_led');
});

test('a claimed managed gift resumes only its purchased supported project', () => {
  const gift = { claimed_at: '2026-11-15T00:00:00Z', recipient_project_id: 'gift-b-project' };
  const projects = [
    { book_project_id: 'other-project' },
    { book_project_id: 'gift-b-project', support_role: 'facilitator' }
  ];
  assert.equal(claimedManagedGiftProject(gift, projects), projects[1]);
  assert.equal(claimedManagedGiftProject({ ...gift, claimed_at: null }, projects), null);
  assert.throws(() => claimedManagedGiftProject(gift, projects.slice(0, 1)), /購入済みの作品を開けませんでした/);
  assert.throws(() => claimedManagedGiftProject({ ...gift, recipient_project_id: null }, projects), /購入済みの作品を開けませんでした/);
});

test('a gift receipt accepts a purchase ID and never uses a recipient claim token as the ID', () => {
  const id = 'a1b12aaa-3182-47e7-b5b7-db4745533818';
  assert.equal(giftReceiptOrderId('?app=1&gift_receipt=' + id), id);
  assert.equal(giftReceiptOrderId('?gift=' + id), null);
  assert.equal(giftReceiptOrderId('?gift_receipt=recipient-token'), null);
});

test('a gift receipt looks up the paid purchaser order before reading its gift', async () => {
  const calls = [];
  function client(order, gift) {
    return { from(table) {
      const query = {
        select: () => query,
        eq: (...args) => { calls.push([table, ...args]); return query; },
        in: (...args) => { calls.push([table, ...args]); return query; },
        maybeSingle: async () => ({ data: table === 'commerce_orders' ? order : gift }),
      };
      return query;
    } };
  }
  assert.equal(await loadGiftPurchaseReceipt(client(null, { claim_token: 'private' }), 'order', 'other'), null);
  assert.ok(!calls.some(([table]) => table === 'gift_orders'));
  assert.ok(calls.some(call => call[1] === 'purchaser_user_id' && call[2] === 'other'));
  assert.deepEqual(calls.find(call => call[1] === 'status')?.[2], ['paid', 'zero_paid']);

  const order = { id: 'order', metadata: { gift_mode: 'family_managed' } };
  const gift = { recipient_name: '受取人', claim_token: 'private' };
  const pending = await loadGiftPurchaseReceipt(client(order, gift), 'order', 'buyer');
  assert.equal(pending.familyManaged, true);
  assert.equal(pending.gift.claim_token, 'private');
  const claimed = await loadGiftPurchaseReceipt(client(order, {
    ...gift, claimed_at: '2026-11-15', recipient_project_id: 'project',
  }), 'order', 'buyer');
  assert.equal(claimed.gift.claim_token, null);
  assert.equal(claimed.gift.recipient_project_id, 'project');
});
