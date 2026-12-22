import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import FamilyHome, { familyHomeDisplayGroups } from '../FamilyHome.jsx';
import FamilyTree from '../FamilyTree.jsx';
import { FamilyAvatarProvider } from '../FamilyAvatar.jsx';
import { CustomerProductionHomePreview } from './CustomerPreview.jsx';

export default function FamilyAccountPreview({ account, client, onClose }) {
  const [snapshot, setSnapshot] = useState(null);
  const [screen, setScreen] = useState('home');
  const [book, setBook] = useState(null);
  const [centerId, setCenterId] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const surface = useRef(null);
  const closeButton = useRef(null);

  useEffect(() => {
    const opener = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (cancelled) return;
      try {
        const { data, error } = await client.rpc('admin_family_home_preview', {
          input_account_id: account.id,
          input_reason: '管理画面からの閲覧',
        });
        if (cancelled) return;
        if (error || !data) throw error;
        setSnapshot(data);
        setCenterId(data.self_id || data.people[0]?.id);
      } catch {
        if (!cancelled) setNotice('家族アプリの閲覧画面を開けませんでした。');
      } finally {
        if (!cancelled) setBusy(false);
      }
    }
    // Let Strict Mode discard its first effect before it opens a preview and records the audit.
    queueMicrotask(load);
    return () => { cancelled = true; };
  }, [account.id, attempt, client]);

  useEffect(() => {
    if (!snapshot) return;
    const timer = window.setTimeout(() => {
      setSnapshot(null);
      setBook(null);
      setScreen('home');
      setNotice('閲覧時間が終了しました。');
    }, Math.max(0, Date.parse(snapshot.expires_at) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [snapshot]);

  useEffect(() => {
    surface.current?.scrollTo({ top: 0 });
  }, [screen]);

  function retry() {
    setBusy(true);
    setNotice('');
    setAttempt(current => current + 1);
  }

  function goHome() {
    setNotice('');
    setBook(null);
    setScreen('home');
  }

  function openBook(selected) {
    setNotice('');
    setBook(selected);
    setScreen('book');
  }

  const unavailable = () => setNotice('この操作は閲覧専用画面では実行できません。');
  return createPortal(
    <div className="admin-customer-preview admin-family-account-preview" role="dialog"
      aria-modal="true" aria-label="家族アプリの閲覧" onMouseDown={event => event.stopPropagation()}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}>
      <header><span>{account.display_name || account.name || '対象アカウント'} · 閲覧専用</span><div>
        {screen !== 'home' && <button type="button" onClick={goHome}>家族アプリに戻る</button>}
        <button ref={closeButton} type="button" onClick={onClose}>アカウント詳細に戻る</button>
      </div></header>
      {notice && <p className="admin-family-preview-notice" role="status">{notice}</p>}
      <main ref={surface}>
        {!snapshot ? <div className="admin-family-preview-notice">
          {busy ? <p role="status">家族アプリを読み込んでいます…</p>
            : <button type="button" className="admin-family-preview-retry" onClick={retry}>もう一度開く</button>}
        </div> : !snapshot.family_id ? <p className="admin-family-preview-notice">このアカウントには家族アプリの登録がありません。</p>
          : <FamilyAvatarProvider selfId={snapshot.self_id} people={snapshot.people} relations={snapshot.relations}>
            {screen === 'home' && <FamilyHome people={snapshot.people} groups={familyHomeDisplayGroups(snapshot.groups)}
              books={snapshot.books} selfId={snapshot.self_id} onResumeBook={openBook}
              onTree={() => { setNotice(''); setScreen('tree'); }} onOpenPerson={unavailable}
              onAddPerson={snapshot.can_manage ? unavailable : null} onOpenBook={snapshot.can_manage ? unavailable : null}
              onSettings={unavailable} onManageGroups={unavailable} onSwitchAccount={unavailable} />}
            {screen === 'tree' && <FamilyTree people={snapshot.people} relations={snapshot.relations}
              selfId={snapshot.self_id} centerId={centerId} onCenter={setCenterId}
              onOpenPerson={unavailable} onHome={goHome} />}
            {screen === 'book' && book && <div className="app-container app-container--book-light">
              <CustomerProductionHomePreview book={book} onBack={goHome} />
              <p className="admin-family-preview-notice" aria-label="保存状況">
                保存済みの語り {book.answerCount}件・録音 {book.audioCount}件
              </p>
            </div>}
          </FamilyAvatarProvider>}
      </main>
    </div>, document.body
  );
}
