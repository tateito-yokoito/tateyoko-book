import React, { useEffect, useState } from 'react';
import FamilyRecordSharing, { RecordScopeIcon, recordScopeLabels } from './FamilyRecordSharing.jsx';

export default function FamilyStorySharing({ client, story, decidingFirst, onOpen, onClose, onSaved, flush }) {
  const [choices,setChoices]=useState(null);
  const [draft,setDraft]=useState(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    client.rpc('family_story_sharing_choices',{input_story:story.id}).then(({data,error})=>{
      if(!active) return;
      if(error || !data) setError('語りの共有範囲を読み込めませんでした。');
      else setChoices(data);
    });
    return ()=>{active=false;};
  },[client,story.id,story.visibility]);
  useEffect(()=>{
    if(!decidingFirst || !choices || draft) return;
    setDraft(choices.configured ? {scope:choices.scope,groupIds:choices.group_ids}
      : choices.groups.length ? {scope:'group',groupIds:choices.groups.map(group=>group.id)}
        : {scope:'private',groupIds:[]});
  },[decidingFirst,choices,draft]);

  async function save() {
    setSaving(true);
    setError('');
    try {
      await flush?.();
      const {data,error}=await client.rpc(decidingFirst ? 'confirm_family_first_story_sharing' : 'set_family_story_sharing',{
        input_story:story.id,input_scope:draft.scope,input_groups:draft.groupIds,
      });
      if(error || !data) throw error || new Error('この語りを保存できません。');
      setChoices(current=>({...current,scope:draft.scope,group_ids:draft.groupIds,configured:true}));
      setDraft(null);
      await onSaved(data);
    } catch { setError('共有範囲を保存できませんでした。もう一度お試しください。'); }
    finally {setSaving(false);}
  }
  return <div className="fp-visibility frs">
    {choices && !draft && <button type="button" className="frs-scope-button"
      aria-label={`語りの共有範囲 · ${recordScopeLabels[choices.scope]}`}
      onClick={()=>{onOpen?.();setDraft({scope:choices.scope,groupIds:choices.group_ids});}}>
      <RecordScopeIcon scope={choices.scope}/>
    </button>}
    {draft && <FamilyRecordSharing value={draft} onChange={setDraft} groups={choices?.groups || []}
      label="語りの共有範囲" recommendGroup saving={saving} onSave={save} onClose={()=>{setDraft(null);onClose?.();}}
      help={decidingFirst && !choices?.groups.length
        ? '家族グループがまだありません。非公開で残してから、設定でグループを作れます。'
        : 'この語りを読む相手を選べます。共有範囲はあとから変更できます。'}/>}
    {error && <p className="fp-error" role="alert">{error}</p>}
  </div>;
}
