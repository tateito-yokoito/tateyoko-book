import { retryFamilyRead, readHomeRoster } from './lib/familyHomeReads.js';
import { watchFamilyLogin } from './lib/loginFeedback.js';
import { interviewRing, mergeInterviewRing } from './lib/privateInterviewRing.js';
import { isStudioPreparing } from './StudioPreparationNotice.jsx';
import {unionFields,supportsUnionDetails} from './lib/treeUnion.js';
import {attachPersonalAudio} from './lib/familyPlaceData.js'
import {TimelinePublicationInbox,useFamilyTimelinePublication} from './FamilyTimelinePublication.jsx';
import { bookNenrinSharingEnabled } from './BookNenrinSharing.jsx';
import RelatedPeoplePicker from './RelatedPeoplePicker.jsx';
import { measureFamilyUsage } from './lib/familyUsage.js';
import TsumugiDemoPublication from './TsumugiDemoPublication.jsx';
import { deleteEditableBookStory } from './lib/deleteBookStory.js';
import BookLoading from './BookLoading.jsx';
import FamilyPortraitField from './FamilyPortraitField.jsx';
import FamilyGroupSetup from './FamilyGroupSetup.jsx';
import FamilyProfileFields, { FamilyGroupProfileDetails } from './FamilyProfileFields.jsx';
import FamilyProfileEditor from './FamilyProfileEditor.jsx';
import FamilyStoryAudience from './FamilyStoryAudience.jsx';
import FamilyPersonAreaSharing from './FamilyPersonAreaSharing.jsx';
import FamilyStorySharing from './FamilyStorySharing.jsx';
import FamilyRecordSharing from './FamilyRecordSharing.jsx';
import {FamilyChangeInbox,FamilyChangeReview,FamilyPersonDisposition} from './FamilyChangeReview.jsx';
import FamilySharingGroups from './FamilySharingGroups.jsx';
import { FamilyRecordEditor, FamilyRecordMetadata } from './FamilyRecordEditor.jsx';
import { BirthDateFields } from './PersonDateFields.jsx';
import { useFamilyHomeGrowth } from './lib/useFamilyHomeGrowth.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronLeft, ChevronRight, Home, Image, Users } from 'lucide-react';
import { Scene_Login, Scene_Recording, PhotoCorrectionFlow, ensureProfileExists, supabaseClient } from './App.jsx';
import { AnswerBodyEditor, AnswerEntryChoices, AnswerReview, AnswerSaveStatus } from './AnswerInputUI.jsx';
import { CHILDHOOD_TRIAL_QUESTIONS } from './lib/childhoodTrial.js';
import { guestTrialRingReturnUrl } from './lib/guestTrialApi.js';
import { readFamilyPlaceHome, rememberFamilyPlaceHome, selectFamilyPlaceHome } from './lib/familyPlaceHome.js';
import { guestTrialBookStarted, trialPersonUrl } from './lib/guestTrialRing.js';
import { familyHomeDisplayGroups } from './FamilyHome.jsx';
import { FamilyStart, FamilyTreeScreen, useTreeDisplay } from './FamilyScreens.jsx';
import FamilyAvatar, { FamilyAvatarProvider } from './FamilyAvatar.jsx';
import FamilyTreeParticipants from './FamilyTreeParticipants.jsx';
import FamilyPersonPage from './FamilyPersonPage.jsx';
import { TimelineAttachmentPicker, defaultAttachmentSharing, hasIncompleteAttachmentSharing } from './FamilyTimelinePhotos.jsx';
import { familyStorageFullMessage, familyStorageQuota, formatFamilyStorage } from './lib/familyStorage.js';
import { familyBookProjectShelfHref, familyBookShelfHref, getBookProductionPhase, isActivePurchasedBook, loadBookProductionProject, loadSupportedBookProductionProject } from './lib/bookProductionEntry.js';
import FamilyBookReprint from './FamilyBookReprint.jsx';
import { SAMPLE_WEB_BOOK_ID, loadSampleWebBookAssets, sampleWebBookRingStories } from './lib/sampleWebBookRing.js';
import tsumugiFixture from '../supabase/functions/tsumugi-demo/people.json';
import FamilyPlaceDemoLogin from './FamilyPlaceDemoLogin.jsx';
import FamilyInvitation, { FamilyInvitationAcceptance } from './FamilyInvitation.jsx';
import FamilyRelationshipEditor, { SpouseRelationshipField } from './FamilyRelationshipEditor.jsx';
import { authoredFamilyRelationSuggestions, familyRelationSuggestions, parentageSuggestions, treeNeighbors } from './lib/familyTreeModel.js';
import PortraitCropEditor from './PortraitCropEditor.jsx';
import {
  ensureFamilyPlace, familyPlacePeople, familyPlacePublishedBooks, familyPlaceVisibleBookProjects, addFamilyPlacePerson, registerFamilyPlaceSelf, updateFamilyPlacePerson,
  familyPlaceRelations, familyRelationDecisions, readOwnFamilyRelationInputs, saveFamilyRelationDecision,
  saveFamilyPlaceRelation, confirmFamilyPlaceParentage, updateFamilyPlaceSpouseEndReason, saveFamilyPlaceSharedParents, removeFamilyPlaceRelation,
  personNameParts, uploadFamilyPlacePortrait, downloadFamilyPlacePortrait, familyPlacePortraitUrl,
  familyPlaceFacts, saveFamilyPlaceFact, familyPlaceTimeline, familyPlaceStories, familyPlaceBookStories,
  getOrCreateFamilyPlaceStory, saveFamilyPlaceStory, familyPlaceMedia, familyPlaceBookMedia,
  updateFamilyPlaceBookStory, setCompletedBookStoryVisibility, familyPlaceDelegatedAnswerMedia,
  addFamilyRingPhoto, addPersonalBookStoryPhoto, addFamilyPlaceMedia,
  setFamilyPlaceStoryVisibility, revokeFamilyPlaceMediaUrls,
} from './lib/familyPlaceData.js';
import { createFamilyApi } from './lib/familyConnection.js';
import { createFamilyStoryAccess } from './lib/familyStories.js';
import { BookAnswerPhotoDraft } from './lib/bookAnswerPhotoDraft.js';
import { STORY_PHOTO_LIMIT, storyPhotoLimitMessage } from './lib/storyPhotoLimit.js';
import './family-place.css';
import { preparePortraitSource } from './lib/portraitSource.js';
import PersonGenderField from './PersonGenderField.jsx';
import PersonNameFields from './PersonNameFields.jsx';
import { isPersonDeceased } from './lib/personAge.js';
import {
  addTimelineRecordMedia, editFamilyTimelinePhotoCaption, familyTimelinePhotos, familyTimelinePhotoUsage,
  familyBirthTimelineMedia, removeFamilyTimelinePhoto, saveFamilyTimelinePhoto, timelinePhotosForEvent,
  TIMELINE_ATTACHMENT_LIMIT_ERROR, timelineAttachmentLimitMessage,
} from './lib/familyTimelinePhotos.js';
import { loadPreviewRecords } from './lib/familyRecordsPreviewStore.js';
import { createFamilyRecordShelfStore } from './lib/familyRecordShelfData.js';
import { familyMediaCache } from './lib/familyMediaCache.js';
import { publicFamilyDemo, publicDemoUser } from './lib/familyPlacePublicDemo.js';
import { publicFamilyDemoHomeGroups } from './lib/familyTreeDemoData.js';

const toAttachmentRecord = (attachment, personIds) => ({
  id:attachment.id,file:attachment.file,kind:attachment.asset_type,memo:attachment.caption,
  createdAt:new Date().toISOString(),personIds,saveSharing:{...defaultAttachmentSharing,...attachment.sharing},
});
const personTrialQuestions = CHILDHOOD_TRIAL_QUESTIONS.map((question, index) =>
  ({ id: question.id, slot: index + 1, text: question.content }));
const BookPurchaseJourney = React.lazy(() => import('./BookPurchaseJourneyPreview.jsx'));
const FamilyProductionEntry = React.lazy(() => import('./FamilyProductionEntry.jsx'));
const FamilyHouseholdPicker = React.lazy(() => import('./FamilyHouseholdPicker.jsx'));
const FamilyAccountRecords = React.lazy(() => import('./FamilyAccountRecords.jsx'));
const FamilyRecordShelf = React.lazy(() => import('./FamilyRecordShelf.jsx'));
const FamilyBookAccess = React.lazy(() => import('./FamilyBookAccess.jsx'));

const emptyPersonDraft = () => ({ family_name: '', given_name: '', family_name_kana: '', given_name_kana: '',
  maiden_name: '', maiden_name_kana: '', birth_year: '', birth_month: '', birth_day: '', gender: '',
  is_deceased: false, birth_time: '' });
const emptyFactDraft = () => ({ draft_id:crypto.randomUUID(), fact_type:'education', label:'',
  event_year:'', event_month:'', event_day:'', detail:'', attachments:[] });

export default function FamilyPlaceApp({ publicDemo = false, demo = publicFamilyDemo, treePreview = false, homePreview = false, groupPreview = null, renderRecords = null }) {
  const dataClient = publicDemo ? demo.client : supabaseClient;
  const isPublicDemoHome = publicDemo && !homePreview && !treePreview;
  const treeReturnKey = treePreview ? 'tateyoko.familyTreePreview.return.v1'
    : publicDemo ? 'tateyoko.publicDemo.familyTreeReturn.v1'
    : 'tateyoko.familyTreeReturn.v1';
  const [loginUnavailable, setLoginUnavailable] = useState(false);
  const [user, setUser] = useState(() => publicDemo ? publicDemoUser : undefined);
  const [accountIdentity, setAccountIdentity] = useState(null);
  const [demoLoginOpen, setDemoLoginOpen] = useState(false);
  const [switchingAccountFrom, setSwitchingAccountFrom] = useState(null);
  const accountSwitchBackButton = useRef(null);
  const [accessState, setAccessState] = useState('checking');
  const [verifiedUserId, setVerifiedUserId] = useState(null);
  const [familyId, setFamilyId] = useState(null);
  const [households, setHouseholds] = useState([]);
  const [homeChoice, setHomeChoice] = useState(null);
  const entryParams = new URLSearchParams(window.location.search);
  const familySharingEnabled = import.meta.env.VITE_FAMILY_SHARING_ENABLED === 'true';
  const publicTestMode = import.meta.env.VITE_PUBLIC_TEST_MODE === 'true';
  const householdPicker = !publicDemo && (familySharingEnabled
    || (publicTestMode && entryParams.get('family_household_picker') === '1'));
  const contextualRecords = !publicDemo && (familySharingEnabled
    || (publicTestMode && entryParams.get('family_record_sharing') === '1'));
  const accountRecords = !publicDemo && (contextualRecords || import.meta.env.VITE_FAMILY_RECORDS_ENABLED === 'true'
    || (import.meta.env.VITE_PUBLIC_TEST_MODE === 'true' && entryParams.get('family_records') === '1'));
  const recordsEnabled = publicDemo || Boolean(renderRecords) || accountRecords;
  useEffect(() => {
    if (accountRecords && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/pwa-sw.js').catch(() => {});
    }
  }, [accountRecords]);
  const shelfProjectId = !publicDemo && entryParams.get('book_shelf_project');
  const acceptingInvite = !publicDemo && entryParams.get('family_invite') === '1';
  const lineVerificationInvite = acceptingInvite && entryParams.get('invite_method') === 'line';
  const [invitationToken] = useState(() => {
    if (!acceptingInvite) return '';
    const token = new URLSearchParams(window.location.hash.slice(1)).get('invite');
    if (/^[a-f0-9]{64}$/.test(token || '')) {
      sessionStorage.setItem('family-invitation-link', token);
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
    return sessionStorage.getItem('family-invitation-link') || '';
  });
  const showingInviteSetup = !publicDemo && entryParams.has('invite_setup');
  const canManageFamily = publicDemo || households.length === 0
    || households.some(row => row.id === familyId && row.can_manage);
  const canPublishTsumugi = !publicDemo && canManageFamily && familyId === tsumugiFixture.familyId
    && user?.email?.toLowerCase() === 'sugawara@saltlight.co.jp';
  const [onboarding, setOnboarding] = useState(emptyPersonDraft);
  const [initialRegistrationRequired, setInitialRegistrationRequired] = useState(false);
  const [recentlyRegisteredSelf, setRecentlyRegisteredSelf] = useState(null);
  const [firstStoryScopePending,setFirstStoryScopePending]=useState(false);
  const [firstStoryScopeOpen,setFirstStoryScopeOpen]=useState(false);
  const [factSharingOpen,setFactSharingOpen]=useState(false);
  const [people, setPeople] = useState([]);
  const [relations, setRelations] = useState([]);
  const [relationDecisions, setRelationDecisions] = useState([]);
  const [ownRelationInputs, setOwnRelationInputs] = useState(null);
  const [promptAfterChange, setPromptAfterChange] = useState(null);
  const [treeCenterId, setTreeCenterId] = useState(null);
  const treeDisplayKey = publicDemo ? 'tateyoko.demo.tree-display' : (dataClient.operator ? 'tateyoko.operator.tree-display:' : 'tateyoko.family.tree-display:') + (user?.id || 'guest');
  const {treeDisplay,changeTreeDisplay}=useTreeDisplay(treeDisplayKey);
  const treeViewRef = useRef((() => {
    try { return JSON.parse(sessionStorage.getItem(treeReturnKey)) || {}; }
    catch { return {}; }
  })());
  const restoreTreeScrollRef = useRef(false);
  const [newPersonAnchorId, setNewPersonAnchorId] = useState(null);
  const [newPersonRelation, setNewPersonRelation] = useState('');
  const [spouseEndReason, setSpouseEndReason] = useState(null);
  const [siblingParentIds, setSiblingParentIds] = useState([]);
  const [existingPersonId, setExistingPersonId] = useState('');
  const [homeGroups, setHomeGroups] = useState(() => isPublicDemoHome ? publicFamilyDemoHomeGroups : []);
  const [homeGroupsScope, setHomeGroupsScope] = useState(null);
  const [offerGroupSetup, setOfferGroupSetup] = useState(false);
  const [homeBooks, setHomeBooks] = useState(null);
  const [homeActivityIntent, setHomeActivityIntent] = useState(null);
  const [homeActivityMessage, setHomeActivityMessage] = useState('');
  const [selfId, setSelfId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const demoRecordStore = useMemo(() => publicDemo && !renderRecords && selectedId
    ? demo.recordShelf(selectedId) : null, [publicDemo, renderRecords, selectedId, demo]);
  const studioRecords = dataClient.studioRecords || null;
  const studioRecordSubject = selectedId === selfId;
  const accountRecordTools = selectedId && selectedId === selfId && canManageFamily ? dataClient.accountRecordTools || null : null;
  const supportPhotos = Boolean(accountRecordTools && dataClient.operator === 'support');
  const studioCanEditRecords = Boolean(studioRecords && studioRecordSubject && dataClient.operator === 'studio');
  const timelineRecordPersonId = contextualRecords ? selectedId : null;
  const timelineRecordStore = useMemo(() => accountRecords && user?.id && familyId
    && (!contextualRecords || timelineRecordPersonId)
    ? createFamilyRecordShelfStore(dataClient, user.id, familyId, timelineRecordPersonId, contextualRecords, studioRecords || accountRecordTools,
      { relatedStudio: Boolean(studioRecords && !studioRecordSubject) }) : null,
  [accountRecords, contextualRecords, dataClient, user?.id, familyId, timelineRecordPersonId, studioRecords, studioRecordSubject, accountRecordTools]);
  const [attachmentRecordSettings, setAttachmentRecordSettings] = useState(null);
  useEffect(() => {
    if (!contextualRecords || !timelineRecordStore) return;
    let active = true;
    timelineRecordStore.settings().then(settings => {
      if (active) setAttachmentRecordSettings({store:timelineRecordStore,groups:settings.groups});
    }).catch(() => {});
    return () => { active = false; };
  }, [contextualRecords,timelineRecordStore]);
  const attachmentSharingGroups = publicDemo
    ? homeGroups.map(group=>({...group,can_select:true}))
    : contextualRecords ? attachmentRecordSettings?.store === timelineRecordStore
      ? attachmentRecordSettings.groups : [] : null;
  const timelineSource = useMemo(() => {
    if (renderRecords) return { load:loadPreviewRecords };
    if (demoRecordStore) return demoRecordStore;
    if (!accountRecords || !user?.id || !familyId || !selectedId) return null;
    return contextualRecords ? timelineRecordStore
      : createFamilyRecordShelfStore(dataClient,user.id,familyId,selectedId,true);
  }, [renderRecords, demoRecordStore, accountRecords, user?.id, familyId, selectedId, contextualRecords, timelineRecordStore, dataClient]);
  const [personEntry, setPersonEntry] = useState('home');
  const [participantsEntry, setParticipantsEntry] = useState('home');
  const [bookEntry, setBookEntry] = useState('home');
  const [screen, setScreen] = useState(renderRecords ? 'person' : treePreview || (!homePreview && publicDemo && import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
    && entryParams.get('view') === 'tree') ? 'tree' : ['spouse','cousin'].includes(groupPreview) ? 'family-invitation' : 'home');
  const [managementPerson,setManagementPerson] = useState('');
  const [profile, setProfile] = useState(null);
  const [profileReturnToTree, setProfileReturnToTree] = useState(false);
  const [profileSection, setProfileSection] = useState('profile');
  const relationSectionRef = useRef(null);
  const [profileSaveStatus, setProfileSaveStatus] = useState('idle');
  const profileDraft = useRef(null);
  const savedProfile = useRef(null);
  const profilePersonId = useRef(null);
  const newProfileLink = useRef(null);
  const newProfileNeedsReload = useRef(false);
  const profileSaveTimer = useRef(null);
  const profileSaveOperation = useRef(null);
  const composingProfile = useRef(false);
  const [portraitCandidate, setPortraitCandidate] = useState(null);
  const newPortraitRecord = useRef(null);
  const [portraitCandidateIsNew, setPortraitCandidateIsNew] = useState(false);
  const [portraitSourceFile, setPortraitSourceFile] = useState(null);
  const [portraitSourceIsNew, setPortraitSourceIsNew] = useState(false);
  const portraitUrlsRef = useRef(new Map());
  const [factDraft, setFactDraft] = useState(null);
  const [factError, setFactError] = useState('');
  const factForm = useRef(null);
  const factSaveLock = useRef(false);
  const [timelinePhotos, setTimelinePhotos] = useState(null);
  const [storageQuota, setStorageQuota] = useState(null);
  const [factData, setFacts] = useState(null);
  const [stories, setStories] = useState([]);
  const [bookStories, setBookStories] = useState([]);
  const [publishedBooks, setPublishedBooks] = useState([]);
  const [demoPublishedBook, setDemoPublishedBook] = useState(null);
  const [visibleBookProjects, setVisibleBookProjects] = useState([]);
  const [accountBookStarted, setAccountBookStarted] = useState(null);
  const [projectsStatus, setProjectsStatus] = useState('loading');
  const [booksStatus, setBooksStatus] = useState('loading');
  const [loadedPersonScope, setLoadedPersonScope] = useState(null);
  const [failedPersonScope, setFailedPersonScope] = useState(null);
  const booksLoadScope = useRef(null);
  const [personLoadAttempt, retryPersonLoad] = useState(0);
  const [checkoutProjectId, setCheckoutProjectId] = useState(null);
  const [consultationProjectId, setConsultationProjectId] = useState(null);
  const [productionProjectId, setProductionProjectId] = useState(null);
  const [reprintBook, setReprintBook] = useState(null);
  const [reprintNotice, setReprintNotice] = useState('');
  const reprintReturnRef = useRef(false);
  const [newIsSelf, setNewIsSelf] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [activeStory, setActiveStory] = useState(null);
  const [media, setMedia] = useState([]);
  const mediaRef = useRef([]);
  const [body, setBody] = useState('');
  const [saveState, setSaveState] = useState('idle');
  const [recordingError, setRecordingError] = useState('');
  const [photoOpen, setPhotoOpen] = useState(false);
  const [storyQuestion, setStoryQuestion] = useState(null);
  const [activeTab, setActiveTab] = useState(recordsEnabled ? 'memories' : 'ring');
  const [timelineSourceRecord, setTimelineSourceRecord] = useState(null);
  const [trialSavedNotice, setTrialSavedNotice] = useState(false);
  const storyRef = useRef(null);
  const textRef = useRef('');
  const savedStoryChanges = useRef(false);
  const savedTextRef = useRef('');
  const saveTimer = useRef(null);
  const savePromiseRef = useRef(null);
  const pendingAudioRef = useRef(null);
  const guardRef = useRef(null);
  const personLoadEpoch = useRef(0);
  const shelfReturnPerson = useRef((() => {
    const params = new URLSearchParams(window.location.search);
    return ['books','ring'].includes(params.get('tab')) ? params.get('person') : null;
  })());
  const shelfReturnPublication = useRef((() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('tab') === 'books' ? params.get('publication') : null;
  })());
  const person = people.find(item => item.id === selectedId) || null;
  const publicationOptions=useFamilyTimelinePublication(dataClient,person?.id,contextualRecords && !publicDemo && !dataClient.studioRecords);
  const [publicationNotice,setPublicationNotice]=useState('');
  const [publicationCount,setPublicationCount]=useState(0);
  const personAccountScope = JSON.stringify([user?.id, familyId]);
  const mediaCache = useMemo(() => user?.id && familyId
    ? familyMediaCache(dataClient,user.id,familyId) : null, [dataClient,user?.id,familyId]);
  useEffect(() => () => mediaCache?.clear(), [mediaCache]);
  const currentHomeAccountScope = useRef(personAccountScope);
  currentHomeAccountScope.current = personAccountScope;
  const personScope = selectedId ? JSON.stringify([personAccountScope, selectedId]) : null;
  const currentPersonScope = useRef(personScope);
  useLayoutEffect(() => { currentPersonScope.current = personScope; }, [personScope]);
  const facts = factData?.personId === selectedId ? factData.items : [];
  const linkedFactIds = useMemo(() => (factData?.personId === selectedId ? factData.items : [])
    .filter(fact => fact.person_id && fact.person_id !== selectedId).map(fact => fact.id),[factData,selectedId]);
  const timelinePhotoScope = user && selectedId ? JSON.stringify([user.id,familyId,selectedId]) : null;
  const timelinePhotosKey = JSON.stringify(['timeline-photos',selectedId,linkedFactIds]);
  const currentTimelinePhotos = timelinePhotos?.scope === timelinePhotoScope ? timelinePhotos.photos
    : mediaCache?.get(timelinePhotosKey) || [];
  const timelineEvents = person ? familyPlaceTimeline(person, facts, currentTimelinePhotos, {people, relations}) : [];
  const [homeRecordDraft, setHomeRecordDraft] = useState(null);
  const [personPreparation, setPersonPreparation] = useState(null);
  const ownPreparationScope = screen === 'person' && !dataClient.operator && !publicDemo && !renderRecords
    && user?.id && familyId && selectedId && selectedId === selfId ? personScope : null;
  const personPreparationState = ownPreparationScope
    ? (personPreparation?.scope === ownPreparationScope ? personPreparation.state : 'loading')
    : null;
  useEffect(() => {
    if (!ownPreparationScope) return;
    let active = true;
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      try {
        const {data,error} = await dataClient.from('book_projects').select('id')
          .eq('owner_user_id',user.id).eq('family_id',familyId).eq('subject_person_id',selfId)
          .eq('status','active').eq('access_status','paid').eq('production_method_v2','interview_staff');
        if (error) throw error;
        const statuses = await Promise.all((data || []).map(({id}) => dataClient.rpc('studio_status',{pid:id})));
        if (statuses.some(result => result.error)) throw new Error('BOOKの制作状況を確認できません');
        if (active && current === request) setPersonPreparation({
          scope:ownPreparationScope, state:statuses.some(result => isStudioPreparing(result.data)) ? 'preparing' : null,
        });
      } catch {
        if (active && current === request) setPersonPreparation(previous => (
          previous?.scope === ownPreparationScope && previous.state !== 'error'
            ? previous : {scope:ownPreparationScope,state:'error'}
        ));
      }
    };
    void refresh();
    window.addEventListener('focus',refresh);
    window.addEventListener('online',refresh);
    return () => {
      active = false;
      window.removeEventListener('focus',refresh);
      window.removeEventListener('online',refresh);
    };
  },[dataClient,ownPreparationScope,user?.id,familyId,selfId]);
  const [recordTimeline, setRecordTimeline] = useState(null);
  const [recordTimelineVersion, setRecordTimelineVersion] = useState(0);
  const birthSources = JSON.stringify(timelineEvents.flatMap(event => event.sourcePersonId ? [event.sourcePersonId] : []));
  const birthMediaScope = screen === 'person' && activeTab === 'timeline' && user?.id && familyId && !publicDemo
    ? JSON.stringify([user.id,familyId,selectedId,birthSources,recordTimelineVersion]) : null;
  const [childBirthMedia, setChildBirthMedia] = useState(null);
  useEffect(() => {
    if (!birthMediaScope) { setChildBirthMedia(null); return; }
    const sourceIds = JSON.parse(birthSources);
    if (!sourceIds.length) return;
    let active = true;
    Promise.allSettled(sourceIds.map(async id => {
      const store = accountRecords ? createFamilyRecordShelfStore(dataClient,user.id,familyId,id,true,studioRecords,{relatedStudio:Boolean(studioRecords)}) : null;
      return [id,await familyBirthTimelineMedia(dataClient,id,store)];
    })).then(results => {
      if (active) setChildBirthMedia({scope:birthMediaScope,media:new Map(results.flatMap(result =>
        result.status === 'fulfilled' ? [result.value] : []))});
    });
    return () => { active = false; };
  }, [birthMediaScope,birthSources,accountRecords,dataClient,user?.id,familyId,studioRecords]);
  const [hiddenBirths, setHiddenBirths] = useState(null);
  const birthVisibilityKey = contextualRecords && selectedId && user?.id
    ? JSON.stringify([user.id,familyId,selectedId,dataClient.operator || 'customer']) : null;
  const birthStorageKey = 'family-birth-timeline:'+birthVisibilityKey;
  useEffect(() => {
    if (!birthVisibilityKey || screen!=='person' || activeTab!=='timeline') return;
    let live=true;
    const load=async()=>{
      if (dataClient.operator) return JSON.parse(localStorage.getItem(birthStorageKey) || '[]');
      const {data,error}=await dataClient.from('family_birth_timeline_hidden').select('birth_person').eq('timeline_person',selectedId);
      if (error) throw error;
      return data.map(row=>row.birth_person);
    };
    load().then(ids=>{if(live)setHiddenBirths({key:birthVisibilityKey,ids});}).catch(()=>{});
    return ()=>{live=false;};
  },[birthVisibilityKey,birthStorageKey,dataClient,selectedId,screen,activeTab]);
  const setBirthHidden = async (birthPerson, hidden) => {
    if (hiddenBirths?.key!==birthVisibilityKey) return;
    const ids = hidden ? [...new Set([...hiddenBirths.ids,birthPerson])] : hiddenBirths.ids.filter(id=>id!==birthPerson);
    if (dataClient.operator) {
      localStorage.setItem(birthStorageKey,JSON.stringify(ids));
    } else {
      const query=dataClient.from('family_birth_timeline_hidden');
      const {error}=hidden ? await query.insert({timeline_person:selectedId,birth_person:birthPerson})
        : await query.delete().eq('timeline_person',selectedId).eq('birth_person',birthPerson);
      if (error) throw error;
    }
    setHiddenBirths({key:birthVisibilityKey,ids});
  };
  const refreshRecordTimeline = () => {
    mediaCache?.clear();
    setRecordTimelineVersion(version => version + 1);
  };
  const reloadRecordEvents = () => {
    refreshRecordTimeline();
    void loadPerson(selectedId);
  };
  const viewingPersonMedia = screen === 'person' && ['timeline','memories'].includes(activeTab);
  useEffect(() => {
    if (!viewingPersonMedia || !selectedId || !timelineSource) return;
    let active = true;
    const load = timelineSource.loadTimeline?.() || timelineSource.load().then(rows => rows.filter(record =>
      record.timelinePersonId === selectedId && record.personIds.includes(selectedId) && record.title && record.year));
    load.then(records => {
      if (active) setRecordTimeline({ source:timelineSource, records });
    }).catch(() => {
      if (active) setRecordTimeline({ source:timelineSource, error:true });
    });
    return () => { active = false; };
  }, [viewingPersonMedia, selectedId, timelineSource, recordTimelineVersion]);
  const currentRecordTimeline = recordTimeline?.source === timelineSource ? recordTimeline
    : {records:timelineSource?.peekTimeline?.()};
  const recordPickerEvents = (activeTab === 'memories' && currentRecordTimeline?.records?.length
    ? addTimelineRecordMedia(timelineEvents.map(event => ({ ...event, photos:[] })), currentRecordTimeline.records)
    : timelineEvents).filter(event => !event.id.startsWith('child-birth:')).map(event => ({...event,
      factId:facts.some(fact => fact.id === event.id) ? event.id : event.mergedFactIds?.[0] || null,
      studioEditable:studioCanEditRecords && facts.some(fact => fact.id === event.id && fact.studio_project),
    }));
  const draftTimelineEvent = factDraft?.id && (timelineEvents.find(item =>
    item.id === factDraft.id || item.mergedFactIds?.includes(factDraft.id)) || { id:factDraft.id });
  const draftTimelinePhotos = draftTimelineEvent ? timelinePhotosForEvent(currentTimelinePhotos, draftTimelineEvent) : [];
  const addingFamily = screen === 'add-person';
  const editingProfile = screen === 'profile' || addingFamily;
  const branchInvitePeople = contextualRecords && selfId ? treeNeighbors(selfId,people,relations) : null;
  const branchInviteIds = new Set(branchInvitePeople
    ? [...branchInvitePeople.parents,...branchInvitePeople.siblings].map(item=>item.person.id) : []);
  const relationCandidates = familyRelationSuggestions(people,relations,relationDecisions);
  const existingSuggestions = publicDemo ? relationCandidates
    : canManageFamily && ownRelationInputs?.userId === user?.id && ownRelationInputs?.familyId === familyId
      ? authoredFamilyRelationSuggestions(relationCandidates,ownRelationInputs.ids) : [];
  const adoptionChecks = relationCandidates.filter(item => item.parentage_kind === 'adoptive');
  const relationshipSuggestions = publicDemo || canManageFamily
    ? [...parentageSuggestions(people,relations), ...existingSuggestions,
      ...adoptionChecks.filter(item => !existingSuggestions.some(existing => existing.key === item.key))] : [];
  const promptedRelationshipSuggestions = relationshipSuggestions.filter(item =>
    item.parentage_kind !== 'adoptive' || existingSuggestions.some(existing => existing.key === item.key));

  useLayoutEffect(() => {
    if (screen === 'tree' && restoreTreeScrollRef.current) {
      window.scrollTo(0, Number(treeViewRef.current.scrollY) || 0);
      restoreTreeScrollRef.current = false;
    } else if (editingProfile || screen === 'person' || screen === 'tree' || screen === 'participants') window.scrollTo(0, 0);
    if (publicDemo && screen === 'profile' && profileSection === 'relations')
      relationSectionRef.current?.scrollIntoView({ block:'start' });
    if (screen === 'profile' && profileSection === 'facts') factForm.current?.scrollIntoView({ block:'start' });
  }, [screen,profileSection]);
  const openFactEditorKey = !factDraft?.openedInEditor && (factDraft?.id || factDraft?.draft_id);
  useEffect(() => {
    if (screen === 'person' && activeTab === 'timeline' && openFactEditorKey)
      factForm.current?.scrollIntoView({block:'start'});
  }, [screen,activeTab,openFactEditorKey]);


  useEffect(() => {
    if (!editingProfile) return;
    const protectProfile = event => {
      if (profileDraft.current === savedProfile.current && !profileSaveOperation.current && !busy && !factDraft?.attachments?.length) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', protectProfile);
    return () => window.removeEventListener('beforeunload', protectProfile);
  }, [editingProfile, busy, factDraft?.attachments?.length]);
  useEffect(() => () => clearTimeout(profileSaveTimer.current), []);
  useEffect(() => {
    if (!timelinePhotoScope || screen !== 'person') return;
    let active = true;
    familyTimelinePhotos(dataClient, selectedId, accountRecords, linkedFactIds).then(photos => {
      if (active) {
        mediaCache?.set(timelinePhotosKey, photos);
        setTimelinePhotos({ scope: timelinePhotoScope, photos });
      }
    }).catch(() => {
      if (active) setTimelinePhotos({ scope: timelinePhotoScope, photos: [], error: true });
    });
    return () => { active = false; };
  }, [dataClient, selectedId, screen, timelinePhotoScope, accountRecords, linkedFactIds, mediaCache, timelinePhotosKey]);
  useEffect(() => {
    if (screen !== 'settings' || !familyId || publicDemo) return;
    let active = true;
    setStorageQuota(null);
    familyStorageQuota(dataClient, familyId).then(usage => {
      if (active) setStorageQuota(usage);
    }).catch(() => { if (active) setStorageQuota({ error: true }); });
    return () => { active = false; };
  }, [dataClient, familyId, publicDemo, screen, user?.id]);
  useEffect(() => {
    if (profileSaveStatus !== 'saved') return;
    const timer = setTimeout(() => setProfileSaveStatus(current => current === 'saved' ? 'idle' : current), 2400);
    return () => clearTimeout(timer);
  }, [profileSaveStatus]);
  useEffect(() => () => { portraitUrlsRef.current.forEach(url => URL.revokeObjectURL(url)); }, []);

  const [reloadHome,setReloadHome] = useState(0);
  const [rosterOnly,setRosterOnly] = useState(false);
  const [detailFailed,setDetailFailed] = useState(false);
  const homeEpoch = useRef(0);
  const loadHome = useCallback(async (currentUser, registeredPersonId = null, initial = false) => {
    const epoch = ++homeEpoch.current;
    // Scene_Login handles both email OTP and LINE. On an OAuth return the
    // session can exist before Scene_Login mounts, so finish the same profile
    // initialization here without creating a legacy BOOK project.
    const params = new URLSearchParams(window.location.search);
    if (!publicDemo) {
      const profile = dataClient.operator ? {} : await ensureProfileExists(currentUser);
      const metadata = currentUser.user_metadata;
      const accountName = [profile.display_name, profile.name, metadata?.display_name, metadata?.full_name]
        .map(name => typeof name === 'string' ? name.trim() : '')
        .find(name => name && name !== 'あなた');
      if (epoch !== homeEpoch.current) return;
      setAccountIdentity({ userId: currentUser.id, name: accountName });
      const returnBook = window.location.pathname === '/login' ? params.get('return_book') : null;
      if (/^[a-f0-9]{48}$/i.test(returnBook || '')) {
        window.location.replace('/?book_family=' + encodeURIComponent(returnBook));
        return;
      }
    }
    const { data: groups, error: groupsError } = publicDemo ? { data: [] }
      : await retryFamilyRead(() => dataClient.rpc(householdPicker ? 'list_family_household_picker_registered_people' : 'list_family_place_households'));
    if (epoch !== homeEpoch.current) return;
    if (groupsError) throw groupsError;
    const available = groups || [];
    setHouseholds(available);
    const requested = params.get('family_group');
    const visible = householdPicker ? available.filter(household => !household.is_hidden) : available;
    const selected = publicDemo ? null : householdPicker
      ? requested ? available.find(household => household.id === requested)
        : visible.length === 1 && params.get('family_choose') !== '1' ? visible[0] : null
      : selectFamilyPlaceHome(available, requested, readFamilyPlaceHome(currentUser.id));
    const choosing = householdPicker && params.get('family_choose') === '1';
    let hasArchivedHouseholds = false;
    if (householdPicker && !dataClient.operator && !requested && !available.length
        && !choosing && params.get('family_new') !== '1') {
      const { data:management, error:managementError } = await dataClient.rpc('family_household_management');
      if (managementError) throw managementError;
      hasArchivedHouseholds = Boolean(management?.archived?.length);
    }
    if (!publicDemo && !selected && (requested || available.length || choosing || hasArchivedHouseholds)) {
      setFamilyId(null);
      setHomeChoice({ userId: currentUser.id, households: available, unavailable: Boolean(requested) });
      return;
    }
    setHomeChoice(null);
    const id = selected?.id || await ensureFamilyPlace(dataClient, currentUser,
      currentUser.user_metadata?.display_name
        ? `${currentUser.user_metadata.display_name}さんの家族` : null);
    if (selected?.can_manage && !publicDemo && !dataClient.operator) {
      const {error} = await dataClient.rpc('ensure_initial_family_group',{input_family:id});
      if (error) throw error;
    }
    const light = initial && householdPicker && selected && !dataClient.operator && !renderRecords
      && !params.has('group_setup') && !params.has('return_trial');
    const full = () => retryFamilyRead(() => familyPlacePeople(dataClient,id));
    const [persons, links, nextRelations, relationReview] = await Promise.all([
      light ? readHomeRoster(dataClient,id,full) : full(),
      dataClient.from('user_person_links').select('person_id')
        .eq('user_id', currentUser.id).eq('role', 'self'),
      retryFamilyRead(() => familyPlaceRelations(dataClient, id)),
      (publicDemo || !selected || selected.can_manage) ? Promise.all([
        familyRelationDecisions(dataClient,id),
        publicDemo ? [] : readOwnFamilyRelationInputs(dataClient,id)
      ]).catch(() => [[],[]]) : [[],[]],
    ]);
    if (links.error) throw links.error;
    if (registeredPersonId && !publicDemo) {
      const { data: groups, error: groupError } = await dataClient.rpc('list_family_home_groups', { input_family:id });
      if (groupError) throw groupError;
      const initialGroup = groups?.find(group => group.is_initial && group.person_ids.includes(registeredPersonId));
      if (!initialGroup) throw new Error('最初の家族グループを準備できませんでした。もう一度お試しください。');
      setHomeGroups(groups);
      setRecentlyRegisteredSelf({ familyId:id, groupId:initialGroup.id });
    }
    if (epoch !== homeEpoch.current) return;
    setRosterOnly(Boolean(light));
    setDetailFailed(false);
    if (!publicDemo && (requested || !selected)) rememberFamilyPlaceHome(currentUser.id, id);
    setInitialRegistrationRequired(!publicDemo && (!selected || selected.can_manage) && !links.data?.length);
    setFamilyId(id);
    setPeople(persons.map(item => ({ ...item, portrait_url:portraitUrlsRef.current.get(item.portrait_storage_path) || null })));
    setRelations(nextRelations);
    const [nextDecisions,nextOwnInputs] = relationReview;
    setRelationDecisions(nextDecisions);
    setOwnRelationInputs({userId:currentUser.id,familyId:id,ids:nextOwnInputs});
    const linkedPersonId = links.data?.find(link => persons.some(item => item.id === link.person_id))?.person_id || null;
    setSelfId(linkedPersonId);
    if (renderRecords) setSelectedId(linkedPersonId);
    if (!publicDemo && new URLSearchParams(window.location.search).get('return_trial') === '1'
      && links.data?.some(link => persons.some(item => item.id === link.person_id))) {
      window.location.replace(guestTrialRingReturnUrl(window.location.search));
      return;
    }
    if (!publicDemo && window.location.pathname === '/login') {
      window.history.replaceState(window.history.state, '',
        `/app${window.location.search}${window.location.hash}`);
    }
  }, [publicDemo,dataClient,renderRecords,householdPicker]);

  // Do not let an old account, or a late response after a save, replace newer data.
  useEffect(() => {
    if (!rosterOnly || !familyId || (screen === 'home' && !initialRegistrationRequired) || detailFailed) return;
    let active = true;
    const epoch = homeEpoch.current;
    retryFamilyRead(() => familyPlacePeople(dataClient,familyId)).then(rows => {
      if (!active || epoch !== homeEpoch.current) return;
      setPeople(rows.map(p => ({...p,portrait_url:portraitUrlsRef.current.get(p.portrait_storage_path) || null})));
      setRosterOnly(false);
    }).catch(() => { if (active && epoch === homeEpoch.current) setDetailFailed(true); });
    return () => {active=false;};
  }, [familyId,user?.id,screen,rosterOnly,dataClient,detailFailed,initialRegistrationRequired]);

  // Fetch portraits independently, with bounded concurrency. One missing photo
  // must not prevent the family from opening.
  const portraitPaths = JSON.stringify(people.filter(p => p.portrait_storage_path).map(p => p.portrait_storage_path));
  useEffect(() => {
    if (!familyId) return;
    let active=true;
    const cache=portraitUrlsRef.current;
    const queue=JSON.parse(portraitPaths).filter(path => !cache.has(path));
    void (async () => {
      while (active && queue.length) {
        await Promise.all(queue.splice(0,6).map(async path => {
          const url=await familyPlacePortraitUrl(dataClient,path).catch(() => null);
          if (!url) return;
          if (!active || cache.has(path)) URL.revokeObjectURL(url);
          else cache.set(path,url);
        }));
        if (active) setPeople(rows => rows.map(p => !p.portrait_url && cache.has(p.portrait_storage_path)
          ? {...p,portrait_url:cache.get(p.portrait_storage_path)} : p));
      }
    })();
    return () => {active=false;};
  },[portraitPaths,familyId,dataClient,user?.id]);
  useEffect(() => {
    if (publicDemo || !familyId || !user?.id || !initialRegistrationRequired) return;
    void dataClient.rpc('record_family_self_registration_opened', { input_family:familyId }).then(({error}) => {
      if (error) console.warn('Family registration measurement failed', error.code);
    });
  }, [publicDemo, familyId, user?.id, initialRegistrationRequired, dataClient]);
  // Portrait downloads must not restart group and book queries.
  const homeNames = screen === 'home' ? JSON.stringify(people.map(p => [p.id,p.display_name])) : '[]';
  useEffect(() => {
    if (!familyId || screen !== 'home') return;
    let active = true;
    if (publicDemo && !homePreview) return;
    const bookScope = JSON.stringify([user?.id,familyId]);
    const joinedWithoutGroup = (groupPreview === 'solo' && sessionStorage.getItem('family-group-preview-solo-dismissed') !== '1') || new URLSearchParams(location.search).get('group_setup') === '1';
    void dataClient.rpc('list_family_home_groups', { input_family: familyId }).then(({data,error}) => {
      if (!active) return;
      if (error) setHomeGroups(previous => homeGroupsScope === bookScope ? previous : []);
      else {
        setHomeGroups(data || []);
        setOfferGroupSetup(joinedWithoutGroup && selfId && !data?.length);
      }
      setHomeGroupsScope(bookScope);
    }).catch(() => { if (active && homeGroupsScope !== bookScope) { setHomeGroups([]); setHomeGroupsScope(bookScope); } });
    if (!publicDemo) void (async () => {
      const ids = new Map(JSON.parse(homeNames));
      const [direct, supported] = await Promise.all([
        dataClient.from('book_projects').select('id,subject_person_id,owner_user_id,access_status,status,created_at')
          .eq('project_type','koebook').eq('family_id',familyId).eq('status','active').order('created_at',{ascending:false}),
        dataClient.rpc('list_supported_story_projects'),
      ]);
      if (direct.error || supported.error) throw direct.error || supported.error;
      const candidates = new Map((direct.data || []).filter(book => ids.has(book.subject_person_id) && isActivePurchasedBook(book))
        .map(book => [book.id,book]));
      const extra = await Promise.all((supported.data || []).filter(role => ids.has(role.subject_person_id) &&
        !candidates.has(role.book_project_id)).map(role => loadSupportedBookProductionProject(dataClient,role)));
      for (const book of extra) if (isActivePurchasedBook(book)) candidates.set(book.id,book);
      const producing = await Promise.all([...candidates.values()].map(async book => {
        const [phase, journey, {data:latest}] = await Promise.all([
          getBookProductionPhase(dataClient,book.id).catch(() => null),
          dataClient.rpc('family_journey',{p:book.id}),
          dataClient.from('answers').select('created_at,user_questions!inner(answered_at)')
            .eq('book_project_id',book.id).not('user_questions.answered_at','is',null)
            .order('created_at',{ascending:false}).limit(1).maybeSingle(),
        ]);
        const allowed = journey.data?.project_id === book.id && (journey.data.can_produce || journey.data.role === 'subject');
        const own = book.owner_user_id === user.id && book.subject_person_id === selfId;
        if (phase !== 'producing' || (!allowed && !own)) return null;
        return {
          id:book.id, personId:book.subject_person_id, name:ids.get(book.subject_person_id),
          createdAt:book.created_at || '',
          producedAt:Math.max(Date.parse(latest?.created_at) || 0, Date.parse(latest?.user_questions?.answered_at) || 0),
        };
      }));
      if (active) setHomeBooks({scope:bookScope,books:producing.filter(Boolean).sort((a,b) =>
        b.producedAt - a.producedAt || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.id.localeCompare(b.id)))});
    })().catch(() => { if (active) setHomeBooks(previous => previous?.scope === bookScope ? previous : {scope:bookScope,books:[]}); });
    return () => { active = false; };
  }, [dataClient, familyId, groupPreview, homePreview, homeNames, publicDemo, screen, selfId, user?.id]);

  const homeGrowth = useFamilyHomeGrowth(dataClient, familyId, user?.id,
    !publicDemo && !renderRecords && !initialRegistrationRequired && screen === 'home');

  const loadPerson = useCallback(async personId => {
    const scope = JSON.stringify([personAccountScope, personId]);
    if (currentPersonScope.current !== scope) return;
    const epoch = ++personLoadEpoch.current;
    const isCurrent = () => epoch === personLoadEpoch.current && currentPersonScope.current === scope;
    setLoadedPersonScope(previous => previous === scope ? previous : null);
    if (booksLoadScope.current !== scope) {
      booksLoadScope.current = scope;
      setPublishedBooks([]);
      setDemoPublishedBook(null);
      setVisibleBookProjects([]);
      setBookStories([]);
      setBooksStatus('loading');
      setProjectsStatus('loading');
    }
    const readDemoBook = !treePreview && ((publicDemo && personId === 'self')
      || (canPublishTsumugi && tsumugiFixture.people[personId] === 'self'));
    const booksAndProjects = Promise.all([
      publicDemo && readDemoBook ? { data:[] } : familyPlacePublishedBooks(dataClient, personId, contextualRecords)
        .then(data => ({ data })).catch(error => ({ error })),
      familyPlaceVisibleBookProjects(dataClient, personId)
        .then(data => ({ data })).catch(error => ({ error })),
      readDemoBook ? supabaseClient.functions.invoke('public-voice', {
        body: { publicId:SAMPLE_WEB_BOOK_ID },
      }).then(({ data, error }) => {
        if (error || !data?.success || data.publication?.subjectName !== '紡木 誠')
          throw error || new Error('完成BOOKのサンプルを読み込めませんでした');
        return { publication:data.publication };
      }).catch(error => ({ error })) : {},
    ]);
    const [nextFacts, nextStories] = await Promise.all([
      familyPlaceFacts(dataClient, personId, contextualRecords),
      familyPlaceStories(dataClient, personId, { trialLabels: !publicDemo }),
    ]);
    if (!isCurrent()) return;
    setFacts({ personId, items: nextFacts });
    setStories(nextStories);
    setLoadedPersonScope(scope);
    const [bookResult, projectResult, sample] = await booksAndProjects;
    if (!isCurrent()) return;
    const publication = sample.publication || null;
    setDemoPublishedBook(publication);
    const books = bookResult.data || [];
    const sampleBook = publication && !books.some(book => book.public_id === SAMPLE_WEB_BOOK_ID) ? [{
      publication_id:SAMPLE_WEB_BOOK_ID, public_id:SAMPLE_WEB_BOOK_ID,
      title:publication.title, subtitle:publication.subtitle,
      subject_name:publication.subjectName, published_at:publication.publishedAt,
    }] : [];
    setPublishedBooks([...books, ...sampleBook]);
    setBooksStatus((bookResult.error && !publication) || (publicDemo && sample.error) ? 'error' : 'ready');
    if (projectResult.error) { setVisibleBookProjects([]); setBookStories([]); setProjectsStatus('error'); }
    else {
      const directIds = new Set(projectResult.data.map(project => project.id));
      const { data: roles } = publicDemo ? { data:[] } : await dataClient.rpc('list_supported_story_projects');
      const supported = await Promise.all((roles || []).filter(role =>
        role.subject_person_id === personId && !directIds.has(role.book_project_id))
        .map(role => loadSupportedBookProductionProject(dataClient,role)));
      const projects = await Promise.all([...projectResult.data,...supported.filter(Boolean)].map(async project => {
        const productionPhase = bookResult.data?.some(book => book.book_project_id === project.id) ? 'published'
          : isActivePurchasedBook(project) ? await getBookProductionPhase(dataClient,project.id).catch(() => 'unknown') : null;
        const context = productionPhase === 'published'
          ? await dataClient.rpc('get_supported_book_purchase_context',{ input_book_project_id:project.id }) : null;
        const deletion = !publicDemo && productionPhase === 'producing' && project.owner_user_id === user?.id
          ? await dataClient.rpc('book_story_deletion_allowed', { input_project_id:project.id }) : null;
        return { ...project, productionPhase, canDeleteStory:deletion?.data === true,
          mayReprint:Boolean(!context?.error && context?.data?.may_pay_for_book && context.data.purchased_edition_v2) };
      }));
      if (!isCurrent()) return;
      setVisibleBookProjects(projects);
      let nextBookStories = [];
      try {
        if (!publicDemo) nextBookStories = await familyPlaceBookStories(dataClient, personId,
          projects.filter(project => directIds.has(project.id)), nextStories, bookResult.data || []);
      } catch (error) {
        console.warn('BOOKの語りを読み込めませんでした', error);
        if (isCurrent()) {
          setBookStories([]);
          setProjectsStatus('error');
          setLoadedPersonScope(scope);
        }
        return;
      }
      if (!isCurrent()) return;
      if (!publicDemo && personId === selfId) {
        try {
          nextBookStories = mergeInterviewRing(nextBookStories, await interviewRing(dataClient, personId));
        } catch {
          if (isCurrent()) setProjectsStatus('error');
        }
        if (!isCurrent()) return;
      }
      setBookStories(nextBookStories);
      setProjectsStatus('ready');
    }
    setLoadedPersonScope(scope);
  }, [selfId,publicDemo,dataClient,demo,treePreview,personAccountScope,user?.id,contextualRecords,canPublishTsumugi]);
  useEffect(() => {
    if (publicDemo) return undefined;
    return watchFamilyLogin(dataClient.auth, next => {
      setLoginUnavailable(false);
      setUser(next);
    }, () => { setLoginUnavailable(true); setUser(null); });
  }, [publicDemo,dataClient]);
  useEffect(() => {
    if (publicDemo || !user?.id) { setAccountBookStarted(null); return undefined; }
    let live = true;
    setAccountBookStarted(null);
    guestTrialBookStarted(dataClient).then(started => {
      if (live) setAccountBookStarted(started);
    }).catch(() => { if (live) setAccountBookStarted(null); });
    return () => { live = false; };
  }, [publicDemo, user?.id]);
  useEffect(() => {
    if (showingInviteSetup || acceptingInvite || shelfProjectId) return;
    setHomeChoice(null);
    if (!user) {
      setVerifiedUserId(null);
      setFamilyId(null);
      setPeople([]);
      setBookStories([]);
      setSelectedId(null);
      return;
    }
    let live = true;
    setError('');
    setAccessState('checking');
    setVerifiedUserId(null);
    setFamilyId(null);
    setPeople([]);
    setSelectedId(null);
    // The isolated TEST schema predates the production allowlist RPC. Its
    // existing authenticated family RLS remains the access boundary here.
    const accessCheck = publicDemo || import.meta.env.VITE_PUBLIC_TEST_MODE === 'true'
      ? Promise.resolve({ data: true, error: null })
      : retryFamilyRead(() => dataClient.rpc('family_place_access_allowed'));
    accessCheck.then(({ data, error: accessError }) => {
      if (!live) return;
      if (accessError) throw accessError;
      if (!data) {
        const returnBook = window.location.pathname === '/login'
          ? new URLSearchParams(window.location.search).get('return_book') : null;
        if (/^[a-f0-9]{48}$/i.test(returnBook || ''))
          window.location.replace(`/?book_family=${encodeURIComponent(returnBook)}`);
        else setAccessState('denied');
        return;
      }
      setVerifiedUserId(user.id);
      setAccessState('allowed');
      return loadHome(user,null,true);
    }).catch(cause => {
      if (live) { setAccessState('error'); setError(cause?.code === '57014' ? '読み込みに時間がかかっています。' : '通信状況を確認して、もう一度お試しください。'); }
    });
    return () => { live = false; ++homeEpoch.current; };
  }, [user?.id, loadHome, publicDemo, showingInviteSetup, acceptingInvite, shelfProjectId,reloadHome]);
  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setFailedPersonScope(null);
    loadPerson(selectedId).catch(() => {
      if (active) setFailedPersonScope(personScope);
    });
    return () => { active = false; };
  }, [selectedId, personScope, loadPerson, personLoadAttempt]);
  useEffect(() => {
    const returnParams = new URLSearchParams(window.location.search);
    const id = shelfReturnPerson.current || (returnParams.get('tab') === 'books'
      && !returnParams.has('person') && !returnParams.has('publication') ? selfId : null);
    if (!id || screen !== 'home' || !people.some(item => item.id === id)) return;
    shelfReturnPerson.current = null;
    setSelectedId(id);
    setActiveTab(returnParams.get('tab') === 'ring' ? 'ring' : 'books');
    setTrialSavedNotice(returnParams.get('tab') === 'ring' && returnParams.get('trial_saved') === '1');
    const origin = returnParams.get('origin');
    setPersonEntry(origin === 'tree' ? 'tree' : 'home');
    if (origin === 'tree' && people.some(item => item.id === treeViewRef.current.centerId))
      setTreeCenterId(treeViewRef.current.centerId);
    setScreen('person');
    const url = new URL(window.location.href);
    url.searchParams.delete('person');
    url.searchParams.delete('tab');
    url.searchParams.delete('origin');
    url.searchParams.delete('trial_saved');
    window.history.replaceState({}, '', url);
  }, [people, screen, selfId]);
  useEffect(() => {
    if (publicDemo) return undefined;
    if (!familyId || !user || !people.length) return;
    const params = new URLSearchParams(window.location.search);
    const reprintProject = params.get('reprint_project');
    if (reprintProject && !reprintReturnRef.current) {
      reprintReturnRef.current = true;
      void (async () => {
        const { data:project,error } = await dataClient.from('book_projects')
          .select('subject_person_id').eq('id',reprintProject).maybeSingle();
        if (error || !people.some(item => item.id === project?.subject_person_id)) throw new Error('BOOKを確認できませんでした。');
        setSelectedId(project.subject_person_id);
        setActiveTab('books');
        setScreen('person');
        if (params.get('checkout') === 'cancelled') setReprintNotice('増刷のお支払いを中止しました。');
        else if (params.get('checkout') === 'success' && params.get('session_id')) {
          const { data,error } = await dataClient.functions.invoke('sync-checkout-session',{
            body:{ sessionId:params.get('session_id') },
          });
          if (error || !data?.paid || data.order?.book_project_id !== reprintProject)
            throw new Error('増刷のお支払いを確認できませんでした。');
          setReprintNotice('増刷のご注文を受け付けました。');
        }
      })().catch(cause => setError(cause.message)).finally(() => {
        const clean = new URL(window.location.href);
        ['reprint_project','checkout','session_id'].forEach(key => clean.searchParams.delete(key));
        window.history.replaceState({},'',clean);
      });
      return;
    }
    const consultationProject = params.get('family_purchase_project');
    const consultationPerson = params.get('family_person');
    if (params.get('consultation') && consultationProject && consultationPerson
      && !consultationProjectId && people.some(item => item.id === consultationPerson)) {
      setConsultationProjectId(consultationProject);
      setSelectedId(consultationPerson);
      setBookEntry('person');
      setScreen('book-preview');
      return;
    }
    const directProject = params.get('family_project');
    if (directProject && !productionProjectId) {
      setProductionProjectId(directProject); setScreen('book-production'); return;
    }
    if (params.get('checkout') !== 'success' || !params.get('session_id')
      || !params.get('family_purchase_project') || checkoutProjectId) return;
    let live = true;
    dataClient.functions.invoke('sync-checkout-session', {
      body: { sessionId:params.get('session_id') },
    }).then(({ data, error: syncError }) => {
      if (!live) return;
      const target = data?.project;
      if (syncError || !data?.success || !data?.paid
        || target?.id !== params.get('family_purchase_project')
        || !people.some(item => item.id === target.subject_person_id)) {
        setError('購入した人物と作品を確認できませんでした。購入履歴を確認してください。');
        return;
      }
      setSelectedId(target.subject_person_id);
      setBookEntry('person');
      setCheckoutProjectId(target.id);
      setScreen('book-preview');
      const clean = new URL(window.location.href);
      ['checkout','session_id','family_purchase_project'].forEach(key => clean.searchParams.delete(key));
      window.history.replaceState({}, '', clean);
    }).catch(() => { if (live) setError('購入状況を確認できませんでした。'); });
    return () => { live = false; };
  }, [familyId,user?.id,people,checkoutProjectId,consultationProjectId,productionProjectId,publicDemo]);
  useEffect(() => {
    if (publicDemo) return undefined;
    const publicId = shelfReturnPublication.current;
    if (!publicId || !familyId || screen !== 'home') return;
    let live = true;
    Promise.all(people.map(async item => {
      try { return (await familyPlacePublishedBooks(dataClient, item.id))
        .some(book => book.public_id === publicId) ? item.id : null; }
      catch { return null; }
    })).then(matches => {
      if (!live) return;
      shelfReturnPublication.current = null;
      const url = new URL(window.location.href);
      url.searchParams.delete('publication');
      url.searchParams.delete('tab');
      window.history.replaceState({}, '', url);
      const id = matches.find(Boolean);
      if (!id) {
        setError('このWebブックに対応する人物を、現在の家族一覧で見つけられませんでした。');
        return;
      }
      setSelectedId(id);
      setActiveTab('books');
      setScreen('person');
    }).catch(() => {
      if (live) setError('本棚を開けませんでした。もう一度お試しください。');
    });
    return () => { live = false; };
  }, [familyId, people, screen, publicDemo]);
  useEffect(() => {
    const warn = event => {
      if (!pendingAudioRef.current && textRef.current === savedTextRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  useEffect(() => () => {
    clearTimeout(saveTimer.current);
    revokeFamilyPlaceMediaUrls(mediaRef.current);
  }, []);

  const replaceMedia = items => {
    revokeFamilyPlaceMediaUrls(mediaRef.current);
    mediaRef.current = items;
    setMedia(items);
  };

  const rememberTreeView = () => {
    treeViewRef.current = { ...treeViewRef.current, centerId:treeCenterId || selfId || people[0]?.id, scrollY:window.scrollY };
    sessionStorage.setItem(treeReturnKey, JSON.stringify(treeViewRef.current));
  };
  const returnToTree = () => { restoreTreeScrollRef.current = true; setScreen('tree'); };
  const openPerson = (id, entry = 'home') => {
    if (entry === 'tree' && screen === 'tree') rememberTreeView();
    // The same selection reuses its pending load. Only a new load advances the epoch.
    setProfileReturnToTree(false);
    setHomeRecordDraft(null);
    setHomeActivityIntent(null);
    setPersonEntry(entry);
    setError(''); setReprintNotice(''); setTimelineSourceRecord(null); setSelectedId(id); setActiveTab(recordsEnabled ? 'memories' : 'ring');
    if (id !== selectedId) setLoadedPersonScope(null);
    setScreen('person');
  };
  const openFreeTrial = publicDemo ? null : id => window.location.assign(trialPersonUrl(id));
  const measureUsage = (kind, source, resource) => {
    if (user && !dataClient.operator && !publicDemo && !renderRecords) measureFamilyUsage(dataClient, familyId, kind, source, resource);
  };
  const openBookIntroduction = (entry = 'home') => {
    measureUsage('book_entry');
    if (consultationProjectId) {
      const clean = new URL(window.location.href);
      ['consultation','family_person','family_purchase_project'].forEach(key => clean.searchParams.delete(key));
      window.history.replaceState({},'',clean);
    }
    setCheckoutProjectId(null);
    setConsultationProjectId(null);
    setBookEntry(entry);
    setError('');
    setScreen('book-preview');
  };
  const openProduction = id => {
    const next = new URL(window.location.href);
    next.searchParams.set('family_project',id);
    window.history.replaceState({},'',next);
    setProductionProjectId(id); setScreen('book-production');
  };
  const resumeBook = async (id, subjectId = selectedId) => {
    if(dataClient.operator||import.meta.env.VITE_PUBLIC_TEST_MODE==='true')return openProduction(id);
    // Open within the confirmed click, before the async access check, so
    // mobile browsers do not block the new tab after the request completes.
    const opened = window.open('', '_blank');
    if (!opened) throw new Error('別ウィンドウを開けませんでした');
    opened.opener = null;
    try {
      const project = await loadBookProductionProject(dataClient,id);
      if (project.subject_person_id !== subjectId || !isActivePurchasedBook(project))
        throw new Error('購入済みのBOOKを確認できませんでした');
      if (await getBookProductionPhase(dataClient,id) !== 'producing') {
        opened.location.replace(familyBookShelfHref(project.subject_person_id));
        return;
      }
      const { data, error: journeyError } = await dataClient.rpc('family_journey',{p:id});
      const modern = !journeyError && data?.project_id === id && (data.role === 'subject' || data.can_produce);
      if (!modern && project.owner_user_id === user.id && project.subject_person_id === selfId) {
        window.localStorage.setItem(`tateyoko:active-book-project:${user.id}`, id);
        opened.location.replace(new URL('/?app=1', window.location.origin).href);
      } else {
        const destination = new URL('/app', window.location.origin);
        destination.searchParams.set('family_project', id);
        if (familyId) destination.searchParams.set('family_group',familyId);
        opened.location.replace(destination.href);
      }
    } catch (cause) {
      opened.close();
      throw cause;
    }
  };
  const leaveBookIntroduction = () => {
    if (consultationProjectId) {
      const clean = new URL(window.location.href);
      ['consultation','family_person','family_purchase_project'].forEach(key => clean.searchParams.delete(key));
      window.history.replaceState({},'',clean);
      setConsultationProjectId(null);
    }
    if (bookEntry === 'home') { setSelectedId(null); setScreen('home'); return; }
    if (bookEntry === 'books') setActiveTab('books');
    setScreen('person');
  };
  const goHome = async () => {
    if (screen === 'recording' && guardRef.current) {
      guardRef.current(() => { setScreen('story'); });
      return;
    }
    if (activeStory && (textRef.current !== savedTextRef.current || savePromiseRef.current)) {
      try { await flushText(); } catch { setError('保存できていません。再試行してください'); return; }
    }
    replaceMedia([]);
    setHomeRecordDraft(null);
    setActiveStory(null); setSelectedId(null); setScreen('home');
    if (user) await loadHome(user);
  };
  const leaveStory = async (confirmed = false) => {
    clearTimeout(saveTimer.current);
    if (textRef.current !== savedTextRef.current || savePromiseRef.current) {
      try { await flushText(); }
      catch { setError('保存できていません。再試行してください'); return; }
    }
    if (confirmed && savedStoryChanges.current && storyRef.current) measureUsage('story_saved', 'free', storyRef.current.id);
    savedStoryChanges.current = false;
    replaceMedia([]);
    setScreen('person');
    if (person) await loadPerson(person.id);
  };
  const openTreeAt = personId => {
    measureUsage('tree_opened');
    const centerId = personId || selfId || people[0]?.id || null;
    setTreeCenterId(centerId);
    treeViewRef.current = { centerId, scrollLeft:null, scrollY:0 };
    setScreen('tree'); setError('');
  };
  const openHomeActivity = async item => {
    setHomeActivityMessage('');
    const entries = item.entries || [item];
    let response;
    try {
      response = await dataClient.rpc('confirm_family_home_activity',{
        input_family:familyId,input_keys:entries.map(entry => entry.key),
      });
    } catch {
      response = {error:true};
    }
    if (currentHomeAccountScope.current !== personAccountScope) return;
    const {data,error:failure} = response;
    const entry = entries.find(candidate => data?.keys?.includes(candidate.key));
    if (failure || !entry) {
      setHomeActivityMessage(failure ? '記録を確認できませんでした。もう一度お試しください。' : 'この記録は現在表示できません。');
      return;
    }
    openHomeActivityEntry(entry);
  };
  const openHomeActivityEntry = entry => {
    if (entry.kind === 'book' && entry.target) {
      window.location.assign('/?voice=' + encodeURIComponent(entry.target));
      return;
    }
    if (entry.kind === 'person' || entry.kind === 'participant') {
      openTreeAt(entry.person_id);
      return;
    }
    if (!entry.person_id) return;
    openPerson(entry.person_id);
    if (entry.kind === 'story') {
      setHomeActivityIntent({personId:entry.person_id,storyId:entry.id});
      setActiveTab('ring');
    } else if (entry.kind === 'event' || entry.kind === 'memory' && entry.target) {
      setHomeActivityIntent({personId:entry.person_id,eventId:entry.target});
      setActiveTab('timeline');
    } else if (entry.kind === 'memory') {
      setTimelineSourceRecord(entry.id);
      setActiveTab('memories');
    }
  };

  const openTree = () => openTreeAt(null);
  const startAddPerson = (anchorId = null, relation = '') => {
    if (!selfId && (relation === 'self' || !anchorId)) {
      setError('');
      setScreen('onboarding');
      return;
    }
    if (anchorId && screen === 'tree') rememberTreeView();
    const kind = relation === 'self' ? '' : relation;
    const isSelf = relation === 'self' || (!selfId && !anchorId);
    setNewPersonAnchorId(anchorId);
    setNewPersonRelation(kind);
    setSpouseEndReason(null);
    setSiblingParentIds([]);
    setNewIsSelf(isSelf);
    newProfileLink.current = { anchorId: anchorId || selfId, relation: kind, isSelf, siblingParents: [],
      spouseEndReason: null, savedSpouseEndReason: null };
    setExistingPersonId('');
    beginProfile({ ...emptyPersonDraft(), gender: relation === 'father' ? 'male'
      : relation === 'mother' ? 'female' : '' });
    setScreen('add-person');
  };
  const linkExisting = async otherId => {
    setBusy(true); setError('');
    try {
      const anchorId = newPersonAnchorId || selfId;
      if (!anchorId || !newPersonRelation) throw new Error('先に関係を選んでください');
      if (newPersonRelation === 'sibling') {
        if (!siblingParentIds.length) throw new Error('共通の親を選んでください');
        await saveFamilyPlaceSharedParents(dataClient,familyId,otherId,siblingParentIds);
      } else await saveFamilyPlaceRelation(dataClient,familyId,anchorId,otherId,newPersonRelation,null,spouseEndReason);
      await loadHome(user);
      setPromptAfterChange(otherId);
      setTreeCenterId(anchorId);
      setScreen('tree');
    } catch (cause) { setError(cause.message || '関係を保存できませんでした'); }
    finally { setBusy(false); }
  };
  const saveRelationship = async (anchorId, otherId, role, relationId, endReason, parentage) => {
    setBusy(true); setError('');
    try {
      const id = await saveFamilyPlaceRelation(dataClient,familyId,anchorId,otherId,role,relationId,endReason,parentage);
      await loadHome(user); setPromptAfterChange(anchorId); return id;
    } catch (cause) { setError(cause.message || '関係を保存できませんでした'); return false; }
    finally { setBusy(false); }
  };
  const unlinkRelation = async id => {
    setBusy(true); setError('');
    try { await removeFamilyPlaceRelation(dataClient,id);
      await loadHome(user); return true;
    } catch (cause) { setError(cause.message || '関係を解除できませんでした'); return false; }
    finally { setBusy(false); }
  };
  const answerRelationshipSuggestion = async (suggestion, answer) => {
    setPromptAfterChange(null);
    if (!relationshipSuggestions.some(item => item.key === suggestion.key)) return false;
    setBusy(true); setError('');
    try {
      if (suggestion.kind === 'parentage') {
        if (answer === 'later') return true;
        if (!['biological','adoptive'].includes(answer)) return false;
        await confirmFamilyPlaceParentage(dataClient,familyId,suggestion.relation_id,answer);
      } else if (answer === 'yes') {
        const anchor = suggestion.kind === 'shared_child_spouse'
          ? suggestion.person_a_id : suggestion.person_b_id;
        const other = suggestion.kind === 'shared_child_spouse'
          ? suggestion.person_b_id : suggestion.person_a_id;
        await saveFamilyPlaceRelation(dataClient,familyId,anchor,other,
          suggestion.kind === 'shared_child_spouse' ? 'spouse' : 'parent', null, null,
          suggestion.parentage_kind === 'adoptive' ? 'adoptive' : null);
      } else {
        await saveFamilyRelationDecision(dataClient,familyId,suggestion,
          answer === 'no' ? 'declined' : 'later');
      }
      await loadHome(user);
      return true;
    } catch {
      setError('家族関係の確認を保存できませんでした。家系図から関係を開き、再度お試しください。');
      return false;
    } finally { setBusy(false); }
  };
  const finishOnboarding = async event => {
    event.preventDefault();
    if (!familyId || busy) return;
    if (!onboarding.family_name.trim() || !onboarding.given_name.trim() ||
        !onboarding.birth_year || !onboarding.birth_month || !onboarding.gender) {
      setError('姓・名、生年月日の年と月、性別を確認してください。');
      return;
    }
    setBusy(true); setError('');
    try {
      // The existing self-person RPC locks by account and returns the existing
      // linked person on retries. Never infer identity from a matching name.
      const id = publicDemo
        ? await addFamilyPlacePerson(dataClient, familyId, {
          ...onboarding, gender: onboarding.gender === 'undisclosed' ? '' : onboarding.gender,
        }, true)
        : await registerFamilyPlaceSelf(dataClient, familyId, onboarding);
      // BOOK and family app share this Auth user and profile. Fill only an
      // untouched placeholder so an existing purchaser's name is preserved.
      const { data: accountProfile, error: profileError } = publicDemo ? {} : await dataClient
        .from('profiles').select('display_name,name,family_name,given_name')
        .eq('id', user.id).maybeSingle();
      if (profileError) throw profileError;
      if (onboarding.given_name.trim() && accountProfile && !accountProfile.family_name && !accountProfile.given_name
        && ['','あなた'].includes(accountProfile.display_name || '')
        && ['','あなた'].includes(accountProfile.name || '')) {
        const fullName = [onboarding.family_name.trim(),onboarding.given_name.trim()]
          .filter(Boolean).join(' ');
        const { error: updateError } = await dataClient.from('profiles').update({
          family_name:onboarding.family_name.trim() || null,
          given_name:onboarding.given_name.trim(),
          name:fullName,display_name:fullName,
          preferred_name:`${onboarding.given_name.trim()}さん`,
        }).eq('id',user.id);
        if (updateError) throw updateError;
      }
      await loadHome(user, id);
      setTreeCenterId(id);
      if (new URLSearchParams(window.location.search).get('return_trial') === '1') {
        window.location.replace(guestTrialRingReturnUrl(window.location.search));
        return;
      }
      setScreen('home');
    } catch (cause) { setError(cause.message || '登録できませんでした'); }
    finally { setBusy(false); }
  };
  const beginProfile = (fields, personId = null) => {
    clearTimeout(profileSaveTimer.current);
    setError('');
    setPortraitCandidate(null);
    setPortraitCandidateIsNew(false); setPortraitSourceFile(null); setPortraitSourceIsNew(false);
    setProfileSaveStatus('idle');
    setSelectedId(personId);
    profileDraft.current = fields;
    savedProfile.current = fields;
    profilePersonId.current = personId;
    newProfileNeedsReload.current = false;
    composingProfile.current = false;
    setProfile(fields);
  };
  const startProfile = (target = person, fromTree = false, section = 'profile') => {
    if (!target || target.profile_read_only) return;
    setFactDraft(null);
    setFactError('');
    if (fromTree && screen === 'tree') rememberTreeView();
    setProfileReturnToTree(fromTree);
    setProfileSection(section);
    beginProfile({ ...personNameParts(target), family_name_kana: target.family_name_kana || '',
      given_name_kana: target.given_name_kana || '', birth_year: target.birth_year || '',
      birth_month: target.birth_month || '', birth_day: target.birth_day || '',
      birth_historical_date: target.birth_historical_date || null, death_historical_date: target.death_historical_date || null,
      birth_time: target.birth_time?.slice(0, 5) || '',
      is_deceased: isPersonDeceased(target),
      death_year: target.death_year || '', death_month: target.death_month || '',
      death_day: target.death_day || '', maiden_name: target.maiden_name || '',
      maiden_name_kana: target.maiden_name_kana || '',
      notes: target.notes || '', gender: target.gender || '' }, target.id);
    setScreen('profile');
  };
  const adjustPortrait = async () => {
    if (portraitSourceFile) {
      setPortraitCandidate(portraitSourceFile);
      setPortraitCandidateIsNew(portraitSourceIsNew);
      return;
    }
    const path = person.portrait_source_storage_path || person.portrait_storage_path;
    if (!path) return;
    setBusy(true); setError('');
    try {
      const source = await downloadFamilyPlacePortrait(dataClient, path);
      setPortraitSourceFile(source);
      setPortraitSourceIsNew(false);
      setPortraitCandidateIsNew(false);
      setPortraitCandidate(source);
    } catch (cause) { setError(cause.message || '写真を読み込めませんでした'); }
    finally { setBusy(false); }
  };
  const persistProfile = (createIfBlank = false) => {
    clearTimeout(profileSaveTimer.current);
    if (profileSaveOperation.current) return profileSaveOperation.current;
    const link = addingFamily ? newProfileLink.current : null;
    const hasSpouseChange = () => link?.relation === 'spouse' && link.spouseEndReason !== link.savedSpouseEndReason;
    if (profileDraft.current === savedProfile.current && !newProfileNeedsReload.current
      && !hasSpouseChange() && !(link && createIfBlank && !profilePersonId.current))
      return Promise.resolve(true);
    // Only one write at a time. Edits made during a write are saved next.
    const operation = (async () => {
      setProfileSaveStatus('saving');
      if (!profilePersonId.current) {
        const fields = profileDraft.current;
        const { anchorId, relation, isSelf, siblingParents, spouseEndReason: endReason } = link;
        const sibling = relation === 'sibling';
        if (sibling && !siblingParents.length) {
          setProfileSaveStatus('idle');
          return false;
        }
        // Register with one confirmed common parent in the existing create transaction.
        // If another link needs a retry, keep the created person's ID.
        const id = await addFamilyPlacePerson(dataClient, familyId, fields, isSelf,
          sibling ? siblingParents[0] : relation ? anchorId : null, sibling ? 'child' : relation || null, endReason);
        profilePersonId.current = id;
        link.savedSpouseEndReason = endReason;
        newProfileNeedsReload.current = true;
        savedProfile.current = { ...fields, birth_historical_date: null, death_historical_date: null, birth_time: '', is_deceased: false, death_year: '', death_month: '', death_day: '', notes: '' };
      }
      const personId = profilePersonId.current;
      if (newProfileNeedsReload.current) {
        if (link?.relation === 'sibling') {
          await saveFamilyPlaceSharedParents(dataClient,familyId,personId,link.siblingParents.slice(1));
        }
        await loadHome(user);
        setSelectedId(personId);
        setPromptAfterChange(personId);
        newProfileNeedsReload.current = false;
      }
      while (profileDraft.current !== savedProfile.current) {
        const fields = profileDraft.current;
        const patch = await updateFamilyPlacePerson(dataClient, personId, fields,
          undefined, undefined, savedProfile.current);
        setPeople(previous => previous.map(item => item.id === personId ? { ...item, ...patch } : item));
        savedProfile.current = fields;
      }
      while (hasSpouseChange()) {
        const reason = link.spouseEndReason;
        const relationId = await updateFamilyPlaceSpouseEndReason(dataClient, familyId, link.anchorId, personId, reason);
        link.savedSpouseEndReason = reason;
        setRelations(previous => previous.map(row => row.id === relationId ? { ...row, ...unionFields(reason,row.person_a_id===link.anchorId) } : row));
      }
      setProfileSaveStatus('saved');
      return true;
    })().catch(() => {
      setProfileSaveStatus('failed');
      return false;
    }).finally(() => { profileSaveOperation.current = null; });
    profileSaveOperation.current = operation;
    return operation;
  };
  const scheduleProfileSave = () => {
    clearTimeout(profileSaveTimer.current);
    if (!composingProfile.current) profileSaveTimer.current = setTimeout(persistProfile, 600);
  };
  const editProfileFields = change => {
    const current = profileDraft.current;
    const next = typeof change === 'function' ? change(current) : change;
    if (next === current) return;
    profileDraft.current = next;
    setProfile(next);
    setProfileSaveStatus('pending');
    scheduleProfileSave();
  };
  const leaveProfile = async destination => {
    if (busy || composingProfile.current) return;
    if (!canDiscardFactAttachments()) return;
    const noSiblingParents = newProfileLink.current?.relation === 'sibling'
      && !newProfileLink.current.siblingParents.length;
    if (addingFamily && !profilePersonId.current && !profileSaveOperation.current && noSiblingParents) {
      const message = '共通の親が未選択のため、入力内容は保存されません。戻りますか？';
      if (profileDraft.current !== savedProfile.current &&
        !window.confirm(message)) return;
      clearTimeout(profileSaveTimer.current);
    } else if (!await persistProfile()) return;
    destination();
  };
  const savePortrait = async file => {
    setBusy(true);
    setError('');
    const uploadedPaths = [];
    let committed = false;
    try {
      if (!await persistProfile(true) || !profilePersonId.current) throw new Error('本人情報が未保存です');
      const personId = profilePersonId.current;
      let sourcePath = person?.portrait_source_storage_path || person?.portrait_storage_path || null;
      if (portraitCandidateIsNew) {
        const preparedSource = await preparePortraitSource(portraitCandidate);
        sourcePath = await uploadFamilyPlacePortrait(dataClient, user.id, personId, preparedSource);
        uploadedPaths.push(sourcePath);
      }
      const portraitPath = await uploadFamilyPlacePortrait(dataClient, user.id, personId, file);
      uploadedPaths.push(portraitPath);
      let patch;
      if (contextualRecords && portraitCandidateIsNew && newPortraitRecord.current) {
        const store = createFamilyRecordShelfStore(dataClient,user.id,familyId,personId,true);
        await store.prepareOriginal({id:newPortraitRecord.current,kind:'photo',file:await preparePortraitSource(portraitCandidate)});
        const {error} = await dataClient.rpc('save_new_family_person_portrait',{
          input_person:personId,input_portrait:portraitPath,input_source:sourcePath,input_record:newPortraitRecord.current,
        });
        if (error) throw error;
        patch={portrait_storage_path:portraitPath,portrait_source_storage_path:sourcePath};
      } else patch = await updateFamilyPlacePerson(dataClient, personId, null, portraitPath, sourcePath);
      committed = true;
      const portraitUrl = URL.createObjectURL(file);
      portraitUrlsRef.current.set(portraitPath, portraitUrl);
      setPeople(previous => previous.map(item => item.id === personId
        ? { ...item, ...patch, portrait_url: portraitUrl } : item));
      setPortraitSourceFile(portraitCandidate);
      setPortraitSourceIsNew(false);
      setPortraitCandidate(null);
    } catch {
      if (!committed && uploadedPaths.length) await dataClient.storage.from('family-person-portraits')
        .remove(uploadedPaths).catch(() => {});
      throw new Error('写真を保存できませんでした。もう一度お試しください。');
    } finally { setBusy(false); }
  };
  const canDiscardFactAttachments = () => !factDraft?.attachments?.length
    || window.confirm('保存していない添付があります。閉じますか？');
  const openFact = async (item, inEditor = false) => {
    if (busy || !canDiscardFactAttachments()) return;
    setFactError('');
    setFactSharingOpen(false);
    let audience=null;
    if(contextualRecords && !item && !publicationOptions?.active) {
      const {data,error}=studioCanEditRecords ? {data:{scope:'private',groups:[],group_ids:[]}}
        : await dataClient.rpc('family_person_timeline_area',{input_person:person.id});
      if(error || !data) {setError('年表の基本共有範囲を読み込めませんでした。');return;}
      const groupIds=data.groups.filter(group=>group.can_select && data.group_ids.includes(group.id)).map(group=>group.id);
      audience={scope:data.scope,groupIds};
      if (audience.scope==='group' && !groupIds.length) setFactSharingOpen(true);
    }
    if (contextualRecords && item?.collaborative && (!item.confirmed_publication || person.id===selfId)) {
      const {data,error} = await dataClient.rpc('family_collaborative_fact_scope',{input_fact:item.id});
      if(error || !data) { setError('この出来事の共有範囲を読み込めませんでした。'); return; }
      audience={scope:data.scope,groupIds:data.group_ids};
    }
    const sourceId = item?.person_id || person.id;
    setFactDraft({ ...(item || {...emptyFactDraft(), ...(contextualRecords && {fact_type:'other'})}), attachments:[], audience,
      show_in_timeline:item?.show_in_timeline !== false, yearWasMissing:Boolean(item && item.show_in_timeline !== false && !item.event_year),
      publication:!item && publicationOptions?.active,
      person_id:sourceId, openedInEditor:inEditor, relatedPeople:[sourceId, ...(item?.related_person_ids || [])] });
    if (!inEditor && activeTab === 'memories') setActiveTab('timeline');
    return true;
  };
  const saveFact = async event => {
    event.preventDefault();
    if (factSaveLock.current || busy || hasIncompleteAttachmentSharing(factDraft.attachments)) return;
    if (!factDraft.label?.trim() || ((!factDraft.id || factDraft.show_in_timeline && !factDraft.yearWasMissing) && !Number(factDraft.event_year))) {
      setFactError('年表に表示する出来事には、出来事名と年を入力してください。');
      return;
    }
    factSaveLock.current = true;
    setBusy(true); setFactError('');
    let factId;
    let remaining = factDraft.attachments.length;
    try {
      if (factDraft.publication || factDraft.confirmed_publication) {
        const details={label:factDraft.label,detail:factDraft.detail,kind:factDraft.fact_type,year:Number(factDraft.event_year)||null,
          month:Number(factDraft.event_month)||null,day:Number(factDraft.event_day)||null,
          ...(factDraft.audience && {audience:factDraft.audience})};
        if (factDraft.confirmed_publication) {
          const {error}=await dataClient.rpc('edit_confirmed_family_timeline_event',{
            input_fact:factDraft.id,input_event:details,
          });
          if (error) throw error;
        } else {
          const assets=[...(factDraft.savedPublicationAssets || [])];
          for (const attachment of factDraft.attachments) {
            const record=toAttachmentRecord(attachment,[factDraft.person_id]);
            const [saved]=await timelineRecordStore.save([record]);
            assets.push(saved.id);
            setFactDraft(current=>({...current,savedPublicationAssets:[...assets],
              attachments:current.attachments.filter(item=>item.id!==attachment.id)}));
          }
          const outcome=await timelineRecordStore.submitTimeline(factDraft.draft_id,details,assets);
          setPublicationNotice(outcome==='published' ? '年表に掲載しました。' : '年表の掲載リクエストを送りました。');
        }
        setFactDraft(null);
        setPublicationCount(n=>n+1);
        reloadRecordEvents();
        return;
      }
      if (factDraft.audience) {
        const {data,error} = await dataClient.rpc('save_family_event',{
          input_person:factDraft.person_id, input_people:factDraft.relatedPeople,input_fact:factDraft.id || factDraft.draft_id,input_kind:factDraft.fact_type,
          input_label:factDraft.label,input_year:Number(factDraft.event_year)||null,input_month:Number(factDraft.event_month)||null,
          input_day:Number(factDraft.event_day)||null,input_detail:factDraft.detail||'',
          input_scope:factDraft.audience.scope,input_groups:factDraft.audience.groupIds,input_show:factDraft.show_in_timeline,
        });
        if(error || !data) throw error || new Error('出来事を保存できませんでした。');
        factId=data;
      } else factId = await saveFamilyPlaceFact(dataClient, user.id, person, factDraft);
      measureUsage('timeline_saved', 'timeline', factId);
      setFactDraft(current => ({ ...current, id:factId, collaborative:Boolean(current.audience) }));
      for (const attachment of factDraft.attachments) {
        if (studioCanEditRecords && attachment.record) {
          const linked = await timelineRecordStore.forEdit(attachment.record);
          await timelineRecordStore.save([linked],{mode:'existing',id:factId});
          refreshRecordTimeline();
        } else if ((contextualRecords || demoRecordStore) && attachment.file) {
          const eventPerson = factDraft.person_id;
          const store = demoRecordStore || (eventPerson === selectedId ? timelineRecordStore : null)
            || createFamilyRecordShelfStore(dataClient,user.id,familyId,eventPerson,true);
          await store.save([toAttachmentRecord(attachment,[...new Set([eventPerson,...factDraft.relatedPeople])])],
            {mode:'existing',id:factId});
          refreshRecordTimeline();
        } else {
          const photo = await saveFamilyTimelinePhoto(dataClient, user.id, {...person,id:factDraft.person_id}, { id:factId }, attachment);
          updateTimelinePhotos(photos => [...photos.filter(item => item.id !== photo.id), photo]);
        }
        remaining--;
        setFactDraft(current => ({ ...current,
          attachments:current.attachments.filter(item => item.id !== attachment.id) }));
      }
      await loadPerson(person.id);
      setFactDraft(null);
      if (profileSection === 'facts') setScreen('person');
    } catch (cause) {
      const message = cause.message === familyStorageFullMessage ? familyStorageFullMessage
        : cause.code === TIMELINE_ATTACHMENT_LIMIT_ERROR ? timelineAttachmentLimitMessage
        : !factId ? '出来事を保存できませんでした。入力を残したまま再試行できます。'
        : remaining ? '出来事は保存済みです。残りの添付の保存をもう一度お試しください。'
          : '保存しましたが、年表を更新できませんでした。もう一度お試しください。';
      setFactError(message);
    } finally { factSaveLock.current = false; setBusy(false); }
  };
  const removeFact = async () => {
    if (busy || !factDraft?.id || !factDraft.collaborative || factSaveLock.current) return;
    if (!window.confirm('この出来事と添付を年表から削除しますか？ 記録タブの元の写真は残ります。')) return;
    factSaveLock.current=true;
    setBusy(true);setFactError('');
    try {
      const {error}=factDraft.confirmed_publication
        ? await dataClient.rpc('edit_confirmed_family_timeline_event',{input_fact:factDraft.id,input_event:{},input_delete:true})
        : await dataClient.rpc('remove_family_collaborative_fact',{input_fact:factDraft.id});
      if(error) throw error;
      await loadPerson(person.id);
      setFactDraft(null);
    } catch { setFactError('出来事を削除できませんでした。もう一度お試しください。'); }
    finally {factSaveLock.current=false;setBusy(false);}
  };
  const updateTimelinePhotos = change => setTimelinePhotos(previous => ({
    scope: timelinePhotoScope,
    photos: change(previous?.scope === timelinePhotoScope ? previous.photos : []),
  }));
  const addTimelinePhoto = async (event, draft) => {
    const store = demoRecordStore || (contextualRecords ? timelineRecordStore : null);
    if (event.profileEvent && store) {
      if (draft.record) await store.linkProfileEvent(event.profileEvent,draft.record.id);
      else await store.save([toAttachmentRecord(draft,[person.id])],{mode:'profile',id:event.profileEvent});
      refreshRecordTimeline();
      return;
    }
    const sourceId = facts.find(fact=>fact.id===event.id)?.person_id || person.id;
    const photo = await saveFamilyTimelinePhoto(dataClient, user.id, {...person,id:sourceId}, event, draft);
    updateTimelinePhotos(photos => [...photos.filter(item => item.id !== photo.id), photo]);
  };
  const unlinkProfileEventRecord = async (event, recordId) => {
    const source = event.sourcePersonId;
    const store = source ? createFamilyRecordShelfStore(dataClient,user.id,familyId,source,true,studioRecords)
      : demoRecordStore || timelineRecordStore;
    await store.unlinkProfileEvent(event.profileEvent || 'birth-year',recordId);
    refreshRecordTimeline();
  };
  const editTimelineCaption = async (photo, caption) => {
    if (photo.record_asset_id) {
      const saved=await saveFamilyTimelinePhoto(dataClient,user.id,{...person,id:photo.person_id || person.id},
        {id:photo.fact_id,profileEvent:photo.profile_event},{
          id:photo.id,record:{id:photo.record_asset_id},caption,
        });
      updateTimelinePhotos(photos=>photos.map(item=>item.id===photo.id?saved:item));
      return;
    }
    await editFamilyTimelinePhotoCaption(dataClient, photo.id, caption);
    updateTimelinePhotos(photos => photos.map(item => item.id === photo.id ? { ...item, caption: caption.trim() } : item));
  };
  const deleteTimelinePhoto = async photo => {
    await removeFamilyTimelinePhoto(dataClient, photo);
    updateTimelinePhotos(photos => photos.filter(item => item.id !== photo.id));
  };
  const finishStoryWithSharing = async () => {
    if (!firstStoryScopePending) return leaveStory(true);
    try {
      const {data:defaultScope,error}=await dataClient.rpc('family_first_story_sharing',{
        input_story:storyRef.current.id,
      });
      if (error) throw error;
      if (!defaultScope) { setFirstStoryScopeOpen(true); return; }
      const {data,error:saveError}=await dataClient.rpc('set_family_story_sharing',{
        input_story:storyRef.current.id,input_scope:defaultScope.scope,input_groups:defaultScope.group_ids,
      });
      if (saveError || !data) throw saveError || new Error('共有範囲を保存できませんでした。');
      storyRef.current=data;
      setActiveStory(data);
      setFirstStoryScopePending(false);
      await leaveStory(true);
    } catch {
      setError('共有範囲を保存できませんでした。もう一度お試しください。');
    }
  };
  const openStory = async question => {
    if (!person || !user) return;
    setBusy(true); setError('');
    try {
      // Only new stories use this default; opening an existing story keeps
      // its stored visibility, including a previously set private key.
      const visibility = contextualRecords || dataClient.operator ? 'private' : 'family';
      const existing = stories.some(story=>story.question_slot===question.slot);
      const row = await getOrCreateFamilyPlaceStory(dataClient, user.id, person, question, visibility);
      const items = await familyPlaceMedia(dataClient, row.id);
      setFirstStoryScopeOpen(false);
      setFirstStoryScopePending(contextualRecords && !existing && !dataClient.operator);
      storyRef.current = row; setActiveStory(row); setStoryQuestion(question);
      savedStoryChanges.current = false;
      textRef.current = row.body || ''; savedTextRef.current = row.body || '';
      setBody(row.body || ''); replaceMedia(items); setSaveState('saved');
      setScreen('story');
      await loadPerson(person.id);
    } catch (cause) { setError(cause.message || '記録を開けませんでした'); }
    finally { setBusy(false); }
  };
  const saveRingStory = async (story, body) => {
    if (!user || !person || (person.id !== selfId && !story.canEdit)) throw new Error('この語りを編集できません。');
    let updated;
    if (story.source === 'book') updated = await updateFamilyPlaceBookStory(dataClient, story, body,
      story.visibility === 'private');
    else {
      const row = stories.find(item => item.id === story.id);
      if (!row) throw new Error('語りを読み込み直してください。');
      const saved = await saveFamilyPlaceStory(dataClient, row, {
        body, transcript_raw:row.transcript_raw || '',
        transcript_readable:row.transcript_readable || '', transcript_essay:row.transcript_essay || '',
      });
      updated = { ...story, body:saved.body, revision:saved.revision };
    }
    measureUsage('story_saved', story.source, story.id);
    await loadPerson(person.id);
    return updated;
  };
  const deleteRingStory = async story => {
    if (!person || story.source !== 'book' || !story.canDelete || story.completed) {
      throw new Error('この語りは削除できません。');
    }
    await deleteEditableBookStory(dataClient, {
      projectId:story.projectId, answerId:story.id, questionId:story.questionId, textRevision:story.text_revision,
    });
    setBookStories(previous => previous.filter(row => row.id !== story.id));
    loadPerson(person.id).catch(cause => console.warn('年輪の再読み込みに失敗しました', cause));
  };
  const polishRingStory = async (story, body, style) => {
    if (!user || !person || (person.id !== selfId && !story.canEdit)) throw new Error('この語りを編集できません。');
    const source = body.trim();
    if (!source) throw new Error('文章を入力してください。');
    if (story.source === 'book' && (story.sequenceOrder || story.canEdit)) {
      const { data, error } = await dataClient.functions.invoke('polish-written-answer', {
        body:{ projectId:story.projectId, sequenceOrder:story.sequenceOrder,
          ...(person.id !== selfId ? { ringAnswerId:story.id } : {}),
          text:source, questionText:story.question, style },
      });
      if (error || !data?.success || !data.candidate)
        throw new Error(data?.error || '文章を整えられませんでした。元の文章は残っています。');
      return data.candidate;
    }
    const input = story.source === 'free'
      ? { freeStoryId:story.id, answerId:story.id }
      : { answerId:story.id, bookProjectId:story.projectId };
    const { data, error } = await dataClient.functions.invoke('polish-transcript', {
      body:{...input, transcriptRaw:source, questionText:story.question},
    });
    if (error || !data?.success)
      throw new Error(data?.error || '文章を整えられませんでした。元の文章は残っています。');
    return style === 'essay' ? data.transcript_essay : data.transcript_readable;
  };
  const lockRingStory = async (story, locked) => {
    if (!user || !person || (person.id !== selfId && !story.canLock)) throw new Error('この語りの公開範囲を変更できません。');
    let updated;
    if (story.source === 'book' && story.canLock) updated = await setCompletedBookStoryVisibility(dataClient,story,locked);
    else if (story.source === 'book' && bookNenrinSharingEnabled) {
      const { data, error } = await dataClient.rpc('set_book_answer_lock', {
        p: story.projectId, target: story.id, locked, expected: story.visibility === 'private',
      });
      if (error) throw error;
      updated = { ...story, visibility: data ? 'private' : 'family' };
    }
    else if (story.source === 'book') updated = await updateFamilyPlaceBookStory(dataClient, story,
      story.body, locked);
    else {
      const row = stories.find(item => item.id === story.id);
      if (!row) throw new Error('語りを読み込み直してください。');
      const saved = await setFamilyPlaceStoryVisibility(dataClient, row, locked ? 'private' : 'family');
      updated = { ...story, visibility:saved.visibility, revision:saved.revision };
    }
    await loadPerson(person.id);
    return updated;
  };
  const loadRingMedia = async story => story.source === 'privateInterview'
    ? await (async () => {
      if (!story.audioPath) return [];
      const {data,error} = await dataClient.storage.from('audio').createSignedUrl(story.audioPath,600);
      if (error) throw error;
      return [{id:story.id,kind:'audio',url:data.signedUrl}];
    })()
    : story.source === 'published'
    ? (await Promise.all([
      loadSampleWebBookAssets(supabaseClient, story, 'photo', story.item.photos || []),
      loadSampleWebBookAssets(supabaseClient, story, 'audio', story.item.audio || []),
    ])).flat()
    : story.source === 'book'
    ? familyPlaceBookMedia(dataClient, story.id,{ delegated:story.canEdit && person.id !== selfId, recordReuse:contextualRecords })
    : (await familyPlaceMedia(dataClient, story.id,{recordReuse:contextualRecords})).map(item => ({
      ...item, kind:item.asset_type,
    }));
  const loadRingListPhotos = async story => story.source === 'published'
    ? loadSampleWebBookAssets(supabaseClient, story, 'photo', (story.item.photos || []).slice(0, 3))
    : story.source === 'book'
    ? familyPlaceBookMedia(dataClient, story.id, { kind:'photo', limit:3,
      delegated:story.canEdit && person.id !== selfId, recordReuse:contextualRecords })
    : familyPlaceMedia(dataClient, story.id, { kind:'photo', limit:3, recordReuse:contextualRecords });
  const addRingPhoto = async (story, file) => {
    if (!user || !person || (person.id !== selfId && !story.canEdit)) throw new Error('この語りを編集できません。');
    const count = async (table, column, kind = null) => {
      let query = dataClient.from(table).select('id',{count:'exact',head:true}).eq(column,story.id);
      if (kind) query = query.eq('asset_type',kind);
      const result = await query;
      if (result.error) throw result.error;
      return result.count || 0;
    };
    const photoCount = story.source === 'free'
      ? await count('family_free_story_media','story_id','photo')
      : await (async () => {
        const { data, error } = await dataClient.from('family_ring_story_media')
          .select('storage_path').eq('answer_id',story.id);
        if (error) throw error;
        let primaryPhotos;
        if (story.canEdit && person.id !== selfId) {
          const assets=await familyPlaceDelegatedAnswerMedia(dataClient,story.id);
          primaryPhotos=assets.filter(asset=>asset.asset_type==='photo').length;
        } else primaryPhotos=await count('media_assets','answer_id','photo');
        return primaryPhotos + (data || []).filter(item => !/\.(?:m4a|webm|aac|mp3|wav|ogg)$/i.test(item.storage_path || '')).length;
      })();
    if (photoCount >= STORY_PHOTO_LIMIT) throw new Error(storyPhotoLimitMessage);
    if(dataClient.attachMedia&&!story.completed) await dataClient.attachMedia(story.id,file,story.source);
    else if (story.source === 'free') await addFamilyPlaceMedia(dataClient,user.id,story.id,file,'photo');
    else if (story.completed) await addFamilyRingPhoto(dataClient,user.id,story,person.id,file);
    else if (person.id !== selfId) {
      const draft = new BookAnswerPhotoDraft({client:dataClient,userId:user.id,projectId:story.projectId,
        questionId:story.questionId});
      await draft.attachToAnswer(file,story.id,photoCount);
    }
    else {
      const { data:managed, error:managedError } = await dataClient.rpc('family_managed',{p:story.projectId});
      if (managedError) throw managedError;
      if (managed) {
        const api = createFamilyApi(dataClient,{ allowProduction:true });
        await createFamilyStoryAccess(dataClient,api,story.projectId).addPhoto(file,story.id);
      } else await addPersonalBookStoryPhoto(dataClient,user,story,person,file);
    }
    await loadPerson(person.id);
  };
  const addRingRecordPhotos = async (story, records) => {
    const { error } = await dataClient.rpc('attach_family_record_to_ring',{
      input_kind:story.source, input_story:story.id, input_assets:records.map(record=>record.id),
    });
    if (error) throw new Error(error.code==='22023' ? storyPhotoLimitMessage : 'この語りに記録を添えられませんでした。');
    await loadPerson(person.id);
  };
  const addRingVoice = async (story, blob, seconds, options = {}) => {
    if (!user || !person || (person.id !== selfId && !story.canEdit)) throw new Error('この語りを編集できません。');
    if (!blob?.size) throw new Error('録音を確認してください。');
    if(options.fileOnly){
      if(story.completed)throw Error('この語りは確定済みです。');
      if(dataClient.attachMedia)await dataClient.attachMedia(story.id,blob,story.source,{seconds});
      else if(story.source==='free')await addFamilyPlaceMedia(dataClient,user.id,story.id,blob,'audio',seconds);
      else await attachPersonalAudio(dataClient,user.id,story.id,blob,seconds);
      await loadPerson(person.id);
      return;
    }
    if(dataClient.operator){
      if(!dataClient.assisted)throw Error('対面収録を開始してください。');
      if(options.analyzeOnly){
        const raw=await dataClient.transcribe(blob,seconds);
        return {raw,readable:raw,essay:''};
      }
      const saved=await dataClient.attachMedia(story.id,blob,story.source,{seconds,voice:{
        body:options.body,revision:story.source==='free'?story.revision:story.text_revision,locked:Boolean(options.locked),
      }});
      await loadPerson(person.id);
      return {...story,...saved.story};
    }
    const form = new FormData();
    form.append('mode',options.analyzeOnly ? 'analyze' : 'commit');
    form.append('source',story.source === 'free' ? 'free' : 'book');
    form.append('answerId',story.id);
    form.append('durationSeconds',String(seconds));
    form.append('questionText',story.question || '');
    form.append('audio',blob,blob.type.includes('webm') ? 'voice.webm' : 'voice.m4a');
    if (!options.analyzeOnly) {
      form.append('body',options.body || '');
      form.append('expectedRevision',String(story.source === 'free' ? story.revision : story.text_revision));
      form.append('private',String(Boolean(options.locked)));
      form.append('raw',options.raw || '');
      form.append('readable',options.readable || '');
      form.append('essay',options.essay || '');
      form.append('style',options.style || 'readable');
    }
    const { data, error } = await dataClient.functions.invoke('family-ring-voice',{body:form});
    if (error || !data?.success) {
      const detail = await error?.context?.json?.().catch(() => null);
      throw new Error(detail?.error || data?.error || '声を処理できませんでした。');
    }
    if (options.analyzeOnly) return {
      raw:data.transcript_raw,readable:data.transcript_readable,essay:data.transcript_essay,
    };
    measureUsage('story_saved', story.source, story.id);
    await loadPerson(person.id);
    return { ...story, body:data.story.body,
      ...(story.source === 'free' ? {revision:data.story.revision}
        : {text_revision:data.story.text_revision}) };
  };
  const flushText = async () => {
    if (!storyRef.current) return;
    if (savePromiseRef.current) return savePromiseRef.current;
    const operation = (async () => {
      try {
      while (textRef.current !== savedTextRef.current) {
        const nextText = textRef.current;
        setSaveState('saving');
        const updated = await saveFamilyPlaceStory(dataClient, storyRef.current, {
          body: nextText,
          transcript_raw: storyRef.current.transcript_raw || '',
          transcript_readable: storyRef.current.transcript_readable || '',
          transcript_essay: storyRef.current.transcript_essay || '',
        });
        storyRef.current = updated; setActiveStory(updated);
        savedTextRef.current = nextText;
        savedStoryChanges.current = true;
      }
      setSaveState('saved');
      if (person) await loadPerson(person.id);
      } catch (cause) { setSaveState('failed'); throw cause; }
    })();
    savePromiseRef.current = operation;
    try { return await operation; }
    finally { savePromiseRef.current = null; }
  };
  const editBody = value => {
    textRef.current = value; setBody(value); setSaveState('saving');
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      flushText().catch(cause => setError(cause.message || '文章を保存できませんでした'));
    }, 700);
  };
  const changeVisibility = async next => {
    if (next === activeStory?.visibility) return;
    setError('');
    try {
      clearTimeout(saveTimer.current);
      if (textRef.current !== savedTextRef.current || savePromiseRef.current) await flushText();
      setSaveState('saving');
      const updated = await setFamilyPlaceStoryVisibility(dataClient, storyRef.current, next);
      storyRef.current = updated; setActiveStory(updated);
      setSaveState('saved');
    } catch (cause) { setSaveState('failed'); setError(cause.message || '公開範囲を変更できませんでした'); }
  };
  const saveMedia = async (file, kind, seconds) => {
    setError('');
    clearTimeout(saveTimer.current);
    if (textRef.current !== savedTextRef.current || savePromiseRef.current) await flushText();
    setSaveState('saving');
    const item = dataClient.attachMedia
      ? await dataClient.attachMedia(storyRef.current.id,file,'free',{seconds})
      : await addFamilyPlaceMedia(dataClient, user.id, storyRef.current.id, file, kind, seconds);
    savedStoryChanges.current = true;
    const refreshed = await familyPlaceMedia(dataClient, storyRef.current.id);
    replaceMedia(refreshed); setSaveState('saved');
    await loadPerson(person.id);
    return item;
  };
  const addPhoto = async file => {
    try { await saveMedia(file, 'photo'); setPhotoOpen(false); }
    catch (cause) { setSaveState('failed'); setError(cause.message || '写真を保存できませんでした'); throw cause; }
  };
  const processAudio = async (path, durationSeconds = null) => {
    const story = storyRef.current;
    let raw = '';
    let polished;
    if(dataClient.operator){
      const downloaded=await dataClient.storage.from('audio').download(path);
      if(!downloaded.data)throw Error('音声を開けませんでした。');
      raw=await dataClient.transcribe(downloaded.data,durationSeconds);
      polished={transcript_readable:raw};
    } else if (publicDemo) {
      const downloaded = await dataClient.storage.from('audio').download(path);
      if (downloaded.error || !downloaded.data) throw downloaded.error || new Error('音声を開けませんでした');
      const form = new FormData();
      form.append('browserId', demo.sessionId());
      form.append('questionText', story.question_text);
      form.append('durationSeconds', String(durationSeconds ?? mediaRef.current.find(item => item.storage_path === path)?.duration_seconds ?? 0));
      const audioType = downloaded.data.type.split(';')[0];
      const audio = downloaded.data.type === audioType ? downloaded.data
        : new Blob([downloaded.data], { type:audioType });
      form.append('audio', audio, audioType === 'audio/webm' ? 'demo.webm' : 'demo.m4a');
      const result = await supabaseClient.functions.invoke('public-demo-ai', { body:form });
      if (result.error || !result.data?.success)
        throw result.error || new Error(result.data?.error || 'AIを利用できませんでした');
      raw = result.data.transcript_raw || '';
      polished = result.data;
    } else {
    const transcript = await dataClient.functions.invoke('transcribe-audio', { body: {
      freeStoryId: story.id, answerId: story.id, questionText: story.question_text, audioPaths: [path],
    } });
    if (transcript.error || !transcript.data?.success)
      throw transcript.error || new Error(transcript.data?.error || '文字起こしに失敗しました');
    raw = transcript.data.transcript_raw || '';
    const polish = await dataClient.functions.invoke('polish-transcript', { body: {
      freeStoryId: story.id, answerId: story.id, questionText: story.question_text, transcriptRaw: raw,
    } });
    if (polish.error || !polish.data?.success)
      throw polish.error || new Error(polish.data?.error || '文章整形に失敗しました');
    polished = polish.data;
    }
    const readable = polished.transcript_readable || raw;
    const updated = await saveFamilyPlaceStory(dataClient, storyRef.current, {
      body: readable, transcript_raw: raw, transcript_readable: readable,
      transcript_essay: polished.transcript_essay || '',
    });
    storyRef.current = updated; setActiveStory(updated);
    textRef.current = readable; savedTextRef.current = readable; setBody(readable);
    setSaveState('saved'); setRecordingError('');
  };
  const onRecorded = async (_transcript, seconds, _url, blob) => {
    pendingAudioRef.current = blob;
    try {
      const item = await saveMedia(blob, 'audio', Math.round(seconds));
      pendingAudioRef.current = null;
      setScreen('story');
      try { await processAudio(item.path, Math.min(30, Math.round(seconds))); }
      catch (cause) { setRecordingError(cause.message || '文字起こしを再試行してください'); }
      return true;
    } catch (cause) {
      setSaveState('failed'); setRecordingError(cause.message || '音声を保存できませんでした');
      return false;
    }
  };

  useEffect(() => {
    const restoreAccountSwitch = ({ state }) => {
      setSwitchingAccountFrom(state?.familyAccountSwitch || null);
    };
    window.addEventListener('popstate', restoreAccountSwitch);
    return () => window.removeEventListener('popstate', restoreAccountSwitch);
  }, []);

  const userId = user === null ? null : user?.id;
  const accountSwitchOpen = !!userId && switchingAccountFrom === userId;
  useEffect(() => {
    if (accountSwitchOpen) accountSwitchBackButton.current?.focus();
    if (userId !== undefined && switchingAccountFrom && switchingAccountFrom !== userId) {
      const state = { ...window.history.state };
      delete state.familyAccountSwitch;
      window.history.replaceState(state, '');
      setSwitchingAccountFrom(null);
    }
  }, [accountSwitchOpen, switchingAccountFrom, userId]);

  // Keep the active session until the user finishes authenticating again.
  const openAccountSwitch = () => {
    window.history.pushState({ ...window.history.state, familyAccountSwitch: user.id }, '');
    setSwitchingAccountFrom(user.id);
  };
  const finishAccountSwitch = async () => {
    const { data } = await dataClient.auth.getUser();
    if (!data.user) return;
    const state = { ...window.history.state };
    delete state.familyAccountSwitch;
    window.history.replaceState(state, '');
    setSwitchingAccountFrom(null);
    setUser(data.user);
  };

  if (user === undefined) return <BookLoading message="ログイン状態を確認しています…"/>;
  if (accountSwitchOpen) return <main className="fp-auth book-user-light">
    <div className="fp-auth-navigation">
      <button type="button" ref={accountSwitchBackButton} onClick={() => window.history.back()}>
        <ChevronLeft aria-hidden="true"/>元の画面に戻る
      </button>
    </div>
    <Scene_Login familyPlaceLogin familyLineInvite={lineVerificationInvite}
      familyTrialSave={entryParams.get("return_trial") === "1"} onLogin={finishAccountSwitch}/>
  </main>;
  if (!user) return <div className="fp-auth book-user-light">{demoLoginOpen
    ? <FamilyPlaceDemoLogin client={dataClient} onBack={() => setDemoLoginOpen(false)}
        onAuthenticated={setUser}/>
    : <><div className="fp-auth-navigation"><a href="/"><ChevronLeft aria-hidden="true"/>公式サイトへ戻る</a></div>
      {loginUnavailable && <div className="px-4 py-2 text-center text-sm" role="status">
        ログイン状態を確認できませんでした。
        <button type="button" className="underline py-2" onClick={() => window.location.reload()}>もう一度確認する</button>
      </div>}
      <Scene_Login familyPlaceLogin familyLineInvite={lineVerificationInvite}
      familyTrialSave={entryParams.get("return_trial") === "1"} onLogin={() =>
      dataClient.auth.getUser().then(({ data }) => setUser(data.user))} />
      {!acceptingInvite && !showingInviteSetup && <button type="button" className="fp-demo-login-entry" onClick={() => setDemoLoginOpen(true)}>
        デモアカウントで開く
      </button>}</>}</div>;
  if (acceptingInvite) return invitationToken
    ? <FamilyInvitationAcceptance key={user.id} client={dataClient} token={invitationToken} lineVerification={lineVerificationInvite} onSwitchAccount={openAccountSwitch} onAccepted={result => {
      sessionStorage.removeItem('family-invitation-link');
      if (typeof result.start_join === 'boolean') {
        window.location.replace('/?app=family_place&book_start_approved=1');
        return;
      }
      const project = result.books?.[0];
      if (!result.include_family && project) {
        window.location.replace(familyBookProjectShelfHref(project.project_id));
      } else {
        const params = new URLSearchParams({ app: 'family_place', family_group: result.family_id });
        if (contextualRecords) params.set('family_record_sharing','1');
        else if (result.include_family) params.set('group_setup','1');
        if (project || !result.include_family) {
          params.set('person',result.person_id); params.set('tab',project ? 'books' : 'ring');
        }
        window.location.replace('/?' + params);
      }
    }}/>
    : <main className="fp-app fp-section"><p>元の招待リンクを開き直してください。</p><a href="/app">家族アプリのホームへ戻る</a></main>;
  if (shelfProjectId) return <React.Suspense fallback={<BookLoading/>}>
    <FamilyBookAccess key={`${user.id}:${shelfProjectId}`} client={dataClient} userId={user.id} projectId={shelfProjectId}/>
  </React.Suspense>;
  if (showingInviteSetup) return <main className="fp-app">
    <header className="fp-header"><button onClick={() => window.history.length > 1
      ? window.history.back() : window.location.assign('/app')}><ChevronLeft/>戻る</button></header>
    <FamilyInvitation client={dataClient} familyId={entryParams.get('family_group')}
      projectId={entryParams.get('invite_project')} initialPersonId={entryParams.get('invite_person')}
      kind={entryParams.get('invite_setup')}/>
  </main>;
  if (accessState === 'denied') return <main className="fp-app fp-access-message"><h1>家族の場所</h1>
    <p>このアカウントは先行利用の対象ではありません。</p>
    <button type="button" onClick={openAccountSwitch}>別のアカウントで開く</button></main>;
  if (accessState !== 'allowed' || verifiedUserId !== user.id) return <main className="fp-app fp-access-message">
    <p>{accessState === 'error' ? '家族の場所を開けませんでした。' : '利用権限を確認しています…'}</p>
    {accessState === 'error' && <><p role="alert">{error}</p>
      <button type="button" onClick={() => setReloadHome(n => n+1)}>もう一度読み込む</button></>}</main>;
  if (!publicDemo && entryParams.get('family_change')) return <FamilyChangeReview client={dataClient}
    id={entryParams.get('family_change')} userId={user.id}/>;
  const openHousehold = id => {
    const destination = new URL(window.location.href);
    destination.searchParams.delete('family_new');
    if (id) {
      destination.searchParams.set('family_group', id);
      destination.searchParams.delete('family_choose');
    } else {
      destination.searchParams.delete('family_group');
      destination.searchParams.set('family_choose', '1');
    }
    window.location.assign(destination.href);
  };
  const householdManagementProps = dataClient.operator ? {} : {
    client:dataClient, activeId:familyId,
    onArchived:() => window.location.assign('/app?family_choose=1'),
    onCreate:households.length === 0 ? () => window.location.assign('/app?family_new=1') : null,
  };
  const setHouseholdHidden = async (id, hidden) => {
    const { error } = await dataClient.rpc('set_family_household_picker_hidden', { input_family:id, input_hidden:hidden });
    if (error) throw error;
    setHouseholds(current => current.map(item => item.id === id ? { ...item, is_hidden:hidden } : item));
  };
  if (householdPicker && homeChoice?.userId === user.id) return <main className="fp-app fp-access-message">
    {homeChoice.unavailable && <p role="status">指定された家系図をこのアカウントでは開けません。</p>}
    <React.Suspense fallback={<BookLoading/>}>
      <FamilyHouseholdPicker households={households} onOpen={openHousehold} onToggle={setHouseholdHidden}
        onSwitchAccount={openAccountSwitch} accountEmail={user.email} {...householdManagementProps}/>
    </React.Suspense>
  </main>;
  if (homeChoice?.userId === user.id) return <main className="fp-app fp-access-message">
    <h1>表示する家族</h1>
    {homeChoice.unavailable && <p role="status">指定された家系図をこのアカウントでは開けません。</p>}
    {homeChoice.households.map(household => {
      const destination = new URL(window.location.href);
      destination.searchParams.set('family_group', household.id);
      return <button key={household.id} type="button" className="fp-outline"
        onClick={() => window.location.assign(destination.href)}>{household.name}</button>;
    })}
    <button type="button" onClick={openAccountSwitch}>別のアカウントで開く</button>
  </main>;
  const editorialFamilyUrl = `/app?family_group=${tsumugiFixture.familyId}`;
  if (canPublishTsumugi && entryParams.get('demo_publish') === '1') {
    return <div className="fp-app"><main className="fp-section">
      <a href={editorialFamilyUrl}>紡木家へ戻る</a>
      <h1>公開デモ</h1>
      <TsumugiDemoPublication client={dataClient}/>
    </main></div>;
  }
  if (!familyId) return <main className="fp-app"><p>家族の場所を準備しています…</p>{error && <p role="alert">{error}</p>}</main>;
  if (rosterOnly && (screen !== 'home' || initialRegistrationRequired)) return <main className="fp-app fp-access-message">
    {detailFailed ? <><p role="alert">家族の情報を読み込めませんでした。</p>
      <button onClick={() => setDetailFailed(false)}>もう一度読み込む</button>
      <button onClick={() => {setDetailFailed(false); setScreen('home');}}>ホームへ戻る</button></>
      : <p role="status">家族の情報を読み込んでいます…</p>}</main>;
  if (initialRegistrationRequired || (!selfId && screen === 'onboarding')) return <main className="fp-app fp-onboarding"><section className="fp-section">
    <h1>あなたのことを教えてください</h1>
    {!initialRegistrationRequired && <button type="button" className="fp-outline" onClick={() => setScreen('home')}>ホームへ戻る</button>}
    <p>家系図の最初の一人は、あなたです。</p>
    {error && <p className="fp-error" role="alert">{error}</p>}
    <form className="fp-form" onSubmit={finishOnboarding}>
      <PersonNameFields value={onboarding} onChange={setOnboarding} people={people} firstRegistration requireName/>
      <BirthDateFields value={onboarding} onChange={setOnboarding} requireYearAndMonth/>
      <PersonGenderField value={onboarding.gender} onChange={gender => setOnboarding({...onboarding,gender})} required/>
      <p className="fp-note">生まれた年を入力すると、あなたの年表が始まります。</p>
      <p className="fp-note">あとからいつでも追加・変更できます。</p>
      <button className="fp-primary" disabled={busy}>
        {busy ? '登録しています…' : '家族の物語をはじめる →'}</button>
    </form>
  </section></main>;
  if (screen === 'book-production') return <div className="app-container--book-light">
    <React.Suspense fallback={<BookLoading/>}>
      <FamilyProductionEntry client={dataClient} projectId={productionProjectId}
        returnHref={familyBookProjectShelfHref(productionProjectId)}/>
    </React.Suspense>
  </div>;
  if (screen === 'book-reprint' && reprintBook) return <div className="fp-app">
    <FamilyBookReprint client={dataClient} book={reprintBook}
      onBack={() => { setReprintBook(null); setActiveTab('books'); setScreen('person'); }}/>
  </div>;
  if (screen === 'recording' && activeStory) return <div className="fp-recorder">
    {publicDemo && <div className="fp-public-demo-banner" role="note">
      <span>体験デモ・入力はこのブラウザ内だけ。今度は、あなたの家族で。</span>
      <a href="/login">無料で始める</a>
    </div>}
    <Scene_Recording question={{ content: activeStory.question_text, question_role: 'story_question' }}
      lightMode autoStart={!publicDemo} maxDurationSeconds={publicDemo ? 30 : undefined}
      preRecordNotice={publicDemo ? '録音した音声は、文字起こし・文章整形のため外部AIへ送信されます。音声と文章はサーバーに保存されず、このブラウザ内に残ります。1回30秒まで。' : ''}
      progress={{ currentIndex: 0, total: 1 }}
      userName={person?.display_name || 'あなた'}
      referencePhotos={media.filter(item => item.asset_type === 'photo').map(item => item.url)}
      registerExitGuard={guard => { guardRef.current = guard; }}
      onBack={() => setScreen('story')} onComplete={onRecorded} />
    {recordingError && <div className="fp-record-error" role="alert">{recordingError}
      {pendingAudioRef.current && <button onClick={async () => {
        const blob = pendingAudioRef.current;
        await onRecorded('', 0, '', blob);
      }}>音声保存を再試行する</button>}</div>}
  </div>;
  const backFromPerson = personEntry === 'tree' ? returnToTree
    : personEntry === 'participants' ? () => setScreen('participants') : goHome;
  const personContentAvailable = Boolean(personPreparationState) || activeTab === 'memories'
    || (loadedPersonScope === personScope && failedPersonScope !== personScope);
  const selfPerson = people.find(item => item.id === selfId);
  const accountName = !publicDemo && accountIdentity?.userId === user.id
    ? (selfPerson?.display_name === '名前未登録' ? null : selfPerson?.display_name) || accountIdentity.name
    : null;
  const relationAnchorId = newPersonAnchorId || selfId;
  const relationAnchor = people.find(item => item.id === relationAnchorId);
  const addingSibling = addingFamily && newPersonRelation === 'sibling';
  const siblingParents = addingSibling
    ? treeNeighbors(relationAnchorId,people,relations).parents.map(item => item.person) : [];
  const canEnterFamilyProfile = !addingSibling || siblingParentIds.length > 0;
  const unlinkedPeople = relationAnchorId ? people.filter(item => item.id !== relationAnchorId
    && !relations.some(relation => relation.person_a_id === item.id || relation.person_b_id === item.id)) : [];
  return <FamilyAvatarProvider selfId={selfId} people={people} relations={relations}><div className={`fp-app ${screen === 'tree' ? 'is-tree' : ''}`}>
    {canPublishTsumugi && screen === 'home' && <div className="fp-public-demo-banner">
      <TsumugiDemoPublication client={dataClient}/>
    </div>}
    {publicDemo && (!treePreview || screen !== 'tree') && <div className="fp-public-demo-banner" role="note">
      <span>体験デモ・入力はこのブラウザ内だけ。今度は、あなたの家族で。</span>
      <a href="/login">無料で始める</a>
    </div>}
    {screen !== 'home' && screen !== 'person' && screen !== 'tree' && screen !== 'book-preview' && !(screen==='profile' && !publicDemo) &&
      <header className={`fp-header ${screen === 'profile' && profileReturnToTree ? 'fp-header-from-tree' : ''}`}>
      <button onClick={() => screen === 'story' ? leaveStory()
          : screen === 'profile' ? leaveProfile(profileReturnToTree ? returnToTree : () => setScreen('person'))
          : addingFamily ? leaveProfile(newPersonAnchorId ? returnToTree : goHome)
          : screen === 'family-invitation' ? setScreen(selectedId ? 'person' : 'settings')
          : screen === 'participants' ? setScreen(participantsEntry)
          : screen === 'person' ? goHome() : setScreen('home')}><ChevronLeft/>{(screen === 'profile' && profileReturnToTree) || (addingFamily && newPersonAnchorId) ? '家系図に戻る' : '戻る'}</button>
      {screen === 'profile' && profileReturnToTree
        ? <button className="fp-header-person-link" onClick={() => leaveProfile(() => openPerson(person.id, 'tree'))}>
          この人の個人ページを開く<ChevronRight/></button>
        : <span>{screen === 'participants' ? '家族の場所' : person?.display_name || '家族の場所'}</span>}
    </header>}
    {error && <p className="fp-error" role="alert">{error}</p>}
    {screen === 'participants' && !publicDemo && familyId &&
      <FamilyTreeParticipants key={`${user.id}:${familyId}`} client={dataClient} familyId={familyId} people={people}
        onOpenPerson={id => openPerson(id, 'participants')}/>}
    {screen === 'settings' && <section className="fp-section fp-form">
      <h1>設定</h1>
      {!publicDemo && <section className="fp-card fp-form fp-settings-account" aria-labelledby="fp-settings-account">
        <h2 id="fp-settings-account">アカウントと家系図</h2>
        <div className="fp-settings-account-identity">
          <FamilyAvatar person={selfPerson}/>
          <div><strong>{accountName || '名前未登録'}</strong>
            <span>{user.email || 'メールアドレス未登録'}</span></div>
        </div>
        <button className="fp-outline" type="button" onClick={openAccountSwitch}>アカウントを切り替える</button>
        {householdPicker && <React.Suspense fallback={<p role="status">家系図を読み込んでいます…</p>}>
          <FamilyHouseholdPicker embedded key={user.id} households={households} onOpen={openHousehold}
            onToggle={setHouseholdHidden} {...householdManagementProps}/>
        </React.Suspense>}
        {!householdPicker && households.length > 1 && <label>このアカウントの家系図
          <select value={familyId} onChange={event => openHousehold(event.target.value)}>
            {households.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>}
      </section>}
      {!publicDemo && <details className="fp-card fp-form"><summary>家系図の管理</summary>
        {familyId && <button type="button" className="fp-outline" onClick={() => {
          setParticipantsEntry('settings');
          setScreen('participants');
        }}>この家系図の参加者を見る</button>}
        <label>対象の人物<select value={managementPerson} onChange={e=>setManagementPerson(e.target.value)}>
          <option value="">人物を選ぶ</option>{people.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
        {people.some(p=>p.id===managementPerson) && <FamilyPersonDisposition key={managementPerson} client={dataClient} person={people.find(p=>p.id===managementPerson)}/>}
      </details>}
      {!publicDemo && <FamilyChangeInbox client={dataClient}/>}
      {(!publicDemo || homePreview) && <div id="fp-sharing-groups"><FamilySharingGroups key={familyId} client={dataClient} familyId={familyId} userId={user.id} accountName={accountName} people={people}/></div>}
      {!publicDemo && <section className="fp-card fp-timeline-usage" aria-labelledby="fp-timeline-usage-title">
        <h2 id="fp-timeline-usage-title">家族の保存容量</h2>
        <p className="fp-note">この容量は、同じ家系図に参加している家族で共有しています。</p>
        {storageQuota?.error ? <p role="status">使用量を取得できませんでした。</p> : storageQuota ? <>
          <p><strong>{formatFamilyStorage(storageQuota.used)}</strong> / {formatFamilyStorage(storageQuota.limit)}
            <span className="fp-storage-percent">{Math.round(storageQuota.used / storageQuota.limit * 100)}% 使用</span></p>
          <progress aria-label="家族の保存容量の使用割合" value={storageQuota.used} max={storageQuota.limit}/>
          <p className="fp-note">BOOK購入による追加容量 {formatFamilyStorage(storageQuota.additional)}</p>
          {storageQuota.used >= storageQuota.limit
            ? <p role="status">{familyStorageFullMessage}</p>
            : storageQuota.used >= storageQuota.limit * 0.9 && <p role="status">保存容量の空きが少なくなっています。</p>}
        </> : <p role="status">使用量を読み込み中…</p>}
        <p className="fp-note">BOOKを1作品購入するごとに、家族の保存容量が4GB増えます。</p>
      </section>}
      {(!publicDemo || groupPreview) && (canManageFamily || homeGroups.some(group => group.is_admin) || branchInviteIds.size>0) && <button className="fp-primary" type="button" onClick={() => {
        setSelectedId(null); setScreen('family-invitation');
      }}>家族の招待</button>}

    </section>}
    {screen === 'family-invitation' && <FamilyInvitation client={dataClient} familyId={familyId}
      preview={Boolean(groupPreview)} groupOnly={!canManageFamily} branchInvites={contextualRecords}
      initialPersonId={(selectedId === selfId ? null : selectedId) || (groupPreview === 'spouse' ? 'spouse' : groupPreview === 'cousin' ? 'cousin' : null)}
      kind={selectedId && selectedId !== selfId ? 'person' : 'family'}/>}
    {screen === 'home' && offerGroupSetup && people.some(item => item.id === selfId) && (() => {
      const neighbors = treeNeighbors(selfId,people,relations);
      const candidates = [...new Map([
        ...neighbors.spouses.filter(({relation}) => !relation.spouse_end_reason),
        ...neighbors.children,
      ].map(({person}) => [person.id,person])).values()];
      const dismiss = () => {
        setOfferGroupSetup(false);
        if (groupPreview === 'solo') sessionStorage.setItem('family-group-preview-solo-dismissed','1');
        const next = new URL(location.href);
        next.searchParams.delete('group_setup');
        window.history.replaceState(window.history.state,'',next);
      };
      return <FamilyGroupSetup key={selfId} person={people.find(item => item.id === selfId)} candidates={candidates}
        onLater={dismiss} onCreate={async (name, ids) => {
          const created = await dataClient.rpc('create_first_joined_family_group',{
            input_family:familyId,input_name:name,input_display_people:ids,
          });
          if (created.error) throw created.error;
          dismiss();
          const refreshed = await dataClient.rpc('list_family_home_groups',{input_family:familyId});
          if (!refreshed.error) setHomeGroups((refreshed.data || []).map(g => g.id === created.data ? {...g,is_initial:true} : g));
        }}/>;
    })()}
    {screen === 'home' && <FamilyStart people={people} selfId={selfId} groups={homeGroupsScope === personAccountScope || publicDemo ? homeGroups : []}
      initialOpenGroup={recentlyRegisteredSelf?.familyId === familyId ? recentlyRegisteredSelf.groupId : null}
      onHome={goHome} onStories={goHome}
      accountName={accountName}
      books={homeBooks?.scope === personAccountScope ? homeBooks.books : []}
      growth={isPublicDemoHome ? { ...demo.homeGrowth(people), onActivity:openHomeActivityEntry }
        : !publicDemo && !renderRecords && familyId ? {
          ...homeGrowth,
          onActivity:openHomeActivity,message:homeActivityMessage,
        } : null}
      storageKey={isPublicDemoHome ? 'family-home-groups:public-demo' :
        `family-home-groups:${user.id}:${familyId}:${location.search.includes('family_home_preview=large')?'large':''}`}
      onAddPerson={canManageFamily ? () => startAddPerson() : null}
      onOpenPerson={(id,tab) => { openPerson(id); if (tab) setActiveTab(tab); }} onTree={openTree}
      onParticipants={!publicDemo && familyId ? () => {
        setParticipantsEntry('home');
        setScreen('participants');
      } : null}
      onManageGroups={!publicDemo || homePreview ? () => {
        setScreen('settings'); requestAnimationFrame(() => document.getElementById('fp-sharing-groups')?.scrollIntoView());
      } : null}
      onResumeBook={book => resumeBook(book.id,book.personId).catch(() => setError('BOOKを開けませんでした。'))}
      onSettings={publicDemo && import.meta.env.VITE_PUBLIC_TEST_MODE !== 'true' ? null : () => setScreen('settings')}
      onOpenBook={publicDemo || !canManageFamily ? null : () => openBookIntroduction('home')}
      onPickRecords={recordsEnabled && (!dataClient.operator || (dataClient.operator==='support' && canManageFamily && dataClient.accountRecordTools) || (dataClient.operator==='studio' && dataClient.studioRecords)) && (accountRecords || publicDemo) && !renderRecords && (selfId || publicDemo && people.length) ? files => {
        const personId = selfId || (publicDemo ? people[0]?.id : null);
        if (!personId) return;
        openPerson(personId);
        setHomeRecordDraft({personId, files});
      } : null}
      desktopSampleBookHref={`/?voice=${SAMPLE_WEB_BOOK_ID}`}
      sampleBookHref={publicDemo ? `/?voice=${SAMPLE_WEB_BOOK_ID}&demo_return=1` : null}
      onSwitchAccount={publicDemo ? null : openAccountSwitch}/>}
    {screen === 'home' && entryParams.get('book_start_approved') === '1' &&
      <p className="fp-section" role="status">BOOK制作への同意を受け付けました。</p>}
    {screen === 'tree' && <FamilyTreeScreen people={people} relations={relations} selfId={selfId}
      centerId={treeCenterId || selfId || people[0]?.id} onCenter={setTreeCenterId}
      onAdd={canManageFamily && !treePreview ? startAddPerson : null} onOpenPerson={id => openPerson(id, 'tree')} onEditProfile={canManageFamily || (!publicDemo && !treePreview) ? (id,section) => {
        startProfile(people.find(item => item.id === id), true, section);
      } : null} canEditRelations={canManageFamily} onHome={goHome} initialView={treeViewRef.current.viewMode} initialZoom={treeViewRef.current.zoom}
      initialBranches={treeViewRef.current.branches} initialGutters={treeViewRef.current.gutters}
      onViewChange={(viewMode,zoom,branches,gutters) => { Object.assign(treeViewRef.current,{ viewMode,zoom,branches,gutters }); }}
      restoreScrollLeft={treeViewRef.current.centerId === (treeCenterId || selfId)
        ? treeViewRef.current.scrollLeft : null}
      restoreScrollTop={treeViewRef.current.centerId === (treeCenterId || selfId)
        ? treeViewRef.current.scrollTop : null}
      onScrollLeft={(scrollLeft, scrollTop) => { treeViewRef.current.scrollLeft = scrollLeft;
        treeViewRef.current.scrollTop = scrollTop;
        treeViewRef.current.centerId = treeCenterId || selfId || people[0]?.id; }}
      treeDisplay={treeDisplay} changeTreeDisplay={changeTreeDisplay}
      suggestions={treePreview ? [] : promptedRelationshipSuggestions} promptPersonId={promptAfterChange}
      onAnswerSuggestion={answerRelationshipSuggestion} busy={busy}/>}
    {screen==='profile' && !publicDemo && person && <FamilyProfileEditor key={person.id}
      client={dataClient} person={person} userId={user.id} people={people}
      recordStore={contextualRecords ? timelineRecordStore : null}
      initialSectionRef={profileSection === 'relations' ? relationSectionRef : null}
      onSaved={()=>loadHome(user)} onBack={profileReturnToTree ? returnToTree : ()=>setScreen('person')}>
      {canManageFamily && (      <FamilyRelationshipEditor detailed={supportsUnionDetails(dataClient)} person={person} people={people} relations={relations}
        sectionRef={relationSectionRef} primaryHeading={profileSection === 'relations'}
        suggestions={relationshipSuggestions} busy={busy}
        onSave={(otherId,role,relationId,endReason,parentage) => saveRelationship(person.id,otherId,role,relationId,endReason,parentage)}
        onRemove={unlinkRelation} onAnswer={answerRelationshipSuggestion}/>)}
    </FamilyProfileEditor>}
    {editingProfile && (addingFamily || publicDemo) && <main className="fp-section">
      <header className={`fp-profile-title-row${addingFamily ? ' fp-add-profile-title-row' : ''}`}>
        <h1>{addingFamily ? '家族を登録' : '基本情報'}</h1>
        {canEnterFamilyProfile && <div className="fp-profile-save" data-status={profileSaveStatus}>
          <span role="status">
            {['idle', 'saved'].includes(profileSaveStatus) && <Check aria-hidden="true"/>}
            {{
              idle: addingFamily && !profilePersonId.current ? '空欄のままでも追加できます' : '変更は自動保存されます',
              pending: '保存中…', saving: '保存中…', saved: '保存しました',
              failed: '保存できませんでした',
            }[profileSaveStatus]}
          </span>
          {profileSaveStatus === 'failed' && <button type="button" onClick={() => persistProfile(true)}>再試行</button>}
        </div>}
      </header>
      {addingFamily && <div className="fp-form">
        {!newIsSelf && selfId && !newPersonAnchorId && <label>自分との関係（任意）<select
          disabled={Boolean(profilePersonId.current) || profileSaveStatus === 'saving'}
          value={newPersonRelation} onChange={event => {
            const relation = event.target.value;
            setNewPersonRelation(relation);
            newProfileLink.current.relation = relation;
            setSpouseEndReason(null);
            newProfileLink.current.spouseEndReason = null;
            setSiblingParentIds([]);
            newProfileLink.current.siblingParents = [];
            if (relation === 'father' || relation === 'mother') {
              const gender = relation === 'father' ? 'male' : 'female';
              const next = { ...profileDraft.current, gender };
              if (profileDraft.current === savedProfile.current) {
                profileDraft.current = next;
                savedProfile.current = next;
                setProfile(next);
              } else editProfileFields(next);
            } else if (profileDraft.current !== savedProfile.current && relation !== 'sibling') scheduleProfileSave();
          }}>
          <option value="">その他・未設定</option><option value="father">父</option>
          <option value="mother">母</option><option value="spouse">配偶者・パートナー</option>
          <option value="child">子</option><option value="sibling">兄弟姉妹</option>
        </select></label>}
        {newPersonAnchorId && newPersonRelation !== 'spouse' && <p className="fp-note">{relationAnchor?.display_name}さんの
          {({father:'父',mother:'母',spouse:'配偶者',child:'子ども',sibling:'兄弟姉妹'})[newPersonRelation]}として追加します。</p>}
        {newPersonRelation === 'spouse' && relationAnchor && <SpouseRelationshipField detailed={supportsUnionDetails(dataClient)}
          personName={relationAnchor.display_name} value={spouseEndReason} disabled={busy || profileSaveStatus === 'saving'}
          onChange={reason => {
            setSpouseEndReason(reason);
            newProfileLink.current.spouseEndReason = reason;
            setProfileSaveStatus('pending');
            scheduleProfileSave();
          }}/>}
        {addingSibling && (siblingParents.length ? <fieldset className="fp-sibling-parents"
          disabled={Boolean(profilePersonId.current) || profileSaveStatus === 'saving'}>
          <legend>共通の親を選ぶ</legend>
          {siblingParents.map(parent => <label key={parent.id}>
            <input type="checkbox" checked={siblingParentIds.includes(parent.id)} onChange={event => {
              const ids = event.target.checked ? [...siblingParentIds,parent.id] : siblingParentIds.filter(id => id !== parent.id);
              setSiblingParentIds(ids);
              newProfileLink.current.siblingParents = ids;
              if (ids.length && profileDraft.current !== savedProfile.current) scheduleProfileSave();
            }}/>{parent.display_name}
          </label>)}
        </fieldset> : <>
          <p className="fp-note">兄弟姉妹を追加するには、先に共通の親を登録してください。</p>
          <button type="button" className="fp-secondary" onClick={() => startAddPerson(relationAnchorId,'father')}>父を登録する</button>
          <button type="button" className="fp-secondary" onClick={() => startAddPerson(relationAnchorId,'mother')}>母を登録する</button>
        </>)}
        {canEnterFamilyProfile && !profilePersonId.current && unlinkedPeople.length > 0 && <div className="fp-existing-link">
          <label>登録済みの家族から選ぶ<select value={existingPersonId}
            onChange={event => setExistingPersonId(event.target.value)}>
            <option value="">名前を選ぶ</option>
            {unlinkedPeople.map(item => <option value={item.id} key={item.id}>{item.display_name}</option>)}
          </select></label>
          <button type="button" disabled={busy || profileDraft.current !== savedProfile.current || Boolean(profileSaveOperation.current) || !existingPersonId || !newPersonRelation}
            onClick={() => linkExisting(existingPersonId)}>選んだ家族を家系図に結ぶ</button>
        </div>}
        {canEnterFamilyProfile && !profilePersonId.current && <button type="button" className="fp-outline"
          disabled={busy || profileSaveStatus === 'saving'}
          onClick={() => { if (!composingProfile.current) void persistProfile(true); }}>家系図に追加する</button>}
      </div>}
      {canEnterFamilyProfile && <form className="fp-form" onSubmit={event => { event.preventDefault(); if (!composingProfile.current) void persistProfile(); }}
        onCompositionStart={() => { composingProfile.current = true; clearTimeout(profileSaveTimer.current); }}
        onCompositionEnd={() => { composingProfile.current = false; scheduleProfileSave(); }}>
        <FamilyPortraitField url={person?.portrait_url} busy={busy} canAdjust={Boolean(person?.portrait_storage_path)}
          onAdjust={adjustPortrait} onError={setError} onChoose={file => { newPortraitRecord.current=crypto.randomUUID(); setPortraitCandidateIsNew(true); setPortraitCandidate(file); }}/>
        {portraitCandidate && <PortraitCropEditor file={portraitCandidate}
          onCancel={() => setPortraitCandidate(null)} onConfirm={savePortrait}/>}
        <FamilyProfileFields value={profile || emptyPersonDraft()} onChange={editProfileFields} people={people}
          details={<FamilyGroupProfileDetails client={dataClient} familyId={familyId} personId={profilePersonId.current}
            canEdit demo={publicDemo} ensurePerson={async () => await persistProfile(true) ? profilePersonId.current : null}/>}/>
      </form>}
      {!addingFamily && person && <>
      <FamilyRelationshipEditor detailed={supportsUnionDetails(dataClient)} person={person} people={people} relations={relations}
        sectionRef={relationSectionRef} primaryHeading={profileSection === 'relations'}
        suggestions={relationshipSuggestions} busy={busy}
        onSave={(otherId,role,relationId,endReason,parentage) => saveRelationship(person.id,otherId,role,relationId,endReason,parentage)}
        onRemove={unlinkRelation} onAnswer={answerRelationshipSuggestion}/>

      </>}
    </main>}
    {screen === 'person' && person && !personContentAvailable &&
      <BookLoading message={failedPersonScope === personScope ? '人物ページを読み込めませんでした。' : '人物ページを読み込んでいます…'}
        onRetry={failedPersonScope === personScope ? () => retryPersonLoad(attempt => attempt + 1) : undefined}
        onBack={backFromPerson}/>}
    {screen === 'person' && person && personContentAvailable && <FamilyPersonPage key={person.id} preparationState={personPreparationState} onMemberRelativeAdded={!publicDemo && !canManageFamily && !person.profile_read_only ? () => window.location.reload() : null} person={person} stories={loadedPersonScope === personScope ? stories : []} bookStories={bookStories.filter(row=>!row.privateInterview)}
      initialTimelineEventId={homeActivityIntent?.personId === person.id ? homeActivityIntent.eventId : null}
      initialStoryId={homeActivityIntent?.personId === person.id ? homeActivityIntent.storyId : null}
      ringStories={[
        ...(!publicDemo && canPublishTsumugi && tsumugiFixture.people[person.id] === 'self' && demoPublishedBook
          ? sampleWebBookRingStories(demoPublishedBook) : []),
        ...stories.filter(row => Boolean(row.body || row.transcript_raw || row.media_count)).map(row => ({
          source:'free', id:row.id, theme:CHILDHOOD_TRIAL_QUESTIONS.some(q => q.id === row.question_key) ? '幼い頃' : '無料3問', question:row.question_text,
          body:row.body || row.transcript_readable || row.transcript_raw || '',
          visibility:row.visibility, revision:row.revision, hasAudio:row.has_audio,
          photoCount:row.photo_count, unlinkedTrial:row.unlinked_trial,
        })),
        ...bookStories.map(row => ({ source:row.privateInterview?'privateInterview':'book', readOnly:row.privateInterview, audioPath:row.audioPath, id:row.id, projectId:row.book_project_id,
          questionId:row.question_id, canEdit:row.can_edit, canLock:row.can_lock, canDelete:row.can_delete,
          theme:row.chapter, question:row.question_text, body:row.body,
          sequenceOrder:row.sequence_order,
          visibility:row.visibility, text_revision:row.text_revision,
          selected_style:row.selected_style,
          hasAudio:row.has_audio,
          photoCount:row.photo_count,
          completed:row.confirmed,
        })),
      ]}
      ringAreaSharing={contextualRecords && person.id===selfId && <FamilyPersonAreaSharing kind='ring' key={person.id}
        client={dataClient} personId={person.id} onSaved={()=>loadPerson(person.id)}/>}
      ringCanEdit={person.id === selfId} onSaveRingStory={saveRingStory} onDeleteRingStory={publicDemo ? null : deleteRingStory}
      onLockRingStory={lockRingStory} onLoadRingMedia={loadRingMedia}
      onRingUsage={(action, story) => story.source !== 'published' && story.source !== 'privateInterview' && measureUsage(action, story.source, story.id)}
      renderRingStorySharing={contextualRecords && person.id===selfId ? selectedStory =>
        selectedStory.source==='free' ? <FamilyStorySharing key={selectedStory.id} client={dataClient}
          story={selectedStory} onSaved={()=>loadPerson(person.id)}/> : null : null}
      onLoadRingListPhotos={loadRingListPhotos}
      onAddRingPhoto={addRingPhoto} onAddRingRecordPhotos={contextualRecords ? addRingRecordPhotos : null}
      onAddRingVoice={publicDemo ? null : addRingVoice}
      onPolishRingStory={publicDemo ? null : polishRingStory}
      renderTimelineRecordEditor={(demoRecordStore || accountRecords) ? (id, onEditorDone) =>
        <React.Suspense fallback={<p role="status">記録を読み込んでいます…</p>}>
          {demoRecordStore ? <FamilyRecordShelf key={id} person={person} people={people} relations={relations}
            initialEditorId={id} onEditorDone={onEditorDone} groups={familyHomeDisplayGroups(homeGroups)}
            timelineEvents={recordPickerEvents} eventEditingEnabled onTimelineChanged={reloadRecordEvents} store={demoRecordStore}/>
            : <FamilyAccountRecords key={id} client={dataClient} userId={user.id} familyId={familyId}
              existingStore={contextualRecords ? timelineRecordStore : null} person={person} people={people} relations={relations} initialEditorId={id} onEditorDone={onEditorDone}
              groups={familyHomeDisplayGroups(homeGroups)} timelineEvents={recordPickerEvents} contextual={contextualRecords} eventEditingEnabled={contextualRecords} allowEdits={!dataClient.operator || studioCanEditRecords || supportPhotos}
              onTimelineChanged={reloadRecordEvents}/>}
        </React.Suspense> : null}
      recordsContent={activeTab === 'memories' && (renderRecords?.({
        person, people, relations, initialRecordId:timelineSourceRecord, timelineEvents:recordPickerEvents, onTimelineChanged:refreshRecordTimeline,
        groups:familyHomeDisplayGroups(homeGroups),
      }) || ((demoRecordStore || accountRecords) && <React.Suspense fallback={<p role="status">記録を読み込んでいます…</p>}>
        {demoRecordStore ? <FamilyRecordShelf person={person} people={people} relations={relations} initialRecordId={timelineSourceRecord}
          groups={familyHomeDisplayGroups(homeGroups)} timelineEvents={recordPickerEvents} eventEditingEnabled
          onTimelineChanged={reloadRecordEvents} store={demoRecordStore}
          initialUpload={homeRecordDraft?.personId === person.id ? homeRecordDraft : null}/>
          : <FamilyAccountRecords client={dataClient} userId={user.id} familyId={familyId}
            existingStore={contextualRecords ? timelineRecordStore : null} person={person} people={people} relations={relations} initialRecordId={timelineSourceRecord} groups={familyHomeDisplayGroups(homeGroups)}
            timelineEvents={recordPickerEvents} eventEditingEnabled={contextualRecords}
            onTimelineChanged={reloadRecordEvents} contextual={contextualRecords} allowEdits={!dataClient.operator || studioCanEditRecords || supportPhotos}
            initialUpload={homeRecordDraft?.personId === person.id ? homeRecordDraft : null}/>}
      </React.Suspense>))} recordsPreview={recordsEnabled}
      supabaseClient={publicDemo ? supabaseClient : dataClient}
      bookshelfAreaSharing={contextualRecords && (person.id===selfId || (canManageFamily && !person.family_joined))
        && <FamilyPersonAreaSharing kind='bookshelf' key={person.id} client={dataClient}
          personId={person.id} onSaved={()=>loadPerson(person.id)}/>}
      books={publishedBooks} booksStatus={booksStatus} onRetryBooks={() => loadPerson(person.id)}
      publishedPublication={demoPublishedBook} publicDemo={publicDemo} demoPeople={publicDemo ? people : undefined}
      visibleBookProjects={visibleBookProjects} projectsStatus={projectsStatus}
      reprintNotice={reprintNotice}
      onReprintBook={publicDemo ? null : book => { setReprintBook(book); setScreen('book-reprint'); }}
      accountBookStarted={accountBookStarted}
      trialSavedNotice={trialSavedNotice}
      mediaCache={mediaCache} facts={timelineEvents} questions={personTrialQuestions} activeTab={activeTab}
      timelineRecords={activeTab === 'timeline' ? currentRecordTimeline?.records
        : activeTab === 'memories' ? currentRecordTimeline?.records?.filter(record => record.factId) : undefined}
      timelineRecordsError={activeTab === 'timeline' && currentRecordTimeline?.error}
      loadTimelineRecord={timelineSource?.loadMedia} openTimelineRecordVideo={timelineSource?.openVideo}
      timelinePhotos={currentTimelinePhotos} timelinePhotoClient={dataClient} timelineRecordStore={demoRecordStore || timelineRecordStore}
      attachmentSharingGroups={attachmentSharingGroups}
      onUnlinkProfileRecord={(demoRecordStore || contextualRecords) && canManageFamily && dataClient.operator!=='view' ? unlinkProfileEventRecord : null}
      onLinkBirthRecords={!dataClient.operator && contextualRecords && canManageFamily && timelineRecordStore ? async items=>{
        try { for(const item of items) await timelineRecordStore.linkProfileEvent('birth-year',item.id); }
        finally { refreshRecordTimeline(); }
      } : null}
      hiddenBirthPersonIds={birthVisibilityKey && hiddenBirths?.key===birthVisibilityKey ? hiddenBirths.ids : []}
      onSetBirthHidden={birthVisibilityKey && hiddenBirths?.key===birthVisibilityKey && dataClient.operator!=='view' ? setBirthHidden : null}
      timelineAreaSharing={contextualRecords && !dataClient.studioRecords && <FamilyPersonAreaSharing key={person.id} heading="人生の年表"
        client={dataClient} personId={person.id} onSaved={()=>loadPerson(person.id)}/>}
      timelinePublicationStatus={contextualRecords && <>
        {publicationNotice && <p role="status">{publicationNotice}</p>}
        {!dataClient.studioRecords && publicationOptions?.can_approve && timelineRecordStore && <TimelinePublicationInbox key={person.id + ':' + publicationCount}
          client={dataClient} person={person} store={timelineRecordStore} onChanged={reloadRecordEvents}/>}
      </>}
      timelinePhotosError={timelinePhotos?.scope === timelinePhotoScope && timelinePhotos.error}
      onSaveTimelinePhoto={(!dataClient.studioRecords && (canManageFamily || contextualRecords)) && timelinePhotos?.scope === timelinePhotoScope && !timelinePhotos.error ? addTimelinePhoto : null}
      canManageTimelineAttachments={item=>facts.some(fact=>fact.id===item.id && fact.collaborative)
        ? facts.some(fact=>fact.id===item.id && fact.created_by===user.id) : canManageFamily}
      onEditTimelineCaption={editTimelineCaption} onRemoveTimelinePhoto={deleteTimelinePhoto}
      onTabChange={tab => { if (!canDiscardFactAttachments()) return; setHomeRecordDraft(null); setFactDraft(null); setTrialSavedNotice(false); setTimelineSourceRecord(null); setHomeActivityIntent(null); setActiveTab(tab); }} onBack={backFromPerson}
      backLabel={personEntry === 'tree' ? '家系図' : personEntry === 'participants' ? '参加者' : 'ホーム'} entryOrigin={personEntry}
      onOpenTree={() => openTreeAt(person.id)}
      onProfile={!person.profile_read_only && (canManageFamily || !publicDemo) ? () => startProfile() : null}
      onInvitePerson={(publicDemo && !groupPreview) || (!canManageFamily && !branchInviteIds.has(person.id)) || person.id === selfId ? null : () => setScreen('family-invitation')}
      onOpenBook={publicDemo || !canManageFamily ? null : openBookIntroduction}
      onTryFreeTrial={openFreeTrial && person.id === selfId
        ? id => window.location.assign(trialPersonUrl(id, window.location, { fromRing: true })) : null}
      onResumeBook={publicDemo ? null : id => resumeBook(id).catch(() => setError('BOOKを開けませんでした。'))}
      onOpenStory={openStory} busy={busy}
      timelinePeople={people}
      onOpenBirthRecord={id => {
        if (canDiscardFactAttachments()) openHomeActivityEntry({ kind:'event', person_id:id, target:'birth-year' });
      }}
      childBirthMedia={birthMediaScope && childBirthMedia?.scope === birthMediaScope ? childBirthMedia.media : undefined}
      onRegisterFuneral={!dataClient.operator && contextualRecords && timelineRecordStore?.submitTimelineTargets ? () => {
        if (!canDiscardFactAttachments()) return;
        setTimelineSourceRecord(null);
        setHomeActivityIntent(null);
        setHomeRecordDraft({personId:person.id,funeral:true});
        setActiveTab('memories');
        return true;
      } : null}
      onAddFact={(dataClient.studioRecords ? studioCanEditRecords : canManageFamily || contextualRecords) ? () => openFact() : null}
      canEditFact={id=>facts.some(fact=>fact.id===id && (dataClient.studioRecords
        ? studioCanEditRecords && Boolean(fact.studio_project)
        : fact.confirmed_publication ? publicationOptions?.can_edit
        : fact.collaborative ? fact.created_by===user.id : canManageFamily))}
      onEditFact={id => openFact(facts.find(f=>f.id===id), true)}
      factEditorId={factDraft?.id}
      onCloseFactEditor={() => {
        if (busy || !canDiscardFactAttachments()) return false;
        setFactDraft(null);
        return true;
      }}
      factEditor={factDraft && (({ attachments, beforeSubmit, savedPhotos = draftTimelinePhotos }) => <div className="frs">
        <FamilyRecordEditor onSubmit={saveFact} onSubmitCapture={beforeSubmit} formRef={factForm}>
          {factDraft.publication && <p>{publicationOptions?.can_publish
            ? `${person.display_name}さんの年表に掲載します。` : `${person.display_name}さんの年表への掲載をお願いします。`}</p>}
          {factDraft.publication && <p>掲載が決まると、出来事や添付は対象の方自身の記録として保存されます。</p>}
          {!factDraft.confirmed_publication && (canManageFamily || factDraft.audience || factDraft.publication) && <TimelineAttachmentPicker client={dataClient} queue={factDraft.attachments} busy={busy}
            recordStore={timelineRecordStore} personId={person.id} sharingGroups={attachmentSharingGroups}
            savedPhotos={savedPhotos} savedCount={savedPhotos.length}
            onChange={attachments => setFactDraft(current => ({ ...current, attachments }))}/>}
          {attachments}
          {!factDraft.publication && !factDraft.confirmed_publication && <RelatedPeoplePicker
            center={people.find(item=>item.id===factDraft.person_id) || person} people={people} relations={relations}
            groups={familyHomeDisplayGroups(homeGroups)} selected={factDraft.relatedPeople} requiredId={factDraft.person_id}
            compact disabled={busy || !factDraft.audience} onChange={relatedPeople=>setFactDraft(current=>({...current,relatedPeople}))}/>}
          <FamilyRecordMetadata
            value={{title:factDraft.label,year:factDraft.event_year,month:factDraft.event_month,day:factDraft.event_day,memo:factDraft.detail}}
            titleLabel="出来事名" titleLimit={120} hasRequiredTitle disabled={busy}
            requireYear={!factDraft.id || factDraft.show_in_timeline && !factDraft.yearWasMissing}
            dateKey={factDraft.id || factDraft.draft_id}
            onChange={({title,year,month,day,memo}) => setFactDraft(current => ({
              ...current, label:title ?? current.label, event_year:year === undefined ? current.event_year : year,
              event_month:month === undefined ? current.event_month : month,
              event_day:day === undefined ? current.event_day : day, detail:memo ?? current.detail,
            }))}
            afterDate={factDraft.audience && !factDraft.confirmed_publication && <label className="frs-timeline-option">
              <input type="checkbox" checked={factDraft.show_in_timeline}
                onChange={event=>setFactDraft(current=>({...current,show_in_timeline:event.target.checked}))}/>年表に表示する
            </label>}/>
          <details className="frs-sharing-details">
            <summary>出来事の種類</summary>
            <fieldset className="frs-metadata" disabled={busy}>
              <label>種類<select value={factDraft.fact_type} onChange={event=>setFactDraft({...factDraft,fact_type:event.target.value})}>
                <option value="education">学歴</option><option value="employment">職歴</option>
                <option value="marriage">結婚</option><option value="residence">居住</option><option value="other">その他</option>
                <option value="birth">誕生</option><option value="death">逝去</option>
              </select></label>
            </fieldset>
          </details>
          {factDraft.audience && !studioRecords && <button className="frs-secondary" type="button"
            onClick={()=>setFactSharingOpen(value=>!value)}>出来事の共有範囲</button>}
          {factDraft.audience && factSharingOpen && <FamilyRecordSharing label="出来事の共有範囲"
            help="非公開を除き、家系図に参加している関連人物の本人も、この出来事を見られます。"
            value={factDraft.audience} onChange={audience=>setFactDraft(current=>({...current,audience}))}
            groups={homeGroups.map(group=>({...group,can_select:true}))} saving={busy}/>}
          {factError && <p className="fp-error" role="alert">{factError}</p>}
          <div className="frs-save-actions">
            <button className="frs-primary" type="submit" disabled={busy || hasIncompleteAttachmentSharing(factDraft.attachments) || (factDraft.audience?.scope==='group' && !factDraft.audience.groupIds.length)}>{busy ? '保存しています…' : factDraft.publication && !publicationOptions?.can_publish ? '掲載リクエストを送る' : '出来事を保存する'}</button>
            {contextualRecords && factDraft.id && factDraft.collaborative && <button type="button" disabled={busy}
              className="frs-secondary" onClick={removeFact}>出来事を削除する</button>}
          </div>
        </FamilyRecordEditor>
      </div>)}/>}
    {screen === 'book-preview' && <React.Suspense fallback={<p>BOOK紹介を読み込んでいます…</p>}><BookPurchaseJourney
      key={`${bookEntry}:${bookEntry === 'home' ? '' : person?.id || ''}`}
      person={bookEntry === 'home' ? null : person} people={people} client={dataClient}
      selfPersonId={selfId}
      subjectAddress={target => {
        if (!target) return null;
        const relation = relations.find(row => row.person_a_id === target.id && row.person_b_id === selfId
          && row.relation_type === 'parent_child');
        return relation && target.gender === 'male' ? 'お父様'
          : relation && target.gender === 'female' ? 'お母様' : null;
      }}
      livePurchase={import.meta.env.VITE_PUBLIC_TEST_MODE !== 'true'
        || import.meta.env.VITE_FAMILY_PURCHASE_TEST_MODE === 'true'} checkoutProjectId={checkoutProjectId}
      initialProjectId={consultationProjectId}
      purchaserName={accountName}
      onOpenProduction={openProduction}
      onBack={leaveBookIntroduction}
      onTryFree={accountBookStarted === false ? openFreeTrial : null}/></React.Suspense>}
    {screen === 'story' && activeStory && <main className="fp-section fp-answer">
      <p className="fp-overline">人生の語り　{activeStory.question_slot} / 3</p>
      <h1>{activeStory.question_text}</h1>
      <p className="fp-note">保存先：{person.display_name}さんの人物ページ
        {publicDemo && (activeStory.visibility === 'private' ? '・🔒自分だけ' : '・家族の場所')}</p>
      {contextualRecords && person.id===selfId && <FamilyStorySharing key={activeStory.id} client={dataClient}
        story={activeStory} decidingFirst={firstStoryScopeOpen} flush={flushText} onOpen={()=>setFirstStoryScopeOpen(false)}
        onClose={()=>setFirstStoryScopeOpen(false)} onSaved={async updated=>{
          storyRef.current=updated;setActiveStory(updated);
          const finished=firstStoryScopeOpen;
          setFirstStoryScopePending(false);setFirstStoryScopeOpen(false);
          if(finished) await leaveStory(true);
        }}/>}
      {!publicDemo && !contextualRecords && <FamilyStoryAudience key={activeStory.id} client={dataClient} familyId={familyId} story={activeStory} canEdit={person.id===selfId} onLock={changeVisibility}/>}
      {publicDemo && person.id === selfId && <label className="fp-visibility">この語りの公開範囲
        <select value={activeStory.visibility} disabled={saveState === 'saving'} onChange={event => changeVisibility(event.target.value)}>
          <option value="private">🔒自分だけ</option><option value="family">家族に共有</option>
        </select></label>}
      {media.length===0 && !body && <AnswerEntryChoices
        onVoice={() => setScreen('recording')}
        onWrite={() => document.querySelector('.answer-body-editor')?.focus()}
        onPhoto={() => setPhotoOpen(true)}/>}
      <AnswerBodyEditor value={body} onChange={editBody} label="人生の語りを文章で残す"/>
      <AnswerReview body={body} photos={media.filter(item => item.asset_type==='photo')}
        audio={media.filter(item => item.asset_type==='audio')}
        saveState={saveState} onRetry={() => flushText().catch(cause => setError(cause.message))}
        onVoice={() => setScreen('recording')} onWrite={() => document.querySelector('.answer-body-editor')?.focus()}
        onPhoto={() => setPhotoOpen(true)} showChoices={media.length>0 || Boolean(body)}
        finishLabel="人物ページに戻る" canFinish={saveState==='saved' && !pendingAudioRef.current}
        onFinish={contextualRecords ? finishStoryWithSharing : () => leaveStory(true)}/>
      {recordingError && <div className="fp-error" role="alert">{recordingError}
        {media.some(item => item.asset_type === 'audio') && <button onClick={() => {
          const latest = [...media].reverse().find(item => item.asset_type === 'audio');
          if (latest) processAudio(latest.storage_path).catch(cause => setRecordingError(cause.message));
        }}>文字起こし・文章整形を再試行する</button>}</div>}
      {activeStory.transcript_raw && <div className="fp-card fp-style">
        <p>元の音声と文字起こしは保持しています。文章を編集しても戻せます。</p>
        <button onClick={() => editBody(activeStory.transcript_raw)}>そのまま</button>
        <button onClick={() => editBody(activeStory.transcript_readable || activeStory.transcript_raw)}>語り調</button>
        {activeStory.transcript_essay && <button onClick={() => editBody(activeStory.transcript_essay)}>作品調</button>}
      </div>}
      <PhotoCorrectionFlow open={photoOpen} awaitCompletion title="写真を添える"
        recordPhotos={activeStory.source === 'book' && !publicDemo ? timelineRecordStore : null}
        onClose={() => setPhotoOpen(false)} onComplete={addPhoto}/>
    </main>}
    {screen === 'home' || screen === 'person' || screen === 'tree' || screen === 'book-preview' || (screen==='profile' && !publicDemo) ? null : <nav className="fp-bottom">
      <button onClick={() => editingProfile ? leaveProfile(goHome) : goHome()}><Home/>ホーム</button>
      <button onClick={() => {
        const showStories = () => { setScreen('home'); setSelectedId(null); };
        if (editingProfile) void leaveProfile(showStories);
        else showStories();
      }}><BookOpen/>人生の物語</button>
      <button onClick={() => editingProfile ? leaveProfile(openTree) : openTree()}><Users/>家族</button>
      <button disabled><Image/>思い出</button>
    </nav>}
  </div></FamilyAvatarProvider>;
}
