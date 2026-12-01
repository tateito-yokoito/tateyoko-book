import React, { useState } from 'react';

export default function FamilyGroupSetup({ person, candidates, onCreate, onLater }) {
  const [name,setName] = useState(() => [...person.display_name].slice(0,77).join('') + 'の家族');
  const [selected,setSelected] = useState(() => new Set(candidates.map(item => item.id)));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function create(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await onCreate(name.trim(),[...selected]); }
    catch (cause) { setError(cause.message || '家族グループを作成できませんでした。'); }
    finally { setBusy(false); }
  }
  return <section className="fp-section fp-card fp-form" aria-labelledby="fp-first-group">
    <h2 id="fp-first-group">家族グループを作りますか？</h2>
    <p>家系図と基本情報は、家系図に参加している皆さんで共有されます。</p>
    <p>家族グループを作ると、詳しい情報や人生の語り、思い出などを、身近な家族だけで分かち合えます。</p>
    <form className="fp-form" onSubmit={create}>
      <label>グループ名<input required maxLength={80} value={name} onChange={event=>setName(event.target.value)}/></label>
      <fieldset className="fp-form fp-group-setup-people"><legend>一覧に表示する人物</legend>
        <label className="fp-invite-choice"><input type="checkbox" checked disabled/>{person.display_name}（自分）</label>
        {candidates.map(item => <label className="fp-invite-choice" key={item.id}>
          <input type="checkbox" checked={selected.has(item.id)} onChange={event=>setSelected(previous=>{
            const next = new Set(previous);
            if(event.target.checked) next.add(item.id); else next.delete(item.id);
            return next;
          })}/>{item.display_name}</label>)}
      </fieldset>
      <small>家族は後から追加・解除できます。ここで選んだ人物に共有権限は付与されません。</small>
      {error && <p role="alert" className="fp-error">{error}</p>}
      <button className="fp-primary" disabled={busy || !name.trim()}>家族グループを作る</button>
      <button type="button" className="fp-secondary" disabled={busy} onClick={onLater}>あとで</button>
    </form>
  </section>;
}
