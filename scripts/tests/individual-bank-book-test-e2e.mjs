import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Run with a private JSON fixture containing synthetic TEST accounts (buyer, staff,
// stranger), the password and email addresses, anonymous API key, application,
// receipt token, project ID, and URL. The application must be an accepted bank
// application and the project must be the verified buyer's self BOOK.
const fixturePath = process.argv[2];
assert.ok(fixturePath, 'Pass the path to a private TEST fixture JSON file');
const f = JSON.parse(await readFile(fixturePath));
assert.equal(f.url, 'https://zpswxefgfabzvxdbtyvq.supabase.co');
assert.ok([f.buyerEmail, f.staffEmail, f.strangerEmail].every(email => email.endsWith('@example.invalid')));
const post = async (path, data, token) => {
  const res = await fetch(f.url + path, { method: 'POST', headers: {
    apikey: f.key, 'Content-Type': 'application/json',
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
  }, body: JSON.stringify(data) });
  return { status: res.status, body: res.status === 204 ? {} : await res.json() };
};
const requireStatus = (observed, status, label) => {
  assert.equal(observed.status, status, label + ': ' + (observed.body.error_description || observed.body.message || observed.body.error || ''));
  console.log('PASS ' + label);
  return observed.body;
};
const signIn = async label => requireStatus(await post('/auth/v1/token?grant_type=password', {
  email: f[label + 'Email'], password: f.password
}), 200, label + ' signs in').access_token;
const staff = await signIn('staff');
const buyer = await signIn('buyer');
const stranger = await signIn('stranger');
const rpc = (name, data, token) => post('/rest/v1/rpc/' + name, data, token);
const approval = { input_application_id: f.application, input_edition: 'standard', input_total: 35000 };
const claim = { input_receipt_token: f.receipt, input_project_id: f.project };
const start = { input_project_id: f.project };
const receipt = requireStatus(await post('/functions/v1/individual-application', {
  action: 'receipt', token: f.receipt,
}), 200, 'receipt resolves the bank application');
if (!receipt.receipt.paidAt) {
  requireStatus(await rpc('approve_individual_bank_book', approval, staff), 400, 'unpaid application cannot be approved');
  requireStatus(await rpc('claim_individual_bank_book', claim, buyer), 403, 'buyer cannot claim before payment');
}
const reference = 'test-bank-' + f.application;
const bank = { action: 'confirm_bank', id: f.application, amount:35000, reference };
requireStatus(await post('/functions/v1/individual-application', bank, stranger), 403, 'non-staff cannot confirm bank payment');
requireStatus(await post('/functions/v1/individual-application', {...bank, amount: 1}, staff), 400, 'bank amount must match immutable offer');
const paid = requireStatus(await post('/functions/v1/individual-application', bank, staff), 200, 'existing bank confirmation API marks payment paid');
assert.ok(paid.receipt.paidAt);
const paidAgain = requireStatus(await post('/functions/v1/individual-application', bank, staff), 200, 'retry of bank confirmation returns original payment');
assert.equal(paid.receipt.paidAt, paidAgain.receipt.paidAt);
requireStatus(await rpc('approve_individual_bank_book', approval, stranger), 403, 'non-staff cannot approve BOOK handoff');
requireStatus(await rpc('approve_individual_bank_book', approval, staff), 204, 'staff approves single-BOOK contract');
requireStatus(await rpc('claim_individual_bank_book', claim, stranger), 403, 'different verified account with receipt is denied');
const buyerNewDevice = await signIn('buyer');
const claims = await Promise.all([rpc('claim_individual_bank_book', claim, buyer), rpc('claim_individual_bank_book', claim, buyerNewDevice)]);
const order = requireStatus(claims[0], 200, 'buyer claims BOOK');
assert.deepEqual(requireStatus(claims[1], 200, 'concurrent second device claims same BOOK'), order);
assert.equal(order.project_id, f.project);
const before = requireStatus(await rpc('get_experience_access', start, buyer), 200, 'BOOK rights are visible after claim');
assert.equal(before.paid, true);
if (process.argv.includes('--fresh')) assert.equal(before.production_started_at, null);
requireStatus(await rpc('start_individual_bank_book', start, stranger), 403, 'different account cannot start BOOK production');
const first = requireStatus(await rpc('start_individual_bank_book', start, buyer), 200, 'buyer explicitly starts production');
assert.ok(first.production_started_at);
assert.ok(first.production_expires_at);
assert.deepEqual(requireStatus(await rpc('start_individual_bank_book', start, buyerNewDevice), 200, 'start retry preserves dates'), first);
const after = requireStatus(await rpc('get_experience_access', start, buyer), 200, 'BOOK writing is enabled after explicit start');
assert.equal(after.can_create, true);
assert.equal(after.production_started_at, first.production_started_at);
