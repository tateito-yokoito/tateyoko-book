import React, { useEffect, useState } from 'react';

const permissionLabels={timeline_add:'年表への掲載',timeline_edit:'年表の編集・削除',timeline_approve:'掲載リクエストの承認'};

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

  async function change(person, enabled, capability='profile') {
    setBusy(person.id);
    setMessage('');
    setError('');
    try {
      const {error} = await client.rpc(capability==='profile' ? 'set_family_profile_edit_permission' : 'set_family_timeline_edit_permission',{
        input_person:personId,input_editor:person.id,input_enabled:enabled,
        ...(capability!=='profile' && {input_capability:capability}),
      });
      if (error) throw error;
      setPeople(items => items.map(item => item.id!==person.id ? item : capability==='profile'
        ? {...item,enabled} : {...item,timeline:{...item.timeline,[capability]:enabled}}));
      setMessage(enabled ? `${person.name}さんに編集を許可しました。` : `${person.name}さんの編集許可を解除しました。`);
    } catch {
      setError('編集の許可を変更できませんでした。もう一度お試しください。');
    } finally {
      setBusy(null);
    }
  }

  return <details className="fp-card fp-form" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>プロフィールや年表の編集を手伝ってくれる人</summary>
    <p className="fp-note">相手ごとに、基本情報・プロフィール写真と年表の操作を選べます。</p>
    {open && !people && !error && <p role="status">読み込み中…</p>}
    {people?.length===0 && <p>選べる家族がいません。</p>}
    {people?.map(person => <fieldset key={person.id} disabled={busy!==null}>
      <legend>{person.name}</legend>
      <label><input type="checkbox" checked={person.enabled}
        onChange={event=>change(person,event.target.checked)}/> プロフィールの編集</label>
      {Object.entries(permissionLabels).map(([key,label])=><label key={key}>
        <input type="checkbox" checked={Boolean(person.timeline?.[key])}
          onChange={event=>change(person,event.target.checked,key)}/> {label}
      </label>)}
    </fieldset>)}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
