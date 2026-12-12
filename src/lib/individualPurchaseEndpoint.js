import { TEST_SUPABASE_URL } from './publicTestSafety.js';

export function isGuestBookOffer(offer) {
  return ['hp_guest_checkout', 'hp_guest_checkout_test'].includes(offer?.source);
}

export function isGuestBookSelection(selection) {
  return selection.purchaseFor === 'self' && selection.productionMethod === 'self_or_family'
    && selection.standardExtraCount === 0 && selection.premiumExtraCount === 0
    && !selection.discountCode.trim();
}

export function isIndividualInterviewQuote(offer) {
  const items = offer?.items ?? [];
  return items.some(item => item.label === 'プレミアムBOOK（1冊）' && item.amount === 65000)
    && items.some(item => ['聞き取り・制作サポート', '聞き取り・制作サポート（交通費込み）'].includes(item.label) && item.amount === 30000);
}

export function individualPurchaseEndpoint(name, env = import.meta.env) {
  if (env.VITE_PUBLIC_TEST_MODE === 'true' && env.VITE_TEST_PURCHASE_RELAY === 'true'
      && env.VITE_SUPABASE_URL === TEST_SUPABASE_URL) {
    return `/api/test-purchase?endpoint=${encodeURIComponent(name)}`;
  }
  return env.VITE_SUPABASE_URL + '/functions/v1/' + name;
}
