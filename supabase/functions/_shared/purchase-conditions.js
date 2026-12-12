import purchaseConditionsR1 from './purchase-conditions.json' with { type: 'json' };
import refundPolicy from '../../../legal/refund-policy-r2.json' with { type: 'json' };

const version = 'book-2026-12-r2';
const support = refundPolicy.sections.find(([title]) => title === 'おまかせプランのキャンセル・返金')[1];
const interview = refundPolicy.sections.find(([title]) => title === 'おまかせプラン付きのギフト購入')[1];

export const purchaseConditionsR2 = {
  ...purchaseConditionsR1,
  version,
  support,
  interview,
  addon: '購入済みのBOOKにおまかせプランを追加します。BOOKの制作期限は引き継ぎます。\n\n' + support,
  documents: purchaseConditionsR1.documents.map(document => ({ ...document, version })),
};

export function purchaseConditionsForVersion(version) {
  if (version === purchaseConditionsR1.version) return purchaseConditionsR1;
  if (version === purchaseConditionsR2.version) return purchaseConditionsR2;
  return null;
}

export function isVersionedPurchaseConditions(version) {
  return purchaseConditionsForVersion(version) !== null;
}
