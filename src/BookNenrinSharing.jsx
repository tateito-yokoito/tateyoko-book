import { prepareStorySharing, soloGroupHint } from './lib/prepareStorySharing.js';
import React, { useEffect, useId, useState } from 'react';
import { ArrowRight, BookOpen, KeyRound, Smartphone, UserRound, Users, Network } from 'lucide-react';
import './book-nenrin-sharing.css';

export const bookNenrinSharingEnabled = import.meta.env.VITE_BOOK_NENRIN_SHARING_ENABLED === 'true';

const choices = [
  { scope: 'group', label: '家族グループだけ', detail: '選んだグループの参加者だけ', Icon: Users },
  { scope: 'tree', label: '家系図の参加者全員', detail: 'これから参加する人も', Icon: Network },
  { scope: 'private', label: 'まずは自分だけ', detail: '家族への共有をオフにする', Icon: UserRound },
];

export default function BookNenrinSharing({ client, personId, onSave, onUnavailable, compact = false }) {
  const fieldId = useId();
  const [settings, setSettings] = useState(null);
  const [scope, setScope] = useState('private');
  const [groupIds, setGroupIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setSettings(null);
    setFailed(false);
    setSaved(false);
    prepareStorySharing(client, personId).then(({ data, error }) => {
      if (!active) return;
      if (error) throw error;
      if (!data) {
        onUnavailable?.(personId);
        return;
      }
      setSettings(data);
      setScope(data.scope);
      setGroupIds(data.configured ? data.group_ids : data.group_ids.slice(0, 1));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [client, personId, attempt, onUnavailable]);

  async function submit(event) {
    event.preventDefault();
    if (!settings || busy || (scope === 'group' && !groupIds.length)) return;
    setBusy(true);
    setFailed(false);
    setSaved(false);
    try {
      const groups = scope === 'group' ? groupIds : [];
      await onSave(scope, groups);
      setSettings(current => ({ ...current, scope, group_ids: groups, configured: true }));
      setSaved(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const groupDetail = settings?.groups.length
    ? (scope === 'group' && soloGroupHint(settings.groups, groupIds))
    : '参加中のグループはありません。家系図アプリの設定から作成できます。';

  return <form className={`book-nenrin-sharing${compact ? ' book-nenrin-sharing--compact' : ''}`} onSubmit={submit}>
    {!compact && <>
      <header>
        <h1>語りを、誰と分かち合いますか？</h1>
        <p>BOOKに保存した語りは、家族アプリの年輪にも表示されます。</p>
      </header>
      <div className="book-nenrin-flow" aria-label="BOOKの語りを年輪に自動で反映">
        <div><strong><BookOpen aria-hidden="true"/>BOOK</strong><small>語りを保存</small><span>川沿いの通学路</span></div>
        <span><ArrowRight aria-hidden="true"/><small>自動で反映</small></span>
        <div><strong><Smartphone aria-hidden="true"/>家族アプリ</strong><small>個人ページの「年輪」</small><span>川沿いの通学路</span></div>
      </div>
    </>}
    {settings ? <fieldset disabled={busy}>
      <legend>ふだんの共有範囲 <small>あとで変えられます</small></legend>
      {settings.setupFailed && <div role="status">
        家族グループの準備を確認できませんでした。
        <button type="button" onClick={() => setAttempt(value => value + 1)}>再試行</button>
      </div>}
      {choices.map(({ scope: value, label, detail, Icon }) => <React.Fragment key={value}>
        <label className="book-nenrin-choice">
          <input type="radio" name={fieldId} value={value} checked={scope === value}
            disabled={value === 'group' && !settings.groups.length}
            onChange={() => { setScope(value); setSaved(false); if (value === 'group' && !groupIds.length) setGroupIds([settings.groups[0].id]); }}/>
          <Icon aria-hidden="true"/>
          <span><strong>{label}{value === 'group' && settings.groups.length > 0 && <small>おすすめ</small>}</strong>
            <span>{value === 'group' && groupDetail ? groupDetail : detail}</span></span>
        </label>
        {value === 'group' && scope === 'group' && <label className="book-nenrin-group">
          共有先
          <select value={groupIds.length > 1 ? 'existing' : (groupIds[0] || '')}
            onChange={event => { setGroupIds([event.target.value]); setSaved(false); }}>
            {groupIds.length > 1 && <option value="existing">{settings.groups.filter(group => groupIds.includes(group.id)).map(group => group.name).join('・')}</option>}
            {settings.groups.map(group => <option value={group.id} key={group.id}>{group.name}</option>)}
          </select>
        </label>}
      </React.Fragment>)}
    </fieldset> : !failed && <p role="status">共有範囲を読み込んでいます。</p>}
    <section className="book-nenrin-assurance">
      <h2>安心して語れる仕組み</h2>
      <p><KeyRound aria-hidden="true"/>語りごとに、鍵をかけられます</p>
      <p>自分と、このBOOKの制作管理者（いる場合）だけが見れます。</p>
    </section>
    {failed && <p role="alert">{settings ? '共有範囲を保存できませんでした。もう一度お試しください。' : '共有範囲を読み込めませんでした。'}</p>}
    {saved && <p role="status">共有範囲を保存しました。</p>}
    {settings && <button type="submit" disabled={busy}>{busy ? '保存中…' : compact ? '共有範囲を保存' : 'この範囲で進む'}</button>}
    {!settings && failed && <button type="button" onClick={() => setAttempt(value => value + 1)}>再読み込み</button>}
  </form>;
}
