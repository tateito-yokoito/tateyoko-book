import { individualPurchaseEndpoint } from './lib/individualPurchaseEndpoint.js';
import { useEffect, useState } from 'react';
import { ensureProfileExists, ensureUserFoundation, Scene_Login, supabaseClient } from './App.jsx';

export const individualResumeKey = 'tateyoko:individual-interview-receipt';

export default function IndividualBookHandoff({ receiptToken, applicant, hpCheckout = false }) {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [availability, setAvailability] = useState('');
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(null);
  const [error, setError] = useState('');
  const email = applicant.email?.trim().toLowerCase();
  const signedIn = session?.user?.email?.trim().toLowerCase() === email && Boolean(email);

  useEffect(() => {
    let active = true;
    supabaseClient.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setReady(true);
    });
    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((_event, current) => {
      if (active) setSession(current);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  function enterLogin() {
    sessionStorage.setItem(individualResumeKey, receiptToken);
    setShowLogin(true);
  }

  async function connect(event) {
    event.preventDefault();
    if (!signedIn || busy) return;
    setBusy(true);
    setError('');
    try {
      const profile = await ensureProfileExists(session.user, {
        familyName: applicant.family_name,
        givenName: applicant.given_name,
      });
      const { project } = await ensureUserFoundation(session.user.id, profile);
      const response = await fetch(individualPurchaseEndpoint('individual-book-handoff'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ receiptToken, projectId: project.id, availability }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'BOOKへの接続を完了できませんでした。');
      if (!data?.project_id || (!hpCheckout && !data?.consultation_id)) throw new Error('BOOKへの接続を確認できませんでした。');
      sessionStorage.removeItem(individualResumeKey);
      setCompleted(data);
    } catch (cause) {
      setError(cause.message || '時間をおいてお試しください。');
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    setBusy(true);
    setError('');
    try {
      const { error: startError } = await supabaseClient.rpc('start_individual_bank_book', {
        input_project_id: completed.project_id,
      });
      if (startError) throw startError;
      localStorage.setItem(`tateyoko:active-book-project:${session.user.id}`, completed.project_id);
      window.location.assign('/?app=1');
    } catch (cause) {
      setError(cause.message || '制作開始を確認できませんでした。');
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return null;
  if (completed && hpCheckout) return <section>
    <h2>BOOK制作の準備ができました</h2>
    <p>制作を始めた日から1年間、制作できます。</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="transfer-preview-primary" onClick={start} disabled={busy}>このBOOKの制作を始める</button>
  </section>;
  if (completed) return <section aria-live="polite">
    <h2>聞き取りの日程相談を受け付けました</h2>
    <p>日時は担当者からご案内します。</p>
  </section>;
  if (signedIn) return <form onSubmit={connect} className="transfer-preview-form">
    {!hpCheckout && <label>聞き取りの希望日時（任意）
      <textarea value={availability} maxLength={500} onChange={event => setAvailability(event.target.value)} />
    </label>}
    {error && <p role="alert">{error}</p>}
    <button className="transfer-preview-primary" type="submit" disabled={busy}>{hpCheckout ? '購入したBOOKを引き継ぐ' : 'BOOKにつないで日程を相談する'}</button>
  </form>;
  if (showLogin) {
    const returnUrl = new URL(window.location.pathname, window.location.origin);
    returnUrl.searchParams.set('individual_application', '1');
    returnUrl.searchParams.set('individual_resume', '1');
    return <div className="book-user-light">
      <Scene_Login paidReceiptEmail={email} authReturnUrlOverride={returnUrl.href} onLogin={async () => {
        const { data } = await supabaseClient.auth.getSession();
        setSession(data.session);
        setShowLogin(false);
      }} />
    </div>;
  }
  return <section>
    <p>お申し込み時のメールアドレスで本人確認してください。</p>
    <button type="button" className="transfer-preview-primary" onClick={enterLogin}>{hpCheckout ? '本人確認してBOOKへ' : '本人確認して日程相談へ'}</button>
  </section>;
}
