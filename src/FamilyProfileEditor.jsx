import FamilyRecordPicker from './FamilyRecordPicker.jsx';
import { RecordScopeIcon, recordScopeLabels } from './FamilyRecordSharing.jsx';
import FamilyPortraitField from './FamilyPortraitField.jsx';
import FamilyProfileEditPermissions from './FamilyProfileEditPermissions.jsx';
import FamilyPortraitCollaboration from './FamilyPortraitCollaboration.jsx';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import PersonNameFields from './PersonNameFields.jsx';
import FamilyProfileFields, { FamilyGroupProfileDetails } from './FamilyProfileFields.jsx';
import {historicalDateLabel} from './lib/historicalDates.js';
import {PartialDateFields} from './PersonDateFields.jsx';
import PortraitCropEditor from './PortraitCropEditor.jsx';
import {portraitDraftBlob,preparePortraitSource} from './lib/portraitSource.js';
import {downloadFamilyPlacePortrait,uploadFamilyPlacePortrait} from './lib/familyPlaceData.js';

const labels={family_name:'姓',given_name:'名',birth_year:'生年',death_year:'没年',notes:'人物紹介',gender:'性別',
  is_deceased:'他界している',birth_month:'生月',birth_day:'誕生日',death_month:'没月',death_day:'没日',birth_time:'出生時刻',
  family_name_kana:'姓のふりがな',given_name_kana:'名のふりがな',maiden_name:'旧姓',maiden_name_kana:'旧姓のふりがな',
  birth_historical_date:'旧暦の生年月日',death_historical_date:'旧暦の没年月日',
  portrait_storage_path:'人物写真',portrait_source_storage_path:'人物写真の原本',audience:'公開範囲'};
function normalized(k,v){
  if (v==='' || v===undefined || v===null)return null;
  if(/_(year|month|day)$/.test(k))return Number(v);
  return typeof v==='string'?v.trim()||null:v;
}
function dataUrl(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob);});}

export default function FamilyProfileEditor({studio,client,person,userId,people,recordStore,initialSectionRef,onBack,onSaved,children}){
  const [state,setState]=useState(null),[patch,setPatch]=useState({}),[status,setStatus]=useState('');
  const [busy,setBusy]=useState(false),[groups,setGroups]=useState([]),[error,setError]=useState('');
  const [leaving,setLeaving]=useState(false),[candidate,setCandidate]=useState(null),[receipt,setReceipt]=useState('');
  const [recordPicker,setRecordPicker]=useState(false);
  const [sharingOpen,setSharingOpen]=useState(false);
  const latest=useRef({}), revision=useRef(null), base=useRef(null), queue=useRef(Promise.resolve());
  async function rpc(name,args){
    const r=await client.rpc(name,{input_person:person.id,...args});if(r.error)throw r.error;return r.data;
  }
  function install(s){
    revision.current=s.draft?.revision??null;base.current=s.draft?.base??s.base;
    latest.current=s.draft?.patch??{};setPatch(latest.current);setState(s);setStatus(s.draft?'下書き保存済み':'');
  }
  useEffect(()=>{
    let active=true;
    if(studio){
      install({person:studio.value,base:studio.revision,manage:false});
      return;
    }
    Promise.all([rpc('family_profile_editor',{}),client.rpc('list_family_sharing_groups',{input_family:person.family_id})])
      .then(([s,g])=>{if(active){install(s);setGroups(g.data||[]);}}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[client,person.id,person.family_id]);
  const ready = Boolean(state || error);
  useLayoutEffect(() => {
    // Mount the profile fields before scrolling to the relationship section.
    if (ready) initialSectionRef?.current?.scrollIntoView({ block:'start' });
  },[ready,initialSectionRef]);
  function write(value){
    const op=queue.current.catch(()=>{}).then(async()=>{
      if(value && value!==latest.current)return;
      revision.current=await rpc('write_family_profile_draft',{input_base:base.current,input_revision:revision.current,input_patch:value});
      if(latest.current===value)setStatus('下書き保存済み');
    });
    queue.current=op;
    op.catch(e=>{setStatus('下書き保存失敗');setError(e.message);});
    return op;
  }
  function change(next){
    latest.current=next;setPatch(next);setReceipt('');setStatus('下書き保存中…');setError('');
    if(studio)setStatus('未保存');
    else void write(next);
  }
  const fields={...state?.person,...patch};
  function edit(delta){
    const current={...state.person,...latest.current};
    const updated=typeof delta==='function'?delta(current):delta;
    const next={...latest.current};
    for(const k of Object.keys(labels)){
      if(!(k in updated)||updated[k]===current[k])continue;
      const v=normalized(k,updated[k]);
      if(v===normalized(k,state.person[k]))delete next[k];else next[k]=v;
    }
    change(next);
  }
  async function leave(keep){
    if(studio){onBack();return}
    setBusy(true);
    try{await queue.current.catch(()=>{});await write(keep?latest.current:null);onBack();}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function commit(back){
    if(studio){await studio.save(fields);return}
    const value=latest.current;
    if(base.current!==state.base){setError('元の情報が更新されています。下書きを破棄して最新の情報を確認してください。');return;}
    const sharing=value.audience??state.audience;
    const who=sharing?.scope==='tree'?'家系図の参加者全員':
      sharing?.scope==='group'?(groups.find(g=>g.id===sharing.group)?.name||'選んだ家族グループ')+'の参加者':'自分だけ';
    if(value.audience && value.audience.scope!=='private' &&
      !window.confirm('プロフィールの基本情報を'+who+'に共有しますか？'))return;
    if(value.portrait?.fromRecord && !window.confirm(!state.manage_audience ?
      '切り抜いた写真は現在のプロフィールの共有範囲で表示されます。この写真を設定しますか？' :
      sharing?.unified ? '切り抜いたプロフィール写真の共有範囲は「'+who+'」です。この写真を設定しますか？' :
        '切り抜いたプロフィール写真は、家系図の参加者全体に表示されます。この写真を設定しますか？'))return;
    setBusy(true);setError('');
    try{
      await write(value);
      let portrait=null;
      const copyId = recordStore && value.portrait?.copyId;
      if(value.portrait){
        const source=portraitDraftBlob(value.portrait.source);
        const crop=portraitDraftBlob(value.portrait.crop);
        const upload=file=>uploadFamilyPlacePortrait(client,userId,person.id,file);
        portrait={portrait_source_storage_path:await upload(source),portrait_storage_path:await upload(crop)};
        if(copyId)await recordStore.prepareOriginal({id:copyId,kind:'photo',file:source});
      }
      const r=await rpc(copyId?'commit_family_profile_with_photo_record':'commit_family_profile_draft',{
        input_revision:revision.current,input_portrait:portrait,...(copyId && {input_record:copyId}),
      });
      const notice=[r.applied.length?'保存済み：'+r.applied.map(k=>labels[k]).join('、'):'',
        r.pending.length?'承認待ち：'+r.pending.map(k=>
          k==='family_name'||k==='given_name' ? labels[k]+'「'+(value[k]||'削除')+'」' : labels[k]
        ).join('、')+'。承認されるまでは変更前の情報が表示されます。':''].filter(Boolean).join('　');
      setReceipt(notice);setLeaving(false);install(await rpc('family_profile_editor',{}));await onSaved();
      if(back){if(r.pending.length)window.alert(notice);onBack();}
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const audience=patch.audience??state?.audience;
  function changeAudience(scope,group=null){
    const next={...latest.current,audience:{scope,group,unified:true}};
    if(state.audience.unified && scope===state.audience.scope && group===state.audience.group)delete next.audience;
    change(next);
    setSharingOpen(false);
  }
  return <main className="fp-form">
    <header className="fp-editor-bar"><button type="button" disabled={busy} onClick={()=>Object.keys(patch).length?setLeaving(true):onBack()}>‹ 戻る</button>
      <div className="fp-profile-heading"><strong>基本情報</strong>
        {state?.manage_audience && audience && <button type="button" className="frs-scope-button"
          aria-label={'基本情報の共有範囲 · '+(audience.unified ? recordScopeLabels[audience.scope] : '従来の共有設定')}
          aria-expanded={sharingOpen} aria-controls={sharingOpen?'fp-basic-sharing':undefined}
          disabled={busy||leaving} onClick={()=>setSharingOpen(open=>!open)}>
          <RecordScopeIcon scope={audience.scope}/>
        </button>}
      </div>
      <button className="fp-primary" disabled={studio?.disabled||busy||!state||!Object.keys(patch).length||state.person.profile_hidden} onClick={()=>commit(false)}>保存する</button>
    {sharingOpen && state?.manage_audience && audience && <section id="fp-basic-sharing" className="fp-card fp-form fp-profile-sharing-panel" aria-label="基本情報の共有範囲">
      <strong>基本情報の共有範囲</strong>
      {!audience.unified && <small>現在は従来の共有設定です。共有先を選ぶと、写真を含む基本情報全体に適用されます。</small>}
      <label>共有する相手
        <select aria-label="共有する相手" value={audience.unified ? (audience.scope==='group'?audience.group:audience.scope) : ''}
          onChange={e=>['tree','private'].includes(e.target.value)?changeAudience(e.target.value):changeAudience('group',e.target.value)}>
          {!audience.unified && <option value="" disabled>共有先を選ぶ</option>}
          <option value="tree">家系図の参加者全員</option>
          {audience.scope==='group' && audience.group && !groups.some(g=>g.id===audience.group) &&
            <option value={audience.group} disabled>設定済みの家族グループ</option>}
          {groups.map(g=><option value={g.id} key={g.id}>家族グループ：{g.name}</option>)}
          <option value="private">自分だけ</option>
        </select>
      </label>
    </section>}
    </header>
    <div className="fp-section fp-form"><p role="status">{receipt||status}</p>{error&&<p role="alert">{error}</p>}
    {leaving&&<div role="dialog" aria-label="入力内容をどうしますか" className="fp-card fp-form">
      <strong>入力内容をどうしますか？</strong><button disabled={busy||studio?.disabled} onClick={()=>commit(true)}>保存して戻る</button>
      {!studio&&<button disabled={busy} onClick={()=>leave(true)}>下書きのまま戻る</button>}<button disabled={busy} onClick={()=>leave(false)}>下書きを破棄して戻る</button>
      <button disabled={busy} onClick={()=>setLeaving(false)}>編集を続ける</button></div>}
    {state && !studio && <FamilyPortraitCollaboration client={client} person={person} userId={userId}
      disabled={busy || leaving || Boolean(Object.keys(patch).length)}
      renderEditor={state.manage && !state.person.profile_hidden ? ({removal,busy:portraitBusy}) => (<><FamilyPortraitField url={patch.portrait?.crop || person.portrait_url} busy={portraitBusy || busy || leaving} person={person} removal={Object.keys(patch).length || candidate || recordPicker ? null : removal}
        canAdjust={Boolean(patch.portrait || person.portrait_storage_path)} chooseLabel={patch.portrait || person.portrait_storage_path ? '写真を変更' : '写真を選ぶ'}
        onChoose={file=>setCandidate({file,copyId:recordStore ? crypto.randomUUID() : null})}
        onChooseRecord={recordStore ? ()=>setRecordPicker(true) : null} onError={setError}
        onAdjust={async()=>{try{
          const file=patch.portrait ? portraitDraftBlob(patch.portrait.source)
            : await downloadFamilyPlacePortrait(client,person.portrait_source_storage_path||person.portrait_storage_path);
          setCandidate({file,copyId:patch.portrait?.copyId,fromRecord:patch.portrait?.fromRecord});
        }catch(e){setError(e.message);}}}/>
        {recordStore && <small>新しく選んだ写真は記録にも追加され、最初は自分だけに表示されます。</small>}
        {recordPicker && <FamilyRecordPicker store={recordStore} personId={person.id} max={1} kind="photo" onlyRelated allowReadOnlyRecords
          excludedIds={new Set()} onClose={()=>setRecordPicker(false)} onAdd={async ([record])=>{
            const file=await recordStore.loadMedia(record);
            setCandidate({file,fromRecord:true});
            setRecordPicker(false);
          }}/>}
        {candidate&&<PortraitCropEditor file={candidate.file} onCancel={()=>setCandidate(null)} onConfirm={async crop=>{
          const source=await preparePortraitSource(candidate.file);
          change({...latest.current,portrait:{crop:await dataUrl(crop),source:await dataUrl(source),
            copyId:candidate.copyId,fromRecord:candidate.fromRecord}});
          setCandidate(null);
        }}/>}</>) : null}
      onSaved={async () => { install(await rpc('family_profile_editor',{})); await onSaved(); }}/>}
    {state?.person.profile_hidden && <>
      <p>このプロフィールの基本情報は非公開です。</p>
      <FamilyGroupProfileDetails client={client} familyId={person.family_id} personId={person.id}/>
    </>}
    {state&&!state.person.profile_hidden&&<fieldset disabled={busy||leaving} className="fp-form fp-editor-fields">
        {state.manage ? <FamilyProfileFields value={fields} onChange={edit} people={people}
        canChangeDeathStatus={state.manage_details}
        details={<FamilyGroupProfileDetails client={client} familyId={person.family_id} personId={person.id} canEdit={state.manage_details}/>}/> : <>
        <PersonNameFields parts="basic" value={fields} onChange={edit} people={people}/>
        {fields.birth_historical_date ? <p>生年月日 {historicalDateLabel(fields.birth_historical_date)}</p>
          : <PartialDateFields parts="year" prefix="birth" label="生年" value={fields} onChange={edit}/>}
        {!studio && (fields.death_historical_date ? <p>没年月日 {historicalDateLabel(fields.death_historical_date)}</p>
          : <PartialDateFields parts="year" prefix="death" label="没年" value={fields} onChange={edit}/>)}
        {!studio && <FamilyGroupProfileDetails client={client} familyId={person.family_id} personId={person.id}/>}
      </>}
    </fieldset>}
    {state?.can_share_editing && !state.person.profile_hidden &&
      <FamilyProfileEditPermissions client={client} personId={person.id}/>}
    {children}</div></main>;
}
