import { isVersionedPurchaseConditions } from '../supabase/functions/_shared/purchase-conditions.js';
import { individualPurchaseEndpoint, isGuestBookOffer, isIndividualInterviewQuote } from './lib/individualPurchaseEndpoint.js';
import { bookReturnClause, bookRefundPolicy } from './lib/bookReturnPolicy.js';
import React, { useEffect, useRef, useState } from 'react';
import { Check, CreditCard, Landmark } from 'lucide-react';
import IndividualBookHandoff, { individualResumeKey } from './IndividualBookHandoff.jsx';
import ReceiptBookHandoff from './ReceiptBookHandoff.jsx';
import PersonNameFields from './PersonNameFields.jsx';
import documents from '../legal/documents.json';
import { formatIndividualApplicationDeadline, individualApplicationDeadline } from '../supabase/functions/_shared/individualApplicationDeadline.js';
import './bank-transfer-application-preview.css';

const yen = value => value.toLocaleString('ja-JP') + '円';
export const paymentOptions = [
  { key:'bank', label:'銀行振込', Icon:Landmark },
  { key:'card', label:'クレジットカード', Icon:CreditCard },
];
const previewDataNotice = documents.find(document => document.key === 'privacy').applicationDataNotice;
const consents = [
  { key:'agreement', text:previewDataNotice.agreement },
  { key:'recording', text:'制作に必要なインタビューの録音、文字起こし・文章編集、および制作スタッフによる情報の取り扱いに同意します。' },
];
const initialContact = {company_name:'', family_name:'', given_name:'', family_name_kana:'', given_name_kana:'', email:'', phone:'', agreement:false, recording:false, productionTerms:false};
const previewReceptionNumber = 'BOOK-K7M4R8';

function OrderSummary({ offer, payment }) {
  return <dl className="transfer-preview-summary">
    {offer.items.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{yen(item.amount)}</dd></div>)}
    <div className="transfer-preview-total"><dt>お支払い合計（税込）</dt><dd>{yen(offer.total)}</dd></div>
    {payment && <div><dt>お支払い方法</dt><dd><payment.Icon size={17} aria-hidden="true"/>{payment.label}</dd></div>}
  </dl>;
}

function ServiceDetails({ service }) {
  return <section className="transfer-preview-service">
    <h2>サービス提供内容</h2>
    <p>{service.summary}</p>
    <details>
      <summary>詳しいサービス提供条件を見る</summary>
      {Array.isArray(service.details) && <dl>{service.details.map(({label,value}) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
    </details>
  </section>;
}

function documentUrl(document, section = '') {
  return document.path + 'versions/' + document.version + '/' + section;
}

function KeyConditions({ service, paymentKey, policies, paymentTerms }) {
  const returns = !service.returnsSummary && bookReturnClause(policies);
  const refundPolicy = policies.find(document => document.key === 'refund') || bookRefundPolicy;
  const cancellation = service.cancellation || [];
  return <dl className="transfer-preview-conditions">
    <div><dt>お支払い時期</dt><dd>
      {paymentTerms?.deadline || 'お申込日の翌営業日から3営業日以内にお支払いください。営業日は土日・祝日を除く平日です。'}
      {paymentKey === 'bank' && <><br/>{paymentTerms?.bankFee || '銀行振込の場合、振込手数料はお客様のご負担となります。'}</>}
    </dd></div>
    <div><dt>納品時期</dt><dd>{service.delivery}</dd></div>
    <div><dt>キャンセル・返金条件</dt><dd className="transfer-preview-refund-rules">
      {service.returnsSummary ? <>
        <ul>
          {cancellation.map(({ title, text }) => <li key={title}><strong>{title}</strong>：{text}</li>)}
          <li><strong>冊子</strong>：{service.returnsSummary}</li>
        </ul>
        <p>{service.rights}</p>
        <p>詳しくは「<a href={documentUrl(refundPolicy)} target="_blank" rel="noopener noreferrer">{refundPolicy.title}</a>」をご確認ください。</p>
      </> : cancellation.map(({ title, text }) => <div key={text}>
        {title && <h3>{title}</h3>}<p>{text}</p>
      </div>)}
      {paymentTerms?.purchaseConditions
        ? <><p>{paymentTerms.purchaseConditions.production}</p><p>{paymentTerms.purchaseConditions.self}</p><p>{paymentTerms.purchaseConditions.statutory}</p></>
        : paymentTerms?.productionPeriod && <p>制作期間は{paymentTerms.productionPeriod}です。購入者都合の任意返金保証はありません。</p>}
    </dd></div>
    {returns && <div><dt>{returns[0]}</dt><dd className="transfer-preview-refund-rules">
      {returns[1].split('\n\n').map(paragraph => <p key={paragraph}>{paragraph}</p>)}
    </dd></div>}
  </dl>;
}

function PaymentMethods({ paymentKey, onChange }) {
  return <fieldset className="transfer-preview-payments">
    <legend>お支払い方法</legend>
    {paymentOptions.map(({ key, label, Icon }) => <label key={key}>
      <input type="radio" name="payment-method" checked={paymentKey === key} onChange={() => onChange(key)}/>
      <Icon size={19} aria-hidden="true"/>{label}
    </label>)}
  </fieldset>;
}

function PaymentDeadline({ application, label = 'お支払い期限' }) {
  return <p>{label}　<time dateTime={application.dueDate}>{formatIndividualApplicationDeadline(application.dueDate)}</time></p>;
}

function ApplicationDataNotice({ notice }) {
  return <section className="transfer-preview-data-notice">
    <p>{notice.summary}</p>
    <details>
      <summary>国外での個人情報の取扱いを見る</summary>
      <dl>{notice.providers.map(({name,description,url}) => <div key={name}>
        <dt>{name}</dt><dd>{description} <a href={url} target="_blank" rel="noopener noreferrer">データ保護条項</a></dd>
      </div>)}</dl>
      <p>{notice.jurisdictions}</p>
      <ul>{notice.references.map(({label,url}) => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer">{label}</a></li>)}</ul>
    </details>
  </section>;
}

function ConfirmationEmailNotice({ application, transactional }) {
  if (!transactional || application.confirmationEmail === null) {
    return <p>本番では、ご入力のメールアドレスにお申込みの控えをお送りします。</p>;
  }
  if (!application.confirmationEmailSent) {
    return <p>お申込みの控えのメールは送信確認中です。下の「申込みの控えを見る」から内容をご確認いただけます。</p>;
  }
  return <p>お申込みの控えを <strong>{application.confirmationEmail}</strong> にメールでお送りしました。</p>;
}

export function ApplicationCopy({ application, summary = '申込みの控えを見る' }) {
  const { offer, payment, acceptedAt, versions, accepted, applicant } = application;
  const privacy = versions.find(document => document.key === 'privacy');
  return <details className="transfer-preview-copy">
    <summary>{summary}</summary>
    {application.receptionNumber && <p>受付番号 {application.receptionNumber}</p>}
    <p>同意日時 {new Intl.DateTimeFormat('ja-JP', {
      dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Tokyo',
    }).format(acceptedAt)}（日本時間）</p>
    <p>申込内容・提供条件の版 {offer.revision}</p>
    <PaymentDeadline application={application}/>
    <dl className="transfer-preview-conditions">
      {applicant.company_name && <div><dt>法人名（契約名義）</dt><dd>{applicant.company_name}</dd></div>}
      <div><dt>{applicant.company_name ? 'ご担当者名' : '氏名'}</dt><dd>{applicant.name}</dd></div>
      {(applicant.family_name_kana || applicant.given_name_kana) && <div><dt>ふりがな</dt>
        <dd>{[applicant.family_name_kana, applicant.given_name_kana].filter(Boolean).join(' ')}</dd></div>}
      <div><dt>メールアドレス</dt><dd>{applicant.email}</dd></div>
      <div><dt>電話番号</dt><dd>{applicant.phone}</dd></div>
      <div><dt>BOOKの主人公</dt><dd>{applicant.subject}</dd></div>
    </dl>
    <OrderSummary offer={offer} payment={payment}/>
    <ServiceDetails service={offer.service}/>
    <KeyConditions service={offer.service} paymentKey={payment.key} policies={versions} paymentTerms={application.paymentTerms}/>
    <h2>同意の記録</h2>
    <ul>{accepted.map(({key,text}) => <li key={key}>{text}</li>)}</ul>
    {application.dataNotice && <><p>国外での個人情報の取扱いの版 {application.dataNotice.version}</p>
      {privacy?.applicationDataNotice ? <p><a href={documentUrl(privacy, '#individual-application-data')}
        target="_blank" rel="noopener noreferrer">国外での個人情報の取り扱いを確認する</a></p>
        : <ApplicationDataNotice notice={application.dataNotice}/>}</>}
    <dl className="transfer-preview-conditions">{versions.map(({key,title,version}) =>
      <div key={key}><dt>{title}</dt><dd>{version}</dd></div>)}</dl>
  </details>;
}

export default function BankTransferApplicationPreview({ transactional = false }) {
  const test = !transactional || import.meta.env.VITE_PUBLIC_TEST_MODE === 'true';
  const [offer, setOffer] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState('application');
  const [paymentKey, setPaymentKey] = useState('bank');
  const [contact, setContact] = useState(initialContact);
  const [application, setApplication] = useState(null);
  const [submitError, setSubmitError] = useState('');
  const [receiptCopied, setReceiptCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [expiredAt, setExpiredAt] = useState(null);
  const [rules, setRules] = useState({ documents, consents, dataNotice:previewDataNotice });
  const capability = useRef(transactional ? new URLSearchParams(window.location.hash.slice(1)) : null);
  const liveBankHandoff = !test && import.meta.env.VITE_INDIVIDUAL_BANK_ACTIVATION === 'true';
  const liveGuestCheckout = !test && import.meta.env.VITE_HP_GUEST_CHECKOUT === 'true';
  const canUseBookHandoff = transactional && (liveBankHandoff || liveGuestCheckout ||
    test && import.meta.env.VITE_SUPABASE_URL === 'https://zpswxefgfabzvxdbtyvq.supabase.co');
  const heading = useRef(null);
  const payment = paymentOptions.find(option => option.key === paymentKey);

  async function request(action, data, signal) {
    const response = await fetch(individualPurchaseEndpoint('individual-application'), {
      method:'POST', signal, headers:{ 'Content-Type':'application/json' },
      body:JSON.stringify({action, ...data}),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'お申込みを処理できませんでした。');
    return result;
  }

  function showReceipt(result) {
    const method = paymentOptions.find(option => option.key === result.paymentKey);
    setApplication({ ...result, acceptedAt:new Date(result.acceptedAt), payment:method });
    setOffer({ ...result.offer, bank:result.bank });
    setPaymentKey(result.paymentKey);
    go(result.paymentKey === 'bank' ? 'bank_receipt' : result.paidAt ? 'card_paid' : 'card_pending');
  }

  useEffect(() => {
    const controller = new AbortController();
    if (transactional) {
      if (canUseBookHandoff && !capability.current.has('receipt')
        && new URLSearchParams(window.location.search).get('individual_resume') === '1') {
        const saved = sessionStorage.getItem(individualResumeKey);
        if (saved) capability.current.set('receipt', saved);
      }
      const offerToken = capability.current.get('offer');
      const receiptToken = capability.current.get('receipt');
      const retryToken = offerToken && sessionStorage.getItem('individual-application-retry:' + offerToken);
      const token = receiptToken || offerToken;
      const action = capability.current.has('receipt') ? 'receipt' : 'offer';
      const load = retryToken
        ? request('receipt', { token:retryToken }, controller.signal).then(result => {
            const hash = 'receipt=' + retryToken;
            window.history.replaceState(null, '', '#' + hash);
            capability.current = new URLSearchParams(hash);
            sessionStorage.removeItem('individual-application-retry:' + offerToken);
            return result;
          }, () => request(action, {token}, controller.signal))
        : request(action, {token}, controller.signal);
      load.then(result => {
          if (result.receipt) showReceipt(result.receipt);
          else {
            setOffer(result.offer);
            if (isGuestBookOffer(result.offer)) setPaymentKey('card');
            setRules(result);
            setExpiredAt(result.validUntil);
          }
        })
        .catch(error => { if (error.name !== 'AbortError') setLoadError(true); });
      return () => controller.abort();
    }
    fetch('/assets/bank-transfer-application-test-offer.json', { signal:controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Offer unavailable');
        return response.json();
      })
      .then(({ paymentTerms, ...sampleOffer }) => {
        setRules(current => ({ ...current, paymentTerms }));
        setOffer(sampleOffer);
      })
      .catch(error => { if (error.name !== 'AbortError') setLoadError(true); });
    return () => controller.abort();
  }, [attempt, transactional]);

  function go(next) {
    setStep(next);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll:true }));
  }

  function update(key, value) {
    setContact(current => ({ ...current, [key]:value }));
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || application || rules.consents.some(({key}) => !contact[key])) return;
    if (![contact.family_name, contact.given_name, contact.family_name_kana, contact.given_name_kana].every(value => value.trim())) {
      setSubmitError('姓名とふりがなをご入力ください。');
      return;
    }
    if (transactional) {
      const token = capability.current.get('offer');
      setSubmitError('');
      setBusy(true);
      try {
        const storageKey = 'individual-application-retry:' + token;
        let receiptToken = sessionStorage.getItem(storageKey);
        if (!receiptToken) {
          receiptToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
          sessionStorage.setItem(storageKey, receiptToken);
        }
        const refundPolicyVersion = rules.documents.find(document => document.key === 'refund')?.version;
        const result = await request('submit', {
          token, receiptToken, paymentKey, contact, dataNoticeVersion:rules.dataNotice?.version, refundPolicyVersion,
          purchaseConditionsVersion:rules.paymentTerms?.purchaseConditions?.version,
        });
        const hash = 'receipt=' + receiptToken;
        window.history.replaceState(null, '', '#' + hash);
        capability.current = new URLSearchParams(hash);
        sessionStorage.removeItem(storageKey);
        showReceipt(result.receipt);
      } catch (error) { setSubmitError(error.message); }
      finally { setBusy(false); }
      return;
    }
    const acceptedAt = new Date();
    let dueDate;
    try { dueDate = individualApplicationDeadline(acceptedAt); }
    catch (error) { setSubmitError(error.message); return; }
    setSubmitError('');
    const { company_name, family_name, given_name, family_name_kana, given_name_kana, email, phone } = contact;
    const name = [family_name.trim(), given_name.trim()].join(' ');
    setApplication({ offer, payment, acceptedAt, dueDate, receptionNumber:previewReceptionNumber, versions:documents, accepted:consents,
      paymentTerms:rules.paymentTerms, dataNotice:rules.dataNotice,
      applicant:{ name, company_name:company_name.trim(), family_name, given_name, family_name_kana, given_name_kana, email, phone, subject:name } });
    go(paymentKey === 'card' ? 'card_pending' : 'bank_receipt');
  }

  async function openCardPayment() {
    if (!transactional) { go('card_checkout'); return; }
    setBusy(true);
    setSubmitError('');
    try {
      const result = await request('checkout', { token:capability.current.get('receipt') });
      if (result.receipt) showReceipt(result.receipt);
      else window.location.assign(result.checkoutUrl);
    } catch (error) { setSubmitError(error.message); }
    finally { setBusy(false); }
  }

  async function copyReceipt() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setReceiptCopied(true);
    } catch {
      setSubmitError('控えのURLをブラウザのアドレス欄からコピーしてください。');
    }
  }

  const receiptNumber = application?.receptionNumber || '—';

  function reset() {
    setContact(initialContact);
    setApplication(null);
    setSubmitError('');
    setPaymentKey('bank');
    go('application');
  }

  const hpCheckout = canUseBookHandoff && isGuestBookOffer(offer);
  const bankMessages = {
    overdue: ['お支払い期限を過ぎています', '振り込み前に、申込みの案内元へご連絡ください。'],
    late_review: ['お振り込みを確認しています', '運営で確認しています。追加のお振り込みはお控えください。'],
    cancelled: ['お申込みは取消済みです', 'このお申込みへのお振り込みはお控えください。'],
    refund_pending: ['お申込みは取消済みです', '着金を確認し、返金手続きを確認しています。'],
    refunded: ['返金済みです', '取消済みのお申込みについて、返金が完了しました。'],
  };
  const bankMessage = bankMessages[application?.bankStatus];
  const title = { application:'お申込み内容', bank_receipt:bankMessage?.[0] || (application?.paidAt ? 'お支払いを確認しました' : 'お申込みを受け付けました'),
    card_checkout:'クレジットカード決済', card_pending:'お申込みを受け付けました', card_paid:'お支払いを確認しました' }[step];

  return <main className="book-user-light transfer-preview">
    <div className="transfer-preview-inner">
      <header className="transfer-preview-brand"><img src="/brand-logo-symbol.svg" alt=""/>たて糸♾️よこ糸 BOOK</header>
      {test && <p className="transfer-preview-test">{transactional
        ? 'TEST専用です。お客様の情報や実際のカード情報は入力しないでください。'
        : 'TESTプレビューです。申込み・入金は発生しません。入力には架空の情報をお使いください。'}</p>}
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
      {loadError ? <div role="alert">
        <p>お申込み内容を読み込めませんでした。</p>
        <button type="button" className="transfer-preview-secondary" onClick={() => {
          setLoadError(false);
          setAttempt(count => count + 1);
        }}>再読み込み</button>
      </div> : !offer ? <p role="status">お申込み内容を読み込んでいます…</p> : <>
        {step === 'application' && <form className="transfer-preview-form" onSubmit={submit}>
          <p>お申込み内容をご確認の上、お手続きください。</p>
          <OrderSummary offer={offer}/>
          <p>冊子の国内送料は合計金額に含まれます。追加冊子は後日ご注文いただけます。</p>
          <ServiceDetails service={offer.service}/>
          <h2 className="transfer-preview-section-label">お客様情報</h2>
          {!hpCheckout && <div>
            <label>法人名（任意）
              <input autoComplete="organization" maxLength={200} value={contact.company_name}
                aria-describedby="transfer-company-help" onChange={event => update('company_name', event.target.value)} />
            </label>
            <small id="transfer-company-help" className="transfer-preview-company-help">
              法人名義でお申し込みの場合のみご入力ください。以下の氏名欄にはご担当者のお名前をご入力ください。
            </small>
          </div>}
          <div className="transfer-preview-name-fields">
            <PersonNameFields value={contact} onChange={setContact} showMaidenName={false} requireName requireKana />
          </div>
          <label>メールアドレス<input required type="email" autoComplete="email" maxLength={254}
            value={contact.email} onChange={event => update('email',event.target.value)} /></label>
          <label>電話番号<input required type="tel" autoComplete="tel" maxLength={32} pattern={'.*\\S.*'}
            value={contact.phone} onChange={event => update('phone',event.target.value)} /></label>
          {hpCheckout ? <p>お支払い方法　クレジットカード</p> : <PaymentMethods paymentKey={paymentKey} onChange={setPaymentKey}/>}
          <KeyConditions service={offer.service} paymentKey={paymentKey} policies={rules.documents} paymentTerms={rules.paymentTerms}/>
          <div className="transfer-preview-policy">
            <h2>ご確認・同意事項</h2>
            <nav aria-label="適用文書">
              {rules.documents.map(document => <a key={document.key}
                href={documentUrl(document, document.applicationDataNotice ? '#individual-application-data' : '')}
                target="_blank" rel="noopener noreferrer">{document.title}</a>)}
            </nav>
            {rules.dataNotice && !rules.documents.some(document => document.applicationDataNotice) &&
              <ApplicationDataNotice notice={rules.dataNotice}/>}
            {rules.consents.map(({key,text}) => <label key={key}><input required type="checkbox" checked={contact[key]}
              onChange={event => update(key,event.target.checked)}/>{text}</label>)}
          </div>
          <p>{paymentKey === 'card' ? 'お申込み後、支払期限までにカードでお支払いください。' : 'お申込み後、振込先をご案内します。'}</p>
          {submitError && <p role="alert">{submitError}</p>}
          {expiredAt && <p>お申込み受付期限　{new Intl.DateTimeFormat('ja-JP', {
            timeZone:'Asia/Tokyo', dateStyle:'full', timeStyle:'short',
          }).format(new Date(expiredAt))}</p>}
          <button className="transfer-preview-primary" type="submit" disabled={busy}>{yen(offer.total)}で申し込む</button>
          <small className="transfer-preview-company">株式会社ＳａｌｔＬｉｇｈｔ</small>
        </form>}
        {step === 'bank_receipt' && <>
          <p className="transfer-preview-receipt"><Check size={19} aria-hidden="true"/>受付番号　{receiptNumber} · {bankMessage?.[0] || (application?.paidAt ? '入金済み' : '入金待ち')}</p>
          {!bankMessage && <ConfirmationEmailNotice application={application} transactional={transactional}/>}
          {transactional && !bankMessage && <p>当社が申込みを承諾する旨のメールがお客様に届いた時点で、契約が成立します。</p>}
          {bankMessage ? <p>{bankMessage[1]}</p> : application.paidAt ? canUseBookHandoff && (test || liveBankHandoff) && isIndividualInterviewQuote(offer)
            && (!liveBankHandoff || isVersionedPurchaseConditions(application.paymentTerms?.purchaseConditions?.version)) ? (
            <IndividualBookHandoff receiptToken={capability.current.get('receipt')} applicant={application.applicant}/>
          ) : <p>制作の進め方を別途ご案内します。</p> : <>
            <p>お支払いは銀行振込です。入金を確認後、制作の進め方をご案内します。</p>
            <section className="transfer-preview-bank" aria-labelledby="transfer-bank-title">
              <h2 id="transfer-bank-title">お振込先{test && <> <small>見本</small></>}</h2>
              <dl className="transfer-preview-summary">
                <div><dt>お振込金額</dt><dd>{yen(offer.total)}</dd></div>
                <div><dt>金融機関</dt><dd>{offer.bank.name}</dd></div>
                <div><dt>支店</dt><dd>{offer.bank.branch}</dd></div>
                <div><dt>口座種別・番号</dt><dd>{offer.bank.account}</dd></div>
                <div><dt>口座名義</dt><dd>{offer.bank.holder}</dd></div>
              </dl>
              <PaymentDeadline application={application} label="振り込み期限"/>
            </section>
          </>}
          <ApplicationCopy application={application}/>
          {!transactional && <button className="transfer-preview-secondary" type="button" onClick={reset}>最初から試す</button>}
        </>}
        {step === 'card_checkout' && <>
          <p>本番では、ここからStripeの決済画面が開きます。このプレビューでは決済後の流れを試せます。</p>
          <p className="transfer-preview-receipt">受付番号　{receiptNumber} · {application?.paidAt ? '入金済み' : '入金待ち'}</p>
          <OrderSummary offer={offer} payment={payment}/>
          <button className="transfer-preview-primary" type="button" onClick={() => go('card_paid')}>決済完了を試す</button>
          <button className="transfer-preview-secondary" type="button" onClick={() => go('card_pending')}>決済せず戻る</button>
        </>}
        {step === 'card_pending' && <>
          <p className="transfer-preview-receipt">受付番号　{receiptNumber} · {application?.paidAt ? '入金済み' : '入金待ち'}</p>
          <ConfirmationEmailNotice application={application} transactional={transactional}/>
          {transactional && <p>当社が申込みを承諾する旨のメールがお客様に届いた時点で、契約が成立します。</p>}
          <PaymentDeadline application={application}/>
          <p>支払期限までにカードでお支払いください。</p>
          <OrderSummary offer={offer} payment={payment}/>
          {submitError && <p role="alert">{submitError}</p>}
          <button className="transfer-preview-primary" type="button" disabled={busy} onClick={openCardPayment}>カードで支払う</button>
          {hpCheckout && <div>
            <p>控えを保存すると、別の端末でも本人確認して続きを開けます。</p>
            <button className="transfer-preview-secondary" type="button" onClick={copyReceipt}>
              {receiptCopied ? '控えのリンクをコピーしました' : '控えのリンクをコピーする'}
            </button>
          </div>}
          <ApplicationCopy application={application}/>
          {!transactional && <button className="transfer-preview-secondary" type="button" onClick={reset}>最初から試す</button>}
        </>}
        {step === 'card_paid' && <>
          <p className="transfer-preview-receipt"><Check size={19} aria-hidden="true"/>受付番号　{receiptNumber} · 入金済み{!transactional && '（模擬）'}</p>
          <ConfirmationEmailNotice application={application} transactional={transactional}/>
          <OrderSummary offer={offer} payment={payment}/>
          {transactional && capability.current.get('receipt') ? <ReceiptBookHandoff receiptToken={capability.current.get('receipt')}
            applicant={application.applicant}/> : <p>制作の進め方を別途ご案内します。</p>}
          <ApplicationCopy application={application}/>
          {!transactional && <button className="transfer-preview-secondary" type="button" onClick={reset}>最初から試す</button>}
        </>}
      </>}
    </div>
  </main>;
}
