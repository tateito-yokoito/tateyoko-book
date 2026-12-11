import { individualPurchaseEndpoint } from './lib/individualPurchaseEndpoint.js';
import { useState } from 'react';
import './bank-transfer-application-preview.css';

export default function GuestBookCheckoutEntry() {
  const [edition, setEdition] = useState('standard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function selectBook(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(individualPurchaseEndpoint('individual-book-handoff'), {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'issue_hp_offer', edition,
          versionedConditionsTest: window.location.origin === 'https://tateyoko-book-purchase-contracts.vercel.app' }),
      });
      const data = await response.json();
      if (!response.ok || !/^\/\?individual_application=1#offer=[a-f0-9]{64}$/.test(data.applicationPath))
        throw new Error(data.error || '申込みを準備できませんでした。');
      window.location.assign(data.applicationPath);
    } catch (cause) {
      setError(cause.message || '時間をおいてお試しください。');
      setBusy(false);
    }
  }
  return <main className="book-user-light transfer-preview"><div className="transfer-preview-inner">
    <header className="transfer-preview-brand"><img src="/brand-logo-symbol.svg" alt=""/>たて糸♾️よこ糸 BOOK</header>
    <h1>ご自身のBOOKを選ぶ</h1>
    <form className="transfer-preview-form" onSubmit={selectBook}>
      <label>BOOKの種類<select value={edition} onChange={event => setEdition(event.target.value)}>
        <option value="standard">スタンダードBOOK</option>
        <option value="premium">プレミアムBOOK</option>
      </select></label>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="transfer-preview-primary">選んだBOOKの申込みへ</button>
    </form>
    <p><a href="/?app=1&entry=purchase#discount-code">割引コードを使って購入する</a></p>
    {import.meta.env.VITE_HP_GUEST_CHECKOUT === 'true' && <p>
      <a href="/?app=1&entry=purchase">ギフト・聞き取り制作サポート付きの購入へ</a>
    </p>}
  </div></main>;
}
