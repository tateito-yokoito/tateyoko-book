// Only the three product choices cross the landing-page boundary. Never
// serialize a quote, saved order, recipient details or arbitrary query fields.
const route = { app: '1', entry: 'purchase' };
const fields = ['purchase_for', 'edition', 'production_method'];

function choices({ purchaseFor, edition, productionMethod } = {}) {
  if (!['self', 'gift'].includes(purchaseFor) ||
      !['standard', 'premium'].includes(edition) ||
      !['self_or_family', 'interview_staff'].includes(productionMethod)) return null;
  return { purchaseFor, edition, productionMethod };
}

export function landingPurchaseUrl(selection) {
  const selected = choices(selection);
  if (!selected) throw new Error('商品選択を確認してください');
  return '/?' + new URLSearchParams({
    ...route, purchase_for: selected.purchaseFor, edition: selected.edition,
    production_method: selected.productionMethod,
  });
}

export function readLandingPurchase(params) {
  // Reject incomplete, ambiguous or mixed entry flows as a unit.
  const keys = [...Object.keys(route), ...fields];
  if ([...params].length !== keys.length || !keys.every(key => params.has(key)) ||
      params.get('app') !== route.app || params.get('entry') !== route.entry) return null;
  return choices({
    purchaseFor: params.get('purchase_for'), edition: params.get('edition'),
    productionMethod: params.get('production_method'),
  });
}

export function clearLandingPurchase(params) {
  for (const field of fields) params.delete(field);
}

// Keep Back navigation local to this history entry, including a non-BFCache
// return. This is independent of the authenticated purchase handoff.
export function rememberLandingPurchase(selection) {
  try {
    history.replaceState({ ...history.state, landingBook: choices(selection) }, '');
  } catch {
    // Navigation still works if the browser disallows history updates.
  }
}

export function previousLandingPurchase() {
  return choices(history.state?.landingBook ?? {});
}
