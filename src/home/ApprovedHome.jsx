import React, { useState } from 'react';
import JourneyGuideGate from '../JourneyGuideGate.jsx';
import { ArrowRight, ChevronRight, Image, List, Files, BookOpen, Users, Mail, Settings, Video } from 'lucide-react';
import { useDailySky } from './useDailySky.js';
import { countAnsweredStories, countAnsweredStoryThemes } from '../lib/storyPages.js';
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
  bookProjectId, supabaseClient, onOpenSeasonal, returnToFamilyHref }) {
  const liveSky = useDailySky('home', Boolean(skyOverride)), sky = skyOverride || liveSky, [failedSrc, setFailedSrc] = useState(null);
  const count = countAnsweredStories(questionSet);
  const themeCount = countAnsweredStoryThemes(questionSet);
  const unviewedCount = storyRequestSummary?.unviewedCount || 0;
  const includedCount = storyRequestSummary?.includedCount || 0;
  const contributorCount = storyRequestSummary?.contributorCount || 0;
  const contributionBadge = unviewedCount ? `未確認${unviewedCount}件`
    : includedCount && contributorCount ? `採用${includedCount}件／${contributorCount}人` : `採用${includedCount}件`;
  const heading = homeQuestionHeading(questionSet, currentIndex, themeProgress);
  const canCreate = bookPhase === 'editing';
  const canReview = bookPhase === 'review';
  const publishedBook = bookPhase === 'published';
  return <div className="approved-home">
    <div className="ah-sky" data-sky={sky?.id || 'fallback'}>
      {sky && sky.src !== failedSrc && <img src={sky.src} style={{objectPosition:sky.homeObjectPosition, '--sky-phone-position':sky.homeObjectPosition, '--sky-pc-position':sky.pcHomeObjectPosition || sky.homeObjectPosition}} alt="" width="960" height="640" fetchPriority="high" onError={() => setFailedSrc(sky.src)} />}
    </div>
    <div className="ah-content">
      {publishedBook && bookProjectId && <SeasonalHomeCards
        client={supabaseClient} projectId={bookProjectId} onOpen={onOpenSeasonal}
        onShelf={() => window.location.assign(returnToFamilyHref || '/app?tab=books')} />}
      {canCreate && (heading || !supportedActions || supportedActions.record) && <section className="ah-journey" aria-label="現在のテーマと次の問い">
        {heading && <div className="ah-theme"><span>{heading.eyebrow}</span>{heading.progress && <span className="ah-trial-progress">{heading.progress}</span>}<h1>{heading.title}</h1></div>}
        {(!supportedActions || supportedActions.record) && <button type="button" className="ah-primary" onClick={onStartTalking}>次の問いに語る<ArrowRight size={19} aria-hidden="true" /></button>}
      </section>}
      {canCreate && (!supportedActions || supportedActions.photo || supportedActions.questionList || supportedActions.video) && <div className="ah-rows">{(!supportedActions || supportedActions.photo) && <Row icon={Image} onClick={onStartPhotoStory}>写真から語る</Row>}{supportedActions?.video && <Row icon={Video} onClick={onStartVideoStory}>動画で語る</Row>}{(!supportedActions || supportedActions.questionList) && <Row icon={List} onClick={onOpenQuestionLibrary}>問いの一覧</Row>}</div>}
      {(canCreate || canReview) && (!supportedActions || supportedActions.stories || supportedActions.book) && <Group title={canReview ? "仕上がりを確認しています" : "これまでの語り"}>{canCreate && (!supportedActions || supportedActions.stories) && <Row icon={Files} badge={`${count}件／${themeCount}テーマ`} onClick={onOpenStoryPages}>語りを見る</Row>}{canCreate && !supportedActions && canOpenThemeMemories && <Row icon={Users} badge={contributionBadge} attention={unviewedCount > 0} onClick={onOpenThemeMemories}>大切な人からの語り</Row>}{(!supportedActions || supportedActions.book) && <Row icon={BookOpen} onClick={onOpenBookBuilder}>本に仕上げる</Row>}</Group>}
      {returnToFamilyHref && <div className="ah-rows"><Row icon={Users} href={returnToFamilyHref}>家族アプリへ</Row></div>}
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
