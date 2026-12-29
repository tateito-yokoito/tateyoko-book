import { hasLineIdentity } from "./lib/lineAuth.js";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import App, { Scene_BookBuilder, Scene_Login, Scene_SupporterInviteReceived, supabaseClient as adminSupabaseClient, initialResumeEmailRecovery } from "./App.jsx";
import { SupporterSmsEntry } from './SupporterSms.jsx';
import { hpAnalyticsContext } from './lib/hpAnalytics.js';
import { readLandingPurchase } from './lib/landingPurchase.js';
import LandingPage from "./LandingPage.jsx";
import BookInterviewAddon, { interviewAddonHref } from './BookInterviewAddon.jsx';
import BookLoading from "./BookLoading.jsx";
import PurchaseSelectionEntry from './PurchaseSelectionEntry.jsx';
import { commercePurchaseReviewRequested, readCommercePurchaseIntent, saveCommercePurchaseIntent } from './lib/commercePurchaseIntent.js';
import { purchaseHandoffToken, restorePurchaseHandoff, savePendingGuestHandoff } from './lib/commercePurchaseHandoff.js';
import { guestTrialClaimRequested, guestTrialReturnUrl } from './lib/guestTrialClaim.js';
import { canonicalPurchaseUrl } from './lib/canonicalPurchaseUrl.js';
import GiftThreeQuestionsPage from "./gift-three-questions.jsx";
import PublishedWebBook from "./PublishedWebBook.jsx";
import BookFamilyGateway from './BookFamilyGateway.jsx';
import { ThemeMemoryRequestRecipient } from "./ThemeMemoryRequestFlow.jsx";
import StoryRequestRecipient from "./StoryRequestRecipient.jsx";
import "./index.css";
import "./book-production-tokens.css";
import "./book-user-light.css";
import "./book-finishing.css";
import "./hp-pc-balance.css";
import FamilyConnectionTest from './FamilyConnectionTest.jsx';
import FamilyRecordingFlow from './FamilyRecordingFlow.jsx';
import FamilySharedStories from './FamilySharedStories.jsx';
import FamilyPhotoUpload from './FamilyPhotoUpload.jsx';
import FamilyPrivacySettings from './FamilyPrivacySettings.jsx';
import FamilyStartingFlow from './FamilyStartingFlow.jsx';
import FamilyPhotoStoryFlow from './FamilyPhotoStoryFlow.jsx';
import FamilySubjectStories from './FamilySubjectStories.jsx';
import FamilyThemeFlow from './FamilyThemeFlow.jsx';
import FamilyDeliverySettings from './FamilyDeliverySettings.jsx';
import { confirmResumeEmailSession } from './lib/resumeEmailLink.js';
import { legacyFamilyBookHref } from './lib/bookProductionEntry.js';

const isolatedAdminReview = import.meta.env.VITE_RECOVERY_ADMIN_TEST === 'true'
  && import.meta.env.VITE_SUPABASE_URL === 'https://zpswxefgfabzvxdbtyvq.supabase.co';
const AdminReview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true' && !isolatedAdminReview
  ? null : React.lazy(() => import('./admin/AdminReview.jsx'));
const PurchaseTestReview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  && import.meta.env.VITE_TEST_PURCHASE_RELAY === 'true'
  && import.meta.env.VITE_SUPABASE_URL === 'https://zpswxefgfabzvxdbtyvq.supabase.co'
  ? React.lazy(() => import('./admin/PurchaseTestReview.jsx')) : null;
const guestTrialEnabled = import.meta.env.VITE_GUEST_TRIAL_ENABLED === 'true';
const GuestTrialFlow = guestTrialEnabled ? React.lazy(() => import('./GuestTrialFlow.jsx')) : null;
const hpCheckoutTestEnabled = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  && import.meta.env.VITE_SUPABASE_URL === 'https://zpswxefgfabzvxdbtyvq.supabase.co';
const hpCheckoutLiveEnabled = import.meta.env.VITE_HP_GUEST_CHECKOUT === 'true';
const GuestBookCheckoutEntry = hpCheckoutTestEnabled || hpCheckoutLiveEnabled
  ? React.lazy(() => import('./GuestBookCheckoutEntry.jsx')) : null;
const IndividualApplication = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true' || import.meta.env.VITE_INDIVIDUAL_APPLICATION_ENABLED === 'true'
  ? React.lazy(() => import('./BankTransferApplicationPreview.jsx')) : null;
const BookUiReview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  ? React.lazy(() => import('./BookUiReview.jsx')) : null;
const BookHomeSample = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true' ? React.lazy(()=>import('./BookHomeSample.jsx')) : null;
const FamilyRecordsPreview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  ? React.lazy(() => import('./FamilyRecordsPreview.jsx')) : null;
const FamilyRingPreview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  ? React.lazy(() => import('./FamilyRingPreview.jsx')) : null;
const FamilyHomePreview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  ? React.lazy(() => import('./FamilyHomePreview.jsx')) : null;
const FamilyTreeViewsPreview = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
  ? React.lazy(() => import('./FamilyTreeViewsPreview.jsx')) : null;
const FamilyPlaceApp = import.meta.env.DEV || import.meta.env.VITE_FAMILY_PLACE_ENABLED === 'true'
  ? React.lazy(() => import('./FamilyPlaceApp.jsx')) : null;

function PublishedFamilyDemo() {
  const [demo, setDemo] = useState(null);
  useEffect(() => {
    let open = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    Promise.all([
      import('./lib/familyPlacePublicDemo.js'),
      adminSupabaseClient.functions.invoke('tsumugi-demo', {body:{action:'read'}, signal:controller.signal})
        .catch(() => null),
    ]).then(([module, result]) => {
      if (open) setDemo(module.createPublishedFamilyDemo(result?.error ? {} : result?.data || {}));
    }).finally(() => clearTimeout(timer));
    return () => { open = false; clearTimeout(timer); controller.abort(); };
  }, []);
  return demo ? <FamilyPlaceApp publicDemo demo={demo} /> : <BookLoading message="家族デモを読み込んでいます…"/>;
}

function shouldOpenApplication() {
  const params = new URLSearchParams(window.location.search);
  const applicationParameters = [
    "app",
    "entry",
    "family",
    "family_connect",
    "gift_three",
    "beta",
    "dev",
    "token",
    "supporter_invite",
    "sharing_invite",
    "family_invite",
    "family_invite_checkout",
    "sequence"
  ];

  return applicationParameters.some(key => params.has(key));
}

function PurchaseHandoffGate({ token }) {
  const [state, setState] = useState('loading');
  const [error, setError] = useState('');
  const restoring = useRef(false);
  const restore = async () => {
    if (restoring.current) return;
    restoring.current = true;
    try {
      const { data, error: sessionError } = await adminSupabaseClient.auth.getSession();
      if (sessionError) throw sessionError;
      if (!data?.session?.access_token) {
        restoring.current = false;
        setState('login');
        return;
      }
      setState('loading');
      const handoff = await restorePurchaseHandoff(adminSupabaseClient, token, data.session.access_token);
      saveCommercePurchaseIntent(window.localStorage, handoff.selection);
      if (handoff.hasGuestTrial) savePendingGuestHandoff(window.localStorage, token);
      const url = new URL(window.location.href);
      url.searchParams.delete('purchase_handoff');
      if (!handoff.hasGuestTrial) {
        url.searchParams.delete('guest_trial_claim');
        url.searchParams.delete('trial_person');
      }
      window.location.replace(url.toString());
    } catch (cause) {
      setError(cause?.message || '購入手続きを引き継げませんでした');
      setState('error');
      restoring.current = false;
    }
  };
  useEffect(() => {
    void restore();
    const { data } = adminSupabaseClient.auth.onAuthStateChange((event, session) => {
      if (session && state === 'login') window.setTimeout(() => { void restore(); }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [token, state]);
  if (state === 'login') return <Scene_Login onLogin={() => { void restore(); }} />;
  if (state === 'error') return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-7 text-center text-white">
    <h1 className="text-2xl">購入内容を引き継げませんでした</h1>
    <p role="alert" className="mt-6 leading-7">{error}</p>
    <p className="mt-6 leading-7 text-white/75">前回の物語を開く場合は、通常のアプリ入口からLINEでログインしてください。</p>
    <a className="mt-6 block rounded-full border border-white/30 px-5 py-4 text-center" href="/?app=1">前回の物語を開く</a>
    <a className="mt-3 block px-5 py-3 text-center text-white/75 underline underline-offset-4"
        href={guestTrialClaimRequested() ? guestTrialReturnUrl() : '/?app=1&entry=purchase'}>
        {guestTrialClaimRequested() ? '無料3問の語りに戻る' : '商品選択からやり直す'}
      </a>
    <p className="mt-5 text-sm leading-7 text-white/70">無料3問の回答は保存期限内であれば、同じブラウザーや再開URLから開けます。</p>
  </main>;
  return <main className="flex min-h-screen items-center justify-center text-white">購入内容を確認しています…</main>;
}

function ResumeEmailEntry() {
  const [recovery, setRecovery] = useState(initialResumeEmailRecovery);
  const [checking, setChecking] = useState(Boolean(recovery?.ticket));
  const familyPlaceLogin = ['/app', '/login'].includes(window.location.pathname)
    || new URLSearchParams(window.location.search).get('app') === 'family_place';

  function clearRecovery() {
    const state = { ...window.history.state };
    delete state.resumeEmailRecovery;
    window.history.replaceState(state, '');
  }

  useEffect(() => {
    if (!initialResumeEmailRecovery?.ticket) return;
    let active = true;
    confirmResumeEmailSession(adminSupabaseClient, initialResumeEmailRecovery.ticket).then(matches => {
      if (!active) return;
      if (matches) {
        clearRecovery();
        setRecovery(null);
      }
      setChecking(false);
    });
    return () => { active = false; };
  }, []);

  if (checking) return <BookLoading message="ログイン先を確認しています…"/>;
  if (!recovery) return <RootScreen/>;
  return <main className={familyPlaceLogin ? 'fp-auth book-user-light' : 'book-user-light'}>
    <div className="fp-auth-navigation"><a href="/">公式サイトへ戻る</a></div>
    <Scene_Login resumeEmailRecovery={recovery} familyPlaceLogin={familyPlaceLogin} onLogin={() => {
      clearRecovery();
      setRecovery(null);
    }}/>
  </main>;
}

function RootScreen() {
  if(adminSupabaseClient.operator)return <React.Suspense fallback={<BookLoading/>}><FamilyPlaceApp/></React.Suspense>;
  const params = new URLSearchParams(window.location.search);
  if (BookHomeSample && params.has('book_home_sample')) return <React.Suspense fallback={null}><BookHomeSample/></React.Suspense>;
  if (FamilyRecordsPreview && params.get('family_records_preview') === '1') {
    return <React.Suspense fallback={<BookLoading message="記録を準備しています…"/>}><FamilyRecordsPreview/></React.Suspense>;
  }
  if (FamilyHomePreview && (['small','large'].includes(params.get('family_home_preview')) ||
    ['new','spouse','cousin','solo'].includes(params.get('family_group_preview')))) {
    return <React.Suspense fallback={<p>家族ホームを準備しています…</p>}><FamilyHomePreview/></React.Suspense>;
  }
  if (FamilyTreeViewsPreview && params.get('family_tree_views') === '1') {
    return <React.Suspense fallback={<p>家系図を準備しています…</p>}><FamilyTreeViewsPreview/></React.Suspense>;
  }
  const bookReturnHref = legacyFamilyBookHref(params);
  if (bookReturnHref) return <CanonicalRedirect url={bookReturnHref} label="家族アプリを開いています"/>;
  if (FamilyRingPreview && (params.has('family_ring_review') || params.has('family_person_review'))) {
    return <React.Suspense fallback={<p>年輪を準備しています…</p>}><FamilyRingPreview /></React.Suspense>;
  }
  const interviewProject = params.get('interview_addon_project');
  if (interviewAddonHref(interviewProject)) return <BookInterviewAddon client={adminSupabaseClient}
    projectId={interviewProject} sessionId={params.get('session_id')}/>;
  if (GuestBookCheckoutEntry && ((hpCheckoutTestEnabled && params.get('hp_checkout_test') === '1')
    || (hpCheckoutLiveEnabled && params.get('hp_checkout') === '1'))) {
    return <React.Suspense fallback={<p>画面を準備しています…</p>}><GuestBookCheckoutEntry client={adminSupabaseClient} /></React.Suspense>;
  }
  if (IndividualApplication && params.has('individual_application')) {
    return <React.Suspense fallback={<p>画面を準備しています…</p>}><IndividualApplication transactional /></React.Suspense>;
  }
  if (BookUiReview && params.has('book_ui_review')) {
    return <React.Suspense fallback={<p>画面を準備しています…</p>}><BookUiReview screen={params.get('book_ui_review')} /></React.Suspense>;
  }
  if (params.has('book_family')) return <BookFamilyGateway
    client={adminSupabaseClient} publicId={params.get('book_family') || ''}/>;
  // The person-centred free app is isolated until its questions and TEST
  // security checks are approved. Existing BOOK entry points stay unchanged.
  if (params.get('app') === 'family_place'
    || window.location.pathname === '/app' || window.location.pathname === '/login'
    || window.location.pathname === '/demo') {
    if (FamilyPlaceApp) {
      return <React.Suspense fallback={<BookLoading message="家族アプリを読み込んでいます…"/>}>
        {window.location.pathname === '/demo' ? <PublishedFamilyDemo/> : <FamilyPlaceApp/>}
      </React.Suspense>;
    }
    return <BookLoading message="家族の場所は準備中です。"/>;
  }
  const canonicalUrl = canonicalPurchaseUrl(window.location);
  if (canonicalUrl) return <CanonicalRedirect url={canonicalUrl} label="ページを開いています"/>;
  const purchaseIntent = params.get('entry') === 'purchase'
    ? readCommercePurchaseIntent(window.localStorage) : null;

  if (GuestTrialFlow && params.has('guest_trial')) {
    return <div className="book-user-light"><React.Suspense fallback={<p>体験を準備しています…</p>}><GuestTrialFlow /></React.Suspense></div>;
  }

  const handoffToken = purchaseHandoffToken(params.toString());
  if (import.meta.env.VITE_COMMERCE_V2_ENABLED === 'true'
    && params.get('entry') === 'purchase' && commercePurchaseReviewRequested()
    && !params.has('checkout') && handoffToken)
    return <div className="book-user-light"><PurchaseHandoffGate token={handoffToken} /></div>;

  if (import.meta.env.VITE_COMMERCE_V2_ENABLED === 'true'
    && params.get('entry') === 'purchase' && commercePurchaseReviewRequested()
    && !params.has('checkout') && !purchaseIntent) {
    return <main className="book-user-light mx-auto flex min-h-screen max-w-lg flex-col justify-center px-7 py-16 text-center">
      <h1 className="text-2xl leading-relaxed">購入内容を引き継げませんでした</h1>
      <p className="mt-7 leading-8 text-white/75">メールのURLが別のタブで開いた場合は、元の認証画面に戻り、メールに記載された数字を入力してください。無料3問の語りも元のタブに残っています。</p>
      <p className="mt-5 text-sm leading-7 text-white/60">元のタブがない場合は、無料3問の再開URLから開き直してください。</p>
      <a className="mt-8 block rounded-full border border-white/30 px-5 py-4 text-center" href="/?app=1">前回の物語を開く</a>
      <a className="mt-3 block px-5 py-3 text-center text-white/75 underline underline-offset-4"
        href={guestTrialClaimRequested() ? guestTrialReturnUrl() : '/?app=1&entry=purchase'}>
        {guestTrialClaimRequested() ? '無料3問の語りに戻る' : '商品選択からやり直す'}
      </a>
    </main>;
  }

  if (import.meta.env.VITE_COMMERCE_V2_ENABLED === 'true'
    && params.get('entry') === 'purchase' && !params.has('checkout')
    && !params.has('consultation') && !params.has('family_invite')
    && !params.has('gift') && params.get('purchase_for') !== 'family_trial_package'
    && !commercePurchaseReviewRequested()) {
    const landingSelection = readLandingPurchase(params);
    return <PurchaseSelectionEntry client={adminSupabaseClient}
      initialOrderType={params.get('purchase_for') === 'gift' ? 'gift' : 'self'}
      initialSelection={landingSelection ?? purchaseIntent} fromLanding={Boolean(landingSelection)} />;
  }

  if (window.location.pathname === '/gift-three-questions.html' || /^\/g\/[^/]+\/?$/.test(window.location.pathname)) {
    return <GiftThreeQuestionsPage />;
  }

  if (params.has('supporter_sms')) return <div className="book-user-light"><SupporterSmsEntry client={adminSupabaseClient} inviteId={params.get('supporter_sms')} renderInvitation={props=><Scene_SupporterInviteReceived {...props} />} /></div>;

  if (import.meta.env.VITE_FAMILY_CONNECTION_TEST === 'true' && shouldOpenApplication()) {
    return <FamilyTestGate params={params} />;
  }

  if (params.has("memory_request")) {
    if (params.has("request_token")) return <div className="book-user-light"><StoryRequestRecipient
      client={adminSupabaseClient}
      requestId={params.get("memory_request") || ""}
      requestToken={params.get("request_token") || ""}
    /></div>;
    return (
      <div className="book-user-light"><ThemeMemoryRequestRecipient
        supabaseClient={adminSupabaseClient}
        requestId={params.get("memory_request") || ""}
      /></div>
    );
  }

  if (params.has("voice")) {
    const publicId = params.get("voice") || "";
    return (
      <PublishedWebBook
        supabaseClient={adminSupabaseClient}
        publicId={publicId} demo={params.has('demo_return')}
      />
    );
  }

  if (params.has("admin")) {
    if (PurchaseTestReview) return <React.Suspense fallback={<BookLoading message="管理画面を読み込んでいます…"/>}>
      <PurchaseTestReview client={adminSupabaseClient} />
    </React.Suspense>;
    if (!AdminReview) return <p>この確認用サイトではご利用いただけません。</p>;
    return <React.Suspense fallback={null}><AdminReview supabaseClient={adminSupabaseClient} /></React.Suspense>;
  }

  if (shouldOpenApplication()) return <App />;
  if (new URLSearchParams(window.location.search).has('info')) return <LandingPage />;
  const section = /^#[a-z0-9-]+$/i.test(window.location.hash) ? window.location.hash : '';
  return <CanonicalRedirect url={'/book-hp/index.html' + section} label="たて糸∞よこ糸を開いています…" />;
}

function CanonicalRedirect({url, label}) {
  useEffect(() => {
    if (url.startsWith('/book-hp/index.html')) {
      // Preserve only the approved campaign values and origin, never raw query strings.
      try {
        const context = hpAnalyticsContext(location, document.referrer);
        sessionStorage.setItem('hp-entry', JSON.stringify({ at: Date.now(), context }));
      } catch { /* Tracking must never block navigation. */ }
    }
    window.location.replace(url);
  }, [url]);
  return <main className="app-initial-redirect"><span className="sr-only" role="status">{label}</span></main>;
}

function FamilyTestGate({params}) {
  const [ready, setReady] = React.useState(false);
  const isPhoneOnly = user => Boolean(user?.phone && !user.email &&
    !hasLineIdentity(user));
  const [phoneAccount, setPhoneAccount] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    adminSupabaseClient.auth.getSession().then(({data}) => {
      if (!live) return;
      setPhoneAccount(isPhoneOnly(data?.session?.user)); setReady(true);
    }).catch(()=>{if(live)setReady(true);});
    const {data}=adminSupabaseClient.auth.onAuthStateChange((_event,session)=>{if(live)setPhoneAccount(isPhoneOnly(session?.user));});
    return () => {live=false;data.subscription.unsubscribe();};
  }, []);
  if (!ready) return <p>準備しています…</p>;
  // Phone-only subjects must never enter the legacy auto-create Person path.
  if (phoneAccount || params.has('family_connect')) return <FamilyConnectionTest
    client={adminSupabaseClient}
    onOwnStory={phoneAccount ? undefined : ()=>location.assign('/?app=1')}
    renderBook={props=><FamilyBookFlow {...props} client={adminSupabaseClient}/>}
    renderRecording={({key,...props})=><FamilyRecordingFlow key={key} {...props}/>}
    renderSharedStories={({workspace,api,onBack})=><FamilySharedStories key={workspace.project_id} api={api} projectId={workspace.project_id} onBack={onBack}/>}
    renderSubjectStories={props=><FamilySubjectStories key={`${props.session.user.id}:${props.workspace.project_id}`} {...props}/>}
    renderSupporterPhoto={({workspace,api,session,onBack})=><FamilyPhotoUpload key={workspace.project_id} client={adminSupabaseClient} workspace={workspace} session={session} api={api} projectId={workspace.project_id} onBack={onBack}/>}
    renderPrivacy={props=><FamilyPrivacySettings {...props}/>}
    renderStarting={props=><FamilyStartingFlow key={props.workspace.project_id} {...props}/>}
    renderSubjectPhoto={props=><FamilyPhotoStoryFlow key={props.workspace.project_id} {...props}/>}
    renderTheme={props=><FamilyThemeFlow key={props.workspace.project_id} {...props}/>}
    renderDelivery={props=><FamilyDeliverySettings key={props.workspace.project_id} {...props}/>}
  />;
  return <App />;
}

if (import.meta.env.VITE_FAMILY_CONNECTION_TEST === 'true' && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>navigator.serviceWorker.register('/pwa-sw.js').catch(()=>{}));
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    {import.meta.env.VITE_PUBLIC_TEST_MODE === 'true' && !adminSupabaseClient.operator && <aside style={{background:'#fff4ce',color:'#342f22',padding:'8px 12px',fontSize:12,textAlign:'center'}}>
      TEST専用・本番の記録には接続しません　<a href="/app" style={{textDecoration:'underline'}}>家族アプリを開く</a>
      {hpCheckoutTestEnabled && <a href="/?hp_checkout_test=1" style={{marginLeft:12,textDecoration:'underline'}}>BOOKの未認証購入を試す</a>}
    </aside>}
    {initialResumeEmailRecovery && !adminSupabaseClient.operator ? <ResumeEmailEntry/> : <RootScreen/>}
  </React.StrictMode>
);
import FamilyBookFlow from './FamilyBookFlow.jsx';
