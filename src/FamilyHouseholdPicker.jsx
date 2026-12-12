import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import './family-household-picker.css';

export default function FamilyHouseholdPicker({ households, onOpen, onToggle, onSwitchAccount, embedded = false }) {
  const [managing, setManaging] = useState(embedded);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const eligible = managing ? households : households.filter(household => !household.is_hidden);
  const baseName = household => household.self_name || '本人名未登録';
  const label = household => eligible.filter(item => baseName(item) === baseName(household)).length > 1
    || !household.self_name ? household.name : null;

  async function toggle(household) {
    setBusy(household.id);
    setError('');
    try { await onToggle(household.id, !household.is_hidden); }
    catch { setError('表示の設定を保存できませんでした。もう一度お試しください。'); }
    finally { setBusy(null); }
  }

  return <section className="fp-household-picker" aria-label={managing ? '表示する家系図' : '開く家系図を選ぶ'}>
    <div className="fp-household-heading">
      {embedded ? <h2>表示する家系図</h2> : <h1>{managing ? '表示する家系図' : '開く家系図を選ぶ'}</h1>}
      {!embedded && <button type="button" className="fp-household-link" onClick={() => {
        setError('');
        setManaging(value => !value);
      }}>{managing ? '戻る' : '設定'}</button>}
    </div>
    {eligible.length === 0 && <p className="fp-note">表示する家系図がありません。</p>}
    <ul>
      {eligible.map(household => {
        const name = baseName(household);
        const householdLabel = label(household);
        const description = <>
          <span className="fp-household-name"><strong>{name}</strong>{householdLabel && <small>{householdLabel}</small>}</span>
          {(household.registered_person_count != null || household.invited_participant_count != null) &&
            <span className="fp-household-count">
              {household.registered_person_count != null && <span>登録 {household.registered_person_count}人</span>}
              {household.invited_participant_count != null && <span>招待参加 {household.invited_participant_count}人</span>}
            </span>}
        </>;
        return <li key={household.id}>
          {managing ? <div className="fp-household-choice">
            {description}
            <button type="button" className="fp-household-link fp-household-action" disabled={Boolean(busy)}
              aria-label={name + 'を' + (household.is_hidden ? '表示する' : '非表示にする')}
              onClick={() => toggle(household)}>{household.is_hidden ? '表示する' : '非表示にする'}</button>
          </div> : <button type="button" className="fp-household-choice" onClick={() => onOpen(household.id)}>
            {description}
            <ChevronRight className="fp-household-action" size={16} aria-hidden="true"/>
          </button>}
        </li>;
      })}
    </ul>
    {!managing && <p className="fp-note">使用していない家系図は、設定から非表示にできます。</p>}
    {embedded && <button type="button" className="fp-household-link" onClick={() => onOpen()}>開く家系図を選ぶ</button>}
    {error && <p className="fp-error" role="alert">{error}</p>}
    {onSwitchAccount && <button type="button" className="fp-household-link" onClick={onSwitchAccount}>別のアカウントで開く</button>}
  </section>;
}
