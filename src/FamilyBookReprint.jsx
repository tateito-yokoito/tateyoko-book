import React, { useEffect, useRef, useState } from 'react';

const shippingFields = [
  ['recipient_name','お名前'], ['postal_code','郵便番号'], ['prefecture','都道府県'],
  ['city','市区町村'], ['line1','番地・建物名'], ['line2','部屋番号（任意）'],
];
const copies = [['standard','スタンダード冊子'],['premium','プレミアム冊子']];
const currency = new Intl.NumberFormat('ja-JP',{ style:'currency', currency:'JPY' });
const checkoutFunction = 'create-commerce-v2-additional-checkout';

export default function FamilyBookReprint({ client, book, onBack }) {
  const projectId = book.book_project_id;
  const [counts, setCounts] = useState({ standard:0, premium:0 });
  const [shipping, setShipping] = useState({});
  const [quote, setQuote] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const requestKey = useRef(null);
  const request = { projectId, standardExtraCount:counts.standard, premiumExtraCount:counts.premium };
  const countKey = counts.standard + ':' + counts.premium;
  const currentQuote = quote?.key === countKey ? quote.quote : null;

  useEffect(() => {
    if (!counts.standard && !counts.premium) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      client.functions.invoke(checkoutFunction,{ body:{ action:'quote', projectId,
        standardExtraCount:counts.standard, premiumExtraCount:counts.premium } })
        .then(({ data, error }) => {
          if (!active) return;
          if (error || !data?.success) setError('増刷できる作品か確認できませんでした。');
          else setQuote({ key:countKey, quote:data.quote });
        })
        .catch(() => { if (active) setError('増刷の見積を取得できませんでした。'); });
    },250);
    return () => { active=false; clearTimeout(timer); };
  }, [client,projectId,countKey,counts.standard,counts.premium]);

  const resetRequest = () => { requestKey.current=null; setError(''); };
  const submit = async event => {
    event.preventDefault();
    if (busy || !currentQuote) return;
    requestKey.current ||= crypto.randomUUID();
    setBusy(true);
    setError('');
    try {
      const { data,error } = await client.functions.invoke(checkoutFunction,{ body:{ ...request,
        action:'checkout',expectedQuote:currentQuote,shippingAddress:shipping,requestKey:requestKey.current,
        returnToFamilyApp:true,
      }});
      if (data?.retryRequired) {
        requestKey.current=null;
        throw new Error('前の決済期限が切れました。もう一度お進みください。');
      }
      if (error || !data?.success || !data.url) throw new Error('決済を開始できませんでした。もう一度お試しください。');
      const url=new URL(data.url);
      if (url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com') throw new Error('決済先を確認できませんでした。');
      window.location.assign(url.href);
    } catch (cause) { setError(cause.message); setBusy(false); }
  };

  return <main className="fp-section">
    <button className="fp-secondary" type="button" onClick={onBack} disabled={busy}>← 本棚へ戻る</button>
    <h1>BOOKを増刷する</h1>
    <p>{book.title || '完成したBOOK'}</p>
    <form className="fp-form fp-card" onSubmit={submit}>
      <fieldset className="fp-form fp-event-fields" disabled={busy}>
        <legend>冊数とお届け先</legend>
        {copies.map(([key,label]) => <label key={key}>{label}
          <input type="number" min="0" max="30" step="1" inputMode="numeric" value={counts[key]}
            onChange={event => {
              resetRequest(); setQuote(null);
              const count=Math.max(0,Math.min(30,Math.trunc(Number(event.target.value) || 0)));
              setCounts(previous => ({ ...previous,[key]:count }));
            }}/>
        </label>)}
        {shippingFields.map(([key,label]) => <label key={key}>{label}
          <input value={shipping[key] || ''} required={key!=='line2'} onChange={event => {
            resetRequest(); setShipping(previous => ({ ...previous,[key]:event.target.value }));
          }}/>
        </label>)}
        {currentQuote && <p role="status">お支払い合計 {currency.format(currentQuote.amount_total)}</p>}
        {error && <p role="alert" className="fp-error">{error}</p>}
        <button className="fp-primary" type="submit" disabled={!currentQuote || busy}>{busy?'準備中…':'金額を確認して決済へ'}</button>
      </fieldset>
    </form>
  </main>;
}
