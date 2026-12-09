import assert from 'node:assert/strict';
import test from 'node:test';
import {
  finalizeExperienceCheckout,
  findPaymentConfirmation,
} from '../../supabase/functions/_shared/experience-commerce.ts';

const testUrl = 'https://purchase-tests.example.test';
const testKey = 'sk_test_fixture';
const paymentTime = '2026-12-09T03:00:00.000Z';
const checkout = {
  id: 'cs_test_fixture',
  created: Date.parse('2026-12-09T02:00:00.000Z') / 1000,
  metadata: { order_id: 'order-fixture' },
  customer: 'cus_fixture',
  payment_intent: 'pi_fixture',
  amount_total: 35000,
  currency: 'jpy',
  payment_status: 'paid',
};

function mockTestCommerce(t) {
  const values = {
    EXPERIENCE_COMMERCE_MODE: 'test',
    EXPERIENCE_COMMERCE_SUPABASE_URL: testUrl,
    SUPABASE_URL: testUrl,
    STRIPE_SECRET_KEY: testKey,
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'Deno');
  Object.defineProperty(globalThis, 'Deno', {
    configurable: true,
    value: { env: { get: name => values[name] } },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'Deno', descriptor);
    else delete globalThis.Deno;
  });
}

test('checkout return waits for a paid event for the same session', async t => {
  mockTestCommerce(t);
  const paidEvent = {
    created: Date.parse(paymentTime) / 1000,
    livemode: false,
    data: { object: { id: checkout.id, payment_status: 'paid' } },
  };
  const stripe = t.mock.method(globalThis, 'fetch', async url => {
    const { searchParams } = new URL(url);
    assert.equal(searchParams.get('created[gte]'), String(checkout.created));
    const data = searchParams.get('type') === 'checkout.session.completed' ? [
      { ...paidEvent, data: { object: { id: 'other-session', payment_status: 'paid' } } },
      { ...paidEvent, data: { object: { id: checkout.id, payment_status: 'unpaid' } } },
    ] : [paidEvent];
    return Response.json({ data, has_more: false, livemode: false });
  });
  assert.equal(await findPaymentConfirmation(testKey, checkout), paymentTime);
  assert.equal(stripe.mock.callCount(), 2);
});

test('a return without a confirmation event does not invent a payment time', async t => {
  mockTestCommerce(t);
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ data: [], has_more: false, livemode: false }));
  assert.equal(await findPaymentConfirmation(testKey, checkout), null);
});

test('simultaneous finalization attempts carry identical order and payment identifiers', async t => {
  mockTestCommerce(t);
  const rpc = t.mock.fn(async () => ({ data: { order_id: 'order-fixture' }, error: null }));
  const admin = { rpc };
  const results = await Promise.all([
    finalizeExperienceCheckout(admin, checkout, paymentTime, false),
    finalizeExperienceCheckout(admin, checkout, paymentTime, false),
  ]);
  assert.deepEqual(results, [{ order_id: 'order-fixture' }, { order_id: 'order-fixture' }]);
  assert.equal(rpc.mock.callCount(), 2);
  for (const call of rpc.mock.calls) {
    assert.deepEqual(call.arguments, ['finalize_experience_order', {
      input_order_id: 'order-fixture',
      input_checkout_session_id: 'cs_test_fixture',
      input_customer_id: 'cus_fixture',
      input_payment_intent_id: 'pi_fixture',
      input_payment_status: 'paid',
      input_amount_total: 35000,
      input_stripe_mode: 'test',
      input_confirmed_at: paymentTime,
      input_currency: 'jpy',
    }]);
  }
});

test('finalization rejects an event from the wrong payment mode before touching the database', async t => {
  mockTestCommerce(t);
  const rpc = t.mock.fn();
  await assert.rejects(finalizeExperienceCheckout({ rpc }, checkout, paymentTime, true),
    /Stripe event\/mode mismatch/);
  assert.equal(rpc.mock.callCount(), 0);
});

test('finalization surfaces a database error so the same payment can be retried', async t => {
  mockTestCommerce(t);
  const error = new Error('retryable database failure');
  const rpc = t.mock.fn(async () => ({ error }));
  await assert.rejects(finalizeExperienceCheckout({ rpc }, checkout, paymentTime, false),
    failure => failure === error);
});
