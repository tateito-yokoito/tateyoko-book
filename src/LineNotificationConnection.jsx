import React, { useEffect, useState } from 'react';
import { hasLineIdentity, linkLineToCurrentAccount, markLineNotificationReturn, startLineSignIn } from './lib/lineAuth.js';

// Uses the current session, never an ID or destination supplied by the UI.
export default function LineNotificationConnection({ client, initialEnabled, ready = true, onChanged, Row, onBeforeOauth }) {
  const [state, setState] = useState('loading');
  const [enabled, setEnabled] = useState(Boolean(initialEnabled));
  const [message, setMessage] = useState('');
  const [linked, setLinked] = useState(false);
  async function check(action = 'check') {
    setState('loading'); setMessage('');
    try {
      const { data: { user }, error: userError } = await client.auth.getUser();
      if (userError || !user) throw new Error('session');
      const isLinked = hasLineIdentity(user);
      setLinked(isLinked);
      if (!isLinked) { setState('unlinked'); return; }
      const { data: { session }, error: sessionError } = await client.auth.getSession();
      if (sessionError || !session) throw new Error('session');
      const { data, error } = await client.functions.invoke('line-connection', {
        body: { action, provider_token: session.provider_token || undefined },
      });
      if (error || !data?.status) {
        if (action === 'enable' && error) {
          setState('active');
          setMessage('受け取り時間が保存されているか確認し、もう一度お試しください。');
          return;
        }
        throw new Error('connection');
      }
      setState(data.status);
      if (typeof data.notification_enabled === 'boolean') {
        setEnabled(data.notification_enabled);
        onChanged?.({ line_enabled: data.notification_enabled });
      }
    } catch {
      setState('error');
      setMessage('確認できませんでした。もう一度お試しください。');
    }
  }
  useEffect(() => { check(); }, []);
  async function connect() {
    setState('loading'); setMessage('');
    try {
      // Link existing accounts; signing them in afresh would create duplicates.
      const url = new URL(location.href); url.hash = ''; url.searchParams.delete('code');
      onBeforeOauth?.();
      markLineNotificationReturn(window.sessionStorage);
      const result = await linkLineToCurrentAccount(client, url.toString());
      if (result.error) throw result.error;
    } catch { window.sessionStorage.removeItem('tateyoko:line-notification-return'); setState('error'); setMessage('LINEを開けませんでした。もう一度お試しください。'); }
  }
  async function confirmFriendship() {
    setState('loading'); setMessage('');
    try {
      // If the OAuth provider token expired, a fresh LINE login can verify
      // friendship without treating a merely reachable bot profile as consent.
      const url = new URL(location.href); url.hash = ''; url.searchParams.delete('code');
      onBeforeOauth?.();
      markLineNotificationReturn(window.sessionStorage);
      const result = await startLineSignIn(client, url.toString());
      if (result.error) throw result.error;
    } catch { window.sessionStorage.removeItem('tateyoko:line-notification-return'); setState('error'); setMessage('LINEの確認を開けませんでした。もう一度お試しください。'); }
  }
  const busy = state === 'loading';
  return (
    <Row name="LINE" checked={enabled} disabled={busy || !linked || (!enabled && (state !== 'active' || !ready))}
      onToggle={next => check(next ? 'enable' : 'disable')}
      status={message || (busy ? '確認中' : linked ? state === 'active' ? '連携済み' : '連携済み・配信未確認' : '未設定')}>
      {!busy && state !== 'active' && (
        !linked ? <button type="button" onClick={connect}>つなぐ</button> :
        state === 'reachable_unconfirmed' ? <button type="button" onClick={confirmFriendship}>確認</button> :
        state === 'error' ? <button type="button" onClick={() => check()}>再確認</button> :
        <a href="https://line.me/R/ti/p/%40558hxwaz" target="_blank" rel="noopener noreferrer">友だち追加</a>
      )}
    </Row>
  );
}
