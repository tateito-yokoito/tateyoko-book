import { useEffect, useState } from 'react';
import AdminSignIn from './AdminSignIn.jsx';
import IndividualApplicationReview from './IndividualApplicationReview.jsx';
import VersionedBookRefundReview from './VersionedBookRefundReview.jsx';
import ConsultationReview from './ConsultationReview.jsx';

export default function PurchaseTestReview({ client }) {
  const [access, setAccess] = useState('loading');
  const [section, setSection] = useState('applications');

  useEffect(() => {
    let active = true;
    let version = 0;
    async function check(session) {
      const request = ++version;
      if (!session) {
        if (active) setAccess('signed-out');
        return;
      }
      const { data, error } = await client.rpc('get_admin_current_role');
      if (active && version === request) setAccess(!error && data === 'owner' ? 'owner' : 'denied');
    }
    client.auth.getSession().then(({ data }) => check(data.session));
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => { if (active) void check(session); }, 0);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [client]);

  if (access === 'loading') return <p role="status">管理者権限を確認しています…</p>;
  if (access === 'signed-out') return <AdminSignIn supabaseClient={client} allowPasswordSetup={false} emailCodeEnabled />;
  if (access === 'denied') return <main className="mx-auto max-w-xl p-6">
    <p>TEST環境の管理者アカウントでログインしてください。</p>
    <button type="button" onClick={() => client.auth.signOut()}>ログアウト</button>
  </main>;
  return <main className="mx-auto max-w-5xl space-y-4 p-6 text-slate-900">
    <h1 className="text-xl font-medium">購入・制作のTEST管理</h1>
    <nav className="flex flex-wrap gap-4" aria-label="購入・制作の管理">
      <button type="button" aria-pressed={section === 'applications'} onClick={() => setSection('applications')}>個別申込み</button>
      <button type="button" aria-pressed={section === 'consultations'} onClick={() => setSection('consultations')}>聞き取り制作</button>
      <button type="button" aria-pressed={section === 'refunds'} onClick={() => setSection('refunds')}>返金管理</button>
      <button type="button" onClick={() => client.auth.signOut()}>ログアウト</button>
    </nav>
    {section === 'applications' && <IndividualApplicationReview client={client} />}
    {section === 'consultations' && <ConsultationReview client={client} />}
    {section === 'refunds' && <VersionedBookRefundReview client={client} />}
  </main>;
}
