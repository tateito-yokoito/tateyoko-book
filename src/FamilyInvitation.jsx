import React, { useEffect, useState } from 'react';
import { linkLineToCurrentAccount } from './lib/lineAuth.js';

const roleLabels = { subject: '本人', co_manager: '共同管理者', supporter: 'サポーター' };
const styles = 'fp-section fp-form';
const lineEnabled = import.meta.env.VITE_LINE_AUTH_ENABLED === 'true';

async function inviteRpc(client, name, params) {
  const { data, error } = await client.rpc(name, params);
  if (error) throw error;
  return data;
}

export function familyInvitationEntry({ personId, projectId, kind } = {}) {
  const params = new URLSearchParams({ app: 'family_place', invite_setup: kind || 'family' });
  if (personId) params.set('invite_person', personId);
  if (projectId) params.set('invite_project', projectId);
  return '/?' + params;
}

export default function FamilyInvitation({ client, familyId, projectId, initialPersonId, kind, preview = false, groupOnly = false, branchInvites = false }) {
  const [options, setOptions] = useState(null);
  const [personId, setPersonId] = useState(initialPersonId || '');
  const [groups,setGroups]=useState([]);
  const [chosenGroups,setChosenGroups]=useState(null);
  const [groupMode,setGroupMode]=useState(null);
  const [branchName,setBranchName]=useState(null);
  const [branchPeople,setBranchPeople]=useState(null);
  const [family, setFamily] = useState(false);
  const [selected, setSelected] = useState({});
  const [showOther, setShowOther] = useState(kind === 'collaborator');
  const [email, setEmail] = useState('');
  const [sendWithLine, setSendWithLine] = useState(lineEnabled);
  const [link, setLink] = useState('');
  const [notices, setNotices] = useState([]);
  const [lineCode, setLineCode] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const request = branchInvites && !projectId
      ? Promise.all([
          inviteRpc(client,'family_branch_invitation_options',{input_family:familyId}),
          groupOnly ? null : inviteRpc(client,'family_invitation_options',{input_family:familyId,input_project:projectId}),
        ]).then(([branch,legacy])=>branch && ({ ...legacy, ...branch, books:legacy?.books || [] }))
      : groupOnly
        ? inviteRpc(client, 'family_group_invitation_options', { input_family: familyId })
        : inviteRpc(client, 'family_invitation_options', { input_family: familyId, input_project: projectId });
    request
      .then(result => {
        if (!active) return;
        if (!result) throw new Error('招待できる家族グループがありません。');
        setOptions(result);
        inviteRpc(client,'list_family_home_groups',{input_family:result.family_id})
          .then(rows=>{if(active) setGroups(rows.filter(g=>g.is_admin));})
          .catch(cause=>{if(active) setError(cause.message);});
        if (kind === 'self' && projectId) {
          const book = result.books.find(item => item.id === projectId);
          if (book) {
            setPersonId(book.subject_person_id);
            if (!book.subject_joined) setSelected({ [book.id]: 'subject' });
          }
        } else if (initialPersonId) {
          const person = result.people.find(item => item.id === initialPersonId);
          const book = result.books.find(item => item.subject_person_id === initialPersonId && !item.subject_joined);
          if (book) setSelected({ [book.id]: 'subject' });
          if (person && (result.family_manager || person.can_invite_tree) && !person.family_joined) setFamily(true);
        }
        return inviteRpc(client, 'list_issued_family_invitations', { input_family: result.family_id })
          .then(rows => { if (active) setNotices(rows); });
      }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [client, familyId, projectId, initialPersonId, kind, groupOnly, branchInvites]);

  const person = options?.people.find(item => item.id === personId);
  const ordinaryInvite = kind!=='self' && kind!=='collaborator';
  const matchingGroups = groups.filter(group => group.person_ids?.includes(personId));
  const branchPossible = branchInvites && ordinaryInvite && groupOnly && person?.branch_candidate && !person.branch_self;
  const suggestedGroupMode = branchPossible && !matchingGroups.length ? 'new' : groups.length ? 'existing' : 'tree';
  const mode = groupMode ?? suggestedGroupMode;
  const branchCandidates = options?.people.filter(item=>item.branch_candidate) || [];
  const selectedBranchPeople = branchPeople ?? branchCandidates.map(item=>item.id);
  const self = branchCandidates.find(item=>item.branch_self);
  const proposedGroupName = branchName ?? (self ? [...self.name.replace(/\s/g,'')].slice(0,77).join('')+'の家族' : '');
  const defaults = matchingGroups.length || !branchInvites ? matchingGroups
    : groups.filter(group=>group.is_initial).slice(0,1);
  const selectedGroups = branchInvites && mode!=='existing' ? []
    : chosenGroups ?? (ordinaryInvite ? defaults.map(group=>group.id) : []);
  const usesLineVerification = lineEnabled && sendWithLine && person && !person.linked;
  const own = options?.books.filter(book => book.subject_person_id === personId) || [];
  const others = options?.books.filter(book => book.subject_person_id !== personId) || [];
  const choosePerson = id => {
    const next = options.people.find(item => item.id === id);
    setPersonId(id);setChosenGroups(null);setGroupMode(null);setBranchName(null);setBranchPeople(null);
    setEmail('');
    setFamily(Boolean(next && (options.family_manager || next.can_invite_tree) && !next.family_joined && kind !== 'collaborator'));
    const ownBook = options.books.find(book => book.subject_person_id === id && !book.subject_joined);
    setSelected(ownBook ? { [ownBook.id]: 'subject' } :
      kind === 'collaborator' && projectId ? { [projectId]: 'supporter' } : {});
    setLink('');
    setError('');
  };
  const toggleBook = (id, role) => setSelected(previous => {
    const next = { ...previous };
    if (role) next[id] = role;
    else delete next[id];
    return next;
  });
  const issue = async event => {
    event.preventDefault();
    if (preview) {
      const names = groups.filter(group => selectedGroups.includes(group.id)).map(group => group.name);
      setMessage([family && '家系図への参加',...names.map(name => '家族グループへの参加：'+name)].filter(Boolean).join('、'));
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const input = {
        input_person: personId, input_include_family: family,
        input_books: Object.entries(selected).map(([project_id, role]) => ({ project_id, role })),
      };
      const issued = branchPossible && mode==='new'
        ? await inviteRpc(client,'issue_family_branch_invitation',{
            input_person:personId,input_name:proposedGroupName.trim(),input_people:selectedBranchPeople,
            input_include_family:family,input_email:person.linked ? null : email,input_line:Boolean(usesLineVerification),
          })
        : selectedGroups.length
        ? await inviteRpc(client,'issue_family_group_invitation',{...input,input_email:person.linked?null:email,
            input_line:Boolean(usesLineVerification),input_groups:selectedGroups})
        : usesLineVerification
        ? await inviteRpc(client, 'issue_line_family_invitation', input)
        : await inviteRpc(client, 'issue_family_invitation', { ...input, input_email: person.linked ? null : email });
      const url = new URL('/?app=family_place&family_invite=1', location.origin);
      if (usesLineVerification) url.searchParams.set('invite_method', 'line');
      if (branchInvites) url.searchParams.set('family_record_sharing', '1');
      url.hash = 'invite=' + issued.token;
      setLink(url.href);
      setLineCode(issued.line_code || '');
      setNotices(rows => [{ id: issued.id, person_name: person.name, expires_at: issued.expires_at }, ...rows]);
    } catch (cause) {
      setError(cause.message || '招待リンクを作れませんでした');
    } finally { setBusy(false); }
  };
  const cancel = async id => {
    try {
      if (!await inviteRpc(client, 'cancel_family_invitation', { input_invitation: id })) {
        setError('招待がすでに承諾または取り消されました');
        return;
      }
      setNotices(rows => rows.filter(row => row.id !== id));
      setLink('');
      setMessage('招待を取り消しました。');
    } catch (cause) { setError(cause.message); }
  };
  return <section className={styles}>
    <h1>家族の招待</h1>
    {error && <p role="alert" className="fp-error">{error}</p>}
    {!options && !error && <p>招待先を読み込んでいます…</p>}
    {options && !link && <form className="fp-form" onSubmit={issue}>
      <label>招待する人
        <select value={personId} required onChange={event => choosePerson(event.target.value)}>
          <option value="">家系図から選ぶ</option>
          {options.people.filter(item => !item.is_self).map(item =>
            <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      {person && <>
        {(options.family_manager || person.can_invite_tree || person.family_joined) && <label className="fp-invite-choice">
          <input type="checkbox" checked={family || person.family_joined} disabled={person.family_joined}
            onChange={event => {setFamily(event.target.checked);if(!event.target.checked){setChosenGroups([]);setGroupMode('tree');}else {setChosenGroups(null);setGroupMode(null);}}}/>
          家系図への参加{person.family_joined && '（参加済み）'}
        </label>}
        {(family || person.family_joined) && branchPossible && <fieldset className="fp-invite-book">
          <legend>共有する家族グループ</legend>
          <label className="fp-invite-choice"><input type="radio" name="branch-mode" checked={mode==='new'}
            onChange={()=>setGroupMode('new')}/>自分の家族グループを作って招待する</label>
          {groups.length>0 && <label className="fp-invite-choice"><input type="radio" name="branch-mode" checked={mode==='existing'}
            onChange={()=>setGroupMode('existing')}/>既存の家族グループに招待する</label>}
          <label className="fp-invite-choice"><input type="radio" name="branch-mode" checked={mode==='tree'}
            onChange={()=>setGroupMode('tree')}/>家系図のみに招待する</label>
          {mode==='new' && <>
            <label>グループ名<input maxLength={80} required value={proposedGroupName} onChange={event=>setBranchName(event.target.value)}/></label>
            <p className="fp-note">人物を選びます。閲覧権限は招待を承諾した方に付きます。</p>
            {branchCandidates.map(item=><label className="fp-invite-choice" key={item.id}>
              <input type="checkbox" checked={selectedBranchPeople.includes(item.id)}
                disabled={item.branch_self || item.id===personId}
                onChange={event=>setBranchPeople(event.target.checked ? [...selectedBranchPeople,item.id] : selectedBranchPeople.filter(id=>id!==item.id))}/>
              {item.name}{item.branch_self ? '（自分）' : item.id===personId ? '（招待する人）' : ''}
            </label>)}
          </>}
        </fieldset>}
        {(family || person.family_joined) && (!branchInvites || mode==='existing') && groups.map(group=><label className="fp-invite-choice" key={group.id}>
          <input type="checkbox" checked={selectedGroups.includes(group.id)} onChange={e=>setChosenGroups(
            e.target.checked?[...selectedGroups,group.id]:selectedGroups.filter(id=>id!==group.id))}/>
          <span>家族グループへの参加：{group.name}<small>このグループで既に共有している記録も閲覧できるようになります。</small></span>
        </label>)}
        {own.map(book => <label key={book.id} className="fp-invite-choice">
          <input type="checkbox" checked={Boolean(selected[book.id]) || book.subject_joined} disabled={book.subject_joined}
            onChange={event => toggleBook(book.id, event.target.checked ? 'subject' : '')}/>
          {book.title}（本人{book.subject_joined ? '・参加済み' : ''}）
        </label>)}
        {!showOther && others.length > 0 && <button type="button" className="fp-secondary" onClick={() => setShowOther(true)}>＋ 他のBOOKを選ぶ</button>}
        {showOther && others.map(book => {
          const currentRole = book.owner_person_id === personId ? '制作管理者' : book.roles[personId];
          return <fieldset key={book.id} className="fp-invite-book">
            <label className="fp-invite-choice">
              <input type="checkbox" checked={Boolean(selected[book.id]) || Boolean(currentRole)} disabled={Boolean(currentRole)}
                onChange={event => toggleBook(book.id, event.target.checked ? 'supporter' : '')}/>
              {book.title}{currentRole && '（参加済み・' + currentRole + '）'}
            </label>
            {!currentRole && selected[book.id] && <>
              <label className="fp-invite-choice"><input type="radio" name={book.id} checked={selected[book.id] === 'co_manager'}
                onChange={() => toggleBook(book.id, 'co_manager')}/>
                <span>共同管理者<small>このBOOKの非公開の語りも閲覧・編集できます。</small></span></label>
              <label className="fp-invite-choice"><input type="radio" name={book.id} checked={selected[book.id] === 'supporter'}
                onChange={() => toggleBook(book.id, 'supporter')}/>
                <span>サポーター<small>語りや写真の追加など、BOOK制作をお手伝いできます。</small></span></label>
            </>}
          </fieldset>;
        })}
        {!preview && !person.linked && lineEnabled && <fieldset className="fp-invite-book">
          <legend>招待を受け取る方法</legend>
          <label className="fp-invite-choice">
            <input type="radio" name="invite-method" checked={sendWithLine} onChange={() => setSendWithLine(true)}/>
            <span>LINEで本人確認<small>LINEでログインし、生年月日または招待コードで確認します。</small></span>
          </label>
          <label className="fp-invite-choice">
            <input type="radio" name="invite-method" checked={!sendWithLine} onChange={() => setSendWithLine(false)}/>
            メールアドレスで本人確認
          </label>
        </fieldset>}
        {!preview && !person.linked && !usesLineVerification && <label>招待する方のメールアドレス
          <input type="email" autoComplete="off" required value={email} onChange={event => setEmail(event.target.value)}/>
          <small>招待を受け取る方は、このアドレスでログインします。</small>
        </label>}
        <button className="fp-primary" disabled={busy || (!family && !selectedGroups.length && !Object.keys(selected).length && !(branchPossible && mode==='new' && person.family_joined))}>
          {busy ? '作成しています…' : preview ? '招待内容を確認する' : '招待リンクを作る'}</button>
      </>}
    </form>}
    {link && <>
      <p>招待リンクは発行後14日間使えます。</p>
      {usesLineVerification && <p>招待する本人とのLINEトークに送ってください。</p>}
      {lineCode && <>
        <p>生年月日がそろっていないため、「LINEで送る」には招待コードも含まれます。</p>
        <input className="fp-invite-code" aria-label="招待コード" readOnly value={lineCode}
          onFocus={event => event.target.select()}/>
        <button type="button" className="fp-secondary" onClick={async () => {
          try { await navigator.clipboard.writeText(lineCode); setMessage('招待コードをコピーしました。'); }
          catch { setMessage('招待コードを選んでコピーしてください。'); }
        }}>招待コードをコピー</button>
      </>}
      <a className="fp-primary" href={'https://line.me/R/share?text=' + encodeURIComponent(
        lineCode ? link + '\n招待コード ' + lineCode : link
      )} target="_blank" rel="noreferrer">LINEで送る</a>
      <button type="button" className="fp-secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(link); setMessage('リンクをコピーしました。'); }
        catch { setMessage('下のリンクを選んでコピーしてください。'); }
      }}>招待リンクをコピー</button>
      <input readOnly aria-label="招待リンク" value={link} onFocus={event => event.target.select()}/>
      <button type="button" className="fp-secondary" onClick={() => { setLink(''); setMessage(''); }}>別の招待を作る</button>
    </>}
    {message && <p role="status">{message}</p>}
    {notices.length > 0 && <section className="fp-form">
      <h2>承諾待ちの招待</h2>
      {notices.map(row => <div key={row.id}>
        <span>{row.person_name}さん</span>{' '}
        <button className="fp-secondary" type="button" onClick={() => cancel(row.id)}>取り消す</button>
      </div>)}
    </section>}
  </section>;
}

async function loadInvitation(client, token, lineVerification) {
  if (lineVerification) {
    const status = await inviteRpc(client, 'line_family_invitation_status', { input_token: token });
    if (status.state !== 'verified') return { status };
  }
  const invite = await inviteRpc(client, 'preview_family_group_invitation', { input_token: token });
  return { invite };
}

export function FamilyInvitationAcceptance({ client, token, lineVerification, onAccepted, onSwitchAccount }) {
  const [invite, setInvite] = useState(null);
  const [profileEdit,setProfileEdit] = useState(false);
  const [status, setStatus] = useState(null);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const update = ({ invite: details, status: nextStatus }) => {
    setInvite(details || null);
    setProfileEdit(Boolean(details?.profile_editor?.default_enabled));
    setStatus(nextStatus || null);
    if (!details && !nextStatus) setError(lineVerification
      ? 'この招待は確認できません。'
      : 'このアカウントで招待を確認できません。招待されたメールアドレスか、家系図に紐づくアカウントで開いてください。');
  };
  useEffect(() => {
    let active = true;
    loadInvitation(client, token, lineVerification).then(result => {
      if (active) update(result);
    }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [client, token, lineVerification]);
  const verify = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await inviteRpc(client, 'verify_line_family_invitation', {
        input_token: token, input_answer: answer,
      });
      if (result === 'verified') {
        setAnswer('');
        update(await loadInvitation(client, token, true));
      } else {
        const messages = {
          limited: '確認を繰り返したため、15分ほどおいてからお試しください。',
          mismatch: status?.state === 'birth_date' ? '生年月日が一致しません。' : '招待コードが一致しません。',
        };
        setError(messages[result] || 'この招待は確認できません。招待を送った方にご確認ください。');
      }
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const { error: connectError } = await linkLineToCurrentAccount(client, location.origin + location.pathname + location.search);
      if (connectError) throw connectError;
    } catch {
      setError('LINEを連携できませんでした。すでにLINEで登録している方は、そのアカウントで開き直してください。');
      setBusy(false);
    }
  };
  const accept = async () => {
    setError('');
    setBusy(true);
    try {
      const result = invite?.profile_editor
        ? await inviteRpc(client, 'accept_family_invitation_with_profile_edit', {
          input_token:token,input_profile_edit:profileEdit,
        })
        : await inviteRpc(client, 'accept_family_invitation', { input_token:token,input_consent:true });
      onAccepted(result);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  return <main className="fp-app"><section className={lineVerification ? styles + ' fp-invite-entry' : styles}>
    <h1>家族からの招待</h1>
    {error && <p className="fp-error" role="alert">{error}</p>}
    {!invite && !status && !error && <p>招待を確認しています…</p>}
    {status?.state === 'line_required' && <>
      <p>今使っているアカウントにLINEを連携して、この招待を受け取れます。</p>
      <button type="button" className="fp-primary" disabled={busy} onClick={connect}>LINEを連携する</button>
    </>}
    {status?.state === 'unavailable' && <p>この招待は確認できません。招待を送った方にご確認ください。</p>}
    {['birth_date', 'code'].includes(status?.state) && <form className="fp-form" onSubmit={verify}>
      <label>{status.state === 'birth_date' ? '生年月日（西暦8桁）' : '招待コード（8桁）'}
        <input className="fp-invite-code" type="text" inputMode="numeric" pattern="[0-9]{8}"
          maxLength={8} autoComplete="off" value={answer} required
          onChange={event => setAnswer(event.target.value.normalize('NFKC').replace(/[^0-9]/g, ''))}/>
      </label>
      <p className="fp-note">{status.state === 'birth_date'
        ? '例　1950年4月7日生まれなら 19500407'
        : '招待を送った方から届いた8桁のコードを入力してください。'}</p>
      <button type="submit" className="fp-primary" disabled={busy || answer.length !== 8}>
        {busy ? '確認しています…' : '招待内容を確認する'}
      </button>
    </form>}
    {invite && <>
      <p>{invite.person_name}さんとして、招待された内容を確認してください。</p>
      <ul>
        {invite.include_family && <li>家系図への参加</li>}
        {invite.groups?.map(group=><li key={group}>家族グループ：{group}（このグループで既に共有されている記録を閲覧できます）</li>)}
        {typeof invite.start_join === 'boolean' && <li>
          {invite.start_join
            ? 'ご家族にBOOK制作を依頼し、ご自身の端末からも同じBOOKを制作する'
            : 'ご家族の端末を中心に、録音を含むBOOK制作を進める'}
        </li>}
        {invite.books.map((book, index) => <li key={index}>{book.title}（{roleLabels[book.role]}）</li>)}
      </ul>
      {invite.profile_editor && <div className="fp-card fp-form">
        <p>{invite.profile_editor.registered
          ? `${invite.profile_editor.name}さんがあなたのプロフィールを登録してくれています。`
          : `${invite.profile_editor.name}さんから家系図に招待されています。`}
          これからは、ご自身でも編集できるようになります。</p>
        <label><input type="checkbox" checked={profileEdit} disabled={busy}
          onChange={event=>setProfileEdit(event.target.checked)}/>
          今後も{invite.profile_editor.name}さんにプロフィールや年表の編集を手伝ってもらう
        </label>
        <small>基本情報・プロフィール写真と年表を編集できます。設定は参加後に項目ごとに変更できます。</small>
      </div>}
      <button className="fp-primary" type="button" onClick={accept} disabled={busy}>
        {busy ? '確認しています…' : invite.accepted ? '参加先を開く'
          : typeof invite.start_join === 'boolean' ? 'BOOK制作に同意する' : '同意して招待を受ける'}
      </button>
    </>}
    <button type="button" className="fp-secondary" onClick={onSwitchAccount}>別のアカウントで開く</button>
  </section></main>;
}
