import { useEffect, useState } from 'react';
import { Scene_Login, supabaseClient } from './App.jsx';
import { familyBookProjectShelfHref } from './lib/bookProductionEntry.js';
import { individualPurchaseEndpoint } from './lib/individualPurchaseEndpoint.js';
import { hasLineIdentity, startLineSignIn } from './lib/lineAuth.js';

import { individualResumeKey } from './IndividualBookHandoff.jsx';

export default function ReceiptBookHandoff({ receiptToken, applicant }) {
  const [session, setSession] = useState(undefined);
  const [mailLogin, setMailLogin] = useState(false);
  const [result, setResult] = useState(null);
  const [code, setCode] = useState('');
  const [project, setProject] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const lineEnabled = import.meta.env.VITE_LINE_AUTH_ENABLED === 'true';
  const email = applicant.email?.trim().toLowerCase();
  const returnUrl = new URL(window.location.pathname, window.location.origin);
  returnUrl.searchParams.set('individual_application', '1');
  returnUrl.searchParams.set('individual_resume', '1');

  async function request(token, step, fields = {}, signal) {
    const response = await fetch(individualPurchaseEndpoint('individual-application'), {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action: 'receipt_book', receiptToken, step, ...fields }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '接続を確認できませんでした。');
    return data;
  }

  useEffect(() => {
    let active = true;
    supabaseClient.auth.getSession().then(({ data }) => { if (active) setSession(data.session); });
    const { data: { subscription } } = supabaseClient.auth.onAuthStateChange((_event, current) => {
      if (active) setSession(current);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId || mailLogin) return;
    const controller = new AbortController();
    setResult(null);
    request(session.access_token, 'status', {}, controller.signal)
      .then(setResult).catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [userId, receiptToken, mailLogin]);

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); } catch (cause) { setError(cause.message || '時間をおいてお試しください。'); }
    finally { setBusy(false); }
  }

  function beginLine() {
    return run(async () => {
      sessionStorage.setItem(individualResumeKey, receiptToken);
      const { error: lineError } = await startLineSignIn(supabaseClient, returnUrl.href);
      if (lineError) throw lineError;
    });
  }

  function beginMail() {
    return run(async () => {
      sessionStorage.setItem(individualResumeKey, receiptToken);
      if (session?.user?.email?.trim().toLowerCase() !== email && session) {
        const { error: signOutError } = await supabaseClient.auth.signOut({ scope: 'local' });
        if (signOutError) throw signOutError;
      }
      setResult(null);
      setMailLogin(true);
    });
  }

  function apply(step, fields) {
    return run(async () => {
      const data = await request(session.access_token, step, fields);
      if (data.state === 'code_sent') { setNotice('申込み時のメールアドレスに確認コードを送りました。'); return; }
      if (data.state === 'wait') { setNotice('すでに送ったコードをご確認ください。再送は時間をおいてお試しください。'); return; }
      if (data.state === 'invalid_code') throw new Error('コードが正しくないか有効期限が切れています。');
      setResult(data);
    });
  }

  const state = result?.state;
  const books = result?.books || [];
  const passwordEntry = <button className="transfer-preview-secondary" type="button" onClick={beginMail} disabled={busy}>メールで続ける</button>;

  if (session === undefined) return null;
  if (mailLogin) return <div className="book-user-light">
    <Scene_Login paidReceiptEmail={email} authReturnUrlOverride={returnUrl.href} onLogin={async () => {
      const { data } = await supabaseClient.auth.getSession();
      setSession(data.session);
      setMailLogin(false);
    }} />
    <button className="transfer-preview-secondary" type="button" onClick={()=>setMailLogin(false)}>戻る</button>
  </div>;
  return <section className="transfer-preview-form">
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!session ? <>
      <h2>家族アプリでBOOK制作を始める</h2>
      {lineEnabled && <button className="transfer-preview-primary" type="button" disabled={busy} onClick={beginLine}>LINEで家族アプリを開く（おすすめ）</button>}
      {passwordEntry}
    </> : state === 'connected' ? <>
      <h2>家族アプリにBOOKを引き継ぎました</h2>
      <button className="transfer-preview-primary" type="button" onClick={()=>{
        sessionStorage.removeItem(individualResumeKey);
        localStorage.setItem(`tateyoko:active-book-project:${userId}`,result.project_id);
        window.location.assign(familyBookProjectShelfHref(result.project_id));
      }}>家族アプリを開く</button>
    </> : state === 'verified' ? <>
      <h2>購入済みのBOOKを引き継ぐ</h2>
      {books.length > 1 && <label>引き継ぐBOOK<select value={project} onChange={e=>setProject(e.target.value)}>
        <option value="">選択してください</option>
        {books.map(book=><option key={book.id} value={book.id}>{book.title}</option>)}
      </select></label>}
      {books.length === 1 && <p>接続先　{books[0].title}</p>}
      {books.length === 0 && <p>家族アプリに制作するBOOKを用意します。</p>}
      <button className="transfer-preview-primary" type="button" onClick={()=>apply('connect',{projectId:project || books[0]?.id})}
        disabled={busy || (books.length > 1 && !project)}>購入済みの制作権利を引き継ぐ</button>
    </> : state === 'existing_email_account' ? <>
      <p>申込み時のメールアドレスに既存のアカウントがあります。メールでログインして、家族アプリのアカウント設定からLINEを連携できます。</p>
      {passwordEntry}
    </> : state === 'needs_code' ? <>
      <h2>今回のお申込みを確認</h2>
      {hasLineIdentity(session.user) && <>
        <p>今回だけ、申込み時のメールに届くコードを入力してください。</p>
        <button type="button" className="transfer-preview-secondary" onClick={()=>apply('issue')} disabled={busy}>確認コードを送る</button>
        <label>確認コード<input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code}
          onChange={event=>setCode(event.target.value.replace(/\D/g,''))}/></label>
        <button type="button" className="transfer-preview-primary" onClick={()=>apply('verify',{code})}
          disabled={busy || code.length!==8}>申込みを照合する</button>
      </>}
      {passwordEntry}
    </> : state === 'review_required' ? <p>こちらの申込みや接続先のBOOKについて、運営にご確認ください。</p>
      : !error && <p role="status">お申込みを確認しています…</p>}
  </section>;
}
