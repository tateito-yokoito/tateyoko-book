import React, { useEffect, useState } from 'react';

export default function FamilyPrivateNote({ client,personId }) {
  const [loaded,setLoaded] = useState(false);
  const [saved,setSaved] = useState('');
  const [body,setBody] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    let active=true;
    client.from('family_person_private_notes').select('body').eq('person_id',personId).maybeSingle().then(({data,error}) => {
      if (!active) return;
      if (error) setMessage('メモを読み込めませんでした');
      else { setSaved(data?.body || ''); setBody(data?.body || ''); setLoaded(true); }
    });
    return () => { active=false; };
  },[client,personId]);
  async function save() {
    setBusy(true);
    try {
      const table=client.from('family_person_private_notes');
      const query=saved ? (body.trim() ? table.update({body}) : table.delete()).eq('person_id',personId).eq('body',saved)
        : table.insert({person_id:personId,body});
      const {error,data}=await query.select('person_id').maybeSingle();
      if (error || !data) throw new Error();
      setSaved(body.trim() ? body : '');
      if (!body.trim()) setBody('');
      setMessage('保存しました');
    } catch { setMessage('保存できませんでした。別の画面で変更していないか確認してください。'); }
    finally { setBusy(false); }
  }
  return <details className="fp-private-note fp-form"><summary>自分用メモ{saved && <span>{saved}</span>}</summary>
    <label>自分だけが読めるメモ<textarea value={body} maxLength={16000} disabled={!loaded || busy}
      onChange={e => {setBody(e.target.value);setMessage('');}}/></label>
    <button type="button" disabled={!loaded || busy || body===saved || (!saved && !body.trim())} onClick={save}>メモを保存</button>
    {message && <p role="status">{message}</p>}
  </details>;
}
