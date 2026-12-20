import React, { useEffect, useState } from 'react';

export default function FamilyProfileEditPermissions({client, personId}) {
  const [open,setOpen] = useState(false);
  const [people,setPeople] = useState(null);
  const [busy,setBusy] = useState(null);
  const [message,setMessage] = useState('');
  const [error,setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    client.rpc('family_profile_edit_permissions',{input_person:personId}).then(({data,error}) => {
      if (!active) return;
      if (error) setError('編集を許可する相手を読み込めませんでした。');
      else setPeople(data.people);
    }).catch(() => { if (active) setError('編集を許可する相手を読み込めませんでした。'); });
    return () => { active = false; };
  },[client,personId,open]);

  async function change(person, enabled) {
    setBusy(person.id);
    setMessage('');
    setError('');
    try {
      const {error} = await client.rpc('set_family_profile_edit_permission',{
        input_person:personId,input_editor:person.id,input_enabled:enabled,
      });
      if (error) throw error;
      setPeople(items => items.flatMap(item => item.id!==person.id ? [item] :
        !enabled && item.available===false ? [] : [{...item,enabled}]));
      setMessage(enabled ? `${person.name}さんに編集を許可しました。` : `${person.name}さんの編集許可を解除しました。`);
    } catch {
      setError('編集の許可を変更できませんでした。もう一度お試しください。');
    } finally {
      setBusy(null);
    }
  }

  return <details className="fp-card fp-form" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>プロフィールの編集を手伝ってくれる人</summary>
    <p className="fp-note">許可した家族は基本情報とプロフィール写真を編集できます。</p>
    {open && !people && !error && <p role="status">読み込み中…</p>}
    {people?.length===0 && <p>選べる家族がいません。</p>}
    {people?.map(person => <label key={person.id}>
      <input type="checkbox" checked={person.enabled} disabled={busy!==null}
        onChange={event=>change(person,event.target.checked)}/> {person.name}
    </label>)}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
