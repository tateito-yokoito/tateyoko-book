import FamilyGroupDisplayPeople from './FamilyGroupDisplayPeople.jsx';
import React, { useEffect, useState } from 'react';

export default function FamilySharingGroups({ client, familyId, userId, people = [] }) {
  const [groups,setGroups] = useState([]);
  const [displayGroups,setDisplayGroups] = useState([]);
  const [title,setTitle] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [revision,setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all([client.rpc('list_family_sharing_groups',{ input_family:familyId }),
      client.rpc('list_family_home_groups',{input_family:familyId})]).then(([result,display]) => {
      if (active) setDisplayGroups(display.data || []);
      if (!active) return;
      if (result.error) setError('グループを読み込めませんでした');
      else setGroups(result.data || []);
    });
    return () => { active = false; };
  },[client,familyId,revision]);
  async function run(rpc,args) {
    setBusy(true);
    setError('');
    try {
      const {error} = await client.rpc(rpc,args);
      if (error) throw error;
      setTitle('');
      setRevision(n => n+1);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  function manage(group,action,user=null,name=null) {
    return run('manage_family_sharing_group',{input_group:group.id,input_action:action,input_user:user,input_name:name});
  }
  return <section className="fp-card fp-form"><h2>家族グループ</h2>
    {groups.map(group => <details key={group.id}><summary>{group.name}</summary>
      {group.is_admin && displayGroups.some(item => item.id === group.id) && <FamilyGroupDisplayPeople
        people={people} personIds={displayGroups.find(item => item.id === group.id).person_ids}
        onChange={(personId,show) => run('set_family_home_group_person',{input_group:group.id,input_person:personId,input_show:show})} busy={busy}/>}
      <h3>認証済みの参加者</h3>
      {group.members.map(member => <p key={member.id}>{member.id===userId ? '自分' : member.name}{member.is_admin && '（管理者）'}
        {group.is_admin && member.id!==userId && <>
          <button disabled={busy} onClick={() => manage(group,member.is_admin?'demote':'promote',member.id)}>
            {member.is_admin?'管理者を解除':'管理者にする'}</button>
          <button disabled={busy} onClick={() => window.confirm('この参加者をグループから解除しますか？') && manage(group,'remove',member.id)}>参加を解除</button>
        </>}</p>)}
      {group.is_admin && <button disabled={busy} onClick={() => {
        const name=window.prompt('グループ名',group.name)?.trim();
        if (name && name!==group.name) manage(group,'rename',null,name);
      }}>グループ名を変更</button>}
      <button disabled={busy} onClick={() => window.confirm('グループから退出しますか？') && manage(group,'remove',userId)}>退出する</button>
    </details>)}
    <form onSubmit={e => { e.preventDefault(); run('create_family_sharing_group',{input_family:familyId,input_name:title.trim()}); }}>
      <label>新しいグループ名<input maxLength={80} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <button disabled={busy || !title.trim()}>グループを作成</button>
    </form>
    {error && <p role="alert">{error}</p>}
  </section>;
}
