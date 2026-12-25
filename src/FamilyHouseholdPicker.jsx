import React, { useCallback, useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import './family-household-picker.css';

const status = { pending:'承認待ち', approved:'削除済み', declined:'承認されませんでした' };
const protectedTree = {
  book:'BOOKが紐づいています。削除の前にサポートへご相談ください。',
  media:'記録や写真などがあります。削除の前にサポートへご相談ください。',
};

export default function FamilyHouseholdPicker({
  households, onOpen, onToggle, onSwitchAccount, embedded = false,
  client, activeId, onArchived, onCreate, accountEmail,
}) {
  const [managing, setManaging] = useState(embedded);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [management, setManagement] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const eligible = managing ? households : households.filter(household => !household.is_hidden);
  const baseName = household => household.self_name || '本人名未登録';
  const label = household => eligible.filter(item => baseName(item) === baseName(household)).length > 1
    || !household.self_name ? household.name : null;

  const loadManagement = useCallback(async () => {
    const { data, error } = await client.rpc('family_household_management');
    if (error || !data) throw error || new Error('家系図の設定を読み込めませんでした。');
    return data;
  }, [client]);

  useEffect(() => {
    if (!managing || !client) return;
    let active = true;
    loadManagement().then(data => {
      if (active) setManagement(data);
    }).catch(() => {
      if (active) setError('家系図の設定を読み込めませんでした。');
    });
    return () => { active = false; };
  }, [client, loadManagement, managing]);

  async function run(operation) {
    setBusy(true);
    setMessage('');
    setError('');
    try { await operation(); }
    catch (cause) { setError(cause.message || '変更できませんでした。もう一度お試しください。'); }
    finally { setBusy(false); }
  }

  function householdAction(familyId, action, requestId) {
    return run(async () => {
      const { error } = await client.rpc('manage_family_household', {
        input_family:familyId, input_action:action, input_request:requestId || null,
      });
      if (error) throw error;
      setConfirmation(null);
      if (action === 'delete' || action === 'approve') {
        onArchived();
        return;
      }
      if (action === 'restore') {
        onOpen(familyId);
        return;
      }
      setManagement(await loadManagement());
      setMessage(action === 'request' ? '作成者に削除リクエストを送りました。' : 'リクエストを承認しませんでした。');
    });
  }

  return <section className="fp-household-picker" aria-label={managing ? 'このアカウントの家系図' : '開く家系図を選ぶ'}>
    <div className="fp-household-heading">
      {embedded ? <h3>このアカウントの家系図</h3> : <h1>{managing ? 'アカウントと家系図' : '開く家系図を選ぶ'}</h1>}
      {!embedded && <button type="button" className="fp-household-link" onClick={() => {
        setError('');
        setConfirmation(null);
        setManaging(value => !value);
      }}>{managing ? '戻る' : '設定'}</button>}
    </div>
    {!embedded && accountEmail && <p className="fp-note">{accountEmail}</p>}
    {!embedded && onSwitchAccount && <button type="button" className="fp-household-link" onClick={onSwitchAccount}>アカウントを切り替える</button>}
    {eligible.length === 0 && <p className="fp-note">表示する家系図がありません。{!managing && '非表示にした家系図や削除済みの家系図は設定で確認できます。'}</p>}
    <ul>
      {eligible.map(household => {
        const name = baseName(household);
        const householdLabel = label(household);
        const permissions = management?.active.find(row => row.id === household.id);
        const requested = management?.requests.some(row => row.family_id === household.id && row.status === 'pending');
        const current = household.id === activeId;
        const description = <>
          <span className="fp-household-name"><strong>{name}</strong>{householdLabel && <small>{householdLabel}</small>}</span>
          <span className="fp-household-count">
            {current && <span>表示中</span>}
            {household.is_hidden && <span>非表示</span>}
            {household.registered_person_count != null && <span>登録 {household.registered_person_count}人</span>}
            {household.invited_participant_count != null && <span>参加 {household.invited_participant_count}人</span>}
          </span>
        </>;
        return <li key={household.id}>
          <button type="button" className="fp-household-choice" disabled={busy || current}
            onClick={() => onOpen(household.id)}>
            {description}
            {!current && <ChevronRight className="fp-household-action" size={16} aria-hidden="true"/>}
          </button>
          {managing && <details className="fp-household-options">
            <summary aria-label={name + 'の操作'}>…</summary>
            <div>
              <button type="button" className="fp-household-link" disabled={busy}
                onClick={() => run(() => onToggle(household.id, !household.is_hidden))}>
                {household.is_hidden ? '一覧に表示する' : '自分の一覧から非表示'}
              </button>
              {permissions && (household.can_manage
                ? permissions.block ? <p className="fp-note">{protectedTree[permissions.block]}</p>
                  : <button type="button" className="fp-household-link" disabled={busy}
                    onClick={() => setConfirmation({ id:household.id, action:'delete', name })}>家系図を削除</button>
                : requested ? <p className="fp-note">削除リクエストを送信済み</p>
                  : <button type="button" className="fp-household-link" disabled={busy}
                    onClick={() => setConfirmation({ id:household.id, action:'request', name })}>削除をリクエスト</button>)}
            </div>
          </details>}
        </li>;
      })}
    </ul>
    {managing && management?.requests.length > 0 && <section className="fp-household-review">
      <h3>家系図の削除リクエスト</h3>
      {management.requests.map(row => <div key={row.id} className="fp-household-review-row">
        <strong>{row.name}</strong> <span>{status[row.status]}</span>
        {row.can_decide && row.status === 'pending' && <>
          {row.block ? <p className="fp-note">{protectedTree[row.block]}</p>
            : <button type="button" className="fp-household-link" disabled={busy} onClick={() =>
              setConfirmation({ id:row.family_id, action:'approve', name:row.name, requestId:row.id })}>承認する</button>}
          <button type="button" className="fp-household-link" disabled={busy} onClick={() =>
            householdAction(row.family_id,'decline',row.id)}>承認しない</button>
        </>}
      </div>)}
    </section>}
    {managing && management?.archived.length > 0 && <section className="fp-household-review">
      <h3>削除した家系図</h3>
      {management.archived.map(row => <div className="fp-household-review-row" key={row.id}>
        <strong>{row.name}</strong>
        <span>復元期限 {new Date(row.restore_until).toLocaleDateString('ja-JP',{ timeZone:'Asia/Tokyo' })}</span>
        <button type="button" className="fp-household-link" disabled={busy} onClick={() => householdAction(row.id,'restore')}>復元する</button>
      </div>)}
    </section>}
    {confirmation && <section className="fp-household-review" role="region" aria-label="家系図の削除確認">
      <h3>「{confirmation.name}」{confirmation.action === 'request' ? 'の削除をリクエストしますか？' : 'を削除しますか？'}</h3>
      <p>{confirmation.action === 'request'
        ? '作成者が承認すると、参加者全員がこの家系図を開けなくなります。'
        : '参加者全員がこの家系図を開けなくなります。作成者は削除後30日間、設定から復元できます。'}</p>
      <button type="button" className="fp-outline" disabled={busy} onClick={() => setConfirmation(null)}>キャンセル</button>
      <button type="button" className="fp-outline" disabled={busy} onClick={() =>
        householdAction(confirmation.id,confirmation.action,confirmation.requestId)}>
        {confirmation.action === 'request' ? 'リクエストを送る' : '確認して削除する'}
      </button>
    </section>}
    {onCreate && <button type="button" className="fp-household-link" onClick={onCreate}>新しく家系図を作る</button>}
    {message && <p role="status">{message}</p>}
    {error && <p className="fp-error" role="alert">{error}</p>}
  </section>;
}
