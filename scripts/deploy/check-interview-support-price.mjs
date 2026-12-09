import assert from 'node:assert/strict';
import prices from '../../supabase/functions/_shared/book-product-prices.json' with {type:'json'};

const [mode, productId, priceId] = process.argv.slice(2);
assert.ok(['test', 'live'].includes(mode), 'Specify Stripe mode: test or live');
assert.match(productId ?? '', /^prod_[A-Za-z0-9]+$/);
assert.match(priceId ?? '', /^price_[A-Za-z0-9]+$/);
const token = process.env.RELEASE_STRIPE_READ_KEY;
assert.ok(token?.startsWith('rk_' + mode + '_') || token?.startsWith('sk_' + mode + '_'),
  'Set RELEASE_STRIPE_READ_KEY for the requested Stripe mode');
const response = await fetch('https://api.stripe.com/v1/prices/' + encodeURIComponent(priceId), {
  headers: {Authorization: 'Bearer ' + token}, redirect: 'error', signal: AbortSignal.timeout(10000),
});
assert.ok(response.ok, 'Stripe price lookup failed: ' + response.status);
const price = await response.json();
assert.equal(price.id, priceId);
assert.equal(price.object, 'price');
assert.equal(price.active, true);
assert.equal(price.livemode, mode === 'live');
assert.equal(price.product, productId);
assert.equal(price.currency, 'jpy');
assert.equal(price.unit_amount, prices.interviewSupport);
assert.equal(price.tax_behavior, 'inclusive');
assert.equal(price.type, 'one_time');
console.log('Verified ' + mode + ' Stripe price ' + priceId + ' for JPY ' + prices.interviewSupport + ' (tax inclusive)');
