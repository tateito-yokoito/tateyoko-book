import React, { useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Mic, Users } from 'lucide-react';
import CommerceV2Purchase from './CommerceV2Purchase.jsx';
import './book-purchase-journey-preview.css';

// TEST-only visual journey. No project, order, payment, or auth handoff is created.
export default function BookPurchaseJourneyPreview({ person, people = [], client, onBack, onTryFree,
  livePurchase = false, checkoutProjectId = null, initialProjectId = null, onOpenProduction = null,
  selfPersonId = null, subjectAddress = null, purchaserName = null }) {
  const [step, setStep] = useState(checkoutProjectId ? 'setup' : initialProjectId ? 'selection' : 'intro');
  const [selectedPerson, setSelectedPerson] = useState(person || null);
  const [selection, setSelection] = useState(null);
  const [startingPhone, setStartingPhone] = useState(null);
  const [chooseError, setChooseError] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [projectId, setProjectId] = useState(checkoutProjectId || initialProjectId);
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [setupConsent, setSetupConsent] = useState(false);
  const [joinSubject, setJoinSubject] = useState(true);
  const [consentLink, setConsentLink] = useState('');
  const subject = selectedPerson?.display_name || '';
  const isSelf = Boolean(selfPersonId && selectedPerson?.id === selfPersonId);
  const trialPersonId = selectedPerson?.id || selfPersonId;
  const subjectLabel = subjectAddress?.(selectedPerson) || (subject ? subject + 'さん' : 'ご本人');
  const canTryFree = onTryFree && trialPersonId && trialPersonId === selfPersonId;
  const steps = { choose: '主人公を選ぶ', selection: '商品選択', review: '注文内容確認',
    payment: '模擬決済', resume: 'お支払いの再開', setup: '制作セットアップ', home: '制作ホーム', 'subject-consent': 'ご本人の確認' };
  const back = () => {
    if (step === 'intro' || (livePurchase && step === 'setup')) onBack();
    else setStep(({ choose: 'intro', 'subject-consent': person ? 'intro' : 'choose',
      selection: person ? 'intro' : 'choose', resume: person ? 'intro' : 'choose', review: 'selection', payment: 'review',
      setup: 'payment', home: 'setup' })[step]);
  };
  const proceed = () => {
    if (selectedPerson) void choosePerson(selectedPerson);
    else setStep('choose');
  };
  const choosePerson = async item => {
    setChoosing(true); setChooseError('');
    try {
      if (livePurchase) {
        const { data: state, error } = await client.rpc('family_place_book_purchase_state', {
          input_person_id:item.id,
        });
        if (error) throw error;
        if (state?.state === 'subject_consent_required') {
          setSelectedPerson(item);
          if (step !== 'subject-consent') { setJoinSubject(true); setConsentLink(''); }
          else if (consentLink) setChooseError('ご本人の承諾がまだ確認できません。');
          setStep('subject-consent');
          return;
        }
        if (state?.state !== 'available' && state?.state !== 'reserved') {
          setChooseError(`${item.display_name}さんのBOOKは本棚から確認してください。`);
          return;
        }
        const { data: reservedId, error: reserveError } = await client.rpc(
          'family_place_prepare_book_purchase',{input_person_id:item.id});
        if (reserveError || !reservedId) throw reserveError || new Error('作品を準備できませんでした');
        const checkout = await client.functions.invoke('create-commerce-v2-checkout', {
          body: { action: 'family_checkout_state', projectId: reservedId, familyPersonId: item.id },
        });
        if (checkout.error || !checkout.data?.success) {
          const detail = await checkout.error?.context?.json?.().catch(() => null);
          throw new Error(detail?.error || '前のお支払い状況を確認できませんでした。');
        }
        setProjectId(reservedId);
        setSelectedPerson(item);
        setPendingCheckout(checkout.data.pending);
        setStep(checkout.data.pending ? 'resume' : 'selection');
        return;
      }
      // A missing visible project is not permission to start checkout. This
      // read only guard keeps the preview honest; the eventual checkout must
      // perform a complete server-side check across all projects and orders.
      const [{ data: projects, error: projectError }, { data: publications, error: publicationError }] = await Promise.all([
        client.from('book_projects').select('id,access_status').eq('subject_person_id', item.id),
        client.rpc('list_family_place_person_books', { input_person_id:item.id }),
      ]);
      if (projectError || publicationError) throw new Error('BOOKの状態を確認できませんでした。');
      if ((projects || []).some(project => ['paid','gifted','legacy'].includes(project.access_status))
        || (publications || []).length) {
        setChooseError(`${item.display_name}さんには購入済みのBOOKがあります。人物ページの本棚から確認してください。`);
        return;
      }
      setSelectedPerson(item);
      setStep('selection');
    } catch (error) { setChooseError(error.message || 'BOOKの状態を確認できませんでした。'); }
    finally { setChoosing(false); }
  };
  const resumeCheckout = async () => {
    setChoosing(true); setChooseError('');
    try {
      const { data, error } = await client.functions.invoke('create-commerce-v2-checkout', {
        body: { action: 'resume_family_checkout', projectId, familyPersonId: selectedPerson.id },
      });
      if (error || !data?.success) {
        const detail = await error?.context?.json?.().catch(() => null);
        throw new Error(detail?.error || 'お支払いを再開できませんでした。');
      }
      if (data.retryRequired) {
        setPendingCheckout(null);
        setChooseError(data.message);
        setStep('selection');
        return;
      }
      const url = new URL(data.url);
      if (url.origin !== 'https://checkout.stripe.com') throw new Error('お支払い画面を確認できませんでした。');
      window.location.assign(url.href);
    } catch (error) { setChooseError(error.message); }
    finally { setChoosing(false); }
  };
  const requestConsent = async () => {
    setChoosing(true); setChooseError('');
    try {
      const { data, error } = await client.rpc('request_family_book_start', {
        input_person: selectedPerson.id, input_join: joinSubject,
      });
      if (error || !data?.token) throw error || new Error('ご本人への確認リンクを作成できませんでした');
      setConsentLink(new URL('/?app=family_place&family_invite=1#invite=' + data.token, location.origin).href);
    } catch (error) { setChooseError(error.message); }
    finally { setChoosing(false); }
  };
  return <main className={`book-journey-preview ${step === 'review' ? 'book-journey-review' : ''}`}>
    <div className="book-journey-top">
      <button type="button" onClick={back}><ChevronLeft aria-hidden="true"/>戻る</button>
      {steps[step] && <span>{steps[step]}</span>}
    </div>
    {!livePurchase && <div className="book-journey-banner" role="status">
      <strong>画面プレビュー</strong>　注文・決済・作品作成・回答保存は行いません。
    </div>}
    {subject && <p className="book-journey-subject">BOOKの主人公：<strong>{subject}さん</strong></p>}

    {step === 'intro' && <section className="book-journey-content">
      <p className="book-journey-kicker">たて糸♾️よこ糸 BOOK</p>
      <h1>{subject ? <>{subject}さんの人生を、<br />家族に残せる一冊に。</> : '家族の人生を、一冊のBOOKに。'}</h1>
      <div className="book-journey-value">
        <p>家族でも知らない、人生がある。</p>
        <p>声で答えるだけで、一冊の本に。</p>
        <p>声も残り、家族の中で物語が生き続ける。</p>
      </div>
      <button type="button" className="book-journey-primary" onClick={proceed}>BOOKを作る<ChevronRight aria-hidden="true"/></button>
      {chooseError && <p role="alert" className="book-journey-note">{chooseError}</p>}
      {canTryFree && <>
        <button type="button" className="book-journey-secondary" onClick={() => onTryFree(trialPersonId)}>まずは無料3問を試す</button>
        <p className="book-journey-note">無料3問は購入の必須条件ではありません。</p>
      </>}
    </section>}

    {step === 'choose' && <section className="book-journey-content">
      <h1>誰の人生をBOOKにしますか？</h1>
      {people.length ? <div className="book-journey-choices">{people.map(item =>
        <button type="button" key={item.id} disabled={choosing} onClick={() => choosePerson(item)}>
          {item.display_name}さん<ChevronRight aria-hidden="true"/></button>)}</div>
        : <p>先に家族を登録してください。</p>}
      {chooseError && <p role="alert" className="book-journey-note">{chooseError}</p>}
    </section>}

    {step === 'subject-consent' && <section className="book-journey-content">
      <h1>{subjectLabel}と一緒に制作しますか？</h1>
      <label className="fp-invite-choice">
        <input type="checkbox" checked={joinSubject} disabled={choosing || Boolean(consentLink)}
          onChange={event => setJoinSubject(event.target.checked)}/>
        {subjectLabel}もご自身の端末からBOOKを制作できるようにする
      </label>
      <p>ご本人の承諾が済むと、購入手続きに進めます。</p>
      {consentLink ? <>
        <a className="book-journey-primary" href={'https://line.me/R/msg/text/?' + encodeURIComponent(consentLink)}
          target="_blank" rel="noreferrer">LINEで送る</a>
        <button type="button" className="book-journey-secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(consentLink); }
          catch { setChooseError('下のリンクを選んでコピーしてください。'); }
        }}>確認リンクをコピー</button>
        <input readOnly aria-label="本人確認リンク" value={consentLink} onFocus={event => event.target.select()}/>
        <button type="button" className="book-journey-primary" disabled={choosing}
          onClick={() => choosePerson(selectedPerson)}>承諾を確認して進む</button>
      </> : <button type="button" className="book-journey-primary" disabled={choosing}
        onClick={requestConsent}>ご本人への確認リンクを作る</button>}
      {chooseError && <p role="alert">{chooseError}</p>}
    </section>}
    {step === 'resume' && pendingCheckout && <section className="book-journey-content">
      <h1>前のお支払いを再開できます</h1>
      <p>{pendingCheckout.edition === 'premium' ? 'プレミアム' : 'スタンダード'}　{pendingCheckout.amount.toLocaleString('ja-JP')}円（税込）</p>
      <button type="button" className="book-journey-primary" disabled={choosing} onClick={resumeCheckout}>
        前のお支払いを再開する<ChevronRight aria-hidden="true"/>
      </button>
      {chooseError && <p role="alert" className="book-journey-note">{chooseError}</p>}
    </section>}

    {step === 'selection' && chooseError && <p role="status" className="book-journey-note">{chooseError}</p>}
    {step === 'selection' && <CommerceV2Purchase key="preview-selection" client={client}
      phase="selection" projectId={projectId} previewSubjectName={livePurchase ? null : subject}
      onSelectionBack={back}
      familySubject={livePurchase ? { id:selectedPerson.id,name:subject } : null}
      initialSelection={selection}
      onProceed={async value => {
        if (livePurchase) {
          const { data, error } = await client.rpc('family_place_prepare_book_purchase', {
            input_person_id:selectedPerson.id,
          });
          if (error || !data) throw error || new Error('作品を準備できませんでした');
          setProjectId(data);
        }
        setSelection(value); setStep('review');
      }}/>}

    {step === 'review' && <CommerceV2Purchase key="preview-review" client={client}
      phase="review" previewSubjectName={livePurchase ? null : subject}
      familySubject={livePurchase ? { id:selectedPerson.id,name:subject } : null}
      purchaserName={purchaserName}
      projectId={projectId} initialSelection={selection}
      onFamilyCheckoutCompleted={livePurchase ? () => setStep('setup') : null}
      onPreviewCheckout={() => setStep('payment')}
      onPreviewBack={() => setStep('selection')}/>}

    {!livePurchase && step === 'payment' && <section className="book-journey-content">
      <h1>決済画面（模擬表示）</h1>
      <p>{subject}さんのBOOK・{selection?.edition === 'premium' ? 'プレミアム' : 'スタンダード'}</p>
      <p>Stripeには移動しません。実際の請求はありません。</p>
      <div className="book-journey-placeholder">カード入力欄はプレビューでは表示しません</div>
      <button type="button" className="book-journey-primary" onClick={() => setStep('setup')}>模擬決済を完了する<ChevronRight aria-hidden="true"/></button>
    </section>}

    {step === 'setup' && <section className="book-journey-content">
      <p className="book-journey-kicker">{livePurchase ? '購入完了' : '模擬購入完了'}</p>
      <h1>{subject}さんのBOOKを始めましょう。</h1>
      <p>どなたのスマホで制作を始めますか？</p>
      <div className="book-journey-choices">
        <button type="button" aria-pressed={startingPhone === 'self'} onClick={() => setStartingPhone('self')}><BookOpen/>ご本人のスマホ</button>
        <button type="button" aria-pressed={startingPhone === 'family'} onClick={() => setStartingPhone('family')}><Users/>ご家族のスマホ</button>
      </div>
      <p className="book-journey-note">最初の操作担当を選ぶだけです。家族の参加を制限しません。本人への案内は後から行えます。</p>
      {livePurchase && !isSelf && <label className="book-journey-note"><input type="checkbox" checked={setupConsent}
        onChange={event => setSetupConsent(event.target.checked)}/>ご本人が録音を含むBOOK制作に同意していることを確認しました。</label>}
      {chooseError && <p role="alert" className="book-journey-note">{chooseError}</p>}
      <button type="button" className="book-journey-primary" disabled={!startingPhone}
        onClick={async () => {
          if (!livePurchase) { setStep('home'); return; }
          const consentConfirmed = isSelf || setupConsent;
          if (!consentConfirmed) { setChooseError('ご本人の同意確認が必要です。'); return; }
          setChoosing(true); setChooseError('');
          try {
            const { data, error } = await client.rpc('family_place_start_paid_book', {
              input_project_id:projectId,input_subject_consent_confirmed:consentConfirmed,
            });
            if (error || !data) throw error || new Error('制作を開始できませんでした');
            onOpenProduction?.(data.project_id);
          } catch (error) { setChooseError(error.message || '制作を開始できませんでした'); }
          finally { setChoosing(false); }
        }}>{choosing ? '準備しています…' : '制作ホームへ'}<ChevronRight aria-hidden="true"/></button>
    </section>}

    {!livePurchase && step === 'home' && <section className="book-journey-content">
      <p className="book-journey-kicker">制作ホーム・画面プレビュー</p>
      <h1>{subject}さんの人生の物語</h1>
      <div className="book-journey-home-card"><Mic aria-hidden="true"/>
        <div><strong>声から、物語を始める</strong><p>購入後は既存BOOKの質問・録音・回答画面を使います。</p></div>
      </div>
      <p className="book-journey-note">この画面は作品を作成しない確認用の遷移先です。実際のBOOK制作ホームへの接続は、購入・決済連携を行う第2段階で確認します。</p>
      <button type="button" className="book-journey-secondary" onClick={onBack}>人物ページへ戻る</button>
    </section>}
  </main>;
}
