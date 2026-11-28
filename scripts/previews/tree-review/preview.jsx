import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import FamilyTree from '../../../src/FamilyTree.jsx';
import {FamilyAvatarProvider} from '../../../src/FamilyAvatar.jsx';
import {FamilyRelationQuestion} from '../../../src/FamilyRelationshipEditor.jsx';
import {familyRelationSuggestions,relationCandidates} from '../../../src/lib/familyTreeModel.js';
import PersonGenderField from '../../../src/PersonGenderField.jsx';
import PersonNameFields from '../../../src/PersonNameFields.jsx';
import FamilyPersonPage from '../../../src/FamilyPersonPage.jsx';
import {LifeDateFields} from '../../../src/PersonDateFields.jsx';
import './preview.css';

const parentKinds=['親','実親','養親','継親','里親'];
const partnerKinds=['配偶者','元配偶者','パートナー','元パートナー'];
const person=(id,display_name,birth_year,gender)=>({id,display_name,birth_year,gender});
const self=person('self','紡木 誠',1981,'male');
const mother=person('mother','紡木 文子',1956,'female');
const grandmother=person('grandmother','小川 春',1932,'female');
const father=person('father','紡木 修',1954,'male');
const step=person('step','小川 和夫',1959,'male');
const sister=person('sister','紡木 彩',1985,'female');
function edge(a,b,kind){
  return {id:[a,b,kind].join('-'),person_a_id:a,person_b_id:b,relation_type:partnerKinds.includes(kind)?'spouse':'parent_child',kind};
}
const scenarios={
  start:{title:'本人だけ',people:[self],relations:[]},
  join:{title:'登録済みの母をつなぐ',people:[self,mother,grandmother],relations:[edge('grandmother','mother','親')]},
  blended:{title:'再婚した家族',people:[self,father,mother,step,sister],relations:[
    edge('mother','self','実親'),edge('father','self','実親'),edge('mother','sister','実親'),
    edge('father','mother','元配偶者'),edge('mother','step','配偶者')]}
};
const parentsAndChildren=[edge('father','self','実親'),edge('mother','self','実親'),
  edge('father','sister','実親'),edge('mother','sister','実親')];
Object.assign(scenarios,{
  siblings:{title:'夫婦ときょうだい',people:[father,mother,self,sister],relations:[edge('father','mother','配偶者'),...parentsAndChildren]},
  single:{title:'片親と子ども',people:[mother,self,sister],relations:[edge('mother','self','親'),edge('mother','sister','親')]},
  separate:{title:'婚姻未登録の両親',people:[father,mother,self],relations:parentsAndChildren.slice(0,2)},
  divorced:{title:'元夫婦と子ども',people:[father,mother,self],relations:[edge('father','mother','元配偶者'),...parentsAndChildren.slice(0,2)]},
  half:{title:'片方の親を共有するきょうだい',people:scenarios.blended.people,relations:[...scenarios.blended.relations,edge('step','sister','実親')]},
  multiple:{title:'三つの婚姻関係',people:[...scenarios.blended.people,person('other','森 健',1957,'male')],relations:[...scenarios.blended.relations,edge('other','mother','元配偶者')]},
  generations:{title:'祖父母を含む三世代',people:[grandmother,father,mother,self,sister],relations:[edge('grandmother','mother','親'),edge('father','mother','配偶者'),...parentsAndChildren]},
});
function Preview({scenario,onScenario}){
  const initial=scenarios[scenario];
  const [people,setPeople]=useState(initial.people),[relations,setRelations]=useState(initial.relations);
  const [center,setCenter]=useState('self'),[panel,setPanel]=useState(''),[role,setRole]=useState('parent');
  const [kind,setKind]=useState('親'),[mode,setMode]=useState('new'),[name,setName]=useState({}),[chosen,setChosen]=useState('');
  const [editing,setEditing]=useState(null),[parent,setParent]=useState(''),[query,setQuery]=useState('');
  const [tab,setTab]=useState('ring');
  const [parentQueue,setParentQueue]=useState([]);
  const [facts,setFacts]=useState({});
  const [factLabel,setFactLabel]=useState('');
  const [profileOrigin,setProfileOrigin]=useState('tree');
  const [decisions,setDecisions]=useState([]);
  const [reviewKey,setReviewKey]=useState('');
  const slot=parentQueue[0];
  const gender=slot?.gender || name.gender;
  const displayName=[name.family_name,name.given_name].map(part=>part?.trim()).filter(Boolean).join(' ');
  const find=id=>people.find(p=>p.id===id);
  const parents=relations.filter(r=>r.relation_type==='parent_child'&&r.person_b_id===center);
  const anchor=role==='sibling'?parent:center;
  const candidateRole=role==='parent' && slot ? (slot.gender==='male'?'father':'mother') : role==='sibling'?'child':role;
  const candidates=relationCandidates(find(anchor),people.filter(p=>!p.pending),relations,candidateRole);
  const reviews=familyRelationSuggestions(people,relations,decisions).filter(item=>
    item.kind==='shared_child_spouse' && !item.personA.pending && !item.personB.pending &&
    people.some(child=>{
      const rows=relations.filter(r=>r.relation_type==='parent_child' && r.person_b_id===child.id);
      return rows.length===2 && [item.person_a_id,item.person_b_id].every(id=>rows.some(r=>r.person_a_id===id));
    }));
  const afterPair=parents.length===2 && reviews.find(item=>!item.status &&
    [item.person_a_id,item.person_b_id].every(id=>parents.some(r=>r.person_a_id===id)));
  const review=panel==='after-parents'?afterPair:reviews.find(item=>item.key===reviewKey);
  React.useEffect(()=>{
    if(panel==='after-parents' && !afterPair)setPanel('');
  },[panel,afterPair]);
  function answerReview(item,answer){
    if(partnerKinds.includes(answer))setRelations([...relations,edge(item.person_a_id,item.person_b_id,answer)]);
    setDecisions([...decisions.filter(d=>d.key!==item.key),{...item,status:answer==='later'?'later':answer==='none'?'declined':'accepted'}]);
    setPanel(panel==='after-parents'?'':'relations');
  }
  function label(r,id){
    if(r.relation_type==='spouse')return r.kind;
    if(r.person_b_id!==id)return '子ども';
    if(r.kind!=='親')return r.kind;
    const gender=find(r.person_a_id)?.gender;
    return gender==='male'?'父':gender==='female'?'母':'親';
  }
  function chooseRole(next){
    setRole(next);setKind(next==='spouse'?'配偶者':'親');setChosen('');setName({});
    setParentQueue([]);
    if(next==='parent'){
      const connected=parents.map(r=>find(r.person_a_id));
      const additions=[];
      const queue=[];
      for(const gender of ['male','female']){
        const pending=connected.find(p=>p.gender===gender && p.pending);
        if(pending){queue.push(pending);continue;}
        if(connected.some(p=>p.gender===gender) || connected.length+additions.length>=2)continue;
        const draft={...person(crypto.randomUUID(),gender==='male'?'父（氏名未入力）':'母（氏名未入力）',null,gender),pending:true};
        additions.push(draft);queue.push(draft);
      }
      if(queue.length){
        setPeople([...people,...additions]);
        setRelations([...relations,...additions.map(p=>edge(p.id,center,'親'))]);
        setParentQueue(queue);setMode('new');setPanel('add');return;
      }
    }
    const shared=parents[0]?.person_a_id||'';
    setParent(shared);
    const available=relationCandidates(find(next==='sibling'?shared:center),people,relations,next==='sibling'?'child':next);
    setMode(available.length?'existing':'new');setPanel('add');
  }
  function advanceParent(){
    setParentQueue(parentQueue.slice(1));
    setName({});
    setChosen('');
    setMode('new');
    setKind('親');
    if(parentQueue.length===1)setPanel('after-parents');
  }
  function save(e){
    e.preventDefault();
    const other=mode==='new'?crypto.randomUUID():chosen;
    if(!anchor||!other||(mode==='new'?!displayName:!candidates.some(p=>p.id===other)))return;
    if(slot){
      if(mode==='existing'){
        setPeople(people.filter(p=>p.id!==slot.id).map(p=>p.id===chosen && !p.gender ? {...p,gender:slot.gender} : p));
        setRelations(relations.map(r=>r.person_a_id===slot.id && r.person_b_id===center ? edge(chosen,center,kind):r));
      }else{
        setPeople(people.map(p=>p.id===slot.id?{...p,...name,display_name:displayName,pending:false}:p));
        setRelations(relations.map(r=>r.person_a_id===slot.id && r.person_b_id===center?{...r,kind}:r));
      }
      advanceParent();
      return;
    }
    if(mode==='new')setPeople([...people,{...person(other,displayName,null,null),...name}]);
    setRelations([...relations,role==='parent'?edge(other,center,kind):edge(anchor,other,kind)]);
    setPanel('');
  }
  function focusPerson(id){
    const target=find(id);
    if(!target?.pending){setCenter(id);return;}
    const relation=relations.find(r=>r.relation_type==='parent_child' && r.person_a_id===id);
    setCenter(relation.person_b_id);setRole('parent');setParentQueue([target]);setName({});
    setChosen('');setKind(relation.kind);setMode('new');setPanel('add');
  }
  function openProfile(origin){
    const parts=current.display_name.split(' ');
    setName({...current,family_name:current.family_name??parts[0],given_name:current.given_name??parts.slice(1).join(' ')});
    setProfileOrigin(origin);setPanel('profile');
  }
  const details=relations.map(r=>find(r.person_a_id).display_name+'：'+find(r.person_b_id).display_name+'の'+r.kind);
  const current=find(center);
  const defaultParent=role==='parent'||role==='child'||role==='sibling';
  return <FamilyAvatarProvider people={people} relations={relations}>
  <div className="review-bar"><label>プレビュー <select value={scenario} onChange={e=>onScenario(e.target.value)}>{Object.entries(scenarios).map(([k,v])=><option key={k} value={k}>{v.title}</option>)}</select></label><button onClick={()=>onScenario(scenario)}>最初から</button></div>
  <div hidden={panel==='records'||panel==='fact'||(panel==='profile'&&profileOrigin==='records')}>
  <FamilyTree people={people} relations={relations} centerId={center} selfId="self" onCenter={focusPerson}
    onHome={()=>setPanel('home')} onAdd={(id,r)=>r?chooseRole(r):setPanel('roles')}
    onOpenPerson={()=>{setTab('ring');setPanel('records')}} onEditProfile={(id,section)=>section==='relations'?setPanel('relations'):openProfile('tree')}
    previewTools={{initialView:new URLSearchParams(location.search).get('view'),label,details,pastIds:new Set(relations.filter(r=>r.kind.startsWith('元')).map(r=>r.id)),search:()=>{setQuery('');setPanel('search')}}}/>
  </div>
  {panel==='records' && <FamilyPersonPage key={center} person={current} activeTab={tab} onTabChange={setTab}
    entryOrigin="tree" backLabel="家系図" onBack={()=>setPanel('')} onProfile={()=>openProfile('records')}
    facts={facts[center]||[]} onAddFact={()=>{setFactLabel('');setPanel('fact')}}
    ringStories={current.id==='mother'?[{id:'sample',source:'free',theme:'幼い頃',question:'子どもの頃の家',body:'縁側から庭の梅の木がよく見えました。',visibility:'family'}]:[]}/>}
  {panel && panel!=='records' && (panel!=='after-parents'||review) && <dialog open ref={el=>{if(el && !el.matches(':modal')){el.close();el.showModal();}}} onCancel={()=>setPanel(panel==='fact'||(panel==='profile'&&profileOrigin==='records')?'records':'')} className="review-dialog">
    <button className="back" onClick={()=>setPanel(panel==='fact'||(panel==='profile'&&profileOrigin==='records')?'records':'')}>← 戻る</button>
    {(panel==='after-parents'||panel==='review') && review && <><h2>お二人の関係を確認</h2><FamilyRelationQuestion key={review.key} item={review} partnerKinds={partnerKinds} onAnswer={answerReview}/></>}
    {panel==='home' && <><h2>家族の人物</h2>{people.map(p=><button key={p.id} onClick={()=>{setPanel('');focusPerson(p.id)}}>{p.display_name}</button>)}</>}
    {panel==='roles' && <><h2>{current.display_name}さんの家族を追加</h2>{Object.entries({parent:'親',child:'子ども',spouse:'配偶者・パートナー',sibling:'きょうだい'}).map(([r,t])=><button key={r} onClick={()=>chooseRole(r)}>{t}</button>)}</>}
    {panel==='add' && <form onSubmit={save} key={slot?.id||role}>{slot && <p>{slot.gender==='male'?'父':'母'}の氏名を入力</p>}<h2>{current.display_name}さんの{({parent:'親',child:'子ども',sibling:'きょうだい',spouse:'パートナー'})[role]}を追加</h2>
    {role==='sibling' && <label>共通の親<select value={parent} onChange={e=>{setParent(e.target.value);setChosen('')}}><option value="">選んでください</option>{parents.map(r=><option key={r.id} value={r.person_a_id}>{find(r.person_a_id).display_name}</option>)}</select>{!parents.length && <span>親を登録すると、共通の親を選べます。</span>}</label>}
    <label>人物<select value={mode} onChange={e=>setMode(e.target.value)}><option value="new">新しく登録</option><option value="existing">登録済みの人をつなぐ</option></select></label>
    {mode==='new'?<><PersonNameFields value={name} onChange={setName} people={people} showMaidenName={false}/><PersonGenderField value={gender} disabled={Boolean(slot)} onChange={gender=>setName({...name,gender})}/><LifeDateFields value={name} onChange={setName}/></>:<label>登録済みの人物<select required value={chosen} onChange={e=>setChosen(e.target.value)}><option value="">{candidates.length?'選んでください':'候補はいません'}</option>{candidates.map(p=><option key={p.id} value={p.id}>{p.display_name}{p.birth_year?'（'+p.birth_year+'年生まれ）':''}</option>)}</select></label>}
    <details><summary>関係を詳しく（任意）</summary><label>{defaultParent?'この子との親子関係':'二人の関係'}<select value={kind} onChange={e=>setKind(e.target.value)}>{(defaultParent?parentKinds:partnerKinds).map(k=><option key={k}>{k}</option>)}</select></label></details>
    <button className="primary" disabled={!anchor||(mode==='new'?!displayName:!chosen)}>{slot && parentQueue.length>1?'保存して母の入力へ':slot?'保存して家系図へ':'家系図に追加する'}</button>
    {slot && <button type="button" className="skip-parent" onClick={advanceParent}>詳細入力をスキップ</button>}</form>}
    {panel==='profile' && <form onSubmit={e=>{e.preventDefault();setPeople(people.map(p=>p.id===center?{...p,...name,display_name:displayName}:p));setPanel(profileOrigin==='records'?'records':'')}}><h2>プロフィール</h2><PersonNameFields value={name} onChange={setName} people={people}/><PersonGenderField value={name.gender} onChange={gender=>setName({...name,gender})}/><LifeDateFields value={name} onChange={setName}/><label>紹介（任意）<textarea value={name.notes||''} onChange={e=>setName({...name,notes:e.target.value})}/></label><button className="primary" disabled={!displayName}>保存する</button><button type="button" onClick={()=>setPanel('relations')}>家族関係を見る</button></form>}
    {panel==='fact' && <form onSubmit={e=>{e.preventDefault();setFacts({...facts,[center]:[...(facts[center]||[]),{id:crypto.randomUUID(),label:factLabel}]});setPanel('records')}}><h2>出来事を登録する</h2><label>出来事<input required value={factLabel} onChange={e=>setFactLabel(e.target.value)}/></label><button>保存する</button></form>}
    {panel==='relations' && <><h2>{current.display_name}さんの家族関係</h2>{reviews.filter(item=>[item.person_a_id,item.person_b_id].includes(center)).map(item=><button key={item.key} onClick={()=>{setReviewKey(item.key);setPanel('review')}}>確認中　{(item.person_a_id===center?item.personB:item.personA).display_name}さんとの関係 ›</button>)}{relations.filter(r=>[r.person_a_id,r.person_b_id].includes(center)).map(r=><button key={r.id} onClick={()=>{setEditing(r);setKind(r.kind);setPanel('edit')}}>{find(r.person_a_id===center?r.person_b_id:r.person_a_id).display_name}　{label(r,center)} ›</button>)}</>}
    {panel==='edit' && <><h2>関係を編集</h2><p>{find(editing.person_a_id).display_name}さんは、{find(editing.person_b_id).display_name}さんの</p><select aria-label="関係" value={kind} onChange={e=>setKind(e.target.value)}>{(editing.relation_type==='spouse'?partnerKinds:parentKinds).map(k=><option key={k}>{k}</option>)}</select><button className="primary" onClick={()=>{setRelations(relations.map(r=>r.id===editing.id?{...r,kind}:r));setPanel('relations')}}>変更を保存</button></>}
    {panel==='search' && <><h2>人物を探す</h2><input aria-label="名前で検索" placeholder="名前で検索" value={query} onChange={e=>setQuery(e.target.value)}/>{people.filter(p=>p.display_name.replaceAll(' ','').includes(query.trim().replaceAll(' ',''))).map(p=><button key={p.id} onClick={()=>{setPanel('');focusPerson(p.id);document.querySelector('.ft-view-controls button')?.click()}}>{p.display_name}　{p.birth_year||''}</button>)}</>}
  </dialog>}
  </FamilyAvatarProvider>
}
function App(){const initial=new URLSearchParams(location.search).get('case');const [scene,setScene]=useState(Object.hasOwn(scenarios,initial)?initial:'start'),[version,setVersion]=useState(0);return <Preview key={version} scenario={scene} onScenario={k=>{setScene(k);setVersion(v=>v+1)}}/>}
createRoot(document.getElementById('root')).render(<App/>);
