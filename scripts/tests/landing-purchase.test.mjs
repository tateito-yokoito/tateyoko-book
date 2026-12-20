import test from 'node:test';
import assert from 'node:assert/strict';
import { landingPurchaseUrl, readLandingPurchase, clearLandingPurchase } from '../../src/lib/landingPurchase.js';
import { provisionalCommerceSubtotal, readCommercePurchaseIntent, saveCommercePurchaseIntent } from '../../src/lib/commercePurchaseIntent.js';
import { createPurchaseHandoff, restorePurchaseHandoff } from '../../src/lib/commercePurchaseHandoff.js';

const params = selection => new URLSearchParams(landingPurchaseUrl(selection).slice(2));
const self = {purchaseFor:'self', edition:'premium', productionMethod:'self_or_family'};

for (const purchaseFor of ['self','gift']) {
  for (const [edition, productionMethod, total] of [
    ['standard','self_or_family',35000], ['premium','self_or_family',65000],
    ['standard','interview_staff',65000], ['premium','interview_staff',95000],
  ]) {
    test([purchaseFor, edition, productionMethod].join(' '), () => {
      const choice = {purchaseFor, edition, productionMethod};
      const query = params({...choice, recipientName:'private', discountCode:'private', quotedAmountTotal:1});
      assert.deepEqual([...query.keys()], ['app','entry','purchase_for','edition','production_method']);
      assert.deepEqual(readLandingPurchase(query), choice);
      assert.equal(provisionalCommerceSubtotal(readLandingPurchase(query)), total);
    });
  }
}

test('mixed, duplicate, partial and invalid entries do not override regular flows', () => {
  for (const key of params(self).keys()) {
    for (const value of [null, '', 'invalid']) {
      const q = params(self);
      if (value === null) q.delete(key);
      else q.set(key,value);
      assert.equal(readLandingPurchase(q),null);
    }
    const duplicate = params(self);
    duplicate.append(key,duplicate.get(key));
    assert.equal(readLandingPurchase(duplicate),null);
  }
  for (const key of ['guest_trial','guest_trial_claim','purchase_review','purchase_handoff','gift',
    'family_invite','consultation','checkout','amount','discountCode','standardExtraCount']) {
    const q = params(self);
    q.set(key,'1');
    assert.equal(readLandingPurchase(q),null);
  }
  assert.throws(() => landingPurchaseUrl({...self,edition:'invalid'}));
});

test('auth handoff uses final edited choices and server quote, not the original LP values', async () => {
  const query = params(self);
  const chosen = {...readLandingPurchase(query), purchaseFor:'gift', edition:'standard',
    standardExtraCount:2, premiumExtraCount:1, discountCode:'TEST', quotedAmountTotal:77000};
  clearLandingPurchase(query);
  assert.equal(query.toString(),'app=1&entry=purchase');
  const storage = new Map();
  storage.setItem = storage.set;
  storage.getItem = storage.get;
  const token = 'a'.repeat(64);
  let saved;
  const client = {functions:{invoke:async (name,{body,headers}) => {
    assert.equal(name,'commerce-purchase-handoff');
    if (body.action === 'create') {
      saved = body.selection;
      return {data:{handoffToken:token}};
    }
    assert.equal(body.action,'restore');
    assert.equal(headers.Authorization,'Bearer test-session');
    return {data:{selection:saved}};
  }}};
  const handoff = await createPurchaseHandoff(client,chosen,false,storage);
  await assert.rejects(restorePurchaseHandoff(client,handoff,null));
  const result = await restorePurchaseHandoff(client,handoff,'test-session');
  saveCommercePurchaseIntent(storage,result.selection);
  const restored = readCommercePurchaseIntent(storage);
  for (const key of Object.keys(chosen)) assert.equal(restored[key],chosen[key]);
});
