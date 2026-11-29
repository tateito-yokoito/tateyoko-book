import React, { useEffect, useState } from 'react';

const roleLabels = { subject: '本人', co_manager: '共同管理者', supporter: 'サポーター' };
const styles = 'fp-section fp-form';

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

export default function FamilyInvitation({ client, familyId, projectId, initialPersonId, kind }) {
  const [options, setOptions] = useState(null);
  const [personId, setPersonId] = useState(initialPersonId || '');
  const [family, setFamily] = useState(false);
  const [selected, setSelected] = useState({});
  const [showOther, setShowOther] = useState(kind === 'collaborator');
  const [email, setEmail] = useState('');
  const [link, setLink] = useState('');
  const [notices, setNotices] = useState([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    inviteRpc(client, 'family_invitation_options', { input_family: familyId, input_project: projectId })
      .then(result => {
        if (!active) return;
        setOptions(result);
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
          if (person && result.family_manager && !person.family_joined) setFamily(true);
        }
        return inviteRpc(client, 'list_issued_family_invitations', { input_family: result.family_id })
          .then(rows => { if (active) setNotices(rows); });
      }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [client, familyId, projectId, initialPersonId, kind]);

  const person = options?.people.find(item => item.id === personId);
  const own = options?.books.filter(book => book.subject_person_id === personId) || [];
  const others = options?.books.filter(book => book.subject_person_id !== personId) || [];
  const choosePerson = id => {
    const next = options.people.find(item => item.id === id);
    setPersonId(id);
    setEmail('');
    setFamily(Boolean(next && options.family_manager && !next.family_joined && kind !== 'collaborator'));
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
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const issued = await inviteRpc(client, 'issue_family_invitation', {
        input_person: personId, input_include_family: family,
        input_books: Object.entries(selected).map(([project_id, role]) => ({ project_id, role })),
        input_email: person.linked ? null : email,
      });
      setLink(new URL('/?app=family_place&family_invite=1#invite=' + issued.token, location.origin).href);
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
        {(options.family_manager || person.family_joined) && <label className="fp-invite-choice">
          <input type="checkbox" checked={family || person.family_joined} disabled={person.family_joined}
            onChange={event => setFamily(event.target.checked)}/>
          家族アプリへの参加{person.family_joined && '（参加済み）'}
        </label>}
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
                <span>共同管理者<small>BOOKの制作・管理ができます。本人の同意に基づき、非公開の語りも扱えます。</small></span></label>
              <label className="fp-invite-choice"><input type="radio" name={book.id} checked={selected[book.id] === 'supporter'}
                onChange={() => toggleBook(book.id, 'supporter')}/>
                <span>サポーター<small>語りや写真の追加など、BOOK制作をお手伝いできます。</small></span></label>
            </>}
          </fieldset>;
        })}
        {!person.linked && <label>招待する方のメールアドレス
          <input type="email" autoComplete="off" required value={email} onChange={event => setEmail(event.target.value)}/>
          <small>招待を受け取る方は、このアドレスでログインします。</small>
        </label>}
        <button className="fp-primary" disabled={busy || (!family && !Object.keys(selected).length)}>
          {busy ? '作成しています…' : '招待リンクを作る'}</button>
      </>}
    </form>}
    {link && <>
      <p>招待リンクは発行後14日間使えます。</p>
      <a className="fp-primary" href={'https://line.me/R/msg/text/?' + encodeURIComponent(link)} target="_blank" rel="noreferrer">LINEで送る</a>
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

export function FamilyInvitationAcceptance({ client, token, onAccepted }) {
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    inviteRpc(client, 'preview_family_invitation', { input_token: token }).then(result => {
      if (!active) return;
      if (result) setInvite(result);
      else setError('このアカウントで招待を確認できません。招待されたメールアドレスか、家系図に紐づくアカウントで開いてください。');
    }).catch(cause => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, [client, token]);
  const accept = async () => {
    setError('');
    setBusy(true);
    try {
      const result = await inviteRpc(client, 'accept_family_invitation', { input_token: token, input_consent: true });
      onAccepted(result);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };
  return <main className="fp-app"><section className={styles}>
    <h1>家族からの招待</h1>
    {error && <p className="fp-error" role="alert">{error}</p>}
    {!invite && !error && <p>招待を確認しています…</p>}
    {invite && <>
      <p>{invite.person_name}さんとして、招待された内容を確認してください。</p>
      <ul>
        {invite.include_family && <li>家族アプリへの参加</li>}
        {typeof invite.start_join === 'boolean' && <li>
          {invite.start_join
            ? 'ご家族にBOOK制作を依頼し、ご自身の端末からも同じBOOKを制作する'
            : 'ご家族の端末を中心に、録音を含むBOOK制作を進める'}
        </li>}
        {invite.books.map((book, index) => <li key={index}>{book.title}（{roleLabels[book.role]}）</li>)}
      </ul>
      <button className="fp-primary" type="button" onClick={accept} disabled={busy}>
        {busy ? '確認しています…' : invite.accepted ? '参加先を開く'
          : typeof invite.start_join === 'boolean' ? 'BOOK制作に同意する' : '同意して招待を受ける'}
      </button>
    </>}
    <button type="button" className="fp-secondary" onClick={() => client.auth.signOut()}>別のアカウントで開く</button>
  </section></main>;
}
