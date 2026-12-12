import React, { useState } from 'react';

export default function TsumugiDemoPublication({ client }) {
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const busy = status === 'publishing';

  async function publish() {
    setStatus('publishing');
    setError('');
    try {
      const response = await client.functions.invoke('tsumugi-demo', {body:{action:'refresh'}});
      if (response.error) {
        const detail = await response.error.context?.json?.().catch(() => null);
        throw new Error(detail?.error || '公開デモを更新できませんでした。もう一度お試しください。');
      }
      setStatus('published');
    } catch (cause) {
      setError(cause.message);
      setStatus('idle');
    }
  }

  return <div>
    <button className="fp-primary" type="button" onClick={publish} disabled={busy}>
      {busy ? '公開デモを更新中…' : '公開デモを更新する'}
    </button>
    {status === 'published' && <p role="status">公開デモを更新しました。 <a href="/demo" target="_blank" rel="noreferrer">公開デモを開く</a></p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
