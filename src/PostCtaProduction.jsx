import purchaseConditions from '../supabase/functions/_shared/purchase-conditions.json';
import React from "react";
import { StoryOrigin } from "./landing/StoryIntro.jsx";
import "./postcta-preview.css";
import { publicPurchaseHref, publicPurchaseLabel, publicPurchaseNote } from './lib/publicPurchaseCta.js';

const TRIAL = import.meta.env.VITE_GUEST_TRIAL_ENABLED === "true"
  ? "/?guest_trial=1" : "/?app=1&entry=trial";
const PURCHASE = publicPurchaseHref;

const FAQS = [
  ["無料3問の後、勝手に課金されますか？", "自動課金はありません。無料の3問にカード登録は不要です。続けたいと思ったときに、ご自身で購入を選べます。"],
  ["完成までどのくらいかかりますか？", "語る量やペースによって異なります。1〜3ヶ月を目安に、ゆっくりなら最長1年間取り組めます。製本・発送の時期は、内容が確定してからご案内します。"],
  ["途中で休んでも大丈夫ですか？", "一度に語り終える必要はありません。無理のないペースで進められます。利用期間などの条件は、お申し込み時の案内をご確認ください。"],
  ["スマートフォンが苦手でも使えますか？", "問いを読み、録音ボタンを押して話すところから始められます。写真や文章の整理、本に仕上げる作業は、信頼する方に手伝ってもらうこともできます。"],
  ["家族が制作を手伝えますか？", "ご本人の同意のもと、一緒に思い出を辿り、制作を手伝えます。信頼する方をサポーターとして招く方法もあります。ご本人のアカウントがない場合の始め方は、現在ご案内を準備しています。"],
  ["語った内容は誰に見えますか？", "完成した物語を家族に見せる範囲は、自分たちで選べます。本づくりを手伝うサポーターは、制作に必要な語りや写真などを扱います。完成した物語を見る家族とは役割が異なります。"],
  ["家族へのギフトはどう進めますか？", "購入画面からギフトを選べます。ご本人が制作する方法と、ご家族が制作を管理する方法から選んで進められます。"],
  ["ギフトの返金保証はありますか？", import.meta.env.VITE_VERSIONED_BOOK_SALES === 'true' ? purchaseConditions.gift : "ギフト購入には、決済日から45日以内かつ本編開始前までの返金保証があります。適用条件は、お申し込み前にご確認ください。"],
];

export default function PostCtaProduction() {
  return <>
    <StoryOrigin />

    <section className="hp-faq hp-section hp-shell" id="faq" aria-labelledby="faq-title">
      <p className="hp-label">始める前に、気になること。</p>
      <h2 id="faq-title">よくあるご質問</h2>
      <div>{FAQS.map(([question, answer]) => <details key={question}><summary>{question}<span aria-hidden="true">＋</span></summary><p>{answer}</p></details>)}</div>
    </section>

    <section className="hp-final hp-dark hp-section" aria-labelledby="final-title"><div className="hp-shell">
      <h2 id="final-title">まずは、3問。</h2>
      <p>人生を語るって、どんな感じだろう。<br />声で気軽に試してみてください。</p>
      <div className="hp-final-actions"><a className="hp-button" href={TRIAL}>3問を試してみる <span aria-hidden="true">→</span></a><a className="hp-button hp-final-gift" href={PURCHASE}>{publicPurchaseLabel} <span aria-hidden="true">→</span></a></div>
      <p className="hp-note">無料3問はカード登録不要・自動課金なし。{publicPurchaseNote}</p>
    </div></section>
  </>;
}
