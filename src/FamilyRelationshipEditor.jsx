import {unionDraft} from './lib/treeUnion.js';
import React, { useState } from 'react';
import FamilyAvatar from './FamilyAvatar.jsx';
import { relationCandidates, parentageLabel, spouseEndReasonLabels } from './lib/familyTreeModel.js';
import './family-relationship-editor.css';

const relationRole = (relation,personId) => relation.relation_type === 'spouse' ? 'spouse'
  : relation.person_a_id === personId ? 'child' : 'parent';
const relationLabel = (role,other) => role === 'spouse' ? '配偶者' : role === 'child' ? '子ども'
  : other.gender === 'female' ? '母' : other.gender === 'male' ? '父' : '親';

export function SpouseRelationshipField({ personName, otherName, value, onChange, disabled, detailed=true }) {
  if (!detailed) return <label>{personName}さんとの関係性
    <select value={value||''} disabled={disabled} onChange={e=>onChange(e.target.value||null)}>
      <option value="">配偶者</option><option value="divorced">離婚</option><option value="widowed">死別</option>
    </select>
  </label>;
  const draft=value || {kind:'marriage',end:null,anchor:null,other:null};
  const partnership=draft.kind==='partnership';
  const order=(key,label)=><label>{label}の婚姻・パートナー順（任意）
    <input type="number" min="1" max="99" step="1" inputMode="numeric" placeholder="未指定"
      disabled={disabled} value={draft[key]??''} onChange={e=>onChange({...draft,[key]:e.target.value?Number(e.target.value):null})}/>
  </label>;
  return <>
    <label>婚姻形態<select value={draft.kind} disabled={disabled} onChange={e=>onChange({...draft,kind:e.target.value,
      end:draft.end==='widowed'?'widowed':null})}>
      <option value="marriage">婚姻</option><option value="partnership">内縁・事実婚</option>
    </select></label>
    <label>関係の状態<select value={draft.end||''} disabled={disabled} onChange={e=>onChange({...draft,end:e.target.value||null})}>
      <option value="">継続中</option>
      {partnership?<option value="separated">関係解消</option>:<option value="divorced">離婚</option>}
      <option value="widowed">死別</option>
    </select></label>
    {order('anchor',personName+'さん')}{order('other',otherName?otherName+'さん':'追加する方')}
  </>;
}

export function suggestionQuestion(item) {
  if (item.kind === 'parentage') return `${item.personA.display_name}さんと${item.personB.display_name}さんの親子関係を確認してください。`;
  if (item.kind === 'shared_child_spouse')
    return `${item.personA.display_name}さんと${item.personB.display_name}さんは、ご夫婦ですか？`;
  if (item.parentage_kind === 'adoptive')
    return `${item.personA.display_name}さんは、${item.personB.display_name}さんの養親でもありますか？`;
  const role = item.personA.gender === 'female' ? 'お母さん'
    : item.personA.gender === 'male' ? 'お父さん' : '親御さん';
  return `${item.personA.display_name}さんは、${item.personB.display_name}さんの${role}ですか？`;
}

export function FamilyRelationQuestion({ item, busy, onAnswer, partnerKinds }) {
  const [kind,setKind] = useState('');

  return <div className="fr-question" role="group" aria-label="家族関係の確認">
    <div className="fr-question-people">
      {[item.personA,item.personB].map(person => <div key={person.id}>
        <FamilyAvatar person={person}/><strong>{person.display_name}</strong></div>)}
    </div>
    {item.kind === 'parentage' ? <>
      <p>{suggestionQuestion(item)}</p>
      <div className="fr-answers">
        <button type="button" disabled={busy} onClick={()=>onAnswer(item,'biological')}>実親</button>
        <button type="button" disabled={busy} onClick={()=>onAnswer(item,'adoptive')}>養親</button>
        <button type="button" disabled={busy} onClick={()=>onAnswer(item,'later')}>あとで</button>
      </div>
    </> : partnerKinds ? <>
      <label>お二人の関係<select value={kind} onChange={e=>setKind(e.target.value)}>
        <option value="">選んでください</option>
        {partnerKinds.map(k=><option key={k}>{k}</option>)}
        <option value="none">親子関係のみ</option>
      </select></label>
      <button type="button" className="primary" disabled={!kind} onClick={()=>onAnswer(item,kind)}>関係を確定する</button>
      <button type="button" onClick={()=>onAnswer(item,'later')}>あとで確認する</button>
    </> : <><p>{suggestionQuestion(item)}</p>
    <div className="fr-answers">
      <button type="button" disabled={busy} onClick={() => onAnswer(item,'yes')}>はい</button>
      <button type="button" disabled={busy} onClick={() => onAnswer(item,'no')}>いいえ</button>
      <button type="button" disabled={busy} onClick={() => onAnswer(item,'later')}>あとで</button>
    </div></>}
  </div>;
}

export default function FamilyRelationshipEditor({ detailed=true, person, people, relations, suggestions,
  busy, onSave, onRemove, onAnswer, sectionRef, primaryHeading = false }) {
  const [editing, setEditing] = useState(null);
  const [openSuggestionKey, setOpenSuggestionKey] = useState(null);
  const [otherId, setOtherId] = useState('');
  const [role, setRole] = useState('');
  const [spouseEndReason, setSpouseEndReason] = useState(null);
  const [parentage, setParentage] = useState('biological');
  const byId = new Map(people.map(item => [item.id,item]));
  const current = relations.filter(row => row.person_a_id === person.id || row.person_b_id === person.id)
    .map(row => ({ relation:row, other:byId.get(row.person_a_id === person.id ? row.person_b_id : row.person_a_id),
      role:relationRole(row,person.id) })).filter(item => item.other);
  const available = relationCandidates(person,people,relations,role);
  const review = suggestions.filter(item => (item.status === null || item.status === 'later')
    && [item.person_a_id,item.person_b_id,item.child_id,item.anchor_parent_id].includes(person.id));
  const close = () => { setEditing(null); setOtherId(''); setRole(''); setSpouseEndReason(null); };
  const heading = `${person.display_name}さんの家族関係`;
  return <section ref={sectionRef} className="fr-section" data-section-entry={primaryHeading || undefined} aria-label={heading}>
    {primaryHeading ? <h1>{heading}</h1> : <h2>{heading}</h2>}
    {current.length ? <div className="fr-list">{current.map(item => <div className="fr-row" key={item.relation.id}>
      <FamilyAvatar person={item.other}/><span><small>{item.role==='spouse' ? [item.relation.union_kind==='partnership'?'内縁・事実婚':'配偶者',spouseEndReasonLabels[item.relation.spouse_end_reason]].filter(Boolean).join('・') : parentageLabel(item.relation,item.role,item.other) || relationLabel(item.role,item.other)}</small>
        <strong>{item.other.display_name}</strong></span>
      <button type="button" onClick={() => {
        setEditing(item.relation); setOtherId(item.other.id); setRole(item.role);
        setSpouseEndReason(detailed?unionDraft(item.relation,person.id):item.relation.spouse_end_reason||null);
        setParentage(item.relation.parentage_kind || 'biological');
      }}>
        関係を編集</button>
    </div>)}</div> : <p className="fr-empty">家族との関係は、まだ登録されていません。</p>}
    {!editing && <button type="button" className="fr-add" onClick={() => setEditing('new')}>
      ＋ 家族を追加</button>}
    {review.length > 0 && <div className="fr-review"><h3>確認したい家族関係</h3>
      {review.map(item => <div className="fr-review-row" key={item.key}>
        <p>{suggestionQuestion(item)}</p>
        <button type="button" aria-expanded={openSuggestionKey === item.key}
          onClick={() => setOpenSuggestionKey(openSuggestionKey === item.key ? null : item.key)}>
          {item.status === 'later' ? 'あとで確認' : '確認する'}</button>
        {openSuggestionKey === item.key && <FamilyRelationQuestion item={item} busy={busy}
          onAnswer={async (question,answer) => {
            if (await onAnswer(question,answer)) setOpenSuggestionKey(null);
          }}/>}</div>)}
    </div>}
    {editing && <form className="fr-form" onSubmit={async event => {
      event.preventDefault();
      const adding = editing === 'new';
      const saved = await onSave(otherId,role,adding ? null : editing.id,role === 'spouse' ? spouseEndReason : null,
        !adding && role !== 'spouse' ? parentage : null);
      if (saved) {
        close();
        if (adding) setOpenSuggestionKey(`parentage:${saved}`);
      }
    }}>
      <label>関係性<select required value={role} onChange={event => {
        setRole(event.target.value);
        if (editing === 'new') { setOtherId(''); setSpouseEndReason(null); }
      }}>
        <option value="">選んでください</option><option value="father">父</option>
        <option value="mother">母</option><option value="parent">親（父・母を指定しない）</option>
        <option value="spouse">{detailed?'配偶者・パートナー':'配偶者'}</option><option value="child">子ども</option></select></label>
      <label>登録済みの人物<select required value={otherId} disabled={editing !== 'new' || !role}
        onChange={event => { setOtherId(event.target.value); setSpouseEndReason(null); }}><option value="">選んでください</option>
        {(editing === 'new' ? available : [byId.get(otherId)]).filter(Boolean).map(item =>
          <option value={item.id} key={item.id}>{item.display_name}</option>)}</select></label>
      {role === 'spouse' && byId.has(otherId) && <SpouseRelationshipField
        detailed={detailed} personName={detailed?person.display_name:byId.get(otherId).display_name} otherName={byId.get(otherId).display_name} value={spouseEndReason} onChange={setSpouseEndReason} disabled={busy}/>}
      {editing !== 'new' && role && role !== 'spouse' && <label>親子関係
        <select value={parentage} onChange={event=>setParentage(event.target.value)}>
          <option value="biological">実親子</option>
          <option value="adoptive">養親子</option>
          <option value="unconfirmed">未確認</option>
        </select>
      </label>}
      {editing === 'new' && role && !available.length &&
        <p className="fr-empty">この関係で追加できる登録済みの人物はいません。</p>}
      <button className="fr-save" disabled={busy || !otherId}>家族情報を保存する</button>
      <p className="fr-empty">つながっている方に問いに答えてもらいたい場合は、その方との関係を入力してください。</p>
      {editing !== 'new' && <button type="button" className="fr-remove" disabled={busy}
        onClick={async () => {
          if (!window.confirm('この関係の解除を申請しますか？ 家系図管理者と関係者の二人が承認すると反映されます。')) return;
          if (await onRemove(editing.id)) close();
        }}>この関係の解除を申請する</button>}
      <button type="button" className="fr-cancel" onClick={close}>閉じる</button>
    </form>}
  </section>;
}
