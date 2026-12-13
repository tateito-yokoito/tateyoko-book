import React, { useState } from 'react';
import FamilyRecordSharing from './FamilyRecordSharing.jsx';

export default function FamilyBookShelfSharing({ client, publicationId }) {
  const [settings,setSettings]=useState(null);
  const [draft,setDraft]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const open=async()=>{
    setBusy(true);setError('');
    try{
      const {data,error}=await client.rpc('completed_family_bookshelf_scope',{input_publication:publicationId});
      if(error || !data) throw error || new Error('この作品の共有範囲を設定できません。');
      setSettings(data);
      setDraft({scope:data.scope,groupIds:data.group_ids});
    } catch { setError('この作品の共有範囲を読み込めませんでした。'); }
    finally {setBusy(false);}
  };
  const save=async()=>{
    if(draft.scope!=='private' && !window.confirm('選んだ相手が本棚から完成したWebブックの収録内容を閲覧できます。この範囲で共有しますか？')) return;
    setBusy(true);setError('');
    try{
      const {error}=await client.rpc('set_completed_family_bookshelf_scope',{
        input_publication:publicationId,input_scope:draft.scope,input_groups:draft.groupIds,
      });
      if(error) throw error;
      setSettings({...settings,configured:true,scope:draft.scope,group_ids:draft.groupIds});
      setDraft(null);
    } catch { setError('本棚の共有範囲を保存できませんでした。'); }
    finally {setBusy(false);}
  };
  return <div className="frs">
    {!draft && <button className="fp-event-photo-action" type="button" disabled={busy} onClick={open}>
      本棚の共有範囲
    </button>}
    {draft && <FamilyRecordSharing value={draft} onChange={setDraft} groups={settings.groups}
      label="本棚の共有範囲" recommendGroup saving={busy} onSave={save} onClose={()=>setDraft(null)}
      help={settings.configured
        ? '家族アプリの本棚に適用されます。発行済みのリンク・QR・合言葉には影響しません。'
        : '家族アプリの本棚でこの作品を読める相手を選びます。発行済みのリンク・QR・合言葉とは別の設定です。'}/>}
    {error && <p className="fp-error" role="alert">{error}</p>}
  </div>;
}
