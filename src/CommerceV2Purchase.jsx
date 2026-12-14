import React, { useEffect, useRef, useState } from 'react';
import { clearCommercePurchaseIntent, readCommercePurchaseIntent } from './lib/commercePurchaseIntent.js';
import { guestTrialClaimRequested, guestTrialReturnUrl } from './lib/guestTrialClaim.js';
import { checkoutErrorMessage } from './lib/checkoutErrorMessage.js';
import SupportConsultationInline from './SupportConsultationInline.jsx';
import OmakasePlan, { omakaseConsultationLabel, omakasePlanTitle } from './OmakasePlan.jsx';
import PersonNameFields from './PersonNameFields.jsx';
import { giftRecipientNameFromDisplay, normalizeGiftRecipientName } from './lib/giftRecipientName.js';
import { dictionaryNameReading, kanaFieldForName, knownFamilyReading, normalizeKanaReading } from './lib/nameReading.js';

const yen = amount => Number.isInteger(amount) ? `${amount.toLocaleString('ja-JP')}円` : '価格を確認中';
const stepHeadingClass = 'text-[clamp(1rem,5vw,1.25rem)] font-semibold leading-relaxed';

function newRequestKey() {
  // crypto.randomUUID() is unavailable on HTTP LAN previews used by phones.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export default function CommerceV2Purchase({ client, projectId, initialOrderType = 'self', familyInvitation = null, onTryFree,
  phase, initialSelection = null, onProceed, onCompleted, projectAccessStatus = null,
  previewSubjectName = null, onPreviewCheckout, onPreviewBack, onSelectionBack,
  familySubject = null, familyPeople = [], onFamilyCheckoutCompleted = null, onSubjectNameConfirmed = null,
  canProceedWithoutLogin }) {
  const isPreview = Boolean(previewSubjectName);
  const isSelection = phase === 'selection';
  const isReview = phase === 'review';
  const linkedConsultationId = new URLSearchParams(window.location.search).get('consultation');
  const [edition, setEdition] = useState(initialSelection?.edition || 'standard');
  const [method, setMethod] = useState(initialSelection?.productionMethod || 'self_or_family');
  const [standardExtraCount, setStandardExtraCount] = useState(initialSelection?.standardExtraCount || 0);
  const [premiumExtraCount, setPremiumExtraCount] = useState(initialSelection?.premiumExtraCount || 0);
  const [discountCode, setDiscountCode] = useState(initialSelection?.discountCode || '');
  const [purchaseFor, setPurchaseFor] = useState(initialSelection?.purchaseFor || (initialOrderType === 'gift' ? 'gift' : 'self'));
  const [giftMode, setGiftMode] = useState(initialSelection?.giftMode || 'recipient_led');
  const [gift, setGift] = useState({ recipient_name: familyInvitation?.recipient_name || initialSelection?.recipientName || '',
    recipient_email: familyInvitation?.recipient_email || '', gift_message: '' });
  const [giftRecipientName, setGiftRecipientName] = useState(() =>
    giftRecipientNameFromDisplay(familyInvitation?.recipient_name || initialSelection?.recipientName));
  const [quote, setQuote] = useState(null);
  const [purchaseConditions, setPurchaseConditions] = useState(null);
  const [acceptedConditionsVersion, setAcceptedConditionsVersion] = useState(null);
  const termsAccepted = !purchaseConditions || acceptedConditionsVersion === purchaseConditions.version;
  const [catalogPrices, setCatalogPrices] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [approvedConsultation, setApprovedConsultation] = useState(null);
  const [consultationLoading, setConsultationLoading] = useState(Boolean(linkedConsultationId));
  const [intakeMode, setIntakeMode] = useState(null);
  const intakePanel = useRef(null);
  const [subjectName, setSubjectName] = useState({});
  const [suggestedReadings, setSuggestedReadings] = useState([]);
  const [subjectPersonId, setSubjectPersonId] = useState(null);
  const [subjectNameStatus, setSubjectNameStatus] = useState('loading');
  const [subjectNameError, setSubjectNameError] = useState('');
  const [confirmedSubjectName, setConfirmedSubjectName] = useState('');
  const subjectNameRevision = useRef(0);
  const familyPeopleRef = useRef(familyPeople);
  familyPeopleRef.current = familyPeople;
  const requestKey = useRef(newRequestKey());
  const orderType = approvedConsultation?.orderType || purchaseFor;
  const requiresSubjectName = isReview && !isPreview && orderType === 'self'
    && (!familySubject || familySubject.isSelf === true);
  const needsOmakaseApplication = method === 'interview_staff' && !approvedConsultation && !isPreview;
  const requiresGiftRecipient = isReview && !isPreview && orderType === 'gift';
  const recipient = normalizeGiftRecipientName(giftRecipientName);
  const recipientDisplayName = recipient ? [recipient.family_name, recipient.given_name].join(' ') : '';
  const linkedRecipient = familyInvitation?.recipient_name || approvedConsultation?.giftRecipientName;
  const canConfirmGiftRecipient = Boolean(recipient) && (!linkedRecipient
    || linkedRecipient.replace(/\s+/gu, '') === recipientDisplayName.replace(/\s+/gu, ''));
  const alreadyPurchased = !isPreview && orderType === 'self' && ['paid', 'gifted', 'legacy'].includes(projectAccessStatus);
  const selection = { edition, productionMethod: method, standardExtraCount, premiumExtraCount, discountCode,
    purchaseFor: orderType, giftMode, recipientName: gift.recipient_name };

  useEffect(() => {
    if (!requiresSubjectName) return;
    let active = true;
    setSubjectNameStatus('loading');
    setSubjectNameError('');
    (async () => {
      const { data: userResult, error: userError } = await client.auth.getUser();
      if (userError || !userResult?.user) throw userError || new Error('ログインを確認できませんでした');
      const { data: project, error: projectError } = await client.from('book_projects')
        .select('subject_person_id,owner_user_id').eq('id',projectId).maybeSingle();
      if (projectError || !project || project.owner_user_id !== userResult.user.id
        || (familySubject?.id && familySubject.id !== project.subject_person_id))
        throw projectError || new Error('BOOKとご本人の対応を確認できません');
      const [{ data: person, error: personError }, { data: profile, error: profileError }] = await Promise.all([
        client.from('persons').select('id,family_name,given_name,family_name_kana,given_name_kana')
          .eq('id',project.subject_person_id).maybeSingle(),
        client.from('profiles').select('family_name,given_name').eq('id',userResult.user.id).maybeSingle(),
      ]);
      if (personError || profileError || !person || !profile)
        throw personError || profileError || new Error('ご本人のプロフィールを確認できません');
      const name = { family_name: person.family_name || profile.family_name || '',
        given_name: person.given_name || profile.given_name || '' };
      const candidates = await Promise.all(Object.keys(name).map(async key => {
        const kanaKey = kanaFieldForName(key);
        const existing = person[kanaKey]?.trim();
        const reading = existing || normalizeKanaReading(name[key])
          || knownFamilyReading(familyPeopleRef.current,key,name[key])
          || await dictionaryNameReading(key,name[key]).catch(() => '');
        return {kanaKey, reading, suggested: !existing && Boolean(reading)};
      }));
      if (!active) return;
      setSubjectPersonId(person.id);
      setSubjectName({...name, ...Object.fromEntries(candidates.map(({kanaKey, reading}) => [kanaKey,reading]))});
      setSuggestedReadings(candidates.filter(candidate => candidate.suggested).map(candidate => candidate.kanaKey));
      setSubjectNameStatus('editing');
    })().catch(cause => {
      if (active) { setSubjectNameError(cause.message || 'お名前を確認できません'); setSubjectNameStatus('error'); }
    });
    return () => { active = false; };
  }, [client, projectId, requiresSubjectName, familySubject?.id]);

  const confirmSubjectName = async () => {
    if (!subjectName.family_name?.trim() || !subjectName.given_name?.trim() || !subjectPersonId || subjectNameStatus === 'saving') return;
    const revision = subjectNameRevision.current;
    const savedName = {
      family_name:subjectName.family_name.trim(), given_name:subjectName.given_name.trim(),
      family_name_kana:subjectName.family_name_kana?.trim() || null,
      given_name_kana:subjectName.given_name_kana?.trim() || null,
    };
    setSubjectNameStatus('saving'); setSubjectNameError('');
    try {
      const { data, error: saveError } = await client.rpc('confirm_book_subject_name_readings', {
        input_project_id:projectId,
        input_family_name:savedName.family_name,
        input_given_name:savedName.given_name,
        input_family_name_kana:savedName.family_name_kana,
        input_given_name_kana:savedName.given_name_kana,
      });
      if (saveError || data?.person_id !== subjectPersonId)
        throw saveError || new Error('BOOKとご本人の対応を確認できません');
      setConfirmedSubjectName(data.display_name);
      setSubjectNameStatus(revision === subjectNameRevision.current ? 'confirmed' : 'editing');
      onSubjectNameConfirmed?.(data.display_name, savedName);
    } catch (cause) {
      setSubjectNameError(cause.message || 'お名前とふりがなを保存できませんでした');
      setSubjectNameStatus('editing');
    }
  };

  // Derive the displayed product prices from the same server quote used for
  // checkout. A change in the catalog can no longer leave stale card prices.
  useEffect(() => {
    if (!isSelection) return;
    let active = true;
    const request = (edition, productionMethod = 'self_or_family', standardExtraCount = 0, premiumExtraCount = 0) =>
      client.functions.invoke('create-commerce-v2-checkout', { body: {
        action: 'public_quote', orderType: 'self', edition, productionMethod,
        standardExtraCount, premiumExtraCount,
      } }).then(({ data, error: invokeError }) => {
        if (invokeError || !data?.success || !Number.isInteger(data.quote?.amount_subtotal))
          throw new Error('商品価格を確認できませんでした');
        return data.quote.amount_subtotal;
      });
    Promise.all([
      request('standard'), request('premium'), request('standard', 'self_or_family', 1),
      request('standard', 'self_or_family', 0, 1), request('standard', 'interview_staff'),
    ]).then(([standard, premium, withStandard, withPremium, withInterview]) => {
      if (active) setCatalogPrices({ standard, premium,
        standardExtra: withStandard - standard, premiumExtra: withPremium - standard,
        interview: withInterview - standard });
    }).catch(() => { if (active) setCatalogPrices(null); });
    return () => { active = false; };
  }, [client, isSelection]);

  useEffect(() => {
    if (!isSelection || !intakeMode) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/support-consultation-inline.css';
    document.head.appendChild(link);
    return () => link.remove();
  }, [isSelection, intakeMode]);

  useEffect(() => {
    if (intakeMode === 'application') intakePanel.current?.focus();
  }, [intakeMode]);

  useEffect(() => {
    if (!isSelection) return;
    const restoreAfterBack = () => {
      const saved = readCommercePurchaseIntent(window.localStorage);
      if (!saved) return;
      setEdition(saved.edition);
      setMethod(saved.productionMethod);
      setStandardExtraCount(saved.standardExtraCount);
      setPremiumExtraCount(saved.premiumExtraCount);
      setDiscountCode(saved.discountCode);
      setPurchaseFor(saved.purchaseFor);
      setGiftMode(saved.giftMode);
      setGift(current => ({ ...current, recipient_name: saved.recipientName }));
    };
    window.addEventListener('pageshow', restoreAfterBack);
    return () => window.removeEventListener('pageshow', restoreAfterBack);
  }, [isSelection]);

  useEffect(() => {
    if (!linkedConsultationId) return;
    let active = true;
    setConsultationLoading(true);
    client.functions.invoke('get-commerce-v2-consultation', { body: { consultationId: linkedConsultationId } })
      .then(({ data, error: invokeError }) => {
        if (!active) return;
        if (invokeError || !data?.success) {
          setError(data?.error || '相談内容を確認できませんでした');
          return;
        }
        if (familySubject && (data.consultation.familyPersonId !== familySubject.id
          || data.consultation.familyProjectId !== projectId)) {
          setError('相談と主人公の対応を確認できませんでした');
          return;
        }
        if (!familySubject && (data.consultation.familyPersonId || data.consultation.familyProjectId)) {
          setError('相談と作品の対応を確認できませんでした');
          return;
        }
        setApprovedConsultation(data.consultation);
        if (data.consultation.edition) setEdition(data.consultation.edition);
        setMethod('interview_staff');
        setStandardExtraCount(data.consultation.standardExtraCount);
        setPremiumExtraCount(data.consultation.premiumExtraCount);
        if (data.consultation.giftRecipientName) {
          setGift(current => ({ ...current, recipient_name: data.consultation.giftRecipientName }));
          setGiftRecipientName(current => Object.keys(current).length ? current
            : giftRecipientNameFromDisplay(data.consultation.giftRecipientName));
        }
      }).finally(() => { if (active) setConsultationLoading(false); });
    return () => { active = false; };
  }, [client, linkedConsultationId, familySubject?.id, projectId]);

  useEffect(() => {
    let active = true;
    setQuote(null);
    setError(alreadyPurchased ? 'この物語は購入済みです。ホームから制作を続けてください。' : '');
    if (alreadyPurchased) return () => { active = false; };
    const load = () => client.functions.invoke('create-commerce-v2-checkout', { body: {
      // The public estimate has no purchaser or gift context; the authenticated
      // quote below rechecks the actual order type before Checkout.
      action: (isSelection && !approvedConsultation) || isPreview ? 'public_quote' : 'quote',
      orderType: (isSelection && !approvedConsultation) || isPreview ? 'self' : orderType,
      projectId, familyPersonId: familySubject?.id || null, edition, productionMethod: method,
      standardExtraCount, premiumExtraCount, discountCode,
      consultationId: approvedConsultation?.id || null,
    } }).then(async ({ data, error: invokeError }) => {
      if (!active) return;
      if (invokeError || !data?.success) {
        setQuote(null);
        const message = await checkoutErrorMessage(invokeError, data, '金額を確認できませんでした');
        if (active) setError(message);
      } else {
        setQuote(data.quote);
        setPurchaseConditions(data.purchaseConditions || null);
      }
    });
    const timer = isSelection ? window.setTimeout(load, 300) : null;
    if (!isSelection) void load();
    return () => { active = false; if (timer) window.clearTimeout(timer); };
  }, [client, orderType, projectId, familySubject?.id, edition, method, standardExtraCount, premiumExtraCount, discountCode, approvedConsultation?.id, isSelection, isPreview, alreadyPurchased]);

  const checkout = async () => {
    if (!quote || busy || (!isPreview && !termsAccepted)) return;
    if (isPreview) { onPreviewCheckout?.({ ...selection, quotedAmountTotal: quote.amount_total }); return; }
    if (requiresSubjectName && subjectNameStatus !== 'confirmed') {
      setSubjectNameError('BOOKの主人公のお名前を確認してください。');
      return;
    }
    if (requiresGiftRecipient && !canConfirmGiftRecipient) {
      setError('贈る相手の姓名とふりがなを確認してください');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data, error: invokeError } = await client.functions.invoke('create-commerce-v2-checkout', { body: {
        action: 'checkout', requestKey: requestKey.current,
        acceptedPurchaseConditionsVersion: acceptedConditionsVersion,
        expectedQuote: quote, orderType, projectId,
        familyPersonId: familySubject?.id || null, edition,
        productionMethod: method, standardExtraCount, premiumExtraCount,
        discountCode,
        gift: requiresGiftRecipient ? { ...gift, recipient_name: linkedRecipient || recipientDisplayName,
          recipient_name_parts: recipient } : gift,
        giftMode: orderType === 'gift' ? giftMode : null,
        consultationId: approvedConsultation?.id || null,
        familyInvitationId: approvedConsultation?.familyInvitationId || familyInvitation?.id || null,
      } });
      if (invokeError || !data?.success)
        throw new Error(await checkoutErrorMessage(invokeError, data, '購入手続きを開始できませんでした'));
      if (data.retryRequired) {
        requestKey.current = newRequestKey();
        setError(data.message || '決済期限が切れました。もう一度お試しください');
        setBusy(false);
        return;
      }
      if (data.completed) {
        if (familySubject && onFamilyCheckoutCompleted) {
          await onFamilyCheckoutCompleted(data);
          return;
        }
        if (isReview && orderType === 'gift') {
          if (!data.order?.id || !data.gift?.claim_token || !onCompleted) {
            throw new Error('贈り物の購入内容を確認できませんでした');
          }
          await onCompleted(data);
          return;
        }
        if (isReview) {
          clearCommercePurchaseIntent(window.localStorage);
          const url = new URL(window.location.href);
          url.searchParams.delete('purchase_review');
          url.searchParams.delete('purchase_handoff');
          url.searchParams.set('entry', 'purchased');
          window.location.replace(url.toString());
        } else window.location.reload();
        return;
      }
      if (!data.url) throw new Error('決済画面を開けませんでした');
      window.location.assign(data.url);
    } catch (cause) {
      setError(cause.message || '購入手続きを開始できませんでした');
      setBusy(false);
    }
  };

  if (linkedConsultationId && consultationLoading) return <p className="px-6 py-16 text-center text-white">相談内容を確認しています…</p>;
  if (linkedConsultationId && !approvedConsultation) return (
    <p role="alert" className="px-6 py-16 text-center text-[#a34b35]">{error || '相談内容を確認できませんでした。'}</p>
  );
  if (approvedConsultation?.status === 'paid') return (
    <p className="px-6 py-16 text-center text-white">お支払いが完了しました。スタッフからのご連絡をお待ちください。</p>
  );
  if (approvedConsultation && !['agreed', 'checkout_pending'].includes(approvedConsultation.status)) return (
    <p className="px-6 py-16 text-center text-white">相談内容の確認中です。スタッフからのご案内をお待ちください。</p>
  );

  const canChooseRecipient = !isPreview && !familySubject && !familyInvitation && !approvedConsultation;
  const [editionStep, supportStep] = canChooseRecipient ? ['②', '③'] : ['①', '②'];

  if (isSelection) return (
    <section className="min-h-screen bg-[#f8f7f2] px-5 py-8 text-[#203a34] sm:px-8"
      style={{ fontFamily: 'var(--book-ui-font, "Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif)' }}>
      <div className="mx-auto max-w-2xl">
        <button type="button" onClick={onSelectionBack || (() => {
          window.location.assign(guestTrialClaimRequested() ? guestTrialReturnUrl() : '/');
        })} className="mb-6 flex min-h-11 items-center text-sm text-[#284c40]">← 戻る</button>
        {isPreview && <p role="status" className="rounded-lg border border-amber-600 bg-amber-50 p-3 text-sm font-bold text-amber-900">画面プレビュー：注文・決済・作品作成は行いません。対象：{previewSubjectName}さん</p>}
        <p className="text-xs tracking-[0.18em] text-[#65756b]">たて糸♾️よこ糸 BOOK</p>
        {!canChooseRecipient && <h1 className="mt-3 text-3xl font-semibold leading-relaxed">あなたに合う一冊をお選びください。</h1>}

        {canChooseRecipient && <div className="mt-5">
          <h1 className={`${stepHeadingClass} whitespace-nowrap`}>① どなたの<strong className="font-bold">BOOK</strong>を作りますか？</h1>
          <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#e9ece5] p-1">
            <button type="button" aria-pressed={orderType === 'self'} className={`rounded-lg px-2 py-3 text-sm ${orderType === 'self' ? 'bg-white font-bold shadow-sm' : ''}`} onClick={() => setPurchaseFor('self')}>自分の人生史</button>
            <button type="button" aria-pressed={orderType === 'gift'} className={`rounded-lg px-2 py-3 text-sm ${orderType === 'gift' ? 'bg-white font-bold shadow-sm' : ''}`} onClick={() => setPurchaseFor('gift')}>他の方の人生史</button>
          </div>
          {orderType === 'gift' && <div className="mt-5">
            <h2 className="text-base font-semibold leading-7">どなたのスマホで、BOOK制作を進めますか？</h2>
            <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-[#e9ece5] p-1">
              <button type="button" aria-pressed={giftMode === 'family_managed'} className={`rounded-lg px-2 py-3 text-sm ${giftMode === 'family_managed' ? 'bg-white font-bold shadow-sm' : ''}`} onClick={() => { setGiftMode('family_managed'); requestKey.current = newRequestKey(); }}>あなたのスマホ</button>
              <button type="button" aria-pressed={giftMode === 'recipient_led'} className={`rounded-lg px-2 py-3 text-sm ${giftMode === 'recipient_led' ? 'bg-white font-bold shadow-sm' : ''}`} onClick={() => { setGiftMode('recipient_led'); requestKey.current = newRequestKey(); }}>ご本人のスマホ</button>
            </div>
            <div className="mt-3 rounded-xl border border-[#d7dbd0] bg-white px-4 py-4">
              <ul className="list-disc space-y-1 pl-5 text-sm leading-7">
                {(giftMode === 'family_managed'
                  ? ['ご本人のスマホ操作・会員登録は不要です。', 'あなたのスマホで、質問の回答や写真追加などを進められます。', '後からご本人のスマホを招待し、一緒に進めることもできます。']
                  : ['贈られた方、本人のスマホで登録し、作品づくりを進めます。', 'ご家族も招待を受けて、お手伝いできます。']).map(item => <li key={item}>{item}</li>)}
              </ul>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-[#e5e6df] pt-3 text-sm">
                <strong>ギフト用の安心保証があります</strong>
                <a href="/legal/refunds/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">保証の詳細を見る</a>
              </div>
            </div>
          </div>}
        </div>}
        {(isPreview || familySubject) && <p className="mt-6 text-sm leading-7">{previewSubjectName || familySubject?.name}さんのBOOKを選択しています。制作を始めるスマホは購入後に決められます。</p>}

        <div className="mt-9">
          <h2 className={stepHeadingClass}>{editionStep} BOOKの装いを選ぶ</h2>
          <div className="mt-3 grid grid-cols-2 gap-x-3">
            {[['standard', 'スタンダード', '軽やかで、手に取りやすい一冊。', '上質なソフトカバー'], ['premium', 'プレミアム', '想いをのせる、特別な装い。', '布貼り上製本']].map(([value, name, description, cover]) => (
              <button key={value} type="button" aria-pressed={edition === value} disabled={Boolean(approvedConsultation)} onClick={() => { setEdition(value); requestKey.current = newRequestKey(); }}
                className={`row-span-6 grid min-w-0 grid-cols-1 items-start rounded-xl border px-4 py-3 text-left [grid-template-rows:subgrid] ${edition === value ? 'border-[#315a49] bg-white' : 'border-[#cfd5ca] bg-[#f1f6ef]'}`}>
                <span className="mb-1 block text-xs text-[#2a6550]">{edition === value ? '✓ 選択中' : '選択する'}</span>
                <span className="block text-lg font-bold">{name}</span>
                <span className="mt-2 block text-sm leading-6">{description}</span>
                <span className="mt-2 block text-sm font-semibold">{cover}</span>
                <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs">
                  {value === 'standard' ? <>
                    <span className="whitespace-nowrap">表紙は4色</span>
                    <span className="inline-flex gap-0.5" aria-hidden="true">
                      {['#e7dfd0', '#c99299', '#818e72', '#273c5f'].map(color => (
                        <span key={color} className="h-3 w-3 rounded-sm border border-black/15" style={{ backgroundColor: color }} />
                      ))}
                    </span>
                  </> : '箔押し'}
                </span>
                <span className="block pt-3 text-xl font-bold">{yen(catalogPrices?.[value])}<small className="ml-1 text-xs font-normal">税込</small></span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-baseline gap-2">
            <h2 className="text-base font-semibold">追加冊子</h2>
            <p className="text-xs text-[#53645b]">あとから追加できます。</p>
          </div>
          <div className="mt-1 grid gap-x-5 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2 border-b border-[#e5e6df] py-1.5 text-sm">スタンダード（{yen(catalogPrices?.standardExtra)}／冊）<select className="rounded-lg border border-[#cbd4cb] bg-white p-2 text-base" value={standardExtraCount} disabled={Boolean(approvedConsultation)} onChange={event => { setStandardExtraCount(Number(event.target.value)); requestKey.current = newRequestKey(); }}>{Array.from({ length: 31 }, (_, count) => <option key={count} value={count}>{count}冊</option>)}</select></label>
            <label className="flex items-center justify-between gap-2 border-b border-[#e5e6df] py-1.5 text-sm">プレミアム（{yen(catalogPrices?.premiumExtra)}／冊）<select className="rounded-lg border border-[#cbd4cb] bg-white p-2 text-base" value={premiumExtraCount} disabled={Boolean(approvedConsultation)} onChange={event => { setPremiumExtraCount(Number(event.target.value)); requestKey.current = newRequestKey(); }}>{Array.from({ length: 31 }, (_, count) => <option key={count} value={count}>{count}冊</option>)}</select></label>
          </div>
        </div>

        <product-comparison-media class="mt-3" />

        <div className="mt-9">
          <h2 id="purchase-omakase-heading" className={`${stepHeadingClass} mb-3`}>{supportStep} {omakasePlanTitle}</h2>
          <OmakasePlan headingId="purchase-omakase-heading" price={catalogPrices?.interview}
            showGiftGuarantee={orderType === 'gift'} selected={method === 'interview_staff'} selectionControl={
            <label className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={method === 'interview_staff'} disabled={Boolean(approvedConsultation)}
                onChange={event => {
                  setMethod(event.target.checked ? 'interview_staff' : 'self_or_family');
                  if (!event.target.checked && intakeMode === 'application') setIntakeMode(null);
                  requestKey.current = newRequestKey();
                }} />おまかせプランを追加
            </label>
          }>
            {!isPreview && <>
              <button type="button" className="omakase-consult-link" aria-expanded={intakeMode === 'consultation'}
                aria-controls="purchase-consultation-form"
                onClick={() => setIntakeMode(mode => mode === 'consultation' ? null : 'consultation')}>
                {intakeMode === 'consultation' ? '相談フォームを閉じる' : <>{omakaseConsultationLabel} <span aria-hidden="true">›</span></>}
              </button>
              {intakeMode && <div id="purchase-consultation-form" ref={intakePanel} tabIndex={-1} className="omakase-consult-panel">
                <SupportConsultationInline key={intakeMode} purpose={intakeMode}
                  reviewOnly={import.meta.env.VITE_PUBLIC_TEST_MODE === 'true' && !familySubject}
                  purchaseSelection={selection} familySubject={familySubject} familyProjectId={projectId} client={client} />
              </div>}
            </>}
          </OmakasePlan>
        </div>

        <label className="mt-8 block text-sm font-semibold">割引コード（お持ちの方）<input id="discount-code" autoFocus={window.location.hash === '#discount-code'} className="mt-2 w-full rounded-lg border border-[#bfc9bd] bg-white p-3 text-base" value={discountCode} onChange={event => { setDiscountCode(event.target.value); requestKey.current = newRequestKey(); }} /></label>
        <div className="mt-7 rounded-xl bg-[#eaf0e8] p-5" aria-live="polite">
          <p className="flex justify-between gap-3 py-2 text-sm"><span>商品・オプション</span><span>{quote ? yen(quote.amount_subtotal) : '確認中'}</span></p>
          <p className="flex justify-between gap-3 py-2 text-sm"><span>割引</span><span>{quote ? `−${Number(quote.discount_amount || 0).toLocaleString('ja-JP')}円` : '—'}</span></p>
          <p className="mt-2 flex justify-between gap-3 border-t border-[#c4d1c5] pt-4 text-lg font-bold"><span>お支払い合計</span><span>{quote ? `${Number(quote.amount_total).toLocaleString('ja-JP')}円` : error ? '確認できませんでした' : '確認中'}</span></p>
          <p className="mt-2 text-xs leading-6 text-[#65756b]">税込。正式な価格・割引は認証後に再確認します。</p>
        </div>
        {needsOmakaseApplication && <p className="mt-3 text-sm leading-6 text-[#53645b]">お申し込み後、スタッフからご連絡します。お支払いは内容の確認後です。</p>}
        <button type="button" className="mt-5 w-full rounded-full bg-[#244c3c] px-5 py-4 text-lg font-bold text-white disabled:opacity-50" disabled={busy || !quote || !catalogPrices} onClick={async () => {
          if (needsOmakaseApplication) {
            if (intakeMode === 'application') intakePanel.current?.focus();
            else setIntakeMode('application');
            return;
          }
          setBusy(true); setError('');
          try { await onProceed?.({ ...selection, quotedAmountTotal: quote?.amount_total, quotedDiscountAmount: quote?.discount_amount }); }
          catch (cause) { setError(cause?.message || '購入内容を保存できませんでした。もう一度お試しください。'); setBusy(false); }
        }}>{needsOmakaseApplication ? 'おまかせプランのお申し込みへ進む' : '購入手続きへ進む'}</button>
        {!isPreview && !needsOmakaseApplication && <p className="mt-3 text-center text-sm text-[#65756b]">{canProceedWithoutLogin?.(selection)
          ? 'お支払い後に、LINEまたはメールで家族アプリにBOOKを引き継げます。'
          : orderType === 'gift' ? 'ログイン後に、贈る相手のお名前を入力します。'
          : '購入手続きには登録またはログインが必要です。'}</p>}
        {error && <p role="alert" className="mt-5 text-[#a34b35]">{error}</p>}
        {onTryFree && <button className="mt-8 text-sm text-[#53645b] underline" onClick={onTryFree}>無料で3問体験する</button>}
      </div>
    </section>
  );

  if (isReview) return (
    <section className="commerce-v2-review mx-auto max-w-2xl px-6 py-12 text-white">
      {isPreview && <p role="status" className="mb-5 rounded-lg border border-amber-300 bg-amber-100 p-3 text-sm font-bold text-amber-950">画面プレビュー：実際の注文・決済は行いません。対象：{previewSubjectName}さん</p>}
      <p className="commerce-v2-review-kicker"><strong>たて糸♾️よこ糸BOOK</strong> お申し込み</p>
      <h1 className="text-2xl">注文内容の最終確認</h1>
      <p className="mt-3 text-sm leading-7 text-white/75">お支払いの前に、選んだ内容と認証後の金額をご確認ください。</p>
      {requiresSubjectName && <section className="commerce-v2-subject-name" aria-label="BOOKの主人公のお名前">
        <h2>BOOKの主人公のお名前</h2>
        <p>お名前はBOOKと家族アプリで共通です。ふりがなは家族アプリの本人プロフィールに保存します。</p>
        {subjectNameStatus === 'loading' ? <p role="status">お名前を確認しています…</p> : <>
          <fieldset className="commerce-v2-subject-name-fields" disabled={subjectNameStatus === 'saving'}>
            <PersonNameFields value={subjectName} people={familyPeople} showMaidenName={false}
              initialAutoFields={suggestedReadings} nameMaxLength={80} onChange={value => {
                subjectNameRevision.current += 1;
                setSubjectName(value);
                setSubjectNameStatus(current => current === 'saving' ? current : 'editing');
              }}/>
          </fieldset>
          <button type="button" disabled={subjectNameStatus === 'saving' || !subjectPersonId
            || !subjectName.family_name?.trim() || !subjectName.given_name?.trim()}
            onClick={confirmSubjectName}>{subjectNameStatus === 'saving' ? '保存しています…' : subjectNameStatus === 'confirmed' ? '確認済み・変更する' : 'この名前で保存する'}</button>
          {subjectNameStatus === 'confirmed' && <p role="status">{confirmedSubjectName}さんのお名前で、家族アプリとBOOKを揃えました。</p>}
        </>}
        {subjectNameError && <p role="alert">{subjectNameError}</p>}
      </section>}
      {requiresGiftRecipient && <section className="commerce-v2-subject-name" aria-label="贈る相手のお名前">
        <h2>贈る相手のお名前</h2>
        <p>姓・名と、それぞれのふりがなを入力してください。</p>
        {linkedRecipient && <p>連携済みのお名前は「{linkedRecipient}」です。</p>}
        <fieldset className="commerce-v2-subject-name-fields" disabled={busy}>
          <PersonNameFields value={giftRecipientName} people={familyPeople} showMaidenName={false}
            nameMaxLength={80} requireName requireKana onChange={value => {
              requestKey.current = newRequestKey();
              setGiftRecipientName(value);
            }} />
        </fieldset>
        {recipient && !canConfirmGiftRecipient && <p role="alert">連携済みのお名前と同じ姓名を入力してください。</p>}
      </section>}
      <div className="mt-8 rounded-2xl border border-white/20 bg-white/[0.05] p-5">
        <dl className="space-y-4">
          <div className="flex justify-between gap-4"><dt className="text-white/70">商品</dt><dd className="text-right">{edition === 'premium' ? 'プレミアム' : 'スタンダード'}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-white/70">購入対象</dt><dd className="text-right">{confirmedSubjectName ? `${confirmedSubjectName}さんのBOOK` : isPreview || familySubject ? `${previewSubjectName || familySubject?.name}さんのBOOK` : orderType === 'gift' ? `贈り物・${giftMode === 'family_managed' ? 'あなたのスマホで制作' : '贈り先の方のスマホで制作'}` : '自分の人生史'}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-white/70">制作方法</dt><dd className="text-right">{method === 'interview_staff' ? 'おまかせプラン' : '自分・家族で制作する'}</dd></div>
          {standardExtraCount > 0 && <div className="flex justify-between gap-4"><dt className="text-white/70">追加スタンダード冊子</dt><dd>{standardExtraCount}冊</dd></div>}
          {premiumExtraCount > 0 && <div className="flex justify-between gap-4"><dt className="text-white/70">追加プレミアム冊子</dt><dd>{premiumExtraCount}冊</dd></div>}
          {!approvedConsultation && discountCode.trim() && <div className="flex justify-between gap-4"><dt className="text-white/70">割引コード</dt><dd className="break-all text-right">{discountCode.trim()}</dd></div>}
        </dl>
        {approvedConsultation && <label className="mt-5 block text-sm">
          割引コード（お持ちの方）
          <input className="mt-2 w-full rounded-lg border border-[#bfc9bd] bg-white p-3 text-base text-[#244c3c]"
            value={discountCode} disabled={busy} onChange={event => {
              setDiscountCode(event.target.value);
              requestKey.current = newRequestKey();
            }} />
        </label>}
        <div className="mt-6 space-y-3 border-t border-white/20 pt-5" aria-live="polite">
          <p className="flex justify-between gap-4"><span className="text-white/70">商品・オプション</span><span>{quote ? Number(quote.amount_subtotal).toLocaleString('ja-JP') + '円' : '確認中'}</span></p>
          <p className="flex justify-between gap-4"><span className="text-white/70">割引</span><span>{quote ? '−' + Number(quote.discount_amount || 0).toLocaleString('ja-JP') + '円' : '—'}</span></p>
          <p className="flex justify-between gap-4 border-t border-white/20 pt-4 text-xl"><span>お支払い合計</span><strong>{quote ? Number(quote.amount_total).toLocaleString('ja-JP') + '円（税込）' : error ? '確認できませんでした' : '確認中'}</strong></p>
        </div>
      </div>
      {initialSelection?.quotedAmountTotal != null && quote
        && Number(quote.amount_total) !== initialSelection.quotedAmountTotal &&
        <p role="status" className="mt-5 rounded-xl border border-amber-200/50 p-4 text-sm leading-6 text-amber-100">認証後の割引条件または商品価格が変わりました。選択時のお支払い合計は{initialSelection.quotedAmountTotal.toLocaleString('ja-JP')}円、現在は{Number(quote.amount_total).toLocaleString('ja-JP')}円です。新しい金額を確認してからお進みください。</p>}
      {error && <p role="alert" className="mt-5 text-rose-200">{error}</p>}
      {!isPreview && purchaseConditions && <fieldset className="mt-6 space-y-3 rounded-xl border border-white/20 p-4 text-sm leading-7">
        <legend className="px-2">制作期間とキャンセル・返金</legend>
        <p>{purchaseConditions.production}</p>
        <p>{orderType === 'gift' ? purchaseConditions.gift : purchaseConditions.self}</p>
        {orderType === 'gift' && purchaseConditions.giftAmount && <p>{purchaseConditions.giftAmount}</p>}
        {orderType === 'gift' && method === 'interview_staff' && <p>{purchaseConditions.interview}</p>}
        {method === 'interview_staff' && purchaseConditions.support && <p>{purchaseConditions.support}</p>}
        {purchaseConditions.documents && <nav className="flex flex-wrap gap-x-4" aria-label="適用文書">
          {purchaseConditions.documents.map(({key,title,path,version}) => <a key={key}
            href={`${path}versions/${version}/`} target="_blank" rel="noopener noreferrer" className="underline">{title}</a>)}
        </nav>}
        <p>{purchaseConditions.statutory}</p>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={termsAccepted} onChange={event =>
            setAcceptedConditionsVersion(event.target.checked ? purchaseConditions.version : null)} />
          {purchaseConditions.agreement || '購入条件に同意する'}
        </label>
      </fieldset>}
      <button type="button" className="mt-8 w-full rounded-full bg-white py-4 text-slate-900 disabled:opacity-50" disabled={busy || !quote || (!isPreview && !termsAccepted) || (requiresSubjectName && subjectNameStatus !== 'confirmed') || (requiresGiftRecipient && !canConfirmGiftRecipient)} onClick={checkout}>{isPreview ? '模擬決済画面へ' : 'お支払いへ進む'}</button>
      <button type="button" className="mt-5 w-full text-sm text-white/70 underline" onClick={() => {
        if (isPreview || familySubject) { onPreviewBack?.(); return; }
        const url = new URL(window.location.href);
        url.searchParams.delete('purchase_review');
        window.location.assign(url.toString());
      }}>選択内容を変更する</button>
    </section>
  );

  return null;
}
