import React, { useState } from 'react';

export default function FamilyGroupDisplayPeople({ people, personIds, onChange, busy }) {
  const [query, setQuery] = useState('');
  const own = new Set(personIds);
  const matching = people.filter(person => person.display_name.includes(query.trim()));
  return <details className="fp-form">
    <summary>一覧に表示する人物（{own.size}人）</summary>
    <p className="fp-note">ここで追加・解除しても、認証済みの参加者や共有権限は変わりません。</p>
    <label>名前を検索<input type="search" value={query} onChange={event => setQuery(event.target.value)}/></label>
    <div className="fp-group-person-picker">{matching.map(person => <label key={person.id}>
      <input type="checkbox" checked={own.has(person.id)} disabled={busy}
        onChange={event => onChange(person.id,event.target.checked)}/>{person.display_name}
    </label>)}</div>
    {!matching.length && <small>該当する人物がいません。</small>}
  </details>;
}
