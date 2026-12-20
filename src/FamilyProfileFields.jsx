import React, { useEffect, useState } from 'react';
import { LockKeyhole } from 'lucide-react';
import PersonNameFields from './PersonNameFields.jsx';
import PersonGenderField from './PersonGenderField.jsx';
import { LifeDateFields } from './PersonDateFields.jsx';

const fields = { medical: '医療', religion: '宗教', other: 'その他' };
const emptyDetails = { medical: '', religion: '', other: '' };

export function FamilyGroupProfileDetails({ client, familyId, personId, canEdit, ensurePerson, demo }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [groups, setGroups] = useState([]);
  const [group, setGroup] = useState('');
  const [saved, setSaved] = useState(null);
  const [values, setValues] = useState(emptyDetails);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open || demo) return;
    let active = true;
    setLoaded(false);
    setError('');
    Promise.all([
      client.rpc('list_family_sharing_groups', { input_family: familyId }),
      personId ? client.rpc('read_group_profile_details', { input_person: personId }) : { data: null },
    ]).then(([available, details]) => {
      if (!active) return;
      if (available.error || details.error) throw new Error('大切な情報を読み込めませんでした。');
      const memberships = available.data || [];
      setGroups(memberships);
      setSaved(details.data);
      setValues(current => details.data || (!saved ? current : emptyDetails));
      setGroup(current => details.data?.group_id || (memberships.some(item => item.id === current) ? current : memberships.length === 1 ? memberships[0].id : ''));
      setLoaded(true);
    }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [open, demo, client, familyId, personId]);

  const editable = loaded && !demo && canEdit && groups.length > 0;
  const canChooseGroup = editable && !saved;
  const groupName = groups.find(item => item.id === group)?.name;
  const changed = Object.keys(fields).some(key => values[key].trim() !== (saved?.[key] || ''));
  async function save() {
    if (!editable || !group || !changed || busy) return;
    setBusy(true);
    setError('');
    try {
      const target = personId || await ensurePerson?.();
      if (!target) throw new Error('家族を登録してから、もう一度お試しください。');
      const { data, error } = await client.rpc('save_group_profile_details', {
        input_person: target, input_group: group, input_revision: saved?.revision || null,
        input_medical: values.medical, input_religion: values.religion, input_other: values.other,
      });
      if (error) throw error;
      const next = Object.fromEntries(Object.keys(fields).map(key => [key, values[key].trim()]));
      setSaved(data ? { ...next, group_id: group, revision: data } : null);
      setValues(next);
      setMessage('大切な情報を保存しました。');
    } catch (cause) {
      setError(cause.message?.replaceAll('詳細情報','大切な情報') || '大切な情報を保存できませんでした。');
    } finally { setBusy(false); }
  }
  return <details className="fp-group-profile-details" onToggle={event => {
    setLoaded(false);
    setOpen(event.currentTarget.open);
  }}>
    <summary>大切な情報（任意）</summary>
    <div className="fp-form fp-group-profile-body">
      <div className="fp-group-profile-access">
        <p className="fp-group-profile-lock"><LockKeyhole aria-hidden="true" size={16}/>家族グループ限定</p>
        {canChooseGroup ? <label className="fp-group-profile-destination">
          <span>共有先：</span>
          <select aria-label="共有先" value={group} disabled={busy} onChange={event => setGroup(event.target.value)}>
            <option value="">選んでください</option>
            {groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label> : loaded && groupName && <p>共有先：{groupName}</p>}
      </div>
      {demo ? <p className="fp-note">体験デモでは大切な情報を保存できません。</p> :
        !loaded && !error && <p role="status">読み込み中…</p>}
      {loaded && !saved && !editable && <p className="fp-note">{canEdit ? '入力するには家族グループへの参加が必要です。' : '表示できる大切な情報はありません。'}</p>}
      {(demo || (loaded && (canEdit || saved))) && Object.entries(fields).map(([key, label]) =>
        <label key={key}>{label}<textarea rows={2} maxLength={2000} placeholder="自由記入欄" value={values[key]} readOnly={!editable}
          disabled={busy} onChange={event => {
            setMessage('');
            setValues(current => ({ ...current, [key]: event.target.value }));
          }}/></label>)}
      {editable && <button type="button" className="fp-outline" disabled={busy || !group || !changed}
        onClick={save}>大切な情報を保存する</button>}
      {error && <p className="fp-error" role="alert">{error}</p>}
      {message && <p className="fp-note" role="status">{message}</p>}
    </div>
  </details>;
}

export default function FamilyProfileFields({ value, onChange, people, details, children, canChangeDeathStatus }) {
  return <>
    <PersonNameFields value={value} onChange={onChange} people={people}/>
    <PersonGenderField value={value.gender} onChange={gender => onChange({ ...value, gender })}/>
    <LifeDateFields value={value} onChange={onChange} canChangeDeathStatus={canChangeDeathStatus}/>
    {children}
    <label>人物紹介（任意）<textarea value={value.notes || ''}
      onChange={event => onChange({ ...value, notes: event.target.value })}/></label>
    {details}
  </>;
}
