import assert from 'node:assert/strict';
import { readDeliverySession, resolveDeliveryEntry, withoutDeliveryToken } from '../../src/lib/deliveryEntry.js';

const data = { user_id: 'recipient', book_project_id: 'story', sequence_order: 5 };
let calls = 0;
const resolveToken = async () => { calls++; return data; };
const entry = session => resolveDeliveryEntry({ token: 'test-only', session, resolveToken });
assert.equal((await resolveDeliveryEntry({ resolveToken })).kind, 'none');
assert.equal(calls, 0);
assert.equal((await entry(null)).kind, 'authenticate');
assert.equal((await entry({ user: { id: 'recipient' } })).kind, 'resume');
const mismatch = await entry({ user: { id: 'other-account' } });
assert.equal(mismatch.kind, 'authenticate');
assert.equal(mismatch.accountMismatch, true);
assert.equal(mismatch.tokenData, data);
assert.equal((await resolveDeliveryEntry({ token: 'expired', resolveToken: async () => null })).kind, 'invalid');
assert.equal((await resolveDeliveryEntry({ token: 'valid', resolveToken: async () => { throw Error('network'); } })).kind, 'unavailable');
const fallback = new URL(withoutDeliveryToken('https://example.test/?token=secret&other=keep#section'));
assert.equal(fallback.searchParams.has('token'), false);
assert.equal(fallback.searchParams.get('entry'), 'login');
assert.equal(fallback.searchParams.get('other'), 'keep');
assert.equal(fallback.hash, '#section');
console.log('PASS delivery entry: recipient matching, verification, invalid/network separation, safe fallback URL');

const refreshFailure = { data: { session: null }, error: { name: 'AuthRetryableFetchError' } };
const reusableSession = { user: { id: 'recipient' } };
const results = [refreshFailure, { data: { session: reusableSession }, error: null }];
const recovered = await readDeliverySession(async () => results.shift());
assert.deepEqual(recovered, { session: reusableSession, unavailable: false });
assert.equal(results.length, 0);
assert.equal((await entry(recovered.session)).kind, 'resume');

let unavailableChecks = 0;
assert.deepEqual(await readDeliverySession(async () => {
  unavailableChecks++;
  return refreshFailure;
}), { session: null, unavailable: true });
assert.equal(unavailableChecks, 2);

let signedOutChecks = 0;
assert.deepEqual(await readDeliverySession(async () => {
  signedOutChecks++;
  return { data: { session: null }, error: null };
}), { session: null, unavailable: false });
assert.equal(signedOutChecks, 1);
