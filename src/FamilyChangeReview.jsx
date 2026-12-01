import React,{useEffect,useState} from 'react';

const fields={family_name:'姓',given_name:'名',birth_year:'生年',death_year:'没年'};
const personActions={archive_person:'人物の削除',merge_person:'人物の統合'};
const statuses={pending:'承認待ち',applied:'反映済み',denied:'否認済み',stale:'変更前の情報が更新されています',cancelled:'取消済み'};
function reviewUrl(id) {
  const url=new URL(location.href);
  url.searchParams.set('app','family_place');
  url.searchParams.set('family_change',id);
  return url.href;
}
export function FamilyChangeInbox({client}) {
  const [rows,setRows]=useState(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    client.rpc('list_family_change_notifications').then(r=>{
      if(active){setRows(r.data || []);setError(Boolean(r.error));}
    });return ()=>{active=false;};
  },[client]);
  return <details className="fp-card"><summary>変更リクエスト</summary>
    {error?'通知を読み込めませんでした':!rows?'読み込み中…':!rows.length?'通知はありません':
      rows.map(r=><p key={r.request_id+r.event}><a href={reviewUrl(r.request_id)}>
        {r.event==='requested'?'変更内容を確認する':statuses[r.event]}</a></p>)}
  </details>;
}
export function FamilyChangeReview({client,id,userId}) {
  const [row,setRow]=useState(null),[message,setMessage]=useState('読み込み中…'),[busy,setBusy]=useState(false);
  const [version,setVersion]=useState(0);
  const [relationLabel,setRelationLabel]=useState('');
  useEffect(()=>{
    let active=true;
    client.rpc('family_profile_change',{input_request:id}).then(async r=>{
      if(active && r.data?.relation_id) {
        const people=await client.rpc('read_family_tree_people',{input_family:r.data.family_id});
        const names=new Map((people.data || []).map(p=>[p.id,p.display_name]));
        const relation=r.data.before_value;
        if(active) setRelationLabel([relation.person_a_id,relation.person_b_id].map(id=>names.get(id)||'対象人物').join('・'));
      }
      if(active){setRow(r.data);setMessage(r.error || !r.data?'このアカウントで確認できるリクエストはありません':'');}
    });return ()=>{active=false;};
  },[client,id,version]);
  async function decide(approve) {
    setBusy(true);
    try{
      const r=await client.rpc('decide_family_profile_change',{input_request:id,input_approve:approve});
      if(r.error) throw r.error;
      setVersion(v=>v+1);
    }catch(e){setMessage(e.message);}finally{setBusy(false);}
  }
  return <main className="fp-app fp-section fp-form"><a href="/?app=family_place">家族アプリへ</a>
    <h1>変更リクエスト</h1>{message && <p role="status">{message}</p>}
    {row && <><h2>{row.relation_id?'家族関係の解除':personActions[row.field_name] || fields[row.field_name]}</h2><p>{statuses[row.status]}</p>
      <dl><dt>変更前</dt><dd>{row.relation_id ? relationLabel+'（'+(row.before_value.relation_type==='spouse'?'配偶者':'親子')+'）' : row.before_value??'未登録'}</dd><dt>変更後</dt><dd>{row.relation_id ? '家系図から関係線を外す' : row.after_value??'未登録'}</dd>
        <dt>変更理由</dt><dd>{row.reason || '記載なし'}</dd></dl>
      {(row.relation_id || personActions[row.field_name]) && <p>承認済み {row.approvals} 人</p>}
      {row.status==='pending' && row.requested_by!==userId && <>
        <button disabled={busy} onClick={()=>decide(true)}>承認する</button>
        <button disabled={busy} onClick={()=>decide(false)}>承認しない</button></>}</>}
  </main>;
}
export function FamilyChangeForm({client,person}) {
  const [field,setField]=useState('family_name'),[value,setValue]=useState(''),[reason,setReason]=useState('');
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e) {
    e.preventDefault();
    const next=value.trim()?field.endsWith('_year')?Number(value):value.trim():null;
    if(next===(person[field]??null)){setMessage('変更後の値を入力してください');return;}
    setBusy(true);
    try {
      const empty=person[field]==null;
      const r=empty ? await client.rpc('fill_family_basic_field',{input_person:person.id,input_field:field,input_value:String(next)}) : await client.rpc('request_family_profile_change',{input_person:person.id,input_field:field,
        input_before:person[field]??null,input_after:next,input_reason:reason});
      if(r.error)throw r.error;
      setMessage(empty?'基本情報を登録しました':'変更を申請しました');setReason('');
    }catch(err){setMessage(err.message);}finally{setBusy(false);}
  }
  return <details className="fp-card"><summary>基本情報を補足・変更</summary>
    <form className="fp-form" onSubmit={submit}><label>変更項目<select value={field} onChange={e=>{setField(e.target.value);setValue('');}}>
      {Object.entries(fields).map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></label>
      <p>変更前　{person[field]??'未登録'}</p><label>変更後<input value={value} onChange={e=>setValue(e.target.value)} required/></label>
      <label>変更理由（任意）<textarea maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <button disabled={busy}>{person[field]==null?'空欄に登録する':'変更リクエストを送る'}</button>{message && <p role="status">{message}</p>}
    </form></details>;
}

export function FamilyPersonDisposition({client,person}) {
  const [people,setPeople]=useState([]),[target,setTarget]=useState('');
  const [action,setAction]=useState('archive'),[reason,setReason]=useState('');
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function load(event) {
    if (!event.currentTarget.open) return;
    const response=await client.rpc('read_family_tree_people',{input_family:person.family_id});
    if(response.error){setMessage('統合先を読み込めませんでした');return;}
    setPeople(response.data.filter(p=>p.id!==person.id));
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result=await client.rpc('request_family_person_disposition',{
        input_person:person.id,input_target:action==='merge'?target:null,input_reason:reason,
      });
      if(result.error)throw result.error;
      setMessage('変更を申請しました。管理者と関係者が承認すると家系図に反映されます。');
    } catch(error){setMessage(error.message);} finally{setBusy(false);}
  }
  return <details className="fp-card" onToggle={load}><summary>人物の削除・統合を申請</summary>
    <form className="fp-form" onSubmit={submit}><label>変更内容<select value={action} onChange={e=>setAction(e.target.value)}>
      <option value="archive">家系図から削除</option><option value="merge">重複した人物を統合</option></select></label>
      {action==='merge' && <label>統合後に残す人物<select required value={target} onChange={e=>setTarget(e.target.value)}>
        <option value="">人物を選んでください</option>{people.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}
      </select></label>}
      <label>変更理由（任意）<textarea maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <button disabled={busy}>変更リクエストを送る</button>{message && <p role="status">{message}</p>}
    </form></details>;
}

export function FamilyMemberRelative({client,person,onAdded}) {
  const [relation,setRelation]=useState('child'),[familyName,setFamilyName]=useState(''),[givenName,setGivenName]=useState('');
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function add(e) {
    e.preventDefault();setBusy(true);
    try {
      const r=await client.rpc('contribute_family_relative',{input_family:person.family_id,input_anchor:person.id,
        input_relation:relation,input_family_name:familyName,input_given_name:givenName});
      if(r.error)throw r.error;
      onAdded(r.data);
    }catch(err){setMessage(err.message);}finally{setBusy(false);}
  }
  return <details className="fp-card"><summary>家族を追加</summary>
    <form onSubmit={add} className="fp-form"><label>{person.display_name}さんとの関係<select value={relation} onChange={e=>setRelation(e.target.value)}>
      {Object.entries({child:'子',parent:'親',father:'父',mother:'母',spouse:'配偶者'}).map(([k,v])=><option value={k} key={k}>{v}</option>)}
    </select></label><label>姓（任意）<input value={familyName} maxLength={100} onChange={e=>setFamilyName(e.target.value)}/></label>
    <label>名（任意）<input value={givenName} maxLength={100} onChange={e=>setGivenName(e.target.value)}/></label><button disabled={busy}>家族を登録</button>
    {message && <p role="alert">{message}</p>}</form></details>;
}
