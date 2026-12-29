import React, { useState } from 'react';
import JourneyGuideGate from '../JourneyGuideGate.jsx';
import { ArrowRight, ChevronRight, List, BookOpen, Users, Mail, Send, Settings } from 'lucide-react';
import { useDailySky } from './useDailySky.js';
import './approved-home.css';
import { homeQuestionHeading } from './homeQuestionHeading.js';
import { SeasonalHomeCards } from '../SeasonalMemoryFlow.jsx';

function Row({ icon: Icon, children, badge, attention = false, onClick, href, disabled }) {
  const Tag = href ? 'a' : 'button';
  return <Tag className="ah-row" href={href} type={href ? undefined : 'button'} onClick={onClick} disabled={disabled}>
    <Icon size={20} strokeWidth={1.4} aria-hidden="true" /><span className="ah-label">{children}</span>
    {badge && <span className={`ah-count${attention ? ' ah-count--attention' : ''}`}>{badge}</span>}{!disabled && <ChevronRight size={17} aria-hidden="true" />}
  </Tag>;
}
function Group({ title, children }) {
  return <section className="ah-group"><h2>{title}</h2><div className="ah-rows">{children}</div></section>;
}

export default function ApprovedHome({guideClient, ...props}) {
  if(!guideClient)return <ApprovedHomeContent {...props}/>;
  return <JourneyGuideGate client={guideClient}>{open=><ApprovedHomeContent {...props}
    onOpenStoryPages={()=>open('stories',()=>props.onOpenStoryPages?.())}
    onOpenBookBuilder={()=>open('book',()=>props.onOpenBookBuilder?.())}
  />}</JourneyGuideGate>;
}

// Presentation only: all Person-scoped reads, guards and navigation stay with the caller.
function ApprovedHomeContent({ themeProgress, questionSet = [], currentIndex = 0, invitationCards, skyOverride,
  onStartTalking, onStartPhotoStory, onStartVideoStory, onOpenQuestionLibrary, onOpenStoryPages, canOpenThemeMemories, onOpenThemeMemories, storyRequestSummary, onOpenBookBuilder, onOpenSettings,
  onDevLogout,
  onOpenLineDelivery, supportedActions = null, settingsActions = [], bookPhase = 'editing',
  bookProjectId, supabaseClient, onOpenSeasonal, returnToFamilyHref,
  productionConfirmation, hasFamilyHeader, onReviewContents, onAddFromQuestions, onOpenJourneyEnd, onOpenStoryRequest }) {
  const liveSky = useDailySky('home', Boolean(skyOverride)), sky = skyOverride || liveSky, [failedSrc, setFailedSrc] = useState(null);
  const heading = homeQuestionHeading(questionSet, currentIndex, themeProgress);
  const canCreate = bookPhase === 'editing';
  const canReview = bookPhase === 'review';
  const publishedBook = bookPhase === 'published';
  const talk = productionConfirmation ? onAddFromQuestions : onStartTalking;
  const canTalk = Boolean(talk && (!supportedActions || supportedActions.record));
  const contents = productionConfirmation ? onReviewContents : onOpenQuestionLibrary;
  const canSeeContents = Boolean(contents && (!supportedActions || supportedActions.questionList || supportedActions.stories));
  const canBuild = Boolean(onOpenBookBuilder && (!supportedActions || supportedActions.book));
  return <div className="approved-home">
    <div className="ah-sky" data-sky={sky?.id || 'fallback'}>
      {sky && sky.src !== failedSrc && <img src={sky.src} style={{objectPosition:sky.homeObjectPosition, '--sky-phone-position':sky.homeObjectPosition, '--sky-pc-position':sky.pcHomeObjectPosition || sky.homeObjectPosition}} alt="" width="960" height="640" fetchPriority="high" onError={() => setFailedSrc(sky.src)} />}
    </div>
    <div className="ah-content">
      {publishedBook && bookProjectId && <SeasonalHomeCards
        client={supabaseClient} projectId={bookProjectId} onOpen={onOpenSeasonal}
        onShelf={() => window.location.assign(returnToFamilyHref || '/app?tab=books')} />}
      {canCreate && <section className="ah-journey" aria-label="現在のテーマと次の問い">
        {heading && <div className="ah-theme"><span>{heading.eyebrow}</span><h1>{heading.title}</h1></div>}
        <button type="button" className="ah-primary" disabled={!canTalk} onClick={talk}>
          <span><strong>人生を語る</strong><small>{!canTalk ? 'この役割では新しい語りを録音できません。'
            : productionConfirmation ? '質問を選んで、語りを足せます。' : '質問に答えながら、人生の歩みや想いを残す。'}</small></span>
          {canTalk && <ArrowRight size={19} aria-hidden="true"/>}
        </button>
      </section>}
      {(canCreate || canReview) && <div className="ah-rows">
        {canCreate && <div className="ah-question-actions">
          <Row icon={List} onClick={contents} disabled={!canSeeContents}>質問と収録内容<small>{canSeeContents
            ? '質問を選んだり、これまでの語りや写真を見返したりできます。' : 'この役割では内容を開けません。'}</small></Row>
          <Row icon={Send} onClick={onOpenStoryRequest} disabled={!onOpenStoryRequest}>他の人にも質問を送る{!onOpenStoryRequest && <small>現在は送信できません。</small>}</Row>
        </div>}
        <Row icon={BookOpen} onClick={onOpenBookBuilder} disabled={!canBuild}>
          BOOKを仕上げる<small>{canBuild ? '表紙や紙面を整えて、仕上がりを確認します。' : '制作権限のある方が操作できます。'}</small>
        </Row>
        {onOpenJourneyEnd && <button type="button" className="min-h-11 text-sm underline underline-offset-4" onClick={onOpenJourneyEnd}>語りの旅は終えました</button>}
      </div>}
      {!hasFamilyHeader && returnToFamilyHref && <div className="ah-rows"><Row icon={Users} href={returnToFamilyHref}>家族アプリへ</Row></div>}
      {invitationCards}
      {onOpenLineDelivery && <Group title="問いの受け取り"><Row icon={Mail} onClick={onOpenLineDelivery}>LINEでも問いを受け取る</Row></Group>}
      {(onOpenSettings || settingsActions.length > 0) && <footer className="ah-footer">
        {settingsActions.length > 0 ? <details className="ah-settings"><summary><Settings size={30} strokeWidth={1.4} aria-hidden="true" /><span>設定</span></summary><div className="ah-rows">{settingsActions.map(action => <Row key={action.label} icon={action.icon} onClick={action.onClick}>{action.label}</Row>)}</div></details>
          : <button type="button" onClick={onOpenSettings}><Settings size={30} strokeWidth={1.4} aria-hidden="true" /><span>設定</span></button>}
      </footer>}
      {onDevLogout && <button type="button" className="ah-dev" onClick={onDevLogout}>開発用ログアウト</button>}
    </div>
    {publishedBook && bookProjectId && <nav className="sm-home-nav" aria-label="公開後のメニュー">
      <button type="button" aria-current="page">ホーム</button>
      <button type="button" onClick={() => onOpenSeasonal?.('fragments')}>記憶のかけら</button>
    </nav>}
  </div>;
}
