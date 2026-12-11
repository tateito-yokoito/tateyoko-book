import React,{useEffect,useState} from 'react';

export default function FamilyStoryAudience({client,story,familyId,canEdit,onLock}) {
  const [scope,setScope]=useState(null),[groups,setGroups]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    Promise.all([client.rpc('family_story_audience',{input_story:story.id}),client.rpc('list_family_sharing_groups',{input_family:familyId})])
      .then(([audience,choices])=>{
        if(!active)return;
        if(audience.error || choices.error || !audience.data) setError('公開範囲を確認できませんでした');
        else {setScope(audience.data);setGroups(choices.data);setError('');}
      });return ()=>{active=false;};
  },[client,story.id,story.visibility,familyId]);
  async function select(value) {
    if(value==='private' && onLock) { await onLock('private'); return; }
    const group=groups.find(g=>g.id===value);
    const label=group?'家族グループ「'+group.name+'」の参加者': 'この家系図の参加者全員';
    if(value!=='private' && !window.confirm(label+'がこの語りを閲覧できるようになります。共有先を変更しますか？'))return;
    setBusy(true);
    try {
      const next=group?'group':value;
      const {error}=await client.rpc('set_family_record_audience',{input_kind:'story',input_record:story.id,input_scope:next,input_group:group?.id || null});
      if(error)throw error;
      setScope({scope:next,groups:group?[group]:[],locked:scope.locked});setError('');
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const value=scope?.scope==='group'?scope.groups[0]?.id:scope?.scope;
  const label=scope?.scope==='group'?'家族グループ：'+scope.groups.map(g=>g.name).join('・'):scope?.scope==='tree'?'参加者全体':'自分だけ 🔒';
  return <div className="fp-visibility">{scope && (canEdit && !scope.locked
    ? <label>公開範囲<select value={value} disabled={busy} onChange={e=>select(e.target.value)}>
      <option value="private">自分だけ 🔒</option>{groups.map(g=><option key={g.id} value={g.id}>家族グループ：{g.name}</option>)}
      <option value="tree">参加者全体</option></select></label> : <span>{label}</span>)}
    {error && <p role="alert">{error}</p>}</div>;
}
