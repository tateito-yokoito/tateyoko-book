import React,{useEffect,useState} from 'react';
import FamilyRecordSharing,{RecordScopeIcon,recordScopeLabels} from './FamilyRecordSharing.jsx';

export default function FamilyTimelineAreaSharing({client,personId,onSaved}) {
  const [settings,setSettings]=useState(null);
  const [draft,setDraft]=useState(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    client.rpc('family_person_timeline_area',{input_person:personId}).then(({data,error})=>{
      if(!active) return;
      if(error || !data) setError('年表の基本共有範囲を読み込めませんでした。');
      else setSettings(data);
    });
    return ()=>{active=false;};
  },[client,personId]);
  async function save() {
    const wider=draft.scope==='tree' && settings.scope!=='tree'
      || draft.scope==='group' && settings.scope!=='tree' && draft.groupIds.some(id=>!settings.group_ids.includes(id));
    if(wider && !window.confirm('登録者が許可した範囲内で、保存済みの出来事も新しい共有先に表示されます。変更しますか？')) return;
    setSaving(true);setError('');
    try {
      const {error}=await client.rpc('set_family_person_timeline_area',{
        input_person:personId,input_scope:draft.scope,input_groups:draft.groupIds,
      });
      if(error) throw error;
      setSettings({...settings,scope:draft.scope,group_ids:draft.groupIds});
      setDraft(null);
      await onSaved();
    } catch {
      setError('年表の基本共有範囲を更新できませんでした。');
    } finally {setSaving(false);}
  }
  return <div className="frs">
    {settings && <button type="button" className="frs-scope-button"
      aria-label={`年表の基本共有範囲 · ${recordScopeLabels[settings.scope]}`}
      onClick={()=>setDraft(draft ? null : {scope:settings.scope,groupIds:settings.group_ids})}>
      <RecordScopeIcon scope={settings.scope}/>
    </button>}
    {draft && <FamilyRecordSharing value={draft} groups={settings.groups} onChange={setDraft}
      canEdit={settings.can_edit} label="年表の基本共有範囲" saving={saving}
      help="新しい出来事の基本の共有先です。登録者が選んだ共有範囲も適用されます。"
      onSave={settings.can_edit ? save : null} onClose={()=>setDraft(null)}/>}
    {error && <p className="fp-error" role="alert">{error}</p>}
  </div>;
}
