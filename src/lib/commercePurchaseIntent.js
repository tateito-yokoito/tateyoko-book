import prices from '../../supabase/functions/_shared/book-product-prices.json' with { type: 'json' };

const key = 'tateyoko:commerce-v2:purchase-intent:v1';
const lifetime = 24 * 60 * 60 * 1000;

export const PURCHASE_REVIEW_PARAM = 'purchase_review';

export function normalizeCommercePurchaseSelection(value) {
  const edition = value?.edition;
  const productionMethod = value?.productionMethod;
  const standardExtraCount = Number(value?.standardExtraCount ?? 0);
  const premiumExtraCount = Number(value?.premiumExtraCount ?? 0);
  const discountCode = String(value?.discountCode || '').trim();
  const purchaseFor = value?.purchaseFor === 'gift' ? 'gift' : 'self';
  const giftMode = purchaseFor === 'gift' && value?.giftMode === 'family_managed' ? 'family_managed' : 'recipient_led';
  const recipientName = purchaseFor === 'gift' ? String(value?.recipientName || '').trim() : '';
  if (!['standard', 'premium'].includes(edition)
    || !['self_or_family', 'interview_staff'].includes(productionMethod)
    || !Number.isInteger(standardExtraCount) || standardExtraCount < 0 || standardExtraCount > 30
    || !Number.isInteger(premiumExtraCount) || premiumExtraCount < 0 || premiumExtraCount > 30
    || discountCode.length > 64 || recipientName.length > 80) return null;
  return { edition, productionMethod, standardExtraCount, premiumExtraCount, discountCode,
    purchaseFor, giftMode, recipientName };
}

// A display-only subtotal. The authenticated quote is the sole source of a payable amount.
export function provisionalCommerceSubtotal(selection) {
  const value = normalizeCommercePurchaseSelection(selection);
  if (!value) return null;
  const interviewSupport = import.meta.env?.VITE_VERSIONED_BOOK_SALES === 'false' ? 20000 : prices.interviewSupport;
  return prices[value.edition] + value.standardExtraCount * prices.standardExtra
    + value.premiumExtraCount * prices.premiumExtra
    + (value.productionMethod === 'interview_staff' ? interviewSupport : 0);
}

export function saveCommercePurchaseIntent(storage, selection, now = Date.now()) {
  const value = normalizeCommercePurchaseSelection(selection);
  if (!value) throw new Error('商品選択を確認できません');
  const quotedAmountTotal = Number(selection?.quotedAmountTotal);
  const quotedDiscountAmount = Number(selection?.quotedDiscountAmount);
  storage.setItem(key, JSON.stringify({ ...value, savedAt: now,
    quotedAmountTotal: Number.isInteger(quotedAmountTotal) && quotedAmountTotal >= 0 ? quotedAmountTotal : null,
    quotedDiscountAmount: Number.isInteger(quotedDiscountAmount) && quotedDiscountAmount >= 0 ? quotedDiscountAmount : null }));
  return value;
}

export function readCommercePurchaseIntent(storage, now = Date.now()) {
  let raw;
  try { raw = JSON.parse(storage.getItem(key) || 'null'); } catch { return null; }
  const value = normalizeCommercePurchaseSelection(raw);
  if (!value || !Number.isFinite(raw.savedAt) || raw.savedAt > now
    || now - raw.savedAt > lifetime) return null;
  return { ...value, provisionalSubtotal: provisionalCommerceSubtotal(value),
    quotedAmountTotal: Number.isInteger(raw.quotedAmountTotal) && raw.quotedAmountTotal >= 0 ? raw.quotedAmountTotal : null,
    quotedDiscountAmount: Number.isInteger(raw.quotedDiscountAmount) && raw.quotedDiscountAmount >= 0 ? raw.quotedDiscountAmount : null };
}

export function clearCommercePurchaseIntent(storage) {
  storage.removeItem(key);
}

export function commercePurchaseReviewRequested(search = window.location.search) {
  return new URLSearchParams(search).get(PURCHASE_REVIEW_PARAM) === '1';
}
