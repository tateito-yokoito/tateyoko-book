import BookIntake, {ContactWaiting} from './BookIntake.jsx';
import { useCallback, useEffect, useState } from 'react';
import { checkoutErrorMessage } from './lib/checkoutErrorMessage.js';

export function interviewAddonHref(projectId) {
  const preview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
    && window.location.origin === 'https://tateyoko-book-purchase-contracts.vercel.app';
  if (!projectId || (!preview && import.meta.env.VITE_BOOK_INTERVIEW_ADDON_ENABLED !== 'true')) return null;
  return '/?' + new URLSearchParams({ interview_addon_project: projectId }).toString();
}

const statusText = {
  paid: 'お支払いを確認しました。',
  included: 'このBOOKにはおまかせプランが含まれています。',
  refund_pending: 'キャンセル・返金のお手続き中です。',
  in_progress: 'このBOOKのおまかせプランは別の制作担当者がお申し込み中です。',
};

export default function BookInterviewAddon({ client, projectId, sessionId }) {
  const [offer, setOffer] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [intake,setIntake] = useState(null);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(true);

  const check = useCallback(async () => {
    setLoading(true);
    setMessage('');
    try {
      if (sessionId) {
        const { data, error } = await client.functions.invoke('sync-checkout-session', { body: { sessionId } });
        if (error || !data?.paid || data.order?.book_project_id !== projectId
          || data.order?.metadata?.order_kind !== 'interview_support_addon') {
          throw new Error('お支払いを確認中です。時間をおいてもう一度ご確認ください。');
        }
      }
      const { data, error } = await client.functions.invoke('create-commerce-v2-additional-checkout', {
        body: { action: 'interview_quote', projectId },
      });
      if (error || !data?.success) throw new Error(await checkoutErrorMessage(error, data, 'このBOOKの購入情報を確認できませんでした。'));
      setOffer(data);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setLoading(false);
    }
  }, [client, projectId, sessionId]);

  useEffect(() => { void check(); }, [check]);

  const checkout = async () => {
    if (!intake || !accepted || busy || !offer) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await client.functions.invoke('create-commerce-v2-additional-checkout', {
        body: { action: 'interview_checkout', projectId, intake, expectedQuote: offer.quote,
          acceptedPurchaseConditionsVersion: offer.purchaseConditions.version },
      });
      if (error || !data?.success) throw new Error(await checkoutErrorMessage(error, data, '決済を準備できませんでした。'));
      if (data.retryRequired) { setMessage(data.message); return; }
      if (!data.url && data.quote?.status !== 'available') { setOffer(data); return; }
      const destination = new URL(data.url);
      if (destination.protocol !== 'https:' || destination.hostname !== 'checkout.stripe.com') {
        throw new Error('決済先を確認できませんでした。');
      }
      window.location.assign(destination.href);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  return <main className="mx-auto max-w-xl space-y-5 px-6 py-8">
    <a href="/app" className="inline-block py-2 underline">家族アプリへ</a>
    <h1 className="text-xl font-semibold">おまかせプラン</h1>
    {message && <p role="alert">{message}</p>}
    {loading ? <p role="status">購入情報を確認しています…</p> : !offer
      ? <button onClick={check} className="min-h-11 underline">もう一度確認する</button>
      : offer.quote.status !== 'available' ? <p role="status">{statusText[offer.quote.status]}{offer.quote.status==='paid' && <ContactWaiting client={client} projectId={projectId} />}</p>
      : <>
        <p className="text-lg font-semibold">{offer.quote.amount_total.toLocaleString('ja-JP')}円（税込）</p>
        <p>{offer.purchaseConditions.addon}</p>
        <BookIntake key={projectId} client={client} projectId={projectId} onChange={setIntake} busy={busy} />
        <p>{offer.purchaseConditions.statutory}</p>
        {offer.purchaseConditions.documents && <nav className="flex flex-wrap gap-x-4" aria-label="適用文書">
          {offer.purchaseConditions.documents.map(({key,title,path,version}) => <a key={key}
            href={`${path}versions/${version}/`} target="_blank" rel="noopener noreferrer" className="underline">{title}</a>)}
        </nav>}
        <label className="flex min-h-11 gap-3 items-center">
          <input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} />
          {offer.purchaseConditions.agreement || '購入条件に同意する'}
        </label>
        <button disabled={!intake || !accepted || busy} onClick={checkout}
          className="min-h-11 rounded-lg bg-[#315a49] px-5 text-white disabled:opacity-50">
          お支払いへ進む
        </button>
      </>}
  </main>;
}
