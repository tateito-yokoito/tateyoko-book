import FamilyRecordPicker from './FamilyRecordPicker.jsx';
import { historicalDateLabel } from './lib/historicalDates.js';
import {BookParticipantEntry} from './BookParticipantRoles.jsx';
import {FamilyMemberRelative} from './FamilyChangeReview.jsx';
import FamilyPrivateNote from './FamilyPrivateNote.jsx';
import StudioPreparationNotice from './StudioPreparationNotice.jsx';
import FamilyBookShelfSharing from './FamilyBookShelfSharing.jsx';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, Ellipsis, LockKeyhole, Network, Plus, UserRound } from 'lucide-react';
import FamilyAvatar from './FamilyAvatar.jsx';
import { FamilyRecordEditor, FamilyRecordMetadata } from './FamilyRecordEditor.jsx';
import RelatedPeoplePicker from './RelatedPeoplePicker.jsx';
import FamilyRingContent from './FamilyRingContent.jsx';
import FamilyDemoRing from './FamilyDemoRing.jsx';
import { FamilyEventPhotoManager, FamilyTimelineGallery, FamilyTimelineViewer, FamilyTimelineThumbnails } from './FamilyTimelinePhotos.jsx';
import { addTimelineRecordMedia, timelinePhotosForEvent } from './lib/familyTimelinePhotos.js';
import WebBookCover, { applySampleWebBookCover, SAMPLE_WEB_BOOK_ID } from './WebBookCover.jsx';
import { personLifeCaption, personDateCaption } from './lib/personAge.js';
import { webBookFromShelfHref } from './lib/webBookEntry.js';
import './family-person-page.css';

const hasAnswer = row => Boolean(row.body || row.transcript_raw || row.media_count);
const timelineEventDate = ({ year, month, day, historicalDate }) => historicalDateLabel(historicalDate) || (year
  ? `${year}年${month ? `${month}月${day ? `${day}日` : ''}` : ''}` : '');

const bookDate = value => value ? new Intl.DateTimeFormat('ja-JP', {
  year: 'numeric', month: 'long', timeZone: 'Asia/Tokyo',
}).format(new Date(value)) : '';

function PublishedBookThumbnail({ book, supabaseClient, preloadedPublication = null }) {
  const [publication, setPublication] = useState(preloadedPublication);
  const [coverUrl, setCoverUrl] = useState('');
  useEffect(() => {
    let live = true;
    setPublication(preloadedPublication);
    setCoverUrl('');
    if (preloadedPublication) return undefined;
    (async () => {
      let accessToken = '';
      try { accessToken = JSON.parse(localStorage.getItem(`tateyoko.voice.${book.public_id}.access.v1`) || '{}').token || ''; }
      catch { /* The reader also treats an unreadable cached token as absent. */ }
      const { data, error } = await supabaseClient.functions.invoke('public-voice', {
        body: { publicId: book.public_id, accessToken },
      });
      if (!live || error || !data?.success || !data.publication) return;
      setPublication(data.publication);
      if (!data.publication.hasCover || book.public_id === SAMPLE_WEB_BOOK_ID) return;
      const asset = await supabaseClient.functions.invoke('public-voice', {
        body: { action: 'asset', publicId: book.public_id, kind: 'cover', accessToken },
      });
      if (live && !asset.error && asset.data?.success) setCoverUrl(asset.data.asset?.url || '');
    })().catch(() => {});
    return () => { live = false; };
  }, [book.public_id, supabaseClient, preloadedPublication]);
  const cover = applySampleWebBookCover(book.public_id,{
    title:book.title || '人生の物語', subtitle:book.subtitle || '', subjectName:book.subject_name || '', ...publication,
  });
  return <div className="fp-person-book-cover-art wb" role="img" aria-label={`${cover.title}の表紙`}>
    <div aria-hidden="true"><WebBookCover publication={cover} coverUrl={coverUrl}/></div>
  </div>;
}

function timelineEventPeople(event, people) {
  return event.relatedPersonIds?.map(id => people.find(person => person.id === id)?.display_name).filter(Boolean) || [];
}

function timelineLinkedRecords(photos) {
  return [...new Map(photos.flatMap(photo => {
    const id = photo.record?.id || photo.record_asset_id;
    return id ? [[id,photo.asset_type]] : [];
  }))];
}

function TimelineEventDetail({ event, people, client, mediaCache, mediaScope, returnLabel, onClose, onOpenMedia, onEdit, onOpenBirthRecord, onRegisterFuneral, birthActions }) {
  const title = useId();
  const heading = useRef(null);
  const relatedNames = timelineEventPeople(event,people);
  const photos = event.galleryPhotos || event.photos;
  useLayoutEffect(() => { heading.current?.focus({preventScroll:true}); }, []);
  return <main className="fp-person-page fp-event-detail-page" aria-labelledby={title}>
    <header className="fp-event-detail-nav">
      <button type="button" className="frs-back" onClick={onClose}><ChevronLeft aria-hidden="true"/>{returnLabel}</button>
      <span>出来事の詳細</span>
      {onEdit && <button type="button" className="fp-timeline-edit" onClick={onEdit}>編集</button>}
    </header>
    <article className="fp-event-detail-body">
      <time>{timelineEventDate(event) || '時期未登録'}{event.time && ` ${event.time}`}</time>
      <h1 id={title} ref={heading} tabIndex={-1}>{event.label}</h1>
      {relatedNames.length > 0 && <p className="fp-note">関連する人物 {relatedNames.join('、')}</p>}
      {event.sourcePersonId && onOpenBirthRecord && <button type="button" className="fp-outline"
        onClick={() => onOpenBirthRecord(event.sourcePersonId)}>本人の誕生の記録を見る</button>}
      {event.profileEvent === 'death-year' && onRegisterFuneral && <button type="button" className="fp-outline"
        onClick={onRegisterFuneral}>告別式などの出来事を登録</button>}
      {birthActions}
      {event.detail && <p className="fp-timeline-detail-note">{event.detail}</p>}
      {photos.length > 0 && <section aria-label="添付の写真・動画">
        <h2>添付の写真・動画</h2>
        <FamilyTimelineGallery mediaCache={mediaCache} mediaScope={mediaScope} client={client} photos={photos} onOpen={onOpenMedia}/>
      </section>}
    </article>
  </main>;
}

export default function FamilyPersonPage({ person, onMemberRelativeAdded, stories = [], bookStories = [], books = [], bookshelfAreaSharing, booksStatus = 'ready',
  memories = [], preparationState = null, onAddMemory = null, recordsPreview = false, recordsContent = null,
  initialTimelineEventId, initialStoryId, timelineRecords = [], mediaCache, timelineRecordsError = false, loadTimelineRecord, openTimelineRecordVideo, renderTimelineRecordEditor,
  timelinePhotos = [], timelinePhotoClient, timelinePhotosError = false, timelineRecordStore = null, attachmentSharingGroups = null, onUnlinkProfileRecord, hiddenBirthPersonIds = [], onSetBirthHidden, onLinkBirthRecords, canManageTimelineAttachments, timelineAreaSharing, timelinePublicationStatus,
  onSaveTimelinePhoto = null, onEditTimelineCaption, onRemoveTimelinePhoto,
  publishedPublication = null, publicDemo = false, demoPeople = [],
  visibleBookProjects = [], projectsStatus = 'ready',
  reprintNotice, onReprintBook,
  accountBookStarted = null,
  trialSavedNotice = false,
  facts = [], questions = [], activeTab = 'ring', onTabChange, onBack, onProfile, onOpenTree,
  childBirthMedia, timelinePeople = [], onOpenBirthRecord, onRegisterFuneral, onOpenStory, onTryFreeTrial = null, onAddFact, onEditFact, canEditFact, factEditor, factEditorId, onCloseFactEditor, onRetryBooks, supabaseClient, busy = false,
  backLabel = 'ホーム', entryOrigin = 'home', onOpenBook = null, onResumeBook = null, onInvitePerson = null,
  ringPreviewContent = null, ringStories = null, ringCanEdit = false, renderRingStorySharing, ringAreaSharing,
  onSaveRingStory = null, onDeleteRingStory = null, onLockRingStory = null, onLoadRingMedia = null, onRingUsage = null,
  onLoadRingListPhotos = null,
  onAddRingPhoto = null, onAddRingRecordPhotos = null, onAddRingVoice = null, onPolishRingStory = null }) {
  const [showQuestions, setShowQuestions] = useState(false);
  const [ringDetailOpen, setRingDetailOpen] = useState(false);
  const [showResumeDialog, setShowResumeDialog] = useState(false);
  const [eventBeingEdited, setEditingEvent] = useState(null);
  const editingEvent = preparationState ? null : eventBeingEdited;
  const [unlinkingProfileRecord, setUnlinkingProfileRecord] = useState(false);
  const [profileRecordError, setProfileRecordError] = useState('');
  const [linkedEditorId, setLinkedEditorId] = useState(null);
  const attachmentCloseGuard = useRef(null);
  const editorReturn = useRef(null);
  const readyFactEditor = useRef(false);
  const [eventDetail, setEventDetail] = useState(null);
  const eventReturn = useRef(null);
  const [timelineViewer, setTimelineViewer] = useState(null);
  const saved = stories.filter(hasAnswer);
  const savedCount = saved.length + bookStories.length;
  const publishedChapters = new Map();
  for (const item of (demoPeople.length ? [] : publishedPublication?.items || [])) {
    const title = item.chapterTitle || 'その他の語り';
    if (!publishedChapters.has(title)) publishedChapters.set(title, []);
    publishedChapters.get(title).push(item);
  }
  const timeline = addTimelineRecordMedia(
    facts.map(event => {
      const photos = [...timelinePhotosForEvent(timelinePhotos,event), ...(childBirthMedia?.get(event.sourcePersonId) || [])];
      return {...event,photos:[...new Map(photos.map(photo=>[photo.record_asset_id || photo.record?.id || photo.id,photo])).values()]};
    }),
    timelineRecords, loadTimelineRecord, openTimelineRecordVideo,
  );
  const photoEvents = recordsPreview ? [] : timeline.filter(event => (event.galleryPhotos || event.photos).length);
  const birthPerson = event => event.sourcePersonId || (event.profileEvent==='birth-year' ? person.id : null);
  const birthHidden = event => hiddenBirthPersonIds.includes(birthPerson(event));
  const visibleTimeline = timeline.filter(event => event.showInTimeline !== false && !birthHidden(event));
  const hiddenBirthEvents = timeline.filter(birthHidden);
  const [birthActionError,setBirthActionError] = useState('');
  const [birthPicker,setBirthPicker] = useState(false);
  const [birthActionBusy,setBirthActionBusy] = useState(false);
  const changeBirthVisibility = async (event, hidden) => {
    setBirthActionBusy(true);setBirthActionError('');
    try {
      await onSetBirthHidden(birthPerson(event),hidden);
      if (hidden) setEventDetail(null);
    } catch { setBirthActionError('年表の表示設定を保存できませんでした。'); }
    finally { setBirthActionBusy(false); }
  };
  const photoEvent = timeline.find(event => event.id === editingEvent?.id);
  const detailEvent = !preparationState && eventDetail?.tab === activeTab && timeline.find(event => event.id === eventDetail.id);
  const openEventDetail = (id,trigger) => {
    eventReturn.current = {trigger,scroll:window.scrollY};
    setEventDetail({id,tab:activeTab});
  };
  useLayoutEffect(() => {
    if (detailEvent) window.scrollTo(0,0);
    else if (eventReturn.current) {
      const {trigger,scroll} = eventReturn.current;
      eventReturn.current = null;
      window.scrollTo(0,scroll);
      trigger?.focus({preventScroll:true});
    }
  }, [detailEvent?.id]);
  const initialEvent = !preparationState && timeline.find(event => initialTimelineEventId &&
    (event.id === initialTimelineEventId || event.mergedFactIds?.includes(initialTimelineEventId)));
  useEffect(() => {
    if (initialEvent && activeTab === 'timeline') openEventDetail(initialEvent.id);
  }, [initialEvent?.id, initialTimelineEventId, activeTab]);
  const galleryEvent = !preparationState && timeline.find(event => event.id === timelineViewer?.eventId);
  const { age, status } = personLifeCaption(person);
  const birthDate = personDateCaption(person, 'birth', 'long');
  const deathDate = personDateCaption(person, 'death', 'long');
  const purchasedProject = visibleBookProjects.find(project =>
    ['paid','zero_paid','gifted','legacy'].includes(project.access_status));
  const producingProject = visibleBookProjects.find(project => project.productionPhase === 'producing');
  const confirmedProject = visibleBookProjects.find(project => project.productionPhase === 'confirmed');
  const resume = producingProject && onResumeBook
    ? () => onResumeBook(producingProject.id) : null;
  const showProductionStatus = person.book_in_production === true && !resume;
  const familyJoined = person.family_joined === true;
  const canEditEvent = item => !item.fromRecord && onEditFact && (!canEditFact || canEditFact(item.id)) && !item.profileEvent;
  const canManagePhotos = item => !item.fromRecord && onSaveTimelinePhoto &&
    (!canManageTimelineAttachments || canManageTimelineAttachments(item));
  const closeEvent = () => setEventDetail(null);
  const linkedRecords = item => renderTimelineRecordEditor && item ? timelineLinkedRecords(item.galleryPhotos || item.photos) : [];
  const hasEditor = item => !item.sourcePersonId && (canEditEvent(item) || canManagePhotos(item) || linkedRecords(item).length > 0);
  const openEditor = async (item, trigger) => {
    if (busy || (factEditor && !onCloseFactEditor())) return;
    editorReturn.current = {trigger, scroll:window.scrollY};
    readyFactEditor.current = false;
    setLinkedEditorId(null);
    setProfileRecordError('');
    const editFact = Boolean(canEditEvent(item));
    setEditingEvent({id:item.id, editFact, loading:editFact});
    if (editFact && !await onEditFact(item.id)) {
      setEditingEvent(current => current && {...current, loading:false, failed:true});
    }
  };
  const closeEditor = () => {
    if (busy || unlinkingProfileRecord || (editingEvent.loading && factEditorId !== editingEvent.id) || attachmentCloseGuard.current?.() === false) return;
    if (editingEvent.editFact && !onCloseFactEditor()) return;
    setEditingEvent(null);
  };
  useEffect(() => {
    if (!editingEvent?.editFact) return;
    if (factEditorId === editingEvent.id) readyFactEditor.current = true;
    else if (readyFactEditor.current) setEditingEvent(null);
  }, [editingEvent, factEditorId]);
  useLayoutEffect(() => {
    if (editingEvent) window.scrollTo(0,0);
    else if (editorReturn.current) {
      const {trigger,scroll} = editorReturn.current;
      editorReturn.current = null;
      window.scrollTo(0,scroll);
      trigger?.focus({preventScroll:true});
    }
  }, [editingEvent?.id]);

  const editLinks = linkedRecords(photoEvent);
  const recordEditorId = linkedEditorId || (photoEvent?.fromRecord ? editLinks[0]?.[0] : null);
  const manageAttachments = photoEvent && canManagePhotos(photoEvent);
  const attachments = manageAttachments && <FamilyEventPhotoManager key={photoEvent.id} client={timelinePhotoClient}
    event={photoEvent} onSavePhoto={onSaveTimelinePhoto} allowAdd={!editingEvent.editFact}
    recordStore={timelineRecordStore} personId={person.id} closeGuard={attachmentCloseGuard}
    sharingGroups={photoEvent.profileEvent ? attachmentSharingGroups : null}
    onOpen={(photoId,trigger) => setTimelineViewer({eventId:photoEvent.id,photoId,trigger,source:'editor'})}
    onEditCaption={onEditTimelineCaption} onRemovePhoto={onRemoveTimelinePhoto}/>;
  const attachLinks = editLinks.filter(([id]) => !manageAttachments || !photoEvent.photos.some(photo => photo.record_asset_id === id));
  const unlinkProfileRecord = async id => {
    const shared = birthPerson(photoEvent);
    if (!window.confirm(shared
      ? 'この出来事から写真・動画を外しますか？ 同じ誕生を表示している年表すべてから外れます。写真・動画は記録に残ります。'
      : 'この出来事から添付を外しますか？ 写真・動画は記録に残ります。')) return;
    setUnlinkingProfileRecord(true);
    setProfileRecordError('');
    try { await onUnlinkProfileRecord(photoEvent,id); }
    catch { setProfileRecordError('添付を外せませんでした。'); }
    finally { setUnlinkingProfileRecord(false); }
  };
  const recordLinks = (photoEvent?.fromRecord && attachLinks.length === 1 ? [] : attachLinks).map(([id,kind],index) =>
    <div key={id} className="frs-save-actions">
      <button type="button" className="frs-secondary" disabled={unlinkingProfileRecord} onClick={() => setLinkedEditorId(id)}>
        {attachLinks.length > 1 ? `${index + 1}件目の` : ''}{kind === 'video' ? '動画' : '写真'}の記録を開く
      </button>
      {photoEvent.profileEvent && manageAttachments && onUnlinkProfileRecord && <button type="button" className="frs-secondary"
        disabled={unlinkingProfileRecord} onClick={() => void unlinkProfileRecord(id)}>添付を外す</button>}
    </div>);
  const mediaViewer = galleryEvent && <FamilyTimelineViewer mediaCache={mediaCache} mediaScope={person.id} client={timelinePhotoClient} label={galleryEvent.label}
    photos={timelineViewer.source === 'editor' ? galleryEvent.photos : galleryEvent.galleryPhotos || galleryEvent.photos}
    initialPhotoId={timelineViewer.photoId} returnFocus={timelineViewer.trigger}
    returnLabel={{records:'記録へ戻る',detail:'出来事の詳細へ戻る',editor:'編集へ戻る'}[timelineViewer.source]}
    onClose={() => setTimelineViewer(null)}/>;
  return <>
  <main hidden={Boolean(detailEvent || editingEvent)} className={`fp-person-page${ringDetailOpen && activeTab === 'ring' ? ' fp-person-page-detail' : ''}`}>
    <header className="fp-person-topbar">
      <button type="button" onClick={onBack} aria-label={`${backLabel}へ戻る`}><ChevronLeft/><span>{backLabel}</span></button>
      {ringDetailOpen && activeTab === 'ring' ? <span className="fp-person-compact-identity"><span className="fp-person-compact-avatar"><FamilyAvatar person={person}/></span><strong>{person.display_name}</strong></span> : <strong>人物ページ</strong>}
      {onOpenTree && !(ringDetailOpen && activeTab === 'ring') ? <button type="button" className="fp-person-tree"
        onClick={onOpenTree} aria-label={`${person.display_name}さんを中心に家系図を開く`}><Network aria-hidden="true"/>家系図</button> : <span aria-hidden="true"/>}
    </header>
    <div className="fp-person-sidebar">
    <section className="fp-person-intro">
      <div className="fp-person-portrait" aria-label={person.portrait_url ? undefined : '人物写真未登録'}>
        <FamilyAvatar person={person}/>
      </div>
      <div className="fp-person-intro-copy">
        <div className="fp-person-name-line"><h1>{person.display_name}</h1>
          {(age || status) && <span className="fp-person-age">{age || status}</span>}</div>
        {(birthDate || deathDate) && <p className="fp-person-dates">
          {birthDate ? `${birthDate} 生まれ` : '生年未登録'}
          {deathDate && <><br/>{deathDate} 逝去</>}
        </p>}
        {person.notes && <p className="fp-person-bio">{person.notes}</p>}
        {showProductionStatus && <p className="fp-person-dates">BOOK制作中</p>}
      </div>
      {(onProfile || familyJoined) && <div className="fp-person-profile-actions">
        {onProfile && <button type="button" className="fp-person-profile" onClick={onProfile} aria-label="基本情報を見る・編集する"><UserRound aria-hidden="true"/><span>編集</span></button>}
        {familyJoined && <span className="fp-person-participation">参加済み</span>}
      </div>}
    </section>
    {onMemberRelativeAdded && <FamilyMemberRelative key={person.id} client={supabaseClient} person={person} onAdded={onMemberRelativeAdded}/>}
    {!publicDemo && supabaseClient && !person.profile_read_only && <FamilyPrivateNote key={person.id} client={supabaseClient} personId={person.id}/>}
    {onInvitePerson && !familyJoined && <div className="fp-book-preview-entry">
      <button type="button" onClick={onInvitePerson}>本人を招待<ChevronRight aria-hidden="true"/></button>
    </div>}
    {booksStatus === 'ready' && books.length > 1 && <div className="fp-book-preview-entry">
      <button type="button" onClick={() => onTabChange('books')}>本棚でBOOKを選ぶ<ChevronRight aria-hidden="true"/></button>
    </div>}
    {booksStatus === 'ready' && books.length === 1 && <div className="fp-book-preview-entry">
      <button type="button" onClick={() => onTabChange('books')}>完成したBOOKを見る<ChevronRight aria-hidden="true"/></button>
    </div>}
    {booksStatus === 'ready' && projectsStatus === 'ready' && resume && <div className="fp-book-preview-entry">
      <button className="fp-book-preview-button" type="button" onClick={() => setShowResumeDialog(true)}>BOOK制作を再開する<ChevronRight aria-hidden="true"/></button>
    </div>}
    {onOpenBook && !showProductionStatus && booksStatus === 'ready' && projectsStatus === 'ready' && !books.length && !purchasedProject && <div className="fp-book-preview-entry">
      <button type="button" onClick={() => onOpenBook('person')}>この人の人生を本にする<ChevronRight aria-hidden="true"/></button>
    </div>}
    </div>
    <div className="fp-person-desktop-main">
    {preparationState ? <section className="fp-person-content fp-person-story-empty" aria-live="polite">
      {preparationState === 'preparing' ? <StudioPreparationNotice heading="h2"/>
        : <p>{preparationState === 'error' ? '制作状況を確認できませんでした。画面を開き直してください。' : '制作状況を確認しています…'}</p>}
    </section> : <>
    <div className="fp-person-tabs" role="tablist" aria-label="人物ページ">
      {(recordsPreview ? [['memories','記録'],['timeline','年表'],['ring','年輪'],['books','本棚']]
        : [['ring','年輪'],['books','本棚'],['memories','思い出'],['timeline','年表']]).map(([key,label]) =>
        <button type="button" key={key} role="tab" aria-selected={activeTab===key}
          onClick={() => { setRingDetailOpen(false); onTabChange(key); }}>{label}</button>)}
    </div>
    {activeTab === 'ring' && <section className="fp-person-content" role="tabpanel">
      {!ringDetailOpen && ringAreaSharing}
      {trialSavedNotice && <p className="fp-person-trial-saved" role="status">あなたの３つの物語が年輪に追加されました。</p>}
      {!ringDetailOpen && !publicDemo && accountBookStarted === false && booksStatus === 'ready' &&
        projectsStatus === 'ready' && !books.length && !purchasedProject && !producingProject &&
        !confirmedProject && !person.book_in_production && ringCanEdit && onTryFreeTrial &&
        <div className="fp-person-trial-cards">
          <aside className="fp-person-trial-card" aria-label="無料３問のご案内">
            <p>質問に、つぶやく・書き込むだけ。<br/>甦る情景、<wbr/>時を超えた発見をお楽しみください。</p>
            <button type="button" onClick={() => onTryFreeTrial(person.id)}>
              無料３問を試す <ChevronRight aria-hidden="true"/>
            </button>
          </aside>
          <aside className="fp-person-trial-card fp-person-trial-card--book" aria-label="BOOKのご案内">
            <p><strong>ここまで</strong>を振り返り、<strong>ここから</strong>を描く一冊。<br/>完成後も<strong>年輪</strong>に、<wbr/>語りを重ね続けていくことができます。</p>
            <a href="https://www.tateito-yokoito.jp/" target="_blank" rel="noopener noreferrer">
              <span><strong>たて糸♾️よこ糸BOOK</strong>を見る</span> <ChevronRight aria-hidden="true"/>
            </a>
          </aside>
        </div>}
      {ringPreviewContent || (publicDemo && demoPeople.length > 0 && publishedPublication && <FamilyDemoRing
        publication={publishedPublication} person={person} people={demoPeople} client={supabaseClient}
        onDetailChange={setRingDetailOpen} initialStoryId={initialStoryId} localStories={ringStories || []}
        canEdit={ringCanEdit} onSave={onSaveRingStory} onLock={onLockRingStory} onDelete={onDeleteRingStory}
        onLoadLocalMedia={onLoadRingMedia} onLoadLocalPhotos={onLoadRingListPhotos}
        onAddPhoto={onAddRingPhoto}/>) || (ringStories && <FamilyRingContent key={`ring-stories:${person.id}`} stories={ringStories} initialStoryId={initialStoryId}
        onDetailChange={setRingDetailOpen} onUsage={onRingUsage}
        canEdit={ringCanEdit} onSave={onSaveRingStory} onDelete={onDeleteRingStory}
        onLock={onLockRingStory} onLoadMedia={onLoadRingMedia} renderStorySharing={renderRingStorySharing}
        onLoadListPhotos={onLoadRingListPhotos}
        onAddPhoto={onAddRingPhoto} onAddRecordPhotos={onAddRingRecordPhotos} recordStore={timelineRecordStore} personId={person.id}
        onAddVoice={onAddRingVoice}
        onPolish={onPolishRingStory}
        onAddStory={purchasedProject ? onOpenStory : null} questions={questions}/>) || <>
      <h2>年輪</h2><p className="fp-person-section-note">人生の語りを、少しずつ残していく場所です。</p>
      {!questions.length && !savedCount ? <div className="fp-person-story-empty">年輪の体験は、次の段階で公開します。</div>
      : savedCount ? <div className="fp-person-stories">{saved.map(row =>
        <button type="button" className="fp-person-story" key={row.id}
          onClick={() => onOpenStory(questions[row.question_slot-1])}>
          <BookOpen aria-hidden="true"/><span><strong>{row.visibility === 'private' && <LockKeyhole size={13} aria-label="自分だけ"/>}{row.question_text}</strong></span><ChevronRight aria-hidden="true"/>
        </button>)}{bookStories.map(row =>
        <button type="button" className="fp-person-story" key={`book-${row.id}`}
          onClick={() => onResumeBook?.(row.book_project_id)}
          aria-label={`${row.question_text}。BOOK制作で開く`}>
          <BookOpen aria-hidden="true"/><span><strong>{row.visibility === 'private' && <LockKeyhole size={13} aria-label="自分だけ"/>}{row.question_text}</strong><small className="fp-person-story-excerpt">{row.body}</small></span><ChevronRight aria-hidden="true"/>
        </button>)}</div> : <div className="fp-person-story-empty">まだ語りはありません。<br/>声・文章・写真から、好きな方法で始められます。</div>}
      {questions.length > 0 && <button type="button" className="fp-person-add-story" onClick={() => setShowQuestions(current => !current)}>
        <Plus aria-hidden="true"/>{savedCount ? '新しい語りを追加する' : '最初の語りを残す'}</button>}
      {questions.length > 0 && showQuestions && <div className="fp-person-questions" aria-label="無料3問">
        {questions.map(question => <button type="button" key={question.id} disabled={busy}
          onClick={() => onOpenStory(question)}>{question.slot}問目：{question.text}<ChevronRight aria-hidden="true"/></button>)}
        <p>質問文は暫定です。</p>
      </div>}
      {publishedChapters.size > 0 && <section className="fp-published-ring" aria-label="完成BOOKから残された語り">
        <h2>完成BOOKから</h2>
        <p className="fp-person-section-note">完成したBOOKの語りを、テーマごとに振り返れます。</p>
        {[...publishedChapters].map(([title, items]) => <details className="fp-published-chapter" key={title}>
          <summary><span>{title}</span><small>{items.length}つの語り</small></summary>
          <div className="fp-published-chapter-stories">{items.map(item => <details key={item.order}>
            <summary>{item.question || '人生の語り'}</summary>
            {item.transcript && <p>{item.transcript}</p>}
            {(item.audio?.length > 0 || item.photos?.length > 0) &&
              <small>{item.audio?.length > 0 ? '声' : ''}{item.audio?.length > 0 && item.photos?.length > 0 ? '・' : ''}{item.photos?.length > 0 ? '写真' : ''}はWebブックで見られます。</small>}
          </details>)}</div>
        </details>)}
        <a href={`/?voice=${encodeURIComponent(books[0].public_id)}&demo_return=books`}>完成Webブックを開く<ChevronRight aria-hidden="true"/></a>
      </section>}
      </>}
    </section>}
    {activeTab === 'books' && <section className="fp-person-content" role="tabpanel">
      <h2>この人のBOOK</h2>{bookshelfAreaSharing}
      {import.meta.env.VITE_PUBLIC_TEST_MODE==='true' && supabaseClient && !publicDemo && visibleBookProjects.filter(project=>project.productionPhase==='producing').map(project=><section key={project.id}>
        {visibleBookProjects.length>1 && <strong>{project.title}</strong>}
        <BookParticipantEntry client={supabaseClient} projectId={project.id}/>
      </section>)}
      {reprintNotice && <p className="fp-note" role="status">{reprintNotice}</p>}
      {booksStatus === 'loading' ? <p className="fp-person-story-empty" role="status">本棚を読み込んでいます。</p>
        : booksStatus === 'error' ? <div className="fp-person-story-empty" role="alert">本棚を読み込めませんでした。<button type="button" onClick={onRetryBooks}>もう一度試す</button></div>
        : books.length ? <div className="fp-person-books">{books.map(book =>
          <article className="fp-person-book" key={book.publication_id}>
            <PublishedBookThumbnail book={book} supabaseClient={supabaseClient}
              preloadedPublication={book.public_id === SAMPLE_WEB_BOOK_ID ? publishedPublication : null}/>
            <div className="fp-person-book-copy"><strong>{book.title || '人生の物語'}</strong>
              {book.subtitle && <small>{book.subtitle}</small>}
              {book.published_at && <time>{bookDate(book.published_at)} 公開</time>}
              <a href={webBookFromShelfHref(book.public_id, person, publicDemo)}>
                Webブックを読む<ChevronRight aria-hidden="true"/></a>
              {book.can_set_family_scope && <FamilyBookShelfSharing client={supabaseClient}
                publicationId={book.publication_id}/>}
              {onReprintBook && visibleBookProjects.some(project => project.id === book.book_project_id && project.mayReprint) &&
                <button type="button" className="fp-person-add-story" onClick={() => onReprintBook(book)}>増刷する</button>}
            </div>
          </article>)}</div>
          : <div className="fp-person-story-empty">{confirmedProject ? 'BOOKの仕上がりを確認しています。完成すると、ここで読めるようになります。'
            : resume ? '制作中のBOOKがあります。上の「BOOK制作を再開する」から続きを開けます。'
              : showProductionStatus ? '完成したBOOKはここに表示されます。'
              : purchasedProject ? '購入済みのBOOKの状況を確認しています。' : '完成したBOOKはまだありません。これから、この人の物語を一冊にしていけます。'}
              {!purchasedProject && !showProductionStatus && projectsStatus === 'ready' && onOpenBook && <button type="button" className="fp-person-add-story" onClick={() => onOpenBook('books')}>人生のBOOKについて見る<ChevronRight aria-hidden="true"/></button>}
            </div>}
      {books.length > 0 && onOpenBook && <a className="fp-person-add-story" href="/contact/">別のBOOK制作を相談する</a>}
    </section>}
    {activeTab === 'memories' && <section className="fp-person-content" role="tabpanel">
      {(typeof recordsContent === 'function' ? recordsContent(openEventDetail) : recordsContent) || <h2>写真と思い出</h2>}
      {!recordsPreview && timelinePhotosError && <p className="fp-note" role="status">年表の添付を読み込めませんでした。</p>}
      {photoEvents.length > 0 && <div className="fp-person-memories">{photoEvents.map(event =>
        <article className="fp-person-memory fp-event-memories" key={event.id}>
          <header className="fp-event-memory-heading">
            <button type="button" className="fp-event-memory-link" onClick={e => openEventDetail(event.id,e.currentTarget)}
              aria-label={event.label + 'の詳細を開く'}>
              <strong>{event.label}</strong>{event.year && <time>{timelineEventDate(event)}</time>}
              <ChevronRight size={17} aria-hidden="true"/>
            </button>
          </header>
          <FamilyTimelineGallery mediaCache={mediaCache} mediaScope={person.id} client={timelinePhotoClient} photos={event.galleryPhotos || event.photos}
            onOpen={(photoId,trigger) => setTimelineViewer({eventId:event.id,photoId,trigger,source:'records'})}/>
        </article>)}</div>}
      {memories.length ? <div className="fp-person-memories">{memories.map(item =>
        <article className="fp-person-memory" key={item.id}>
          <img src={item.photo_url} alt={item.title || '思い出の写真'}/>
          <div>{item.event_date && <time>{item.event_date}</time>}
            {item.title && <strong>{item.title}</strong>}
            {item.comment && <p>{item.comment}</p>}</div>
        </article>)}</div>
        : !recordsPreview && !photoEvents.length && !timelinePhotosError && <div className="fp-person-story-empty">年表に添えた写真や動画を、ここからも見返せます。</div>}
      {onAddMemory && <button type="button" className="fp-person-add-story" onClick={onAddMemory}>
        <Plus aria-hidden="true"/>写真と思い出を残す</button>}
    </section>}
    {activeTab === 'timeline' && <section className="fp-person-content" role="tabpanel">
      {timelineAreaSharing || <h2>人生の年表</h2>}
      {timelinePublicationStatus}
      {(timelinePhotosError || timelineRecordsError) && <p className="fp-note" role="status">年表の添付を読み込めませんでした。</p>}
      {visibleTimeline.length ? <div className="fp-person-timeline">{visibleTimeline.map(item => {
        const galleryPhotos = item.galleryPhotos || item.photos;
        const relatedNames = timelineEventPeople(item,timelinePeople);
        return <article key={item.id} className="fp-person-event">
          <div className="fp-timeline-event-row">
            <button type="button" className="fp-timeline-event-text" aria-label={item.label + 'の詳細を開く'}
              onClick={event => openEventDetail(item.id,event.currentTarget)}>
              <time>{timelineEventDate(item) || '時期未登録'}{item.time && ` ${item.time}`}</time>
              <strong>{item.label}</strong>
            </button>
            {galleryPhotos.length > 0 && <FamilyTimelineThumbnails mediaCache={mediaCache} mediaScope={person.id} client={timelinePhotoClient}
              photos={galleryPhotos} onOpen={(photoId,trigger) => setTimelineViewer({eventId:item.id,photoId,trigger})}/>}
            {hasEditor(item) && <button type="button" className="fp-timeline-edit" aria-label={item.label + 'を編集'}
              onClick={event => void openEditor(item,event.currentTarget)}><Ellipsis size={20} aria-hidden="true"/></button>}
          </div>
          {relatedNames.length > 0 && <p className="fp-note">関連する人物 {relatedNames.join('、')}</p>}
          {item.detail && <p>{item.detail}</p>}
        </article>;
      })}</div> : <div className="fp-person-story-empty">生まれた年や家族との出来事から、年表が育っていきます。<br/>思い出したことから少しずつ残せます。</div>}
      {onSetBirthHidden && hiddenBirthEvents.length > 0 && <details className="fp-note">
        <summary>この年表で非表示の出来事</summary>
        {hiddenBirthEvents.map(item=><p key={item.id}>{item.label} <button type="button" className="frs-secondary"
          disabled={birthActionBusy} onClick={()=>void changeBirthVisibility(item,false)}>この年表に再表示する</button></p>)}
      </details>}
      {birthActionError && !detailEvent && <p role="alert" className="fp-error">{birthActionError}</p>}
      {!editingEvent && factEditor?.({})}
      {!factEditor && onAddFact && <button type="button" className="fp-person-add-story" onClick={onAddFact}><Plus aria-hidden="true"/>出来事を登録する</button>}
    </section>}
    </>}
    {showResumeDialog && <div className="fp-resume-dialog-backdrop" onClick={() => setShowResumeDialog(false)}>
      <section className="fp-resume-dialog" role="dialog" aria-modal="true" aria-labelledby="fp-resume-dialog-title"
        onClick={event => event.stopPropagation()}>
        <h2 id="fp-resume-dialog-title">BOOK制作を再開しますか？</h2>
        <p>別ウィンドウでBOOK制作ホームを開きます。</p>
        <div className="fp-resume-dialog-actions">
          <button type="button" onClick={() => { setShowResumeDialog(false); resume?.(); }}>はい</button>
          <button type="button" onClick={() => setShowResumeDialog(false)}>戻る</button>
        </div>
      </section>
    </div>}
    </div>
  </main>
  <div hidden={Boolean(editingEvent)}>{detailEvent && <TimelineEventDetail mediaCache={mediaCache} mediaScope={person.id} event={detailEvent} people={timelinePeople} client={timelinePhotoClient}
    birthActions={birthPerson(detailEvent) && <div className="frs-save-actions">
      {onSetBirthHidden && <button type="button" className="frs-secondary" disabled={birthActionBusy}
        onClick={()=>void changeBirthVisibility(detailEvent,true)}>この年表で非表示にする</button>}
      {onLinkBirthRecords && detailEvent.profileEvent==='birth-year' && timelineRecordStore && <button type="button" className="frs-secondary"
        onClick={()=>setBirthPicker(true)}>記録から写真を添える</button>}
      {onUnlinkProfileRecord && !publicDemo && (detailEvent.galleryPhotos || detailEvent.photos).filter(photo=>photo.profile_record_link)
        .map((photo,index)=><button type="button" key={photo.record_asset_id} className="frs-secondary" disabled={birthActionBusy}
          onClick={async ()=>{
            if(!window.confirm('この出来事から写真・動画を外しますか？ 同じ誕生を表示している年表すべてから外れます。写真・動画は記録に残ります。'))return;
            setBirthActionBusy(true);setBirthActionError('');
            try { await onUnlinkProfileRecord(detailEvent,photo.record_asset_id); }
            catch { setBirthActionError('この出来事から添付を外せませんでした。'); }
            finally {setBirthActionBusy(false);}
          }}>{index+1}件目の添付をこの出来事から外す</button>)}
      {birthActionError && <p role="alert" className="fp-error">{birthActionError}</p>}
      {birthPicker && <FamilyRecordPicker store={timelineRecordStore} personId={person.id} onlyRelated kind="photo"
        excludedIds={new Set((detailEvent.galleryPhotos || detailEvent.photos).map(photo=>photo.record_asset_id).filter(Boolean))}
        max={Math.max(0,10-(detailEvent.galleryPhotos || detailEvent.photos).length)}
        onClose={()=>setBirthPicker(false)} onAdd={async items=>{await onLinkBirthRecords(items);setBirthPicker(false);}}/>}
    </div>}
    onOpenBirthRecord={onOpenBirthRecord} onRegisterFuneral={onRegisterFuneral && (() => {
      if (!onRegisterFuneral()) return;
      eventReturn.current = null;
      setEventDetail(null);
    })}
    returnLabel={activeTab === 'memories' ? '記録へ戻る' : '年表へ戻る'} onClose={closeEvent}
    onOpenMedia={(photoId,trigger) => setTimelineViewer({eventId:detailEvent.id,photoId,trigger,source:'detail'})}
    onEdit={hasEditor(detailEvent) ? event => void openEditor(detailEvent,event.currentTarget) : null}/>}</div>
  {editingEvent && <main className="fp-person-page fp-event-detail-page" aria-label="出来事を編集">
    <header className="fp-event-detail-nav">
      <button type="button" className="frs-back" onClick={closeEditor}
        disabled={busy || (editingEvent.loading && factEditorId !== editingEvent.id)}><ChevronLeft aria-hidden="true"/>戻る</button>
      <span>出来事を編集</span>
    </header>
    <div className="fp-event-detail-body fp-timeline-edit-body">
      {editingEvent.failed ? <p role="alert">出来事を読み込めませんでした。開き直してください。</p>
        : !photoEvent ? <p role="status">出来事を表示できません。</p> : <>
          {!photoEvent.fromRecord && <div hidden={Boolean(recordEditorId)}>
            {editingEvent.editFact ? (factEditorId === editingEvent.id ? factEditor({
              attachments,
              savedPhotos:photoEvent.galleryPhotos || photoEvent.photos,
              beforeSubmit:event => {
                if (attachmentCloseGuard.current?.() === false) {
                  event.preventDefault();
                  event.stopPropagation();
                }
              },
            }) : <p role="status">出来事を読み込んでいます…</p>) : <div className="frs">
              <FamilyRecordEditor onSubmit={event => event.preventDefault()}>
                {attachments}
                {photoEvent.profileEvent === 'birth-year' ? <div className="frs-people">
                  <p>関連する人物</p>
                  <div className="frs-picked">
                    {[person.display_name,...timelineEventPeople(photoEvent,timelinePeople)].map((name,index) =>
                      <span key={index}>{name}</span>)}
                  </div>
                  <p className="frs-help">家系図で確認済みの親子関係から、親の年表にも表示されます。</p>
                </div> : <RelatedPeoplePicker center={person} people={timelinePeople} relations={[]} groups={[]} selected={[person.id]} disabled compact/>}
                <FamilyRecordMetadata value={{title:photoEvent.label,year:photoEvent.year,month:photoEvent.month,day:photoEvent.day}}
                  titleLabel="出来事名" readOnly captionLabel={null}/>
                {photoEvent.profileEvent && <p className="frs-help">日付は人物の基本情報から変更できます。</p>}
              </FamilyRecordEditor>
            </div>}
          </div>}
          {recordEditorId && renderTimelineRecordEditor(recordEditorId, () => {
            if (photoEvent.fromRecord) setEditingEvent(null);
            else setLinkedEditorId(null);
          })}
          {linkedEditorId && !photoEvent.fromRecord
            ? <button type="button" className="frs-secondary" onClick={() => setLinkedEditorId(null)}>添付一覧へ戻る</button>
            : recordLinks}
          {profileRecordError && <p role="alert" className="fp-error">{profileRecordError}</p>}
        </>}
    </div>
  </main>}
  {mediaViewer}
  </>;
}
