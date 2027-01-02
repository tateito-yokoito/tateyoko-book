import CashDesk from './CashDesk.jsx';
import { isVersionedPurchaseConditions } from '../../supabase/functions/_shared/purchase-conditions.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApplicationCopy, paymentOptions } from '../BankTransferApplicationPreview.jsx';
import { individualPurchaseEndpoint, isIndividualInterviewQuote } from '../lib/individualPurchaseEndpoint.js';
import { formatIndividualApplicationDeadline } from '../../supabase/functions/_shared/individualApplicationDeadline.js';

const dateTime = new Intl.DateTimeFormat('ja-JP', { timeZone:'Asia/Tokyo', dateStyle:'medium', timeStyle:'short' });
const today = new Intl.DateTimeFormat('sv-SE', { timeZone:'Asia/Tokyo', dateStyle:'short' });
const yen = value => `${Number(value).toLocaleString('ja-JP')}円`;
const methodLabel = key => paymentOptions.find(option => option.key === key)?.label || '—';
const dateLabel = date => date ? formatIndividualApplicationDeadline(date) : '—';
const button = 'rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-700 disabled:opacity-50';
const primary = 'rounded-xl bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50';
const input = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2';
const card = 'rounded-2xl border border-slate-200 bg-white p-5';
const candidate = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  && import.meta.env.VITE_TEST_PURCHASE_RELAY === 'true'
  && import.meta.env.VITE_SUPABASE_URL === 'https://zpswxefgfabzvxdbtyvq.supabase.co';

const liveQuotes = import.meta.env.VITE_INDIVIDUAL_APPLICATION_ENABLED === 'true'
  && import.meta.env.VITE_VERSIONED_BOOK_SALES === 'true';

function IndividualQuote({ request }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function issue(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setUrl('');
    try {
      const result = await request('issue', {
        versionedConditionsTest: window.location.origin === 'https://tateyoko-book-purchase-contracts.vercel.app',
        standardExtraCount: Number(form.get('standardExtraCount')),
        premiumExtraCount: Number(form.get('premiumExtraCount')),
        validUntil: new Date(`${form.get('validDate')}T23:59:59+09:00`).toISOString(),
      });
      setUrl(result.applicationUrl);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return <details className={card}>
    <summary className="cursor-pointer font-medium">{candidate ? 'TEST用の個別申込みリンクを作る' : '個別申込みリンクを作る'}</summary>
    <form className="mt-3 space-y-3" onSubmit={issue}>
      {candidate && <p className="text-sm">プレミアムBOOKと聞き取り制作サポート</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">スタンダード追加冊子
          <input className={input} name="standardExtraCount" type="number" min="0" max="30" defaultValue="0" required />
        </label>
        <label className="text-sm">プレミアム追加冊子
          <input className={input} name="premiumExtraCount" type="number" min="0" max="30" defaultValue="0" required />
        </label>
        <label className="text-sm">申込み期限
          <input className={input} name="validDate" type="date" min={today.format(new Date())} required />
        </label>
      </div>
      <button className={primary} type="submit" disabled={busy}>リンクを作る</button>
      {error && <p role="alert">{error}</p>}
      {url && <label className="block text-sm">{candidate ? 'TEST申込みリンク' : '申込みリンク'}<input className={input} value={url} readOnly /></label>}
    </form>
  </details>;
}

function LinkedInterview({ client, interview, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = interview.production_consent_at
        ? await client.rpc('record_individual_interview_started', {
          input_consultation_id: interview.id,
          input_occurred_at: new Date(`${values.get('occurred')}+09:00`).toISOString(),
        })
        : await client.functions.invoke('admin-commerce-v2-consultations', {
          body: { action: 'record_production_consent', consultationId: interview.id,
            consentEvidence: String(values.get('evidence')).trim() },
        });
      if (result.error || result.data?.error) throw Error(result.data?.error || result.error?.message);
      await onChange();
    } catch (cause) {
      setError(cause.message || '聞き取り制作の状況を保存できませんでした。');
    } finally {
      setBusy(false);
    }
  }
  return <section className={`${card} space-y-3`}>
    <h3 className="font-medium">聞き取り制作</h3>
    {interview.status === 'in_production' ? <p role="status">初回インタビュー実施済み・制作中</p>
      : <form className="grid gap-3" onSubmit={save}>
        {interview.production_consent_at
          ? <label>初回インタビューを実施した日時（日本時間）
            <input className={input} name="occurred" type="datetime-local" required />
          </label>
          : <label>本人承諾の確認記録
            <textarea className={input} name="evidence" minLength="10" maxLength="1000" required />
          </label>}
        <button className={primary} type="submit" disabled={busy}>
          {interview.production_consent_at ? '実施日時を記録して制作を開始する' : '本人承諾を記録する'}
        </button>
      </form>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

const bankStatusLabels = {
  overdue: '期限経過', late_review: '期限後着金・確認待ち', cancelled: '取消済み',
  refund_pending: '取消済み・返金待ち', refunded: '返金済み',
};

function PaymentStatus({ paidAt, bankStatus }) {
  const label = bankStatusLabels[bankStatus] || (paidAt ? '入金済み' : '入金待ち');
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs ${paidAt
    ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>{label}</span>;
}

function BankReviewActions({ receipt, review, busy, run }) {
  const cancelled = Boolean(review?.cancelledAt);
  const reasonForm = (action, label, heading) => <form className="grid gap-2 border-t border-slate-100 pt-4" onSubmit={event => {
    event.preventDefault();
    const { note } = Object.fromEntries(new FormData(event.currentTarget));
    run(action, { note }, label + '操作を記録しました。');
  }}>
    <h4 className="text-sm font-medium">{heading}</h4>
    <label className="grid gap-1 text-sm">理由<textarea name="note" className={input} required maxLength={500}/></label>
    <button type="submit" className={button} disabled={busy}>{label}</button>
  </form>;

  return <>
    {review?.reference && <DetailFields fields={[
      ['着金額', yen(review.amount)], ['着金日', dateLabel(review.receivedOn)],
      ['入金照合番号', review.reference.slice(5)],
      ...(review.refundedOn ? [
        ['返金日', dateLabel(review.refundedOn)], ['返金照合番号', review.refundReference],
      ] : []),
    ]}/>}
    {cancelled && <p className="text-sm">取消理由　{review.cancelNote}</p>}
    {receipt.bankStatus === 'late_review' && review.amount === receipt.offer.total &&
      reasonForm('accept_late_bank', '期限後の着金を受理する', '期限後着金の受理')}
    {!cancelled && !receipt.paidAt &&
      reasonForm('cancel_bank', '申込みを取り消す', '銀行振込申込みの取消')}
    {receipt.bankStatus === 'refund_pending' && <form className="grid gap-2 border-t border-slate-100 pt-4" onSubmit={event => {
      event.preventDefault();
      const { receivedOn, reference } = Object.fromEntries(new FormData(event.currentTarget));
      run('record_bank_refund', { receivedOn, reference:reference.trim() }, '手動返金の完了を記録しました。');
    }}>
      <h4 className="text-sm font-medium">手動返金の完了記録</h4>
      <p className="text-sm">{yen(review.amount)}の全額返金が完了した後に記録してください。</p>
      <label className="grid gap-1 text-sm">返金日<input name="receivedOn" type="date" className={input} required
        min={review.receivedOn} max={today.format(new Date())}/></label>
      <label className="grid gap-1 text-sm">返金照合番号<input name="reference" className={input} required
        minLength={3} maxLength={100} pattern={'[a-zA-Z0-9_\\-]{3,100}'}/></label>
      <button type="submit" className={primary} disabled={busy}>返金済みを記録する</button>
    </form>}
  </>;
}

function DetailFields({ fields }) {
  return <dl className="grid gap-4 text-sm sm:grid-cols-2">
    {fields.map(([label,value]) => <div className="min-w-0" key={label}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 break-words">{value}</dd>
    </div>)}
  </dl>;
}

function downloadDocument(text, receptionNumber, name) {
  const url = URL.createObjectURL(new Blob([text], { type:'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${receptionNumber}-${name}.txt`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ApplicationDetail({ id, request, client, onBack }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('');
  const [receivedOn, setReceivedOn] = useState(today.format(new Date()));
  const [reference, setReference] = useState('');
  const [delivered, setDelivered] = useState(false);
  const [documents, setDocuments] = useState(null);
  const [testReceiptUrl, setTestReceiptUrl] = useState('');
  const resendKey = useRef(null);

  useEffect(() => {
    let active = true;
    request('status', { id }).then(value => { if (active) setDetail(value); })
      .catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [id, request]);

  async function run(action, data, message) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await request(action, { id, ...data });
      if (action === 'payment_notice') setDocuments(result);
      else {
        if (action === 'resend_customer_mail') {
          resendKey.current = null;
          setTestReceiptUrl(result.testReceiptUrl || '');
        }
        setDetail(action === 'status' ? result : await request('status', { id }));
      }
      if (message) setNotice(message);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  const receipt = detail?.receipt;
  const applicant = receipt?.applicant;
  const confirmedDate = detail?.receivedOn;
  const bankReview = detail?.bankReview;
  async function approveInterviewBook() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { error: approvalError } = await client.rpc('approve_individual_interview_book', { input_application_id: id });
      if (approvalError) throw approvalError;
      setNotice('申込み控えからBOOKと日程相談に進めるようになりました。');
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  const isBank = receipt?.paymentKey === 'bank';
  const testBankHandoff = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
    && import.meta.env.VITE_SUPABASE_URL === 'https://zpswxefgfabzvxdbtyvq.supabase.co';
  const liveBankHandoff = import.meta.env.VITE_INDIVIDUAL_BANK_ACTIVATION === 'true'
    && isVersionedPurchaseConditions(receipt?.paymentTerms?.purchaseConditions?.version);
  const canApproveInterview = (testBankHandoff || liveBankHandoff)
    && receipt?.paidAt && isBank && isIndividualInterviewQuote(receipt.offer);
  const minDate = receipt ? today.format(new Date(receipt.acceptedAt)) : '';
  const latestDate = receipt?.paidAt ? today.format(new Date(receipt.paidAt)) : today.format(new Date());

  return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={button} onClick={onBack}>一覧に戻る</button>
      <button type="button" className={button} disabled={busy} onClick={() => run('status')}>再読み込み</button>
      {receipt?.paidAt && receipt.paymentKey === 'card' && <button type="button" className={button} disabled={busy} onClick={()=>{
        if (!window.confirm('申込み時のメールアドレスへ、家族アプリとBOOK制作の案内を送りますか？')) return;
        run('send_book_setup', {requestKey:crypto.randomUUID()}, 'BOOK制作の案内を送信しました。');
      }}>家族アプリ・BOOK制作の案内を送る</button>}
      {canApproveInterview && <button type="button" className={button} disabled={busy} onClick={approveInterviewBook}>BOOKへの接続を許可する</button>}
    </div>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
    {!receipt && !error && <p role="status" className="text-sm text-slate-500">申込みを読み込んでいます…</p>}
    {receipt && <>
      <section className={card} aria-labelledby="individual-detail">
        <h3 id="individual-detail" className="mb-4 text-lg font-medium">受付番号 {receipt.receptionNumber}</h3>
        <DetailFields fields={[
          [applicant.company_name ? 'ご担当者名' : 'お申込者名', applicant.name],
          ...(applicant.company_name ? [['法人名（契約名義）', applicant.company_name]] : []),
          ['ふりがな', [applicant.family_name_kana,applicant.given_name_kana].filter(Boolean).join(' ') || '—'],
          ['メールアドレス', applicant.email], ['電話番号', applicant.phone],
          ['申込日時', dateTime.format(new Date(receipt.acceptedAt))],
          ['申込金額（税込）', yen(receipt.offer.total)], ['支払方法', methodLabel(receipt.paymentKey)],
          ['支払期限', dateLabel(receipt.dueDate)], ['支払状況', <PaymentStatus paidAt={receipt.paidAt} bankStatus={receipt.bankStatus}/>],
          ['入金日', confirmedDate ? dateLabel(confirmedDate) : receipt.paidAt ? '未記録' : '—'],
          ['承諾メール', detail.customerMailId ? '送信済み' : '送信確認なし'],
        ]}/>
      </section>
      <section className={card} aria-labelledby="individual-order">
        <h3 id="individual-order" className="mb-4 font-medium">商品・金額・提供条件</h3>
        <DetailFields fields={[
          ...receipt.offer.items.map(({label, amount}) => [label,yen(amount)]),
          ['納品時期',receipt.offer.service.delivery],
        ]}/>
        <p className="mt-4 text-sm">{receipt.offer.service.summary}</p>
        {Array.isArray(receipt.offer.service.details) && <div className="mt-4"><DetailFields fields={receipt.offer.service.details.map(({label,value}) => [label,value])}/></div>}
      </section>
      <section className={card} aria-labelledby="individual-consents">
        <h3 id="individual-consents" className="mb-2 font-medium">同意記録</h3>
        <p className="mb-3 text-sm">同意日時 {dateTime.format(new Date(receipt.acceptedAt))}（日本時間）</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">{receipt.accepted.map(({key,text}) => <li key={key}>{text}</li>)}</ul>
        <dl className="mt-3 space-y-1 text-sm">{receipt.versions.map(({key,title,version}) =>
          <div key={key}><dt className="inline font-medium">{title}</dt> <dd className="inline">{version}</dd></div>)}</dl>
        {receipt.dataNotice && <p className="mt-2 text-sm">国外提供の案内 {receipt.dataNotice.version}</p>}
      </section>
      <section className="book-user-light transfer-preview rounded-2xl border border-slate-200 bg-white">
        <div className="transfer-preview-inner">
          <ApplicationCopy application={{...receipt,acceptedAt:new Date(receipt.acceptedAt),
            payment:paymentOptions.find(option => option.key === receipt.paymentKey)}} summary="お客様向け申込控えを見る"/>
        </div>
      </section>
      {detail.interview && <LinkedInterview key={detail.interview.id} client={client} interview={detail.interview}
        onChange={() => run('status')} />}
      <section className={`${card} space-y-4`} aria-labelledby="individual-actions">
        <h3 id="individual-actions" className="font-medium">管理操作</h3>
        <div className="space-y-2">
          <p className="text-sm">承諾メールの送信先 {candidate ? 'TESTメール受信先' : receipt.confirmationEmail || applicant.email}</p>
          <button type="button" className={button} disabled={busy || Boolean(bankReview?.cancelledAt)} onClick={() => {
            resendKey.current ??= crypto.randomUUID();
            run('resend_customer_mail', { requestKey:resendKey.current }, '承諾メールを再送しました。');
          }}>承諾メールを再送する</button>
          {testReceiptUrl && <a className="block text-sm underline" href={testReceiptUrl}>再送したTEST控えを開く</a>}
        </div>
        {isBank && <BankReviewActions receipt={receipt} review={bankReview} busy={busy} run={run}/>}
        {isBank && !receipt.paidAt && !bankReview?.reference && <form className="grid gap-3 border-t border-slate-100 pt-4" onSubmit={event => {
          event.preventDefault();
          run('confirm_bank', {amount:Number(amount),receivedOn,reference:reference.trim()}, '銀行振込の着金を記録しました。');
        }}>
          <h4 className="text-sm font-medium">銀行振込の入金確認</h4>
          <label className="grid gap-1 text-sm">実際の入金額（円）<input className={input} type="number" min="0" step="1" required value={amount} onChange={event=>setAmount(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">入金日<input className={input} type="date" required min={minDate} max={latestDate} value={receivedOn} onChange={event=>setReceivedOn(event.target.value)} /></label>
          <label className="grid gap-1 text-sm">入金照合番号（半角英数字・ハイフン・アンダースコア）<input className={input} required
            minLength={3} maxLength={100} pattern={'[a-zA-Z0-9_\\-]{3,100}'} value={reference} onChange={event=>setReference(event.target.value)} /></label>
          <button className={primary} disabled={busy}>{receipt.bankStatus ? '着金を記録する' : '入金を確認する'}</button>
        </form>}
        {receipt.paidAt && <form className="grid gap-3 border-t border-slate-100 pt-4" onSubmit={event => {
          event.preventDefault();
          run('payment_notice', {acceptanceDelivered:delivered,receivedOn:confirmedDate || receivedOn}, '入金後の書面を作成しました。');
        }}>
          {isBank && !confirmedDate && <label className="grid gap-1 text-sm">実際の入金日<input className={input}
            type="date" min={minDate} max={latestDate} required value={receivedOn} onChange={event=>setReceivedOn(event.target.value)} /></label>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" required checked={delivered}
            onChange={event=>setDelivered(event.target.checked)} />お客様に承諾メールが届いたことを確認しました</label>
          <button className={primary} disabled={busy}>入金後通知書・領収書を発行する</button>
        </form>}
        {documents && [
          ['前払代金の受領通知書',documents.notice], ['領収書',documents.receipt],
        ].map(([label,text]) => <div key={label} className="space-y-2">
          <label className="grid gap-2 text-sm">{label}<textarea rows={8} readOnly className={input} value={text}/></label>
          <button className={button} type="button" onClick={()=>downloadDocument(text,receipt.receptionNumber,label)}>{label}をダウンロード</button>
        </div>)}
      </section>
    </>}
  </div>;
}

export default function IndividualApplicationReview({ client, initialId }) {
  const [id, setId] = useState(initialId || null);
  const [page, setPage] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const request = useCallback(async (action, parameters) => {
    if (candidate) {
      const { data: { session } } = await client.auth.getSession();
      if (!session) throw new Error('ログインが必要です。');
      const response = await fetch(individualPurchaseEndpoint('individual-application'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action, ...parameters }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '個別申込みの処理を確認できませんでした。');
      return result;
    }
    const {data,error} = await client.functions.invoke('individual-application', {body:{action,...parameters}});
    if (error) {
      const result = await error.context?.json().catch(() => null);
      throw new Error(result?.error || '個別申込みの処理を確認できませんでした。');
    }
    return data;
  }, [client]);

  useEffect(() => {
    if (id) return;
    let active = true;
    let inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await request('list', {page});
        if (active) { setResult(response); setError(''); }
      } catch (cause) {
        if (active) setError(cause.message);
      } finally { inFlight = false; }
    }
    void load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [id,page,reload,request]);

  if (id) return <ApplicationDetail key={id} id={id} request={request} client={client} onBack={()=>setId(null)}/>;
  function goPage(next) { setResult(null); setPage(next); }
  return <div className="space-y-3">
    <CashDesk client={client}/>
    {(candidate || liveQuotes) && <IndividualQuote request={request} />}
    <button type="button" className={button} onClick={()=>setReload(current=>current+1)}>再読み込み</button>
    {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {!result && !error ? <p role="status" className="text-sm text-slate-500">申込みを読み込んでいます…</p> : null}
    {result && (result.rows.length ? <div className={`${card} overflow-x-auto`}>
      <table className="w-full min-w-[52rem] text-left text-sm" aria-label="個別申込み一覧">
        <thead className="border-b border-slate-200 text-xs text-slate-500">
          <tr>{['受付番号','お申込者名','法人名','申込日','申込金額（税込）','支払方法','支払期限','支払状況'].map(label =>
            <th className="px-2 py-3 font-medium" scope="col" key={label}>{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{result.rows.map(row =>
          <tr key={row.id} onClick={()=>setId(row.id)} className="cursor-pointer hover:bg-slate-50">
            <td className="px-2 py-3"><button type="button" className="whitespace-nowrap font-medium underline underline-offset-4"
              aria-label={`${row.receptionNumber} ${row.name}の申込み詳細`} onClick={event=>{event.stopPropagation();setId(row.id);}}>{row.receptionNumber}</button></td>
            <td className="px-2 py-3">{row.name}</td><td className="px-2 py-3">{row.company || '—'}</td>
            <td className="whitespace-nowrap px-2 py-3">{dateTime.format(new Date(row.acceptedAt))}</td>
            <td className="whitespace-nowrap px-2 py-3">{yen(row.amount)}</td><td className="px-2 py-3">{methodLabel(row.paymentKey)}</td>
            <td className="whitespace-nowrap px-2 py-3">{dateLabel(row.dueDate)}</td>
            <td className="px-2 py-3"><PaymentStatus paidAt={row.paidAt} bankStatus={row.bankStatus}/></td>
          </tr>)}</tbody>
      </table>
    </div> : <p className={card}>申込みはまだありません。</p>)}
    {(page>0 || result?.hasMore) && <div className="flex gap-2">
      {page>0 && <button type="button" className={button} onClick={()=>goPage(page-1)}>前の一覧</button>}
      {result?.hasMore && <button type="button" className={button} onClick={()=>goPage(page+1)}>次の一覧</button>}
    </div>}
  </div>;
}
