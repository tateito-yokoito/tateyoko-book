import React,{useEffect,useState} from 'react';
import FamilyRecordSharing,{RecordScopeIcon,recordScopeLabels} from './FamilyRecordSharing.jsx';

const areas = {
  timeline: {label:'年表',help:'新しい出来事の基本の共有先です。登録者が選んだ共有範囲も適用されます。'},
  ring: {label:'年輪',help:'新しい語りの基本の共有先です。語りごとに選んだ共有範囲も適用されます。'},
  bookshelf: {label:'本棚',help:'本棚から作品を読む範囲です。作品ごとの共有範囲も適用されます。発行済みのリンク・QR・合言葉には影響しません。'},
};

export default function FamilyPersonAreaSharing({client,personId,onSaved,kind='timeline',heading}) {
  const {label:area,help}=areas[kind];
  const recommendGroup = kind === 'ring' || kind === 'bookshelf';
  const readRpc='family_person_'+kind+'_area';
  const saveRpc='set_family_person_'+kind+'_area';
  const [settings,setSettings]=useState(null);
  const [draft,setDraft]=useState(null);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    client.rpc(readRpc,{input_person:personId}).then(({data,error})=>{
      if(!active) return;
      if(error || !data) setError(area+'の基本共有範囲を読み込めませんでした。');
      else setSettings(data);
    });
    return ()=>{active=false;};
  },[client,personId,area,readRpc]);
  async function save() {
    const wider=draft.scope==='tree' && settings.scope!=='tree'
      || draft.scope==='group' && settings.scope!=='tree' && draft.groupIds.some(id=>!settings.group_ids.includes(id));
    if(wider && !window.confirm('登録者が許可した範囲内で、保存済みの内容も新しい共有先に表示されます。変更しますか？')) return;
    setSaving(true);setError('');
    try {
      const {error}=await client.rpc(saveRpc,{
        input_person:personId,input_scope:draft.scope,input_groups:draft.groupIds,
      });
      if(error) throw error;
      setSettings({...settings,scope:draft.scope,group_ids:draft.groupIds});
      setDraft(null);
      await onSaved();
    } catch {
      setError(area+'の基本共有範囲を更新できませんでした。');
    } finally {setSaving(false);}
  }
  const button = settings && <button type="button" className="frs-scope-button"
    aria-label={`${area}の基本共有範囲 · ${recordScopeLabels[settings.scope]}`}
    aria-expanded={Boolean(draft)}
    onClick={()=>setDraft(draft ? null : {scope:settings.scope,groupIds:settings.group_ids})}>
    <RecordScopeIcon scope={settings.scope}/>
  </button>;
  return <div className="frs">
    {heading ? <div className="frs-toolbar frs-toolbar-start"><h2>{heading}</h2>{button}</div> : button}
    {draft && <FamilyRecordSharing value={draft} groups={settings.groups} onChange={setDraft}
      canEdit={settings.can_edit} recommendGroup={recommendGroup} label={area+"の基本共有範囲"} saving={saving}
      help={kind === 'ring' && settings.book_stories_enabled ? '年輪の共有範囲です。BOOKから反映された語りにも適用されます。語りごとの鍵は優先されます。' : help}
      onSave={settings.can_edit ? save : null} onClose={()=>setDraft(null)}/>}
    {error && <p className="fp-error" role="alert">{error}</p>}
  </div>;
}
