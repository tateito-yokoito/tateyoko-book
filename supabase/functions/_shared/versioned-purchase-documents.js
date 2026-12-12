import purchaseConditionsR1 from './purchase-conditions.json' with { type: 'json' };
import { purchaseConditionsR2 } from './purchase-conditions.js';
import refundPolicy from '../../../legal/refund-policy-r2.json' with { type: 'json' };
import prices from './book-product-prices.json' with { type: 'json' };

export const individualPaymentDeadline = 'お申込日の翌営業日から3営業日以内にお支払いください。営業日は土日・祝日を除く平日です。';

export const individualPurchaseAgreement =
  '申込み内容・提供条件・制作期間・返金条件・利用規約・プライバシーポリシーを確認し、国外提供を含む個人情報の取り扱いに同意します。';

export function versionedPurchaseDocuments(documents, effectiveOn, conditions = purchaseConditionsR1) {
  const yen = value => value.toLocaleString('ja-JP') + '円';
  return documents.map(document => {
    const reference = conditions.documents.find(item => item.key === document.key);
    const sections = Object.fromEntries(document.sections.map(([heading, text]) =>
      [heading, text.replaceAll('たて糸∞よこ糸', 'たて糸♾️よこ糸')]));
    if (document.key === 'terms') {
      sections['制作と納品'] = conditions.production + '\n\n' + sections['制作と納品'];
      const cancellation = Object.keys(sections).find(title => /キャンセル|返金/.test(title));
      if (cancellation) sections[cancellation] = 'キャンセルと返金の条件は、ご契約時の「キャンセル・返金ポリシー」と個別に合意した契約条件をご確認ください。\n\n' + conditions.statutory;
    }
    if (document.key === 'commerce') {
      const details = sections['販売価格（税込）'].split('\n\n').slice(1);
      sections['販売価格（税込）'] = [
        ['・スタンダードBOOK　' + yen(prices.standard), '・プレミアムBOOK　' + yen(prices.premium),
          '・聞き取り・制作サポート　' + yen(prices.interviewSupport),
          '・追加冊子（スタンダード）　' + yen(prices.standardExtra) + '／冊',
          '・追加冊子（プレミアム）　' + yen(prices.premiumExtra) + '／冊'].join('\n'),
        ...details,
      ].join('\n\n');
      sections['商品の引渡時期・サービスの提供時期'] += '\n\n' + conditions.production;
      sections['返品・キャンセル・返金'] = [conditions.self, conditions.gift, conditions.giftAmount,
        conditions.interview, conditions.support, conditions.statutory,
        '詳細は「キャンセル・返金ポリシー」をご確認ください。既存の契約には、ご契約時の条件が適用されます。'].join('\n\n');
    }
    if (document.key === 'refund' && conditions.version === purchaseConditionsR2.version) {
      return { ...document, ...refundPolicy, version: reference.version, revisedDate: effectiveOn, effectiveDate: effectiveOn };
    }
    if (document.key === 'refund') {
      sections['ご自身のためのBOOK購入'] = conditions.self + '\n\n購入者と主人公が異なる場合でも、適用される条件はお申込み時の表示・契約条件で確認できます。法人名義の購入は個別に合意した条件が適用されます。';
      sections['ギフトとしてのBOOK購入'] = [conditions.gift, conditions.giftAmount,
        '銀行振込の場合のお支払い日は着金日、クレジットカードの場合は決済日です。'].join('\n\n');
      sections['聞き取り・制作サポート'] = conditions.support;
      sections['聞き取り・制作サポート付きのギフト購入'] = conditions.interview;
      sections['法令上の権利と既存契約'] = conditions.statutory + '\n\nすでにご契約いただいているお客様には、ご契約時の条件が引き続き適用されます。';
    }
    return { ...document, version: reference.version, enactedDate: document.enactedDate,
      revisedDate: effectiveOn, effectiveDate: effectiveOn, sections: Object.entries(sections),
      relatedDocumentKeys: ['terms', 'commerce'].includes(document.key) ? ['refund'] : document.relatedDocumentKeys };
  });
}
