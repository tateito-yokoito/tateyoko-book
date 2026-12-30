import React from 'react';

export const omakasePlanTitle = 'おまかせプラン';
export const omakaseConsultationLabel = 'おまかせプランのご相談・ご質問はこちら';

export default function OmakasePlan({ headingId, price, showGiftGuarantee = false, selected = false, selectionControl, children }) {
  const DetailHeading = headingId ? 'h3' : 'h4';
  return <article className={selected ? 'omakase-plan omakase-plan-selected' : 'omakase-plan'} aria-labelledby={headingId}>
    {!headingId && <h3>{omakasePlanTitle}</h3>}
    {selectionControl}
    <p>人生インタビューから写真の挿入、BOOKの仕上げまで。スマホの操作も最小限に、安心してスタッフにお任せいただけます。</p>
    <p>まずはご自身で始めて、後から追加することもできます。</p>
    <p className="omakase-price"><strong>{Number.isInteger(price) ? `＋${price.toLocaleString('ja-JP')}円` : '価格を確認中'}</strong> <small>（税込）</small></p>
    {showGiftGuarantee && <p className="omakase-gift-note">インタビュー後もBOOK返金保証あり（条件付き）</p>}
    <details className="omakase-details">
      <summary>詳しいサービス内容</summary>
      <section>
        <DetailHeading>サービスの流れ</DetailHeading>
        <ol>
          <li>お申し込み・お支払い</li>
          <li>ご希望の方法で進め方のご説明・日程のご相談</li>
          <li>人生インタビュー（電話・オンライン・対面）</li>
          <li>AIを活用した原稿づくり、スタッフによる確認・調整、写真の挿入・仕上げ</li>
          <li>お客様による完成前のご確認（アプリまたはPDF）</li>
          <li>冊子とWeb BOOK・家族アプリを納品</li>
        </ol>
      </section>
      <section>
        <DetailHeading>ご利用にあたって</DetailHeading>
        <p>※ インタビューは60〜120分程度、1〜2回を目安に、ご相談しながら柔軟に進めます。</p>
        <p>※ 対面の場合は、交通費や会場費が別途かかる場合があります。</p>
        <p>※ スタンダード・プレミアムのすべての機能をご利用いただけます。ご自身でアプリから語りや写真を追加・編集することもできます。</p>
      </section>
      <section>
        <DetailHeading>ギフト購入なら、インタビュー後も安心の返金保証</DetailHeading>
        <p>人生インタビューを受けた後でも、ギフト返金保証期間内であれば、BOOK代金の返金が可能です。</p>
        <p>おまかせプラン料の返金は、初回インタビューの前日までのお申し出が必要です。</p>
        <p>※ 詳しくは「<a href="/legal/refunds/" target="_blank" rel="noopener noreferrer">キャンセル・返金ポリシー</a>」をご覧ください。</p>
      </section>
    </details>
    {children}
  </article>;
}
