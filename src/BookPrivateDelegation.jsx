import React, { useEffect, useState } from 'react';

export default function BookPrivateDelegation({ client, projectId }) {
  const [options, setOptions] = useState(null);
  const [answerId, setAnswerId] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    let active = true;
    client.rpc('book_private_review_options', { input_project: projectId }).then(({ data, error }) => {
      if (active && !error) setOptions(data);
    });
    return () => { active = false; };
  }, [client, projectId]);
  if (!options?.answers.length || !options.delegates.length) return null;

  const update = async (delegate, allow) => {
    if (allow && !window.confirm('この制作担当者に、選んだ語りと添付の閲覧・編集・ロック操作を許可しますか？')) return;
    setSaving(true);
    setNotice('');
    try {
      const { error } = await client.rpc('set_book_private_review', {
        input_project: projectId, input_answer: answerId, input_delegate: delegate.id, input_allow: allow,
      });
      if (error) throw error;
      setOptions(current => ({ ...current, delegates: current.delegates.map(item =>
        item.id === delegate.id
          ? { ...item, allowed: allow ? [...item.allowed, answerId] : item.allowed.filter(id => id !== answerId) }
          : item) }));
      setNotice(allow ? '選んだ制作担当者に許可しました。' : '許可を取り消しました。');
    } catch { setNotice('公開範囲を変更できませんでした。'); }
    finally { setSaving(false); }
  };

  return <section className="glass-card space-y-3 p-4">
    <h2 className="text-base font-semibold">制作担当者に許可する</h2>
    <p className="text-sm leading-relaxed">選んだ語りと添付を見られる制作担当者を指定します。</p>
    <label className="block text-sm">許可する語り
      <select className="quiet-input w-full" value={answerId} disabled={saving}
        onChange={event => { setAnswerId(event.target.value); setNotice(''); }}>
        <option value="">語りを選ぶ</option>
        {options.answers.map(answer => <option key={answer.id} value={answer.id}>{answer.label}</option>)}
      </select>
    </label>
    {answerId && options.delegates.map(delegate => <label className="flex items-center gap-2 text-sm" key={delegate.id}>
      <input type="checkbox" checked={delegate.allowed.includes(answerId)} disabled={saving}
        onChange={event => update(delegate, event.target.checked)}/>
      {delegate.name}
    </label>)}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </section>;
}
