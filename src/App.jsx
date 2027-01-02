import { emailFeedback, secondsLeft } from './lib/loginFeedback.js';
import { ContactWaiting } from "./BookIntake.jsx";
import StandardBookCoverFace from './StandardBookCoverFace.jsx';
import BookNenrinSharing, { bookNenrinSharingEnabled } from './BookNenrinSharing.jsx';
import BookLoading from './BookLoading.jsx';
import BookShippingFields from './BookShippingFields.jsx';
import StudioPreparationNotice, { isStudioPreparing } from './StudioPreparationNotice.jsx';
import BookParticipantRoles from './BookParticipantRoles.jsx';
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildPolishedStoryVariants, joinStoryPassages } from "./lib/storyParagraphs.js";
import { paidConversationIndex, paidOnboardingApplies, paidOnboardingCheckpoint, resolvePaidOnboardingScene } from './lib/paidOnboarding.js';
import { getThemeResumeContext } from './lib/themeResumeContext.js';
import { getActiveOnboardingRitualScene, onboardingSetupScenes, resolveOnboardingRitualEntryScene } from './lib/onboardingRitualResume.js';
import { clearOnboardingNotificationDraft, clearOnboardingPreferenceDraft, clearOnboardingSharingDraft, draftTimestamp, readOnboardingNotificationDraft, readOnboardingPreferenceDraft, readOnboardingSharingDraft, writeOnboardingNotificationDraft, writeOnboardingPreferenceDraft, writeOnboardingSharingDraft } from './lib/onboardingPreferenceDraft.js';
import BookAnswerContent, {BookAnswerAudio} from './BookAnswerContent.jsx';
import FamilyRecordingFlow from './FamilyRecordingFlow.jsx';
import BookChapterEnd from './BookChapterEnd.jsx';
import {adjacentBookQuestions,bookChapter,isOpeningFreeQuestion,nextInChapter,withChapterPositions} from './lib/bookChapter.js';
import BookContents, {bookContentsReturnLabels} from './home/BookContents.jsx';
import {nextBookQuestion} from './home/BookQuestionList.jsx';
import ApprovedHome from './home/ApprovedHome.jsx';
import SeasonalMemoryFlow from './SeasonalMemoryFlow.jsx';
import './book-delivery.css';
import NotificationContactChannels from "./NotificationContactChannels.jsx";
import { normalizeSupporterPhone as normalizeLoginPhone } from "./lib/supporterSms.js";
import SupporterContextFrame, { BookHeaderGuards, useBookHeaderGuard, useBookHeaderGuards } from './SupporterContextFrame.jsx';
import { canFinalizeBookAsSupportRole, canPayForBookAsSupportRole, supportRoleLabel } from './lib/supportRole.js';
import { photoStoryAccess } from './lib/photoStoryAccess.js';
import { STORY_PHOTO_LIMIT, storyPhotoLimitMessage } from './lib/storyPhotoLimit.js';
import StorySkySurface, { PersistentStorySkyBackdrop } from './home/StorySkySurface.jsx';
import { configureSkyClient } from './home/liveSkies.js';
import './reading-flow.css';
import './quiet-recording.css';
import { createPortal } from "react-dom";
import { List as ListIcon, Bell, BookOpen, Camera, Check, ChevronLeft, ChevronRight, Files, Home, Image as ImageIcon, Lock, Mail, Mic, Pause, Pencil, Play, Plus, RotateCw, ScanLine, Settings, Smartphone, Square, UserCircle, UserCog, Users, Video } from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import { logActivity } from "./lib/activityLog.js";
import { createSupportJourney } from './lib/supportJourney.js';
import { attachedPaperPhoto } from "./lib/paperPhotoIdentity.js";
import { inlineBookPhotoPreview, loadBookPhotoPreview, loadBookWork, measureBookPhotos } from "./lib/bookWork.js";
import { editionFromBookWork } from "./lib/bookEditionAdapter.js";
import { currentPaper } from "../supabase/functions/_shared/bookPaper.js";
import { bookPrintProfile, buildBookPages, selectedBookText } from "./lib/bookEdition.js";
import { renderBookPrintHtml } from "./lib/bookPrintHtml.js";
import saveDraftBookPdf from "./lib/saveDraftBookPdf.js";
import { resolveBookTheme } from "./lib/bookTheme.js";
import { LEGACY_STANDARD_IVORY, STANDARD_MIST_LAVENDER, STANDARD_REPRINT_COLORS, newStandardReprintColor,
  standardReprintColor, standardReprintsFromSettings, standardReprintCount } from "./lib/bookReprints.js";
import { bookCoverFirstPaint } from "./lib/bookCoverFirstPaint.js";
import { paperVoiceQueue } from "./lib/paperVoiceQueue.js";
import PaperStoryIndex from "./PaperStoryIndex.jsx";
import { PaperVoice } from "./PaperVoice.jsx";
import BookPaperViewer from "./BookPaperViewer.jsx";
import BookPaperPhotoEditor from "./BookPaperPhotoEditor.jsx";
import { loadOperatorCover } from "./lib/bookBuilderAccess.js";
import CoverPhotoFrame, { normalizeCoverPhotoTransform } from "./CoverPhotoFrame.jsx";
import CoverPhotoCorrectionFlow from "./CoverPhotoCorrectionFlow.jsx";
import BookPaperStoryEditor from "./BookPaperStoryEditor.jsx";
import { bookPhotoDimensions, LEGACY_PAPER_LAYOUT, PHOTO_FIRST_PAPER_LAYOUT, planBookStoryPhotos,
  normalizePaperPhotoAdjustment, paperPhotoQuality, selectedBookPhotoLayout } from "./lib/bookPhotoLayout.js";
import { assertPublicTestEnvironment, TEST_SUPABASE_URL } from "./lib/publicTestSafety.js";
import { findNextDeliveryQuestionIndex, readDeliverySession, resolveDeliveryEntry, withoutDeliveryToken } from "./lib/deliveryEntry.js";
import { completePlaceholderLineProfile, hasLineIdentity, saveLineRegistrationDraft, startLineSignIn, takeLineNotificationReturn, takeLineRegistrationDraft } from "./lib/lineAuth.js";
import { createRecordingClock, mergeRecordingDuration, RECORDING_LIMIT_SECONDS, RECORDING_WARNING_SECONDS, RECORDING_LIMIT_NOTICE } from "./lib/recordingTime.js";
import { scheduleScrollReset } from "./lib/scrollReset.js";
import VideoStoryFlow from "./VideoStoryFlow.jsx";
import WrittenAnswerEditor from "./WrittenAnswerEditor.jsx";
import { polishBookText } from "./lib/polishBookText.js";
import { AnswerPolishButton, AnswerTextCandidate, AnswerTextFields, AnswerTextLayout } from "./AnswerTextShared.jsx";
import { QuestionCopy, QuestionGuidanceLine, questionGuidance } from './QuestionCopy.jsx';
import { checkedBookTranscription } from './lib/bookTranscriptionResult.js';
import { AnswerBodyEditor, AnswerEntryChoices, AnswerPrivacyControl, AnswerPhotoStrip, AnswerReview, AnswerSaveStatus, SavedAnswerPrivacyControl, VoiceAnswerOptions } from './AnswerInputUI.jsx';
import { saveBookAnswerWithPrivacy } from './lib/bookAnswerPrivacy.js';
import { BookAnswerPhotoDraft } from './lib/bookAnswerPhotoDraft.js';
import { BookPhotoDeviceSaveError, bookPhotoDeviceDraft, createBookPhotoFile } from "./lib/bookPhotoDeviceDraft.js";
import FamilyRecordPicker from './FamilyRecordPicker.jsx';
import BookRecordPhotoPicker, { useBookRecordPhotos } from './BookRecordPhotoPicker.jsx';
import { createFamilyRecordShelfStore } from './lib/familyRecordShelfData.js';
import { draftStorageKey } from './lib/answerTextDraft.js';
import QuestionFlowTopBar, { BookQuestionFlow } from "./QuestionFlowTopBar.jsx";
import { nextThemeQuestion } from "./lib/nextThemeQuestion.js";
import { getFirstMainStoryIndex, firstMainStoryTransitionState } from "./lib/firstMainStoryQuestion.js";
import { deleteAnswerRecordingDraft, listAnswerRecordingDrafts, saveAnswerRecordingDraft } from './lib/answerRecordingDraft.js';
import BookendInvitation from "./BookendInvitation.jsx";
import { BOOKEND_PROMPTS, bookendKindForQuestion, bookendKindForVideo } from "./lib/bookends.js";
import ExperienceContractSettings from "./ExperienceContractSettings.jsx";
import TrialCompletionConnected from "./TrialCompletionConnected.jsx";
import TrialGiftPurchaseReview from "./TrialGiftPurchaseReview.jsx";
import ChildhoodTrialIntro from './ChildhoodTrialIntro.jsx';
import { CHILDHOOD_TRIAL_QUESTIONS, isChildhoodTrial } from './lib/childhoodTrial.js';
import { bindGuestTrialToPurchase, claimGuestTrialForProject, clearGuestTrialClaimRequest, guestTrialClaimRequested, guestTrialReturnUrl, pendingGuestTrialProject, preserveGuestTrialPurchaseContext } from './lib/guestTrialClaim.js';
import {loadPublishedQuestionCopy,withPublishedQuestionCopy} from './lib/questionCopy.js';
import { isFreeTrialExpired, freeTrialRetentionDays, freeTrialExpiryLabel } from './lib/freeTrialRetention.js';
import { ownProjectHasStarted, ownStoryEntryUrl } from './lib/ownStoryEntry.js';
import { deliveryBookDestination, familyBookProjectShelfHref, familyBookShelfHref, getBookProductionPhase, isOwnBookResumeEntry, ownBookResumeDestination } from './lib/bookProductionEntry.js';
import { questionForStory, buildStorySections, isTrialStoryQuestion } from './lib/storyPages.js';
import { experienceRollout } from "./lib/experienceRollout.js";
import { answerEntryScene } from "./lib/answerEntryScene.js";
import { needsMainExperienceIntroduction, requiresMainExperienceStart } from "./lib/mainExperienceEntry.js";
import { STORY_THEMES } from "./lib/storyThemes.js";
import { BOOK_CURRICULUM_VERSION, curriculumQuestion, curriculumTheme, curriculumExtraGroups, storyThemesFor, currentBookThemeLabel } from './lib/bookCurriculum.js';
import BookCurriculumExtras from './BookCurriculumExtras.jsx';
import { themeExtraOptions } from "./lib/themeExtras.js";
import ThemeMorePicker from "./ThemeMorePicker.jsx";
import FamilyStoryInviteFlow from "./FamilyStoryInviteFlow.jsx";
import CommerceV2Purchase from "./CommerceV2Purchase.jsx";
import PurchaseSelectionEntry from "./PurchaseSelectionEntry.jsx";
import { claimedManagedGiftProject, giftPurchaseMode, giftReceiptOrderId, loadGiftPurchaseReceipt } from './lib/giftPurchaseMode.js';
import { preserveCheckoutReturnForAuth } from './lib/checkoutReturnNavigation.js';
import ProjectRoleInvitePanel from './ProjectRoleInvitePanel.jsx';
import FamilyInvitation from './FamilyInvitation.jsx';
import CoManagerSharingPanel from './CoManagerSharingPanel.jsx';
import { clearCommercePurchaseIntent, commercePurchaseReviewRequested, readCommercePurchaseIntent } from './lib/commercePurchaseIntent.js';
import { bindPurchaseHandoffEmail, purchaseHandoffToken } from './lib/commercePurchaseHandoff.js';
import { ThemeMemoryRequestComposer, ThemeMemoryRequestManager } from "./ThemeMemoryRequestFlow.jsx";
import StoryRequestComposer, { PaperHeartIcon } from "./StoryRequestComposer.jsx";
import StoryRequestManager from "./StoryRequestManager.jsx";
import { storyRequestHomeSummary } from "./lib/storyRequestHomeSummary.js";
import { SupporterIdentityFields, SupporterFamilyCandidates, SupporterRelationshipsSettings } from './SupporterIdentity.jsx';
import { SupporterSmsComposer } from './SupporterSms.jsx';
import MicAccessGuide from './MicAccessGuide.jsx';
import {
  activeResumeEmailRetryTicket, canPrepareResumeEmailRetry,
  expiredResumeEmailDestination, resumeEmailRetryParam,
} from './lib/resumeEmailLink.js';
import { callSupporterSms } from './lib/supporterSms.js';
import { supporterIdentityFromProfile, supporterIdentityError, supporterIdentityParams, relationshipLabel } from './lib/supporterIdentity.js';
import "./family-invitation.css";

assertPublicTestEnvironment(import.meta.env);
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "https://wquxjeqkumossjxehdop.supabase.co";

const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

const expiredResumeDestination = typeof window === 'undefined' ? null : expiredResumeEmailDestination(window.location.href);
export const initialResumeEmailRecovery = (() => {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const state = window.history.state;
  if (expiredResumeDestination) {
    const recovery = { ticket:activeResumeEmailRetryTicket(url.searchParams.get(resumeEmailRetryParam)) };
    window.history.replaceState({ ...state, resumeEmailRecovery:recovery }, '', expiredResumeDestination);
    return recovery;
  }
  if (url.searchParams.has(resumeEmailRetryParam)) {
    url.searchParams.delete(resumeEmailRetryParam);
    const nextState = { ...state };
    delete nextState.resumeEmailRecovery;
    window.history.replaceState(nextState, '', url.pathname + url.search + url.hash);
    return null;
  }
  return state?.resumeEmailRecovery || null;
})();
import {frameClient} from "./admin/operatorFrame.js";
export const supabaseClient = frameClient() || createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
configureSkyClient(supabaseClient);
const applicationSupabaseClient = supabaseClient;
const FamilyPhotoStoryFlow = React.lazy(() => import('./FamilyPhotoStoryFlow.jsx'));

const FREE_TRIAL_QUESTION_COUNT = 3;
const FREE_TRIAL_RETENTION_ENABLED = import.meta.env.VITE_FREE_TRIAL_RETENTION_ENABLED === "true";
const COMMERCE_V2_ENABLED = import.meta.env.VITE_COMMERCE_V2_ENABLED === "true";
const EXPERIENCE_ROLLOUT = experienceRollout(import.meta.env);
const EXPERIENCE_V2_ENABLED = EXPERIENCE_ROLLOUT.contracts;
const TRIAL_CONVERSION_ENABLED = EXPERIENCE_ROLLOUT.conversion;
const TRIAL_CARRY_CHOICE_ENABLED = import.meta.env.VITE_TRIAL_CARRY_CHOICE_ENABLED === "true";
// Keep the previous sky treatment available while the approved question view uses navy.
const QUESTION_BACKGROUND = import.meta.env.VITE_QUESTION_BACKGROUND === "sky" ? "sky" : "navy";
const ALLOW_FAMILY_NOTIFICATIONS = !EXPERIENCE_V2_ENABLED || EXPERIENCE_ROLLOUT.notifications;
const recordingStorageRoot = (userId, projectId, answerId) => EXPERIENCE_V2_ENABLED
  ? `${userId}/${projectId}/${answerId}` : `${userId}/${answerId}`;

async function resolveMainExperienceEntryScene(project, question, requestedScene) {
  if (!project?.id || project.onboarding_status !== "completed" ||
      !requiresMainExperienceStart(question) ||
      !["theme_resume", "daily_mic_check", 1].includes(requestedScene)) return requestedScene;
  const { data: access, error } = await supabaseClient.rpc("get_experience_access", {
    input_project_id: project.id
  });
  if (error) throw error;
  return needsMainExperienceIntroduction(project, question, requestedScene, access)
    ? "hajimari_complete" : requestedScene;
}

async function confirmExperienceBoundary(projectId, boundary, trialCarryDecision = null) {
  const { data: access, error } = await supabaseClient.rpc("get_experience_access", { input_project_id: projectId });
  if (error) throw error;
  if (!access?.policy_version || access.policy_version === "legacy") return;
  if (boundary === "main" && access.main_started_at) return access;
  if (boundary === "paid" && access.production_started_at) return;
  const useTrialChoice = boundary === "main" && TRIAL_CARRY_CHOICE_ENABLED;
  const { data: started, error: startError } = await supabaseClient.rpc(useTrialChoice
    ? "start_main_experience_with_trial_choice"
    : boundary === "main" ? "start_main_experience" : "start_paid_starting_chapter", {
    input_project_id: projectId,
    input_subject_intent_confirmed: true,
    ...(useTrialChoice ? { input_trial_carry_decision: trialCarryDecision } : {})
  });
  if (startError) throw startError;
  return started;
}
const FAMILY_INVITE_DISCOUNT_PERCENT = 30;
const FAMILY_INVITE_PLAN_PRICE = 34860;

const STORY_RELATIONSHIP_LABELS = {
  child: "子",
  parent: "親",
  grandparent: "祖父母",
  spouse: "配偶者",
  sibling: "きょうだい",
  grandchild: "孫",
  other: "その他"
};

// Shared with the trial continuation experience; theme browsing never starts the main journey.

const STORY_QUESTION_CANDIDATES = {
  ty_theme_childhood: [
    "お名前の由来や、名前にまつわる思い出はありますか？",
    "子どもの頃、家族からどんな子だと言われていましたか？",
    "家族旅行や親戚との集まりで覚えていることはありますか？",
    "子どもの頃、よく食べた思い出の味はありますか？"
  ],
  ty_theme_youth: [
    "得意だった科目と苦手だった科目は何でしたか？",
    "学生時代のアルバイトやお手伝いの思い出はありますか？",
    "学生時代、どんな夢を持っていましたか？",
    "もう一度会いたい先生や友人はいますか？"
  ],
  ty_theme_likes: [
    "これまで夢中になった趣味や特技は、何がきっかけでしたか？",
    "思い出に残る音楽や歌はありますか？",
    "何度でも食べたい、忘れられない味はありますか？",
    "好きな本や映画で、心に残っているものはありますか？"
  ],
  ty_theme_living: [
    "これまで住んだ中で、特に思い出深い家はどこですか？",
    "特に思い出深かった旅について教えてください。",
    "暮らしの中にいたペットとの思い出はありますか？",
    "家庭の味といえば、どんな料理を思い浮かべますか？"
  ],
  ty_theme_work: [
    "その仕事を選んだ理由は何でしたか？",
    "初めてのお給料は、何に使いましたか？",
    "仕事で一番やりがいを感じた出来事は何ですか？",
    "仕事で壁に当たったとき、どう乗り越えましたか？"
  ],
  ty_theme_connections: [
    "あなたの人生に良い影響を与えた人は誰ですか？",
    "もう一度会いたい友人や恩人はいますか？",
    "忘れられない上司・同僚・仲間との思い出はありますか？",
    "人付き合いで大切にしてきたことは何ですか？"
  ],
  ty_theme_family: [
    "お母さまは、どんな方でしたか？",
    "お父さまは、どんな方でしたか？",
    "おじいさまやおばあさまについて、覚えていることはありますか？",
    "兄弟姉妹や親戚との思い出を教えてください。"
  ],
  ty_theme_turning_points: [
    "人生で大きな決断をしたのは、どんなときでしたか？",
    "苦しい時期を支えてくれたものは何でしたか？",
    "失敗から学んだ、今も大切にしていることはありますか？",
    "過去の自分に、今伝えたい言葉はありますか？"
  ],
  ty_theme_now_future: [
    "今の暮らしの中で、これからも続けていきたいことはありますか？",
    "これからの時間を、どのように過ごしていきたいですか？",
    "これから挑戦してみたいことはありますか？",
    "家族や未来の人へ、残しておきたい言葉はありますか？"
  ]
};

function normalizeQuestionText(value) {
  return String(value || "")
    .normalize("NFKC")
    .replace(/\s+/g, "")
    .replace(/[？?。、「」『』]/g, "");
}

const ONBOARDING_EXPECTATION_OPTIONS = [
  "自分の歩みを振り返りたい",
  "家族や大切な人に残したい",
  "思い出を整理したい",
  "気軽に話してみたい",
  "本になるのを楽しみたい",
  "まだよく分からない"
];

const ONBOARDING_PEOPLE_OPTIONS = [
  "母",
  "父",
  "祖父母",
  "きょうだい",
  "配偶者・パートナー",
  "子ども",
  "孫",
  "その他の家族・親戚",
  "友人",
  "恩師・仕事仲間",
  "その他",
  "今回は選ばない"
];

function getSequenceFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const seq = parseInt(params.get("sequence"), 10);
  return Number.isFinite(seq) && seq > 0 ? seq : null;
}

function getDeliveryTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("token") || null;
}

function getEntryModeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("entry") || null;
}

function getPurchaseForFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const value = params.get("purchase_for");
  return value === "gift" || value === "family_trial_package" ? value : "self";
}

function getGiftClaimTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("gift") || null;
}

function getProjectRoleInviteTokenFromUrl() {
  return new URLSearchParams(window.location.search).get('role_invite') || null;
}

function getFamilyInviteTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("family_invite") || null;
}

function getGiftThreeTokenFromUrl() {
  return new URLSearchParams(window.location.search).get('gift_three') || null;
}

function getCheckoutReturnFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return {
    status: params.get("checkout") || null,
    sessionId: params.get("session_id") || null,
    purchaseFor: ["gift", "family_trial_package"].includes(params.get("purchase_for")) ? params.get("purchase_for") : "self",
    context: params.get("checkout_context") === "book_builder" ? "book_builder" : "purchase",
    premium: params.get("checkout_premium") === "1",
    familyInvitationId: params.get("family_invite_checkout") || null
  };
}

function hasFullProjectAccess(project) {
  return ["paid", "zero_paid", "gifted", "legacy"].includes(project?.access_status);
}

async function checkOwnBookResume(userId) {
  if (!isOwnBookResumeEntry(new URLSearchParams(window.location.search))) return null;
  const key = `tateyoko:active-book-project:${userId}`;
  let selected = null;
  try { selected = window.localStorage.getItem(key); } catch { /* the server can still select an eligible project */ }
  const destination = await ownBookResumeDestination(supabaseClient,userId,selected);
  if (destination.href) window.location.replace(destination.href);
  return destination;
}

async function connectGuestTrialPurchase(project) {
  const pendingProjectId = pendingGuestTrialProject();
  if (pendingProjectId && pendingProjectId !== project.id)
    throw new Error('無料3問を接続した物語と現在の物語が異なります。元のアカウントをご確認ください。');
  if (pendingProjectId && hasFullProjectAccess(project)) {
    await claimGuestTrialForProject(supabaseClient, project.id);
    clearGuestTrialClaimRequest();
    return true;
  }
  if (guestTrialClaimRequested()) {
    await bindGuestTrialToPurchase(supabaseClient, project.id);
    clearGuestTrialClaimRequest();
  }
  return false;
}

function isFamilyGiftTrialMode(project) {
  return project?.onboarding_preferences?.family_start_mode === "trial";
}

function hasRestrictedProjectAccess(project) {
  // A direct gift claim grants the same purchased access as a self purchase.
  // Only the separate family-invitation trial may keep its trial experience.
  if (hasFullProjectAccess(project) && !project?.onboarding_preferences?.family_invitation_id) return false;
  if (isFamilyGiftTrialMode(project)) return true;
  if (hasFullProjectAccess(project)) return false;

  if (["trial", "checkout_pending", "refunded"].includes(project?.access_status)) {
    return true;
  }

  // Before the purchase migration is applied, only explicit commercial
  // entry routes are restricted. This keeps existing beta users available.
  return ["trial", "purchase"].includes(getEntryModeFromUrl());
}

function getFreeTrialQuestions(questionSet) {
  const dedicatedTrialQuestions = (questionSet || [])
    .filter(question => question?.onboarding_group === "trial_experience")
    .slice(0, FREE_TRIAL_QUESTION_COUNT);

  // 専用の体験質問を持たない既存プロジェクトだけ、旧3問を引き続き使う。
  if (dedicatedTrialQuestions.length === FREE_TRIAL_QUESTION_COUNT) {
    return dedicatedTrialQuestions;
  }

  return (questionSet || [])
    .filter(question => isFormalOnboardingQuestion(question))
    .slice(0, FREE_TRIAL_QUESTION_COUNT);
}

function hasCompletedFreeTrial(questionSet) {
  const trialQuestions = getFreeTrialQuestions(questionSet);
  return (
    trialQuestions.length === FREE_TRIAL_QUESTION_COUNT &&
    trialQuestions.every(question => question?.status === "answered")
  );
}

async function getGiftThreeEntryScene(project, questionSet) {
  if (!getGiftThreeTokenFromUrl() || getEntryModeFromUrl() !== 'trial') return null;
  if (hasFullProjectAccess(project)) return 'gift_three_existing';
  if (hasCompletedFreeTrial(questionSet)) return 'trial_complete';

  // A recorded answer can survive even if the legacy question-status update
  // failed. Never route a gift recipient into the paid onboarding on refresh.
  const questionIds = getFreeTrialQuestions(questionSet).map(question => question.user_question_id).filter(Boolean);
  if (project?.id && questionIds.length === FREE_TRIAL_QUESTION_COUNT) {
    const { data, error } = await supabaseClient.from('answers').select('user_question_id')
      .eq('book_project_id', project.id).in('user_question_id', questionIds);
    if (!error && questionIds.every(id => data?.some(answer => answer.user_question_id === id))) {
      return 'trial_complete';
    }
  }
  return 0;
}

function getFreeTrialResumeQuestionIndex(questionSet) {
  const trialQuestions = getFreeTrialQuestions(questionSet);
  const nextUnansweredQuestion = trialQuestions.find(
    question => question?.status !== "answered"
  );

  if (!nextUnansweredQuestion) {
    return 0;
  }

  const nextIndex = (questionSet || []).findIndex(
    question =>
      question?.user_question_id === nextUnansweredQuestion.user_question_id
  );

  return nextIndex >= 0 ? nextIndex : 0;
}

async function loadFreeTrialRetention(projectId) {
  if (!FREE_TRIAL_RETENTION_ENABLED || !projectId) return null;
  const { data, error } = await supabaseClient.rpc('get_free_trial_retention', {
    input_project_id: projectId
  });
  if (error) throw error;
  return data;
}

function getAuthenticatedQuestionIndex(questionSet, project, profile) {
  const conversationIndex = paidConversationIndex(project, questionSet);
  if (conversationIndex >= 0) return conversationIndex;
  if (
    hasRestrictedProjectAccess(project) &&
    !hasCompletedFreeTrial(questionSet)
  ) {
    return getFreeTrialResumeQuestionIndex(questionSet);
  }

  return getProjectQuestionIndex(questionSet, project, profile);
}

function isLastFreeTrialQuestion(questionSet, currentQuestion) {
  const trialQuestions = getFreeTrialQuestions(questionSet);
  return (
    trialQuestions.length === FREE_TRIAL_QUESTION_COUNT &&
    trialQuestions[trialQuestions.length - 1]?.user_question_id ===
      currentQuestion?.user_question_id
  );
}

function getCommercialEntryScene({ project, questionSet, defaultScene }) {
  const checkoutReturn = getCheckoutReturnFromUrl();

  if (
    checkoutReturn.status === "cancelled" &&
    checkoutReturn.context === "book_builder"
  ) {
    return "book_builder";
  }

  if (
    getEntryModeFromUrl() === "trial" &&
    hasFullProjectAccess(project) &&
    !isFamilyGiftTrialMode(project)
  ) {
    return "home";
  }

  if (!hasRestrictedProjectAccess(project)) return defaultScene;

  const entryMode = getEntryModeFromUrl();

  if (entryMode === "purchase" || checkoutReturn.status) {
    return "purchase_start";
  }

  if (
    hasCompletedFreeTrial(questionSet) &&
    project?.onboarding_status === "completed"
  ) {
    return "trial_complete";
  }

  if (hasCompletedFreeTrial(questionSet)) {
    return TRIAL_CONVERSION_ENABLED ? "trial_complete" : defaultScene;
  }

  // The free taste should open quickly, without the full 10–15 minute
  // onboarding explanation that belongs to the purchased experience.
  return 0;
}

function replaceCommercialEntryUrl(entry) {
  const url = new URL(window.location.href);
  url.searchParams.set("app", "1");
  url.searchParams.set("entry", entry);
  url.searchParams.delete("checkout");
  url.searchParams.delete("session_id");
  url.searchParams.delete("family_invite_checkout");
  window.history.replaceState({}, "", url.toString());
}

function getSupporterInviteReferenceFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return params.get("supporter_invite") || null;
}

function getSupporterInvitationUrlFromCurrentLocation() {
  const params = new URLSearchParams(window.location.search);
  const inviteReference = params.get("supporter_invite");

  if (!inviteReference || inviteReference === "1") return null;

  const url = new URL(window.location.origin + window.location.pathname);
  const betaMode = params.get("beta");

  if (betaMode) {
    url.searchParams.set("beta", betaMode);
  }

  url.searchParams.set("supporter_invite", inviteReference);
  return url.toString();
}

function getAuthReturnUrlFromCurrentLocation() {
  const params = new URLSearchParams(window.location.search);
  const url = new URL(window.location.origin + window.location.pathname);
  const betaMode = params.get("beta");

  if (betaMode) {
    url.searchParams.set("beta", betaMode);
  }

  if (url.pathname === '/login' && params.get('return_trial') === '1') {
    url.searchParams.set('return_trial', '1');
    const personId = params.get('person');
    if (personId) url.searchParams.set('person', personId);
  }

  const sharingInvite = params.get("sharing_invite");
  if (sharingInvite) url.searchParams.set("sharing_invite", sharingInvite);

  const appMode = params.get("app");
  if (appMode) url.searchParams.set("app", appMode);
  const giftReceipt = giftReceiptOrderId(window.location.search);
  if (giftReceipt) url.searchParams.set("gift_receipt", giftReceipt);

  const entryMode = params.get("entry");
  if (entryMode) url.searchParams.set("entry", entryMode);
  preserveGuestTrialPurchaseContext(params, url.searchParams);
  if (commercePurchaseReviewRequested(params.toString())) url.searchParams.set('purchase_review', '1');
  const purchaseHandoff = purchaseHandoffToken(params.toString());
  if (purchaseHandoff) url.searchParams.set('purchase_handoff', purchaseHandoff);

  // Preserve a question deep link across the LINE OAuth round-trip.
  const deliveryToken = params.get("token");
  if (deliveryToken) url.searchParams.set("token", deliveryToken);
  const journeyLink = params.get("journey_link");
  if (journeyLink) url.searchParams.set("journey_link", journeyLink);

  const giftClaim = params.get("gift");
  if (giftClaim) url.searchParams.set("gift", giftClaim);

  const familyInvite = params.get("family_invite");
  if (familyInvite) url.searchParams.set("family_invite", familyInvite);
  for (const name of ['invite_setup','invite_person','invite_project','family_group','invite_method','book_shelf_project','family_change']) {
    if (params.has(name)) url.searchParams.set(name, params.get(name));
  }

  const giftThree = params.get("gift_three");
  if (giftThree) url.searchParams.set("gift_three", giftThree);

  return preserveCheckoutReturnForAuth(params.toString(), url).toString();
}

function formatYen(value) {
  return `${new Intl.NumberFormat("ja-JP").format(Number(value || 0))}円`;
}

function prepareCheckoutWindow() {
  try {
    const checkoutWindow = window.open("about:blank", "_blank");
    if (!checkoutWindow) return null;

    checkoutWindow.opener = null;
    checkoutWindow.document.title = "決済画面を準備しています";
    checkoutWindow.document.body.style.cssText =
      "margin:0;display:grid;min-height:100vh;place-items:center;background:#0f172a;color:#e2e8f0;font-family:system-ui,sans-serif;";
    checkoutWindow.document.body.textContent = "決済画面を準備しています…";
    return checkoutWindow;
  } catch (error) {
    console.warn("checkout window preparation error", error);
    return null;
  }
}

function closeCheckoutWindow(checkoutWindow) {
  if (!checkoutWindow || checkoutWindow.closed) return;
  try {
    checkoutWindow.close();
  } catch (_error) {}
}

async function getFunctionInvokeErrorMessage(error, fallbackMessage) {
  if (!error) return fallbackMessage;

  try {
    const response = error.context;
    if (response && typeof response.clone === "function") {
      const payload = await response.clone().json();
      const serverMessage = String(payload?.error || payload?.message || "").trim();
      if (serverMessage) {
        if (/invalid jwt|jwt expired|unauthorized/i.test(serverMessage)) {
          return "ログイン情報を更新できませんでした。画面を再読み込みして、もう一度お試しください。";
        }
        return serverMessage;
      }
    }
  } catch (_parseError) {}

  const message = String(error?.message || "").trim();
  return message && !/edge function returned a non-2xx/i.test(message)
    ? message
    : fallbackMessage;
}

function openCheckoutWindow() {
  try {
    const checkoutWindow = window.open("", "_blank");
    if (checkoutWindow) checkoutWindow.opener = null;
    return checkoutWindow;
  } catch (_error) {
    return null;
  }
}

async function loadCommerceQuote({ discountCode = "", includeGiftPackage = false } = {}) {
  const { data, error } = await supabaseClient.rpc("get_commerce_quote", {
    input_product_code: "self_book_v1",
    input_discount_code: discountCode || null,
    input_include_gift_package: Boolean(includeGiftPackage)
  });
  if (error) throw error;
  return resolveEntireOrderDiscountQuote(data);
}

async function resolveEntireOrderDiscountQuote(quote) {
  if (!quote?.campaign_id) return quote;
  const { data: discountScope, error } = await supabaseClient.rpc("get_discount_scope_for_quote", {
    input_campaign_id: quote.campaign_id
  });
  if (error) throw error;
  if (discountScope !== "entire_order") {
    return { ...quote, discount_scope: "base_product" };
  }

  const entireOrderDiscount = Number(quote.amount_subtotal || 0) + Number(quote.gift_package_amount || 0);
  return {
    ...quote,
    discount_scope: "entire_order",
    discount_amount: entireOrderDiscount,
    amount_total: 0
  };
}

async function loadBookOrderQuote({
  projectId,
  discountCode = "",
  standardExtraCopyCount = 0,
  premiumCopyCount = 0,
  includeGiftPackage = false
}) {
  if (!projectId) return null;
  const { data, error } = await supabaseClient.rpc("get_book_order_quote", {
    input_book_project_id: projectId,
    input_discount_code: discountCode || null,
    input_standard_extra_copy_count: Number(standardExtraCopyCount || 0),
    input_premium_copy_count: Number(premiumCopyCount || 0),
    input_include_gift_package: Boolean(includeGiftPackage)
  });
  if (error) throw error;
  return resolveEntireOrderDiscountQuote(data);
}

async function loadGiftClaimPreview(token) {
  if (!token) return null;
  const { data, error } = await supabaseClient.rpc("get_gift_claim_preview", {
    input_claim_token: token
  });
  if (error) throw error;
  return data;
}

async function claimGiftForProject(token, projectId) {
  if (!token || !projectId) return null;
  const { data, error } = await supabaseClient.rpc("claim_gift_order", {
    input_claim_token: token,
    input_book_project_id: projectId
  });
  if (error) throw error;
  return data;
}

async function loadUnclaimedManagedGift(userId) {
  const { data: orders, error: orderError } = await supabaseClient.from('commerce_orders')
    .select('id,metadata,status,created_at')
    .eq('purchaser_user_id', userId).eq('order_type', 'gift')
    .in('status', ['paid', 'zero_paid'])
    .contains('metadata', { gift_mode: 'family_managed' })
    .order('created_at', { ascending: false }).limit(50);
  if (orderError) throw orderError;
  if (!orders?.length) return null;
  const { data: gifts, error: giftError } = await supabaseClient.from('gift_orders')
    .select('commerce_order_id,claim_token,recipient_name,claimed_at')
    .in('commerce_order_id', orders.map(order => order.id))
    .is('claimed_at', null);
  if (giftError) throw giftError;
  const giftsByOrder = new Map((gifts || []).map(gift => [gift.commerce_order_id, gift]));
  const order = orders.find(candidate => giftsByOrder.has(candidate.id));
  return order ? { order, gift: giftsByOrder.get(order.id) } : null;
}

async function loadFamilyInvitePreview(token) {
  if (!token) return null;
  const { data, error } = await supabaseClient.rpc("get_family_story_invitation_preview", {
    input_claim_token: token
  });
  if (error) throw error;
  return data;
}

async function loadSentFamilyInvitations() {
  const { data, error } = await supabaseClient.rpc("list_sent_family_story_invitations");
  if (error) {
    console.warn("sent family invitations load error", error);
    return [];
  }
  return Array.isArray(data) ? data : [];
}

async function loadReceivedFamilyInvitation(projectId) {
  if (!projectId) return null;
  const { data, error } = await supabaseClient.from("family_story_invitations")
    .select("*").eq("recipient_project_id", projectId).maybeSingle();
  if (error) {
    console.warn("received family invitation load error", error);
    return null;
  }
  return data || null;
}

async function resolveDeliveryToken(token) {
  const { data, error } = await supabaseClient.rpc("resolve_delivery_entry", {
    input_token: token
  });

  if (error) {
    console.error("resolve delivery token error", error);
    throw error;
  }

  return Array.isArray(data) ? data[0] : data;
}

async function transcribeAudioOnServer({
  answerId,
  userQuestionId,
  audioPaths,
  fallbackTranscript,
  bookProjectId,
  questionText,
  previousTranscript
}) {
  const { data, error } = await supabaseClient.functions.invoke("transcribe-audio", {
    body: {
      answerId,
      userQuestionId,
      audioPaths,
      fallbackTranscript,
      bookProjectId,
      questionText,
      previousTranscript
    }
  });

  if (error) {
    console.error("transcribe-audio invoke error", error);
    throw error;
  }

  if (!data || data.success === false) {
    console.error("transcribe-audio returned error", data);
    throw new Error(data?.error || "文字起こしに失敗しました");
  }

  return data;
}

async function polishTranscriptOnServer({
  answerId,
  userQuestionId,
  transcriptRaw,
  questionText,
  bookProjectId,
  mode = "answer"
}) {
  const { data, error } = await supabaseClient.functions.invoke("polish-transcript", {
    body: {
      answerId,
      userQuestionId,
      transcriptRaw,
      questionText,
      bookProjectId,
      mode
    }
  });

  if (error) {
    console.error("polish-transcript invoke error", error);
    throw error;
  }

  if (!data || data.success === false) {
    console.error("polish-transcript returned error", data);
    throw new Error(data?.error || "文章整形に失敗しました");
  }

  return data;
}

async function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };

    reader.onerror = () => reject(reader.error || new Error("音声の変換に失敗しました"));
    reader.readAsDataURL(blob);
  });
}

async function buildTokenAudioItems(voiceData) {
  const segments =
    voiceData.audioSegments && voiceData.audioSegments.length > 0
      ? voiceData.audioSegments
      : (
          voiceData.audioBlob
            ? [{
                blob: voiceData.audioBlob,
                duration: voiceData.duration || 0,
                transcript: voiceData.transcript || ""
              }]
            : []
        );

  const items = [];

  for (const segment of segments) {
    const blob = segment?.blob;

    if (!blob || !blob.size) continue;

    items.push({
      base64: await blobToBase64(blob),
      contentType: blob.type || "audio/mp4",
      durationSeconds: segment.duration || 0,
      transcript: segment.transcript || ""
    });
  }

  return items;
}


async function saveTokenAnswerOnServer({ token, voiceData, tag }) {
  const audioItems = await buildTokenAudioItems(voiceData);

  const { data, error } = await supabaseClient.functions.invoke("save-token-answer", {
    body: {
      token,
      transcriptRaw: voiceData.transcript,
      transcriptClean: voiceData.transcriptClean || voiceData.editedText || voiceData.transcript,
      transcriptReadable: voiceData.transcriptReadable || voiceData.editedText || voiceData.transcript,
      transcriptEssay: voiceData.transcriptEssay || null,
      transcriptEdited: voiceData.editedText || voiceData.transcriptReadable || voiceData.transcript,
      selectedStyle: voiceData.selectedStyle || "readable",
      aiMirror: voiceData.aiMirror || "",
      snippet: voiceData.extractedSnippet || "",
      meaningTag: tag,
      durationSeconds: voiceData.duration || 0,
      audioItems
    }
  });

  if (error) {
    console.error("save-token-answer invoke error", error);
    throw error;
  }

  if (!data || data.success === false) {
    console.error("save-token-answer returned error", data);
    throw new Error(data?.error || "回答の保存に失敗しました");
  }

  return data;
}

async function startTokenAuthOnServer(token) {
  const { data, error } = await supabaseClient.functions.invoke("start-token-auth", {
    body: {
      token
    }
  });

  if (error) {
    console.error("start-token-auth invoke error", error);
    throw error;
  }

  if (!data || data.success === false) {
    console.error("start-token-auth returned error", data);

    const message = data?.error || "認証コードの送信に失敗しました";
    const code = data?.code ? `\n(${data.code})` : "";

    throw new Error(`${message}${code}`);
  }

  return data;
}

async function verifyTokenAuthOnServer({ token, pin }) {
  const { data, error } = await supabaseClient.functions.invoke("verify-token-auth", {
    body: {
      token,
      pin
    }
  });

  if (error) {
    console.error("verify-token-auth invoke error", error);
    throw error;
  }

  if (!data || data.success === false || !data.session) {
    console.error("verify-token-auth returned error", data);
    throw new Error(data?.error || "認証に失敗しました");
  }

  return data;
}

function isDevMode() {
  if (import.meta.env.PROD || import.meta.env.VITE_PUBLIC_TEST_MODE === 'true') return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("dev") === "1";
}

function isBetaMode() {
  const params = new URLSearchParams(window.location.search);
  return params.get("beta") === "1";
}

function isTokenMode() {
  const params = new URLSearchParams(window.location.search);
  return !!params.get("token");
}

function withHonorific(name) {
  const text = String(name || "あなた").trim();

  if (!text || text === "あなた") {
    return "あなた";
  }

  return text.endsWith("さん") ? text : `${text}さん`;
}

const DEV_LOGIN_EMAIL = import.meta.env.VITE_DEV_LOGIN_EMAIL || "";
const DEV_LOGIN_PASSWORD = import.meta.env.VITE_DEV_LOGIN_PASSWORD || "";

export async function ensureProfileExists(sessionUser, registrationData = {}) {
  // LINE does not require an email address. Keep the name entered just before
  // the OAuth redirect, but never apply that draft to a non-LINE account.
  if (hasLineIdentity(sessionUser)) {
    const lineDraft = takeLineRegistrationDraft(window.sessionStorage);
    if (lineDraft) registrationData = { ...lineDraft, ...registrationData };
  }
  const userId = sessionUser.id;
  // Email is unique in profiles. Empty strings would make the second
  // email-less LINE registration collide with the first one.
  const email = sessionUser.email || registrationData.email || null;

  const userMetadata = sessionUser.user_metadata || {};

  const familyName =
    registrationData.familyName || userMetadata.family_name || null;
  const givenName =
    registrationData.givenName || userMetadata.given_name || null;

  const fullName =
    registrationData.fullName ||
    userMetadata.display_name ||
    userMetadata.full_name ||
    [familyName, givenName].filter(Boolean).join(" ") ||
    "あなた";

  const preferredName =
    registrationData.preferredName ||
    userMetadata.preferred_name ||
    (givenName ? `${givenName}さん` : fullName);

  const { data: existingProfile, error: existingError } = await supabaseClient
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (existingError) {
    console.error("profile select error", existingError);
    throw existingError;
  }

if (existingProfile) {
  const updatePayload = {};

  if (hasLineIdentity(sessionUser)) {
    Object.assign(updatePayload, completePlaceholderLineProfile(existingProfile, registrationData));
  }

  if (registrationData.hasSpouse !== undefined) {
    updatePayload.has_spouse = registrationData.hasSpouse;
  }

  if (registrationData.hasChildren !== undefined) {
    updatePayload.has_children = registrationData.hasChildren;
  }

  if (registrationData.hasGrandchildren !== undefined) {
    updatePayload.has_grandchildren = registrationData.hasGrandchildren;
  }

  if (registrationData.canTalkAboutParents !== undefined) {
    updatePayload.can_talk_about_parents = registrationData.canTalkAboutParents;
  }

  if (registrationData.canTalkAboutPets !== undefined) {
    updatePayload.can_talk_about_pets = registrationData.canTalkAboutPets;
  }

  if (Object.keys(updatePayload).length === 0) {
    return {
      ...existingProfile,
      __isNewProfile: false
    };
  }

  const { data: updatedProfile, error: updateError } = await supabaseClient
    .from("profiles")
    .update(updatePayload)
    .eq("id", userId)
    .select()
    .single();

  if (updateError) {
    console.error("profile update error", updateError);
    throw updateError;
  }

  return {
    ...updatedProfile,
    __isNewProfile: false
  };
}

  const { data: newProfile, error: profileError } = await supabaseClient
    .from("profiles")
    .insert({
      id: userId,
      email,
      name: fullName,
      family_name: familyName,
      given_name: givenName,
      display_name: fullName,
      preferred_name: preferredName,

      has_spouse:
        registrationData.hasSpouse === undefined
          ? true
          : registrationData.hasSpouse,

      has_children:
        registrationData.hasChildren === undefined
          ? true
          : registrationData.hasChildren,

      has_grandchildren:
        registrationData.hasGrandchildren === undefined
          ? true
          : registrationData.hasGrandchildren,

      can_talk_about_parents:
        registrationData.canTalkAboutParents === undefined
          ? true
          : registrationData.canTalkAboutParents,

      can_talk_about_pets:
        registrationData.canTalkAboutPets === undefined
          ? true
          : registrationData.canTalkAboutPets
    })
    .select()
    .single();

  if (profileError?.code === "23505") {
    // Another tab can finish creating this profile after our first read.
    const { data: concurrentProfile } = await supabaseClient
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (concurrentProfile) {
      return { ...concurrentProfile, __isNewProfile: false };
    }
  }
  if (profileError) {
    console.error("profile insert error", profileError);
    throw profileError;
  }

return {
  ...newProfile,
  __isNewProfile: true
};


}

async function getDefaultQuestionSet({ legacy = false } = {}) {
  const query = supabaseClient
    .from("question_sets")
    .select("id, code, name, version")
    .eq("product_type", "koebook")
    .eq("is_active", true);
  const { data, error } = await (legacy
    ? query.eq("code", "tateito_yokoito_standard_v2")
    : query.eq("is_default", true)).limit(1).maybeSingle();

  if (error) {
    console.error("default question set load error", error);
    throw error;
  }

  if (!data) {
    throw new Error("デフォルト質問セットが見つかりません");
  }

  return data;
}

function isFormalOnboardingQuestion(question) {
  return (
    question?.flow_type === "onboarding" ||
    question?.flow_phase === "onboarding" ||
    question?.onboarding_group === "trial_experience" ||
    question?.onboarding_group === "starting_conversation" ||
    question?.onboarding_group === "starting_motivation" ||
    question?.onboarding_group === "voice_intro" ||
    question?.onboarding_group === "life_outline"
  );
}

function usesStagedBookRecording(question) {
  return question && !bookendKindForQuestion(question) && (
    question.onboarding_group === 'starting_conversation' || !isFormalOnboardingQuestion(question)
  );
}

// The same answer entry is available throughout the owned story, including
// the three trial questions. Only voice-specific bookends are excluded.
export function canWriteStoryQuestion(question) {
  return Boolean(question?.user_question_id && !bookendKindForQuestion(question));
}

function isFirstStoryQuestion(question) {
  return (
    question?.question_role === "first_story" ||
    question?.question_role === "first_weekly_question" ||
    question?.onboarding_group === "first_story" ||
    question?.flow_phase === "first_story" ||
    question?.completes_onboarding === true
  );
}

function getStoryThemeProgress(questionSet, currentIndex = 0) {
  const themes = storyThemesFor(questionSet);
  const storyQuestions = (questionSet || []).filter(question =>
    question?.include_in_story_list !== false &&
    (!curriculumQuestion(question) || question.question_role !== "theme_extra") &&
    Number.isFinite(Number(question?.theme_order))
  );

  if (storyQuestions.length === 0) return null;

  const currentQuestion = questionSet?.[currentIndex];
  const currentThemeOrder = Number(currentQuestion?.theme_order) ||
    Number(storyQuestions.find(question => !["answered", "skipped"].includes(question?.status))?.theme_order) ||
    Number(storyQuestions[storyQuestions.length - 1]?.theme_order) || 1;
  const themeQuestions = storyQuestions.filter(
    question => Number(question.theme_order) === currentThemeOrder
  );
  const answeredInTheme = themeQuestions.filter(
    question => ["answered", "skipped"].includes(question?.status)
  ).length;
  const currentTheme = themes.find(theme => theme.order === currentThemeOrder) || {
    label: currentBookThemeLabel(currentQuestion?.theme_code, currentQuestion?.theme_label || currentQuestion?.chapter_label || "物語"),
    order: currentThemeOrder
  };
  const nextTheme = themes.find(theme => theme.order === currentThemeOrder + 1) || null;

  return {
    currentTheme,
    nextTheme,
    answeredInTheme,
    questionCount: themeQuestions.length,
    themeCount: themes.length
  };
}

function isCompletedStoryQuestion(question) {
  return ["answered", "skipped"].includes(question?.status);
}

function hasCompletedStoryTheme(questionSet, themeOrder) {
  const questions = (questionSet || []).filter(question =>
    question?.include_in_story_list !== false &&
    Number(question?.theme_order) === Number(themeOrder)
  );
  return questions.length > 0 && questions.every(isCompletedStoryQuestion);
}

function getNotificationSchedules(preference) {
  if (!preference || preference.is_active === false) return [];

  const source = Array.isArray(preference.schedules) && preference.schedules.length > 0
    ? preference.schedules
    : [preference];

  return source
    .map((schedule, index) => ({
      ...schedule,
      weekday: Number(schedule.weekday),
      hour: Number(schedule.hour),
      minute: Number(schedule.minute || 0),
      sort_order: Number(schedule.sort_order || index + 1)
    }))
    .filter(schedule => (
      schedule.is_active !== false && schedule.enabled !== false &&
      Number.isInteger(schedule.weekday) && schedule.weekday >= 0 && schedule.weekday <= 6 &&
      Number.isInteger(schedule.hour) && schedule.hour >= 0 && schedule.hour <= 23 &&
      Number.isInteger(schedule.minute) && schedule.minute >= 0 && schedule.minute <= 59
    ))
    .sort((a, b) => a.sort_order - b.sort_order);
}

function getNextNotificationOccurrence(preference, now = new Date()) {
  const schedules = getNotificationSchedules(preference);
  if (schedules.length === 0) return null;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23"
  });

  const parts = Object.fromEntries(
    formatter
      .formatToParts(now)
      .filter(part => part.type !== "literal")
      .map(part => [part.type, Number(part.value)])
  );

  const currentDate = new Date(Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day
  ));
  const currentWeekday = currentDate.getUTCDay();
  const currentMinutes = parts.hour * 60 + parts.minute;

  const occurrences = schedules.map(schedule => {
    const targetMinutes = schedule.hour * 60 + schedule.minute;
    let daysUntil = (schedule.weekday - currentWeekday + 7) % 7;
    if (daysUntil === 0 && targetMinutes <= currentMinutes) daysUntil = 7;
    const targetDate = new Date(Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day + daysUntil
    ));
    return { ...schedule, daysUntil, targetMinutes, targetDate };
  });

  occurrences.sort((a, b) => (
    a.daysUntil - b.daysUntil || a.targetMinutes - b.targetMinutes
  ));
  return occurrences[0];
}

export function formatBookDeliveryDate(preference, emailAvailable, now = new Date()) {
  if (!preference?.schedules?.length || !(preference.line_enabled ||
    (emailAvailable && preference.email_enabled !== false) ||
    (preference.sms_enabled && preference.phone_number && preference.phone_verified_at))) return '';
  const next = getNextNotificationOccurrence(preference, now);
  if (!next) return '';
  const {targetDate,hour,minute} = next;
  const time = value => String(value).padStart(2,'0');
  return `${targetDate.getUTCMonth()+1}/${targetDate.getUTCDate()}（${'日月火水木金土'[targetDate.getUTCDay()]}）${time(hour)}:${time(minute)}ごろ`;
}

function formatNextNotificationLabel(preference, now = new Date(), emailAvailable = true) {
  const occurrence = getNextNotificationOccurrence(preference, now);
  if (!occurrence) return "";

  const { targetDate, hour, minute } = occurrence;
  const weekdayLabels = ["日", "月", "火", "水", "木", "金", "土"];
  const targetHour = String(hour).padStart(2, "0");
  const targetMinute = String(minute).padStart(2, "0");
  const channels = [
    emailAvailable && preference?.email_enabled !== false && 'メール',
    preference?.sms_enabled && 'SMS',
    preference?.line_enabled && 'LINE',
  ].filter(Boolean);
  if (channels.length === 0) return '受け取りはオフ';
  const deliveryLabel = channels.join('・');

  return (
    `次の問い　${targetDate.getUTCMonth() + 1}/${targetDate.getUTCDate()}` +
    `（${weekdayLabels[targetDate.getUTCDay()]}）${targetHour}:${targetMinute}ごろ（${deliveryLabel}）`
  );
}

async function loadNotificationPreference(userId, bookProjectId = null) {
  if (!userId) return null;

  let schedulesQuery = supabaseClient
    .from("notification_schedules")
    .select("id, book_project_id, weekday, hour, minute, delivery_channel, enabled, sort_order")
    .eq("user_id", userId)
    .eq("enabled", true)
    .order("sort_order", { ascending: true });

  if (bookProjectId) {
    schedulesQuery = schedulesQuery.eq("book_project_id", bookProjectId);
  }

  const [preferenceResult, schedulesResult] = await Promise.all([
    supabaseClient
      .from("notification_preferences")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    schedulesQuery
  ]);

  if (preferenceResult.error) throw preferenceResult.error;
  if (schedulesResult.error) throw schedulesResult.error;

  const preference = preferenceResult.data || null;
  const schedules = schedulesResult.data || [];

  if (!preference && schedules.length === 0) return null;

  const normalizedSchedules = schedules.map(schedule => ({
    ...schedule,
    is_active: schedule.enabled !== false,
    timezone: preference?.timezone || "Asia/Tokyo"
  }));
  const first = normalizedSchedules[0] || preference || {};
  return {
    ...(preference || {}),
    weekday: first.weekday,
    hour: first.hour,
    minute: first.minute || 0,
    is_active: preference?.is_active !== false,
    schedules: normalizedSchedules
  };
}

async function createChildLedFamilyStory({ subjectName, relationshipLabel, creationKey }) {
  const { data, error } = await supabaseClient.rpc("create_child_led_family_story", {
    input_subject_name: subjectName,
    input_relationship_label: relationshipLabel,
    input_creation_key: creationKey
  });

  if (error) throw error;
  return Array.isArray(data) ? data[0] : data;
}

function getMainStoryProgress(questionSet, currentIndex) {
  const mainStoryQuestions = (questionSet || []).filter(
    question => question?.include_in_story_list !== false
  );
  const currentQuestion = questionSet?.[currentIndex] || null;
  const mainStoryIndex = mainStoryQuestions.findIndex(question =>
    question === currentQuestion ||
    (
      question?.user_question_id &&
      question.user_question_id === currentQuestion?.user_question_id
    ) ||
    Number(question?.sequence_order) === Number(currentQuestion?.sequence_order)
  );

  return {
    currentIndex: Math.max(mainStoryIndex, 0),
    total: mainStoryQuestions.length
  };
}

function isProjectOnboardingComplete(project) {
  return project?.onboarding_status === "completed";
}

export async function ensureUserFoundation(userId, profile, preferredProjectId = null) {
  const displayName =
    profile?.display_name ||
    profile?.name ||
    [profile?.family_name, profile?.given_name].filter(Boolean).join(" ") ||
    "あなた";

  const familyName = profile?.family_name || null;
  const givenName = profile?.given_name || null;
  const preferredName =
    profile?.preferred_name ||
    (givenName ? `${givenName}さん` : displayName);

  let { data: family, error: familySelectError } = await supabaseClient
    .from("families")
    .select("*")
    .eq("owner_user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (familySelectError) {
    console.error("family select error", familySelectError);
    throw familySelectError;
  }

  if (!family) {
    const { data: newFamily, error: familyInsertError } = await supabaseClient
      .from("families")
      .insert({
        owner_user_id: userId,
        name: `${displayName}さんの家族`
      })
      .select()
      .single();

    if (familyInsertError) {
      console.error("family insert error", familyInsertError);
      throw familyInsertError;
    }

    family = newFamily;
  }

  let { data: link, error: linkSelectError } = await supabaseClient
    .from("user_person_links")
    .select(`
      *,
      persons (*)
    `)
    .eq("user_id", userId)
    .eq("role", "self")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (linkSelectError) {
    console.error("user_person_links select error", linkSelectError);
    throw linkSelectError;
  }

  let person = link?.persons || null;

  if (!person) {
    const { data: newPerson, error: personInsertError } = await supabaseClient
      .from("persons")
      .insert({
        family_id: family.id,
        display_name: displayName,
        family_name: familyName,
        given_name: givenName,
        preferred_name: preferredName
      })
      .select()
      .single();

    if (personInsertError) {
      console.error("person insert error", personInsertError);
      throw personInsertError;
    }

    person = newPerson;

    const { error: linkInsertError } = await supabaseClient
      .from("user_person_links")
      .insert({
        user_id: userId,
        person_id: person.id,
        role: "self"
      });

    if (linkInsertError) {
      console.error("user_person_links insert error", linkInsertError);
      throw linkInsertError;
    }
  }

  const activeProjectKey = `tateyoko:active-book-project:${userId}`;
  const storedProjectId = !preferredProjectId && typeof window !== 'undefined'
    ? window.localStorage.getItem(activeProjectKey) : null;
  const selectedProjectId = preferredProjectId || storedProjectId;
  let projectQuery = supabaseClient
    .from("book_projects")
    .select("*")
    .eq("owner_user_id", userId)
    .eq("subject_person_id", person.id)
    .eq("project_type", "koebook")
    .eq("status", "active");
  if (selectedProjectId) projectQuery = projectQuery.eq("id", selectedProjectId);
  let { data: project, error: projectSelectError } = await projectQuery
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (projectSelectError) {
    console.error("book_projects select error", projectSelectError);
    throw projectSelectError;
  }
  if (preferredProjectId && !project) throw new Error("受け取る物語を確認できませんでした。");
  if (!project && storedProjectId) {
    window.localStorage.removeItem(activeProjectKey);
    const fallback = await supabaseClient.from('book_projects').select('*')
      .eq('owner_user_id', userId).eq('subject_person_id', person.id)
      .eq('project_type', 'koebook').eq('status', 'active')
      .order('created_at', { ascending: true }).limit(1).maybeSingle();
    if (fallback.error) throw fallback.error;
    project = fallback.data;
  }

  if (!project) {
    const defaultQuestionSet = await getDefaultQuestionSet();

    const { data: newProject, error: projectInsertError } =
      await supabaseClient
        .from("book_projects")
        .insert({
          family_id: family.id,
          owner_user_id: userId,
          subject_person_id: person.id,
          project_type: "koebook",
          title: `${displayName}さんのたて糸♾️よこ糸`,
          status: "active",

          base_question_set_id: defaultQuestionSet.id,
          onboarding_status: "not_started",
          current_onboarding_user_question_id: null,
          onboarding_started_at: null,
          onboarding_completed_at: null
        })
        .select()
        .single();

    if (projectInsertError) {
      console.error("book_projects insert error", projectInsertError);
      throw projectInsertError;
    }

    project = newProject;
  } else if (!project.base_question_set_id) {
    /*
     * 既存プロジェクトの場合は、すでに配布済みの質問セットを優先する。
     * 旧ユーザーへ新しいv2を強制適用しないための処理。
     */
    const { data: existingUserQuestion } = await supabaseClient
      .from("user_questions")
      .select("meta_json")
      .eq("book_project_id", project.id)
      .order("sequence_order", { ascending: true })
      .limit(1)
      .maybeSingle();

    const existingQuestionSetId =
      existingUserQuestion?.meta_json?.question_set_id || null;

    const existingQuestionSetCode =
      existingUserQuestion?.meta_json?.question_set_code || null;

    let baseQuestionSetId = existingQuestionSetId;
    let onboardingUpdate = {};

    if (!baseQuestionSetId) {
      const defaultQuestionSet = await getDefaultQuestionSet({ legacy: true });
      baseQuestionSetId = defaultQuestionSet.id;
    }

    /*
     * 旧v1利用者は、新オンボーディングの対象外。
     * migrationでnot_startedが入っているため、completedに補正する。
     */
    if (existingQuestionSetCode === "koebook_standard_v1") {
      onboardingUpdate = {
        onboarding_status: "completed",
        current_onboarding_user_question_id: null,
        onboarding_completed_at:
          project.onboarding_completed_at || new Date().toISOString()
      };
    }

    const { data: updatedProject, error: projectUpdateError } =
      await supabaseClient
        .from("book_projects")
        .update({
          base_question_set_id: baseQuestionSetId,
          ...onboardingUpdate
        })
        .eq("id", project.id)
        .select()
        .single();

    if (projectUpdateError) {
      console.error("book project question set backfill error", projectUpdateError);
      throw projectUpdateError;
    }

    project = updatedProject;
  }



  const participantRoles = ["owner", "subject", "speaker"];

  for (const role of participantRoles) {
    const { data: existingParticipant, error: participantSelectError } =
      await supabaseClient
        .from("project_participants")
        .select("*")
        .eq("book_project_id", project.id)
        .eq("person_id", person.id)
        .eq("role", role)
        .limit(1)
        .maybeSingle();

    if (participantSelectError) {
      console.error("project_participants select error", participantSelectError);
      throw participantSelectError;
    }

    if (!existingParticipant) {
      const { error: participantInsertError } = await supabaseClient
        .from("project_participants")
        .insert({
          book_project_id: project.id,
          user_id: userId,
          person_id: person.id,
          role,
          invite_status: "active"
        });

      if (participantInsertError) {
        console.error("project_participants insert error", participantInsertError);
        throw participantInsertError;
      }
    }
  }

  const { data: speakerParticipant, error: speakerParticipantError } =
    await supabaseClient
      .from("project_participants")
      .select("*")
      .eq("book_project_id", project.id)
      .eq("person_id", person.id)
      .eq("role", "speaker")
      .limit(1)
      .maybeSingle();

  if (speakerParticipantError) {
    console.error("speaker participant select error", speakerParticipantError);
    throw speakerParticipantError;
  }

  if (TRIAL_CARRY_CHOICE_ENABLED) {
    const { data: access, error: accessError } = await supabaseClient.rpc("get_experience_access", {
      input_project_id: project.id
    });
    if (accessError) throw accessError;
    project = {
      ...project,
      trial_carry_decision: access?.trial_carry_decision || null,
      has_childhood_trial_stories: access?.has_childhood_trial_stories === true
    };
  }

  if (project.production_method_v2 === "interview_staff" && project.access_status === "paid") {
    const result = await supabaseClient.rpc('studio_status',{pid:project.id});
    project = {...project, interviewReleased: !result.error && result.data === 'released', interviewPreparing: !result.error && isStudioPreparing(result.data)};
  }
  return {
    family,
    person,
    project,
    speakerParticipant
  };
}

export async function ensureUserQuestions(userId, foundationData = null) {
  if (foundationData?.project?.production_method_v2 === 'interview_staff' && foundationData.project.access_status === 'paid') return;
  const projectId = foundationData?.project?.id || null;
  const participantId = foundationData?.speakerParticipant?.id || null;

  let existingQuery = supabaseClient
    .from("user_questions")
    .select("id")
    .eq("user_id", userId)
    .limit(1);

  if (projectId) {
    existingQuery = existingQuery.eq("book_project_id", projectId);
  }

  const { data: existing, error: existingError } = await existingQuery;

  if (existingError) {
    console.warn("user_questions check error", existingError);
  }

  if (existing && existing.length > 0) {
    if (projectId && participantId) {
      const { error: backfillError } = await supabaseClient
        .from("user_questions")
        .update({
          book_project_id: projectId,
          participant_id: participantId
        })
        .eq("user_id", userId)
        .is("book_project_id", null);

      if (backfillError) {
        console.warn("user_questions project backfill error", backfillError);
      }
    }

    return;
  }

 let questionSet = null;

const fixedQuestionSetId =
  foundationData?.project?.base_question_set_id || null;

if (fixedQuestionSetId) {
  const { data, error } = await supabaseClient
    .from("question_sets")
    .select("id, code, name, version")
    .eq("id", fixedQuestionSetId)
    .eq("is_active", true)
    .maybeSingle();

  if (error) {
    console.error("fixed question set load error", error);
    return;
  }

  questionSet = data;
} else {
  try {
    questionSet = await getDefaultQuestionSet();
  } catch (error) {
    console.error("default question set load error", error);
    return;
  }
}

if (!questionSet) {
  console.error("question set not found");
  return;
}

  const { data: setItems, error: itemError } = await supabaseClient
    .from("question_set_items")
    .select(`
      id,
      question_set_id,
      question_id,
      sequence_order,
      chapter_id,
      chapter_title_snapshot,
      chapter_subtitle_snapshot,
      question_text_snapshot,
      prompt_style,
      prompt_hint_snapshot,
      reassurance_text_snapshot,
      followup_hint_snapshot,
      min_duration_seconds,
      min_transcript_chars,
      is_required,
      is_active,
      meta_json,
      questions (
        id,
        content,
        chapter,
        chapter_id,
        chapters (
          id,
          label,
          description,
          display_order
        )
      )
    `)
    .eq("question_set_id", questionSet.id)
    .eq("is_active", true)
    .order("sequence_order", { ascending: true });

  if (itemError) {
    console.error("question set items load error", itemError);
    return;
  }

  if (!setItems || setItems.length === 0) {
    console.error("question set items not found");
    return;
  }

  const inserts = setItems.map((item, index) => {
    const questionText =
      item.question_text_snapshot ||
      item.questions?.content ||
      "";

    const chapterTitle =
      item.chapter_title_snapshot ||
      item.questions?.chapters?.label ||
      item.questions?.chapter ||
      null;

    const chapterSubtitle =
      item.chapter_subtitle_snapshot ||
      item.questions?.chapters?.description ||
      item.questions?.chapter ||
      null;

    return {
      user_id: userId,
      book_project_id: projectId,
      participant_id: participantId,
      question_id: item.question_id,
      sequence_order: index + 1,
      chapter: chapterTitle,
      chapter_title_snapshot: chapterTitle,
      chapter_subtitle_snapshot: chapterSubtitle,
      question_text_snapshot: questionText,
      status: "pending",
      is_active: true,
      meta_json: {
        ...(item.meta_json || {}),

        question_set_id: questionSet.id,
        question_set_code: questionSet.code,
        question_set_name: questionSet.name,
        question_set_version: questionSet.version || null,
        question_set_item_id: item.id,

        original_sequence_order: item.sequence_order,

        prompt_style: item.prompt_style || null,
        prompt_hint: item.prompt_hint_snapshot || null,
        reassurance_text: item.reassurance_text_snapshot || null,
        followup_hint: item.followup_hint_snapshot || null,

        min_duration_seconds: item.min_duration_seconds || 25,
        min_transcript_chars: item.min_transcript_chars || 80
      }
    };
  });

  // Unassigned legacy rows use a partial unique index; PostgREST cannot infer
  // it from onConflict(user_id,question_id). Reuse their stable IDs instead.
  let questionInserts = inserts;
  if (!projectId) {
    const {data: legacyRows, error: legacyError} = await supabaseClient
      .from("user_questions").select("id,question_id").eq("user_id", userId).is("book_project_id", null);
    if (legacyError) throw legacyError;
    const legacyIds = new Map((legacyRows || []).map(row => [row.question_id, row.id]));
    questionInserts = inserts.map(row => ({...row, id:legacyIds.get(row.question_id) || crypto.randomUUID()}));
  }
  const { error: insertError } = await supabaseClient
    .from("user_questions")
    .upsert(questionInserts, {
      onConflict: projectId
        ? "book_project_id,question_id"
        : "id"
    });

    if (insertError) {
    console.error("user_questions insert error", insertError);
    return;
  }

  if (
    projectId &&
    ["tateito_yokoito_standard_v2", BOOK_CURRICULUM_VERSION].includes(questionSet.code)
  ) {
    const { data: onboardingQuestions, error: firstQuestionError } =
      await supabaseClient
        .from("user_questions")
        .select("id, meta_json, sequence_order")
        .eq("book_project_id", projectId)
        .eq("is_active", true)
        .order("sequence_order", { ascending: true });

    if (firstQuestionError) {
      console.warn("first onboarding question load error", firstQuestionError);
      return;
    }

    const firstOnboardingQuestion = (onboardingQuestions || []).find(
      question => question?.meta_json?.onboarding_group === "starting_conversation"
    ) || (onboardingQuestions || [])[0] || null;

    const { error: onboardingUpdateError } = await supabaseClient
      .from("book_projects")
      .update({
        onboarding_status: "in_progress",
        current_onboarding_user_question_id:
          firstOnboardingQuestion?.id || null,
        onboarding_started_at: new Date().toISOString()
      })
      .eq("id", projectId)
      .eq("onboarding_status", "not_started");

    if (onboardingUpdateError) {
      console.warn("project onboarding start error", onboardingUpdateError);
    }
  }
}

export function normalizeUserQuestions(rows) {
  return withChapterPositions((rows || []).map(row => {
    const chapterTitle =
      row.chapter_title_snapshot ||
      row.questions?.chapters?.label ||
      row.chapter ||
      row.questions?.chapter ||
      "";

    const chapterDescription =
      row.chapter_subtitle_snapshot ||
      row.questions?.chapters?.description ||
      row.chapter ||
      row.questions?.chapter ||
      "";

    const content =
      row.custom_question_text ||
      row.question_text_snapshot ||
      row.questions?.content ||
      "";

    const meta = row.meta_json || {};

    return {
      user_question_id: row.id,
      book_project_id: row.book_project_id || null,
      participant_id: row.participant_id || null,
      id: row.questions?.id || row.question_id,
      question_id: row.question_id,
      sequence_order: row.sequence_order,
      is_active: row.is_active !== false,
      status: row.status || "pending",
      answered_at: row.answered_at || null,
      content,
      book_wording:row.custom_question_text ?? row.question_text_snapshot,
      book_wording_adjusted:meta.book_wording_adjusted,
      chapter: chapterDescription || chapterTitle,
      chapter_label: chapterTitle,
      chapter_description: chapterDescription,
      prompt_style: meta.prompt_style || null,
      prompt_hint: meta.prompt_hint || "",
      reassurance_text: meta.reassurance_text || "",
      followup_hint: meta.followup_hint || "",
      min_duration_seconds: meta.min_duration_seconds || 25,
      min_transcript_chars: meta.min_transcript_chars || 80,

      flow_type: meta.flow_type || null,
      flow_phase: meta.flow_phase || null,
      onboarding_group: meta.onboarding_group || null,
      onboarding_order: meta.onboarding_order ?? null,
      question_role: meta.question_role || null,
      bookend_kind: meta.bookend_kind || null,
      theme_extra_id: meta.theme_extra_id || null,
      theme_code: meta.theme_code || null,
      theme_label: meta.theme_label || null,
      theme_order: meta.theme_order ?? null,
      angle: meta.angle || null,

      include_in_profile_text:
        meta.include_in_profile_text === true,

      include_in_profile_audio:
        meta.include_in_profile_audio === true,

      include_in_story_list:
        meta.include_in_story_list !== false,

      include_in_book_body:
        meta.include_in_book_body !== false,

      completes_onboarding:
        meta.completes_onboarding === true,

      progress_label:
        meta.progress_label || null,

      question_set_id:
        meta.question_set_id || null,

      question_set_code:
        meta.question_set_code || null,

      question_set_version:
        meta.question_set_version || null
    };
  }));
}

async function loadUserQuestionSet(userId, foundationData = null) {
  await ensureUserQuestions(userId, foundationData);

  const projectId = foundationData?.project?.id || null;

  let query = supabaseClient
    .from("user_questions")
    .select(`
      id,
      book_project_id,
      participant_id,
      sequence_order,
      chapter,
      chapter_title_snapshot,
      chapter_subtitle_snapshot,
      question_text_snapshot,
      custom_question_text,
      question_id,
      is_active,
      status,
      answered_at,
      meta_json,
      questions (
        id,
        content,
        chapter,
        chapter_id,
        chapters (
          id,
          label,
          description,
          display_order
        )
      )
    `)
    .eq("is_active", true)
    .order("sequence_order", { ascending: true });

  if (projectId) {
    query = query.eq("book_project_id", projectId);
  } else {
    query = query.eq("user_id", userId);
  }

  let mainStarted = false;
  // A paid BOOK can adopt a matching Person story without copying it into an
  // independently editable answer. The server links only an empty question and
  // maintains its BOOK projection in the same transaction as future edits.
  if (projectId && hasFullProjectAccess(foundationData?.project) && foundationData?.project?.production_method_v2 !== "interview_staff") {
    const { data: access, error: accessError } = await supabaseClient.rpc('get_experience_access', {
      input_project_id: projectId,
    });
    if (accessError) throw accessError;
    // The paid childhood question is locked until the existing explicit
    // introduction is complete. Loading a question set must not bypass it.
    mainStarted = !access?.policy_version || access.policy_version === 'legacy'
      || Boolean(access.main_started_at);

    if (mainStarted) {
      const { error } = await supabaseClient.rpc('prepare_childhood_story_questions', { input_project_id:projectId });
      if (error) throw error;
    }
  }
  const { data: userQuestions, error: uqError } = await query;

  if (uqError) throw uqError;

  if (mainStarted) {
    const { data: mappings, error: mappingError } = await supabaseClient
      .from('person_story_question_map').select('book_question_id').eq('enabled', true);
    if (mappingError) throw mappingError;
    const mappedIds = new Set((mappings || []).map(item => item.book_question_id));
    for (const row of userQuestions || []) {
      if (!mappedIds.has(row.question_id)) continue;
      const { data: link, error: linkError } = await supabaseClient.rpc('attach_person_story_to_book', {
        input_project_id: projectId, input_user_question_id: row.id,
      });
      if (linkError) throw linkError;
      if (link?.status === 'linked') {
        row.status = 'answered';
        row.answered_at ||= new Date().toISOString();
        if (CHILDHOOD_TRIAL_QUESTIONS.some(question => question.id === row.question_id)) {
          row.chapter = row.chapter_title_snapshot = '幼い頃';
          row.meta_json = { ...row.meta_json, include_in_book_body:true };
        }
      } else if (link?.status === 'conflict') {
        console.warn('Person story and BOOK answer need individual conflict review', row.id);
      }
    }
  }

  await loadPublishedQuestionCopy(supabaseClient).catch(error=>console.warn('question copy unavailable',error));
  return normalizeUserQuestions(userQuestions || []).map(withPublishedQuestionCopy);
}

function getProjectQuestionIndex(questionSet, project, profile) {
  if (!questionSet || questionSet.length === 0) return 0;

  const onboardingQuestionId =
    project?.current_onboarding_user_question_id || null;

  if (
    project?.onboarding_status !== "completed" &&
    onboardingQuestionId
  ) {
    const onboardingIndex = questionSet.findIndex(
      question => question.user_question_id === onboardingQuestionId
    );

    if (onboardingIndex >= 0) {
      return onboardingIndex;
    }
  }

  return getInitialQuestionIndex(questionSet, profile);
}


function getInitialSceneForProject({
  project,
  notificationPref,
  sharingPreference
}) {
  if (project?.access_status === "paid" && project?.production_method_v2 === "interview_staff") {
    return project.interviewReleased ? "home" : "staff_contact_waiting";
  }
  const activeRitualScene = getActiveOnboardingRitualScene(project);
  if (activeRitualScene) return activeRitualScene;

  if (
    project?.onboarding_status === "completed" &&
    Number(project?.theme_experience_state?.pending_transition_order) > 0
  ) {
    const phase = project?.theme_experience_state?.pending_transition_phase;
    if (phase === "bookend_voice") return 1;
    if (phase === "bookend_intro" || phase === "bookend_outro" || phase === "bookend_video") {
      return `bookend_${project.theme_experience_state.bookend_kind || (Number(project.theme_experience_state.pending_transition_order) === 9 ? "outro" : "intro")}`;
    }
    return phase === "extra" ? 1 : phase === "intro" ? "theme_intro" : "theme_complete";
  }

  if (
    project?.onboarding_status === "life_outline_completed" ||
    project?.onboarding_status === "first_story"
  ) {
    const ritualStep = project?.onboarding_ritual_step || null;

    if (ritualStep === "conversation_complete") {
      return "starting_conversation_complete";
    }

    if (ritualStep === "theme_guide") {
      return "theme_guide";
    }

    if (ritualStep === "preferences") {
      return "onboarding_preferences";
    }

    if (ritualStep === "notification") {
      return "notification_setup";
    }

    if (ritualStep === "sharing") {
      return "sharing_setup";
    }

    if (ritualStep === "support") {
      return "supporter_invite_initial";
    }

    if (ritualStep === "motivation") {
      return "hajimari_complete";
    }

    if (ritualStep === "chapter_complete") {
      return "hajimari_complete";
    }

    if (ritualStep === "theme_intro") {
      return "theme_intro";
    }

    if (!project?.theme_guide_completed_at) {
      return ritualStep === "preferences"
        ? "onboarding_preferences"
        : "starting_conversation_complete";
    }

    if (!project?.onboarding_preferences_completed_at) {
      return "onboarding_preferences";
    }

    if (!notificationPref) {
      return "notification_setup";
    }

    if (!sharingPreference?.initial_setup_completed_at) {
      return "sharing_setup";
    }

    return "hajimari_complete";
  }

  if (project?.onboarding_status === "introduction_review") {
    return "life_outline_summary";
  }

  const onboardingIncomplete =
    project &&
    project.onboarding_status !== "completed";

  /*
   * 通知設定とは切り離し、初回説明をまだ見ていない場合だけ
   * 全体説明から始める。
   */
  if (
    onboardingIncomplete &&
    !project?.onboarding_overview_completed_at
  ) {
    return "onboarding_overview";
  }

  /*
   * 初回説明を終えた後は、通知設定を挟まず人生の輪郭へ進む。
   */
  if (onboardingIncomplete) {
    return 0;
  }

  /*
   * 旧利用者など、初回体験は完了しているが
   * 通知設定がない場合。
   */
  if (!notificationPref) {
    return "notification_setup";
  }

  return "home";
}

function getThemeResumeEntryScene({
  defaultScene,
  project,
  questionSet,
  currentIndex
}) {
  if (!getThemeResumeContext(questionSet, currentIndex)) {
    return defaultScene;
  }

  if (defaultScene === "theme_intro") {
    if (project?.theme_experience_state?.pending_transition_phase === "intro") return defaultScene;
    return "theme_resume";
  }

  if (
    defaultScene === "home" &&
    isProjectOnboardingComplete(project) &&
    !getEntryModeFromUrl()
  ) {
    return "theme_resume";
  }

  return defaultScene;
}

async function ensureLifeOutlineReviewPhase({
  foundationData,
  questionSet,
  currentIndex
}) {
  const project = foundationData?.project;
  const currentQuestion = questionSet?.[currentIndex] || null;
  if (paidOnboardingApplies(project, questionSet)) return foundationData;

  /*
   * まとめ画面の導入前に「人生の輪郭」を終えた利用者は、
   * projectがin_progressのまま最初の毎週の問いを指している。
   * その場合だけ一度まとめ画面へ戻し、既存回答から生成する。
   */
  if (
    project?.onboarding_status !== "in_progress" ||
    !isFirstStoryQuestion(currentQuestion)
  ) {
    return foundationData;
  }

  const { data: updatedProject, error } = await supabaseClient
    .from("book_projects")
    .update({
      onboarding_status: "introduction_review"
    })
    .eq("id", project.id)
    .select()
    .single();

  if (error) {
    console.warn("life outline review phase migration error", error);
    return foundationData;
  }

  return {
    ...foundationData,
    project: updatedProject
  };
}

function getInitialQuestionIndex(questionSet, profile) {
  const urlSeq = getSequenceFromUrl();

  if (urlSeq) {
    const urlIndex = questionSet.findIndex(q => q.sequence_order === urlSeq);
    if (urlIndex >= 0) return urlIndex;
  }

  const storedSeq = profile?.current_sequence || questionSet[0]?.sequence_order || 1;
  let currentIndex = questionSet.findIndex(q => q.sequence_order >= storedSeq);

  if (currentIndex < 0) {
    currentIndex = Math.max(questionSet.length - 1, 0);
  }

  return currentIndex;
}

function getCurrentDeliveryQuestionIndex(questionSet, project, profile) {
  if (!questionSet?.length) return -1;
  const currentIndex = getAuthenticatedQuestionIndex(questionSet, project, profile);
  return findNextDeliveryQuestionIndex(questionSet, currentIndex);
}

async function markUserQuestionAnswered(userQuestionId, { strict = false } = {}) {
  if (!userQuestionId) return;

  const { data, error } = await supabaseClient
    .from("user_questions")
    .update({
      answered_at: new Date().toISOString(),
      status: "answered"
    })
    .eq("id", userQuestionId).select('id').maybeSingle();

  if (error && !strict) {
    console.warn('answered_at update error', error);
    return;
  }
  if (error) throw error;
  if (!strict) return;
  if (!data?.id) {
    const result = await supabaseClient.from('user_questions').select('status')
      .eq('id', userQuestionId).maybeSingle();
    if (result.error || result.data?.status !== 'answered') {
      throw result.error || new Error('回答の進捗を更新できませんでした');
    }
  }
}

const BETA_SURVEYS = {
  5: {
    key: "survey_1",
    title: "1問目を終えて",
    url: "https://forms.gle/w8dVw44gnLL6bacH7"
  },
  11: {
    key: "survey_7",
    title: "7問目を終えて",
    url: "https://forms.gle/FMGDjuJvofKoDTQm7"
  },
  19: {
    key: "survey_15",
    title: "15問目を終えて",
    url: "https://forms.gle/p8aC9TNddKXPFqpx5"
  }
};

function getBetaSurveyForSequence(sequenceOrder) {
  return BETA_SURVEYS[Number(sequenceOrder)] || null;
}

function getBetaSurveySeenKey(userId, surveyKey) {
  return `tateyoko_beta_${userId}_${surveyKey}_seen`;
}

function getBetaIntroSeenKey(userId) {
  return `tateyoko_beta_${userId}_intro_seen`;
}


const MIN_RECORDING_SECONDS = 15;
const MAX_AUDIO_PARTS_PER_QUESTION = 5;
const MAX_LIFE_OUTLINE_ADDITIONS = 5;

function isRecordingTooShort(duration) {
  const seconds = Number(duration || 0);
  return seconds > 0 && seconds < MIN_RECORDING_SECONDS;
}

async function markUserQuestionSkipped(userQuestionId) {
  if (!userQuestionId) return;

  const { error } = await supabaseClient
    .from("user_questions")
    .update({
      status: "skipped"
    })
    .eq("id", userQuestionId);

  if (error) {
    console.warn("question skip update error", error);
  }
}

async function loadStorySharingPreference(bookProjectId) {
  if (!bookProjectId) return null;

  const { data, error } = await supabaseClient
    .from("story_sharing_preferences")
    .select("*")
    .eq("book_project_id", bookProjectId)
    .maybeSingle();

  if (error) {
    console.warn("story sharing preference load error", error);
    return null;
  }

  return data || null;
}

function getStorySharingFlags(preference, fallbackScope = "private") {
  const liveScope = preference?.live_scope || fallbackScope;

  return {
    familyEnabled:
      typeof preference?.family_sharing_enabled === "boolean"
        ? preference.family_sharing_enabled
        : liveScope === "family",
    selectedEnabled:
      typeof preference?.selected_sharing_enabled === "boolean"
        ? preference.selected_sharing_enabled
        : liveScope === "selected"
  };
}

function getStorySharingLiveScope({ familyEnabled, selectedEnabled }) {
  if (selectedEnabled) return "selected";
  if (familyEnabled) return "family";
  return "private";
}

async function upsertStorySharingPreference({
  bookProjectId,
  ownerPersonId,
  liveScope,
  familyEnabled,
  selectedEnabled,
  markInitialSetupComplete = false
}) {
  if (!bookProjectId) {
    throw new Error("物語の情報が見つかりません");
  }

  const resolvedFlags =
    typeof familyEnabled === "boolean" || typeof selectedEnabled === "boolean"
      ? {
          familyEnabled: Boolean(familyEnabled),
          selectedEnabled: Boolean(selectedEnabled)
        }
      : getStorySharingFlags({ live_scope: liveScope || "private" });

  const payload = {
    book_project_id: bookProjectId,
    owner_person_id: ownerPersonId || null,
    live_scope: getStorySharingLiveScope(resolvedFlags),
    family_sharing_enabled: resolvedFlags.familyEnabled,
    selected_sharing_enabled: resolvedFlags.selectedEnabled,
    updated_at: new Date().toISOString()
  };

  if (markInitialSetupComplete) {
    payload.initial_setup_completed_at = new Date().toISOString();
  }

  const { data, error } = await supabaseClient
    .from("story_sharing_preferences")
    .upsert(payload, { onConflict: "book_project_id" })
    .select()
    .single();

  if (error) {
    console.error("story sharing preference save error", error);
    throw error;
  }

  return data;
}

async function loadSupportedStoryProjects({ required = false } = {}) {
  const { data, error } = await supabaseClient.rpc(
    "list_supported_story_projects"
  );

  if (error) {
    if (required) throw error;
    console.warn("supported story projects load error", error);
    return [];
  }

  return data || [];
}

async function loadPendingSupporterInvites({ required = false } = {}) {
  const { data, error } = await supabaseClient.rpc(
    "list_pending_supporter_invites"
  );

  if (error) {
    if (required) throw error;
    console.warn("pending supporter invites load error", error);
    return [];
  }

  return data || [];
}

async function respondToSupporterInvite(inviteId, accept, identity) {
  if (!inviteId) {
    throw new Error("招待の情報が見つかりません");
  }

  let lastError = null;

  // 承諾処理はDB側で冪等にしている。応答タイムアウト時にも一度だけ
  // 再照合することで、保存済みなのに失敗表示になる状態を避ける。
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { data, error } = await supabaseClient.rpc(
      accept ? "accept_supporter_invite_with_identity" : "respond_to_supporter_invite_resilient",
      accept ? { input_invite_id: inviteId, ...supporterIdentityParams(identity) } : {
        input_invite_id: inviteId,
        input_accept: accept
      }
    );

    if (!error) {
      return Array.isArray(data) ? data[0] : data;
    }

    lastError = error;
    console.warn("supporter invite response retry", { attempt, error });
    if (attempt === 0) {
      await new Promise(resolve => window.setTimeout(resolve, 650));
    }
  }

  console.error("supporter invite response error", lastError);
  throw lastError;
}

async function loadReceivedStoryProjects({ required = false } = {}) {
  const { data, error } = await supabaseClient.rpc("list_received_story_projects");
  if (error) {
    if (required) throw error;
    console.warn("received story projects load error", error);
    return [];
  }
  return data || [];
}

// An account can support another person's story without starting its own.
// Look for saved work or an active entitlement, never an auto-created project
// or a browser-local flag, before deciding whether to open the own-story home.
async function hasStartedOwnStory(userId) {
  const { data: selfLink, error: selfLinkError } = await supabaseClient
    .from("user_person_links")
    .select("person_id")
    .eq("user_id", userId)
    .eq("role", "self")
    .limit(1)
    .maybeSingle();
  if (selfLinkError) throw selfLinkError;
  if (!selfLink?.person_id) return false;

  const { data: projects, error: projectsError } = await supabaseClient
    .from("book_projects")
    .select("id, access_status, onboarding_completed_at")
    .eq("owner_user_id", userId)
    .eq("subject_person_id", selfLink.person_id)
    .eq("project_type", "koebook")
    .eq("status", "active");
  if (projectsError) throw projectsError;

  for (const project of projects || []) {
    if (ownProjectHasStarted(project)) return true;
    const { data: savedAnswer, error: answerError } = await supabaseClient
      .from("answers")
      .select("id")
      .eq("book_project_id", project.id)
      .limit(1)
      .maybeSingle();
    if (answerError) throw answerError;
    if (ownProjectHasStarted(project, Boolean(savedAnswer))) return true;
  }
  return false;
}

async function loadUnstartedConnections(userId) {
  // The explicit free-trial/purchase entrances and invite/checkout callbacks
  // must continue into their existing flows.
  if (
    ["trial", "purchase"].includes(getEntryModeFromUrl()) ||
    getDeliveryTokenFromUrl() ||
    getGiftClaimTokenFromUrl() ||
    getFamilyInviteTokenFromUrl() ||
    getCheckoutReturnFromUrl().status
  ) return null;

  const [supported, received, pendingSupporter, pendingRelationship] = await Promise.all([
    loadSupportedStoryProjects({ required: true }),
    loadReceivedStoryProjects({ required: true }),
    loadPendingSupporterInvites({ required: true }),
    loadPendingStoryRelationshipInvites({ required: true })
  ]);
  if (!supported.length && !received.length && !pendingSupporter.length && !pendingRelationship.length) {
    return null;
  }
  if (await hasStartedOwnStory(userId)) return null;
  return { supported, received, pendingSupporter, pendingRelationship };
}

function openOwnStoryEntry(entry) {
  window.location.assign(ownStoryEntryUrl(window.location, entry));
}

async function loadReceivedStoryData(project) {
  if (!project?.book_project_id) {
    throw new Error("共有された物語が見つかりません");
  }

  const { data, error } = await supabaseClient.rpc("get_received_story_stories", {
    input_book_project_id: project.book_project_id
  });
  if (error) throw error;

  const rows = data || [];
  return {
    questionSet: rows.map(row => ({
      sequence_order: row.sequence_order,
      chapter: row.chapter_title || "物語",
      chapter_label: row.chapter_title || "物語",
      content: row.question_text || "残された語り"
    })),
    storyRows: rows.map(row => ({
      id: row.answer_id,
      sequence_order: row.sequence_order,
      transcript_edited: row.book_text,
      transcript_readable: row.book_text,
      created_at: row.created_at
    })),
    mediaByAnswerId: {}
  };
}

async function loadOwnedStoryRelationships(bookProjectId) {
  if (!bookProjectId) return [];
  const { data, error } = await supabaseClient.rpc("list_owned_story_relationships", {
    input_book_project_id: bookProjectId
  });
  if (error) throw error;
  return data || [];
}

async function loadPendingStoryRelationshipInvites({ required = false } = {}) {
  const { data, error } = await supabaseClient.rpc("list_pending_story_relationship_invites");
  if (error) {
    if (required) throw error;
    console.warn("pending story relationship invites load error", error);
    return [];
  }
  return data || [];
}

async function respondToStoryRelationshipInvite(inviteId, accept) {
  const { error } = await supabaseClient.rpc("respond_to_story_relationship_invite", {
    input_invite_id: inviteId,
    input_accept: accept
  });
  if (error) throw error;
}

export function derivePhotoStoryTitle(text) {
  const normalized = String(text || "")
    .replace(/[\r\n]+/g, " ")
    .replace(/^(えー|えっと|あの|まあ)[、,\s]*/g, "")
    .trim();
  if (normalized.length < 12) return "この一枚のこと";
  const first = normalized.split(/[。！？!?]/)[0].trim();
  if (first.length < 15) return "この一枚のこと";
  return first.length > 24 ? `${first.slice(0, 23)}…` : first;
}

async function loadSupporterBookData(supportedProject) {
  const bookProjectId = supportedProject?.book_project_id;

  if (!bookProjectId) {
    throw new Error("お手伝いする物語が見つかりません");
  }

  const canReadStories =
    ['facilitator','co_manager'].includes(supportedProject?.support_role) || supportedProject?.can_edit_book_text || supportedProject?.can_build_book;
  const canReadPhotos =
    supportedProject?.can_manage_photos || canReadStories;
  const coManager = ['co_manager', 'facilitator'].includes(supportedProject?.support_role);

  const [questionsResult, storiesResult, photosResult, videoAccessResult, bookAccessResult] = await Promise.all([
    supabaseClient.rpc("get_supporter_questions", {
      input_book_project_id: bookProjectId
    }),
    canReadStories
      ? supabaseClient.rpc(coManager ? "get_co_manager_stories" : "get_supporter_book_stories", {
          input_book_project_id: bookProjectId
        })
      : Promise.resolve({ data: [], error: null }),
    canReadPhotos
      ? supabaseClient.rpc(coManager ? "get_co_manager_media" : "get_supporter_book_photos", {
          input_book_project_id: bookProjectId
        })
      : Promise.resolve({ data: [], error: null }),
    supportedProject?.can_operate_recording
      ? supabaseClient.rpc("can_manage_video_stories", { input_book_project_id: bookProjectId })
      : Promise.resolve({ data: false, error: null }),
    supportedProject?.can_build_book
      ? supabaseClient.rpc("can_manage_book_cover", { input_project_id: bookProjectId })
      : Promise.resolve({ data: false, error: null })
  ]);

  if (questionsResult.error) throw questionsResult.error;
  if (storiesResult.error) throw storiesResult.error;
  if (photosResult.error) throw photosResult.error;
  if (videoAccessResult.error) throw videoAccessResult.error;
  if (bookAccessResult.error) throw bookAccessResult.error;

  const storyRows = (storiesResult.data || []).map(row => ({
    id: row.answer_id,
    catalog_question_id:row.question_id,
    book_project_id: bookProjectId,
    sequence_order: row.sequence_order,
    transcript_raw: "",
    transcript_clean: row.book_text || "",
    transcript_readable: row.book_text || "",
    transcript_essay: "",
    transcript_edited: row.book_text || "",
    selected_style: "readable",
    ai_mirror: "",
    snippet: "",
    created_at: row.created_at,
    access_override: row.access_override || 'inherit'
  }));

  const questionSet = withChapterPositions((questionsResult.data || []).map(row => ({
    user_question_id: row.user_question_id,
    owner_user_id: row.owner_user_id,
    subject_person_id: row.subject_person_id,
    family_id: row.family_id,
    sequence_order: row.sequence_order,
    question_id: row.question_id,
    content: row.question_text || "",
    chapter: row.chapter_title || "その他",
    chapter_label: row.chapter_title || "その他",
    chapter_description: row.chapter_title || "その他",
    status: row.status || "pending",
    prompt_style: row.prompt_style || null,
    prompt_hint: row.prompt_hint || "",
    reassurance_text: row.reassurance_text || "",
    followup_hint: row.followup_hint || "",
    min_duration_seconds: row.min_duration_seconds || 25,
    min_transcript_chars: row.min_transcript_chars || 80,
    flow_type: row.flow_type || null,
    onboarding_group: row.onboarding_group || null,
    answer_id: row.answer_id || null,
    include_in_story_list: row.flow_type === "story"
  })));

  const groupedMedia = {};

  for (const photo of photosResult.data || []) {
    const assetType = coManager ? photo.asset_type : 'photo';
    if (!['photo','audio','video'].includes(assetType)) continue;
    const { data: signed } = await supabaseClient.storage
      .from(assetType === 'photo' ? 'photos' : assetType === 'audio' ? 'audio' : 'videos')
      .createSignedUrl(photo.storage_path, 60 * 60);

    if (!groupedMedia[photo.answer_id]) {
      groupedMedia[photo.answer_id] = [];
    }

    groupedMedia[photo.answer_id].push({
      id: photo.media_id,
      answer_id: photo.answer_id,
      asset_type: assetType,
      storage_path: photo.storage_path,
      meta_json: photo.meta_json || {},
      created_at: photo.created_at,
      url: signed?.signedUrl || null
    });
  }

  return {
    storyRows,
    questionSet,
    mediaByAnswerId: groupedMedia,
    videoAllowed: Boolean(videoAccessResult.data),
    bookAllowed: Boolean(bookAccessResult.data)
  };
}

function getNextDeliveryText(notificationPref) {
  const occurrence = getNextNotificationOccurrence(notificationPref);
  if (!occurrence) {
    return "次の問いが届いたら、また続きを開いてください。";
  }

  const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
  const month = occurrence.targetDate.getUTCMonth() + 1;
  const date = occurrence.targetDate.getUTCDate();
  const weekday = weekdays[occurrence.targetDate.getUTCDay()];
  const hour = String(occurrence.hour).padStart(2, "0");
  const minute = String(occurrence.minute).padStart(2, "0");

  return `次の問いは、${month}月${date}日（${weekday}）${hour}:${minute}ごろに届きます。`;
}

function formatRecordedAt(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const h = String(date.getHours()).padStart(2, "0");
  const min = String(date.getMinutes()).padStart(2, "0");

  return `${y}/${m}/${d} ${h}:${min}`;
}

function getTodayKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const MIC_CHECK_VALID_MS = 60 * 60 * 1000;

function hasRecentMicCheck() {
  const raw = localStorage.getItem("tateyoko_last_mic_check_at");
  const checkedAt = Number(raw || 0);

  if (!checkedAt) return false;

  return Date.now() - checkedAt < MIC_CHECK_VALID_MS;
}

function markMicCheckDone() {
  localStorage.setItem("tateyoko_last_mic_check_at", Date.now().toString());
}


async function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("画像の読み込みに失敗しました"));
    };

    img.src = url;
  });
}

function canvasToBlob(canvas, type = "image/jpeg", quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("画像の変換に失敗しました"));
          return;
        }

        resolve(blob);
      },
      type,
      quality
    );
  });
}

function getPointDistance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function solveLinearSystem(matrix, values) {
  const n = values.length;
  const rows = matrix.map((row, index) => [...row, values[index]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;

    for (let row = col + 1; row < n; row++) {
      if (Math.abs(rows[row][col]) > Math.abs(rows[pivotRow][col])) {
        pivotRow = row;
      }
    }

    [rows[col], rows[pivotRow]] = [rows[pivotRow], rows[col]];

    const pivot = rows[col][col] || 1e-12;

    for (let item = col; item <= n; item++) {
      rows[col][item] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;

      const factor = rows[row][col];

      for (let item = col; item <= n; item++) {
        rows[row][item] -= factor * rows[col][item];
      }
    }
  }

  return rows.map(row => row[n]);
}

function getHomography(sourcePoints, targetPoints) {
  const matrix = [];
  const values = [];

  for (let i = 0; i < 4; i++) {
    const x = sourcePoints[i].x;
    const y = sourcePoints[i].y;
    const u = targetPoints[i].x;
    const v = targetPoints[i].y;

    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);

    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  }

  return solveLinearSystem(matrix, values);
}

function applyHomography(point, h) {
  const denominator = h[6] * point.x + h[7] * point.y + 1;

  return {
    x: (h[0] * point.x + h[1] * point.y + h[2]) / denominator,
    y: (h[3] * point.x + h[4] * point.y + h[5]) / denominator
  };
}

async function processScannedPhotoFile(file, options = {}) {
  const {
    brightness = 8,
    contrast = 1.1,
    maxWidth = 2200,
    cropMode = "original",
    cropRect = null,
    perspectivePoints = null,
    rotationDegrees = 0
  } = options;

  const originalImg = await loadImageFromFile(file);
  const normalizedRotation = ((Number(rotationDegrees) % 360) + 360) % 360;

  const rotationCanvas = document.createElement("canvas");
  const rotationCtx = rotationCanvas.getContext("2d");

  if (!rotationCtx) throw new Error("画像処理を開始できませんでした");

  if (normalizedRotation === 90 || normalizedRotation === 270) {
    rotationCanvas.width = originalImg.height;
    rotationCanvas.height = originalImg.width;
  } else {
    rotationCanvas.width = originalImg.width;
    rotationCanvas.height = originalImg.height;
  }

  rotationCtx.save();

  if (normalizedRotation === 90) {
    rotationCtx.translate(rotationCanvas.width, 0);
    rotationCtx.rotate(Math.PI / 2);
  } else if (normalizedRotation === 180) {
    rotationCtx.translate(rotationCanvas.width, rotationCanvas.height);
    rotationCtx.rotate(Math.PI);
  } else if (normalizedRotation === 270) {
    rotationCtx.translate(0, rotationCanvas.height);
    rotationCtx.rotate((Math.PI * 3) / 2);
  }

  rotationCtx.drawImage(originalImg, 0, 0);
  rotationCtx.restore();

  const img = await new Promise((resolve, reject) => {
    const url = rotationCanvas.toDataURL("image/jpeg", 0.95);
    const rotatedImg = new Image();

    rotatedImg.onload = () => resolve(rotatedImg);
    rotatedImg.onerror = () => reject(new Error("画像の回転に失敗しました"));
    rotatedImg.src = url;
  });

  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = img.width;
  let sourceHeight = img.height;

  const cropRatios = {
    square: 1,
    portrait: 4 / 5,
    landscape: 5 / 4
  };

  const targetRatio = cropRatios[cropMode];

if (perspectivePoints) {
  const sourcePoints = [
    perspectivePoints.topLeft,
    perspectivePoints.topRight,
    perspectivePoints.bottomRight,
    perspectivePoints.bottomLeft
  ].map(point => ({
    x: img.width * point.x,
    y: img.height * point.y
  }));

  const topWidth = getPointDistance(sourcePoints[0], sourcePoints[1]);
  const bottomWidth = getPointDistance(sourcePoints[3], sourcePoints[2]);
  const leftHeight = getPointDistance(sourcePoints[0], sourcePoints[3]);
  const rightHeight = getPointDistance(sourcePoints[1], sourcePoints[2]);

  sourceWidth = Math.max(40, Math.round((topWidth + bottomWidth) / 2));
  sourceHeight = Math.max(40, Math.round((leftHeight + rightHeight) / 2));

  sourceX = 0;
  sourceY = 0;
} else if (cropRect) {
    const left = Math.max(0, Math.min(0.95, Number(cropRect.left) || 0));
    const top = Math.max(0, Math.min(0.95, Number(cropRect.top) || 0));
    const right = Math.max(left + 0.05, Math.min(1, Number(cropRect.right) || 1));
    const bottom = Math.max(top + 0.05, Math.min(1, Number(cropRect.bottom) || 1));

    sourceX = Math.round(img.width * left);
    sourceY = Math.round(img.height * top);
    sourceWidth = Math.round(img.width * (right - left));
    sourceHeight = Math.round(img.height * (bottom - top));
  } else if (targetRatio) {
    const currentRatio = img.width / img.height;

    if (currentRatio > targetRatio) {
      sourceWidth = Math.round(img.height * targetRatio);
      sourceX = Math.round((img.width - sourceWidth) / 2);
    } else {
      sourceHeight = Math.round(img.width / targetRatio);
      sourceY = Math.round((img.height - sourceHeight) / 2);
    }
  }

  const scale = Math.min(1, maxWidth / sourceWidth);
  const width = Math.round(sourceWidth * scale);
  const height = Math.round(sourceHeight * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("画像処理を開始できませんでした");


if (perspectivePoints) {
  const sourceCanvas = document.createElement("canvas");
  sourceCanvas.width = img.width;
  sourceCanvas.height = img.height;

  const sourceCtx = sourceCanvas.getContext("2d");
  if (!sourceCtx) throw new Error("画像処理を開始できませんでした");

  sourceCtx.drawImage(img, 0, 0);

  const sourceImageData = sourceCtx.getImageData(0, 0, img.width, img.height);
  const sourceData = sourceImageData.data;

  const outputImageData = ctx.createImageData(width, height);
  const outputData = outputImageData.data;

  const sourceQuad = [
    { x: img.width * perspectivePoints.topLeft.x, y: img.height * perspectivePoints.topLeft.y },
    { x: img.width * perspectivePoints.topRight.x, y: img.height * perspectivePoints.topRight.y },
    { x: img.width * perspectivePoints.bottomRight.x, y: img.height * perspectivePoints.bottomRight.y },
    { x: img.width * perspectivePoints.bottomLeft.x, y: img.height * perspectivePoints.bottomLeft.y }
  ];

  const targetQuad = [
    { x: 0, y: 0 },
    { x: width - 1, y: 0 },
    { x: width - 1, y: height - 1 },
    { x: 0, y: height - 1 }
  ];

  const homography = getHomography(targetQuad, sourceQuad);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sourcePoint = applyHomography({ x, y }, homography);

      const sx = Math.max(0, Math.min(img.width - 1, sourcePoint.x));
      const sy = Math.max(0, Math.min(img.height - 1, sourcePoint.y));

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(img.width - 1, x0 + 1);
      const y1 = Math.min(img.height - 1, y0 + 1);

      const wx = sx - x0;
      const wy = sy - y0;

      const outputIndex = (y * width + x) * 4;

      for (let channel = 0; channel < 4; channel++) {
        const topLeft = sourceData[(y0 * img.width + x0) * 4 + channel];
        const topRight = sourceData[(y0 * img.width + x1) * 4 + channel];
        const bottomLeft = sourceData[(y1 * img.width + x0) * 4 + channel];
        const bottomRight = sourceData[(y1 * img.width + x1) * 4 + channel];

        const top = topLeft * (1 - wx) + topRight * wx;
        const bottom = bottomLeft * (1 - wx) + bottomRight * wx;

        outputData[outputIndex + channel] = top * (1 - wy) + bottom * wy;
      }
    }
  }

  ctx.putImageData(outputImageData, 0, 0);
} else {
  ctx.drawImage(
    img,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    width,
    height
  );
}


  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.max(0, Math.min(255, (data[i] - 128) * contrast + 128 + brightness));
    data[i + 1] = Math.max(0, Math.min(255, (data[i + 1] - 128) * contrast + 128 + brightness));
    data[i + 2] = Math.max(0, Math.min(255, (data[i + 2] - 128) * contrast + 128 + brightness));
  }

  ctx.putImageData(imageData, 0, 0);

  const fileName = file.name ? file.name.replace(/\.[^.]+$/, ".jpg") : "scanned-photo.jpg";
  if (options.prepareDeviceDraft) return createBookPhotoFile(canvas, fileName);
  const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
  return new File([blob], fileName, { type: "image/jpeg" });
}

function App({ familyManagedBookId = null, familyManagedBookHref = null }) {
  const [isInitializing, setIsInitializing] = useState(true);
  const [scene, setScene] = useState(-1);
  const [pausedBookProjectId, setPausedBookProjectId] = useState(null);
  const [openedOpeningQuestionId, setOpenedOpeningQuestionId] = useState(null);
  const [guestClaimError, setGuestClaimError] = useState('');
  const purchaseSelection = commercePurchaseReviewRequested()
    && !new URLSearchParams(window.location.search).has('checkout')
    ? readCommercePurchaseIntent(window.localStorage) : null;
  const [writingQuestion, setWritingQuestion] = useState(null);
  const [bookAnswerPhotos, setBookAnswerPhotos] = useState([]);
  const [bookPhotoSaveState, setBookPhotoSaveState] = useState('idle');
  const [bookPendingPhoto, setBookPendingPhoto] = useState(null);
  const [bookPhotoRetryError, setBookPhotoRetryError] = useState(false);
  const [bookPhotoCorrectionOpen, setBookPhotoCorrectionOpen] = useState(false);
  const [bookPhotoFinishing, setBookPhotoFinishing] = useState(false);
  const [indexEntry,setIndexEntry]=useState(null);
  const [bookContentsTab,setBookContentsTab]=useState("questions");
  const [bookBackOriginIndex, setBookBackOriginIndex] = useState(null);
  const [carriedReview, setCarriedReview] = useState(null);
  const [bookSavedAnswerReview, setBookSavedAnswerReview] = useState(null);
  const [resettingNarration,setResettingNarration]=useState(false);
  const [bookVoiceCarryText, setBookVoiceCarryText] = useState(null);
  const bookPhotoDraftRef = useRef(null);
  const carriedPhotoDraftRef=useRef(null);
  const recordingExitGuardRef = useRef(null);
  const inlineBookWritingBackRef = useRef(null);
  const bookHeaderGuards = useBookHeaderGuards();
  const pendingVoiceNavigation = useRef(null);
  const [user, setUser] = useState(null);
  const [questionsDB, setQuestionsDB] = useState([]);
  const [notificationPref, setNotificationPref] = useState(null);
  const [progress, setProgress] = useState({ currentIndex: 0, total: 0 });
  const [foundation, setFoundation] = useState(null);
  const bookQuestionId = questionsDB[progress.currentIndex]?.user_question_id;
  const bookProjectId = foundation?.project?.id;
  const [privacyProjectId, setPrivacyProjectId] = useState(null);
  const [privateQuestion, setPrivateQuestion] = useState(null);
  useEffect(() => {
    let active = true;
    setPrivacyProjectId(null);
    if (!user?.id || !bookProjectId || !hasFullProjectAccess(foundation?.project)) return;
    supabaseClient.rpc('can_choose_book_answer_privacy', { input_project_id: bookProjectId })
      .then(({ data }) => { if (active && data === true) setPrivacyProjectId(bookProjectId); });
    return () => { active = false; };
  }, [user?.id, bookProjectId, foundation?.project?.access_status]);
  const mayChooseAnswerPrivacy = Boolean(bookQuestionId && bookProjectId && privacyProjectId === bookProjectId);
  const privateBookAnswer = mayChooseAnswerPrivacy && privateQuestion === bookQuestionId;
  const chooseBookAnswerPrivacy = locked => setPrivateQuestion(locked ? bookQuestionId : null);
  const bookRecordPhotos = useBookRecordPhotos(supabaseClient,user?.id,foundation?.project?.family_id,foundation?.project?.subject_person_id);
  const bookPhotoEnabled = Boolean(user?.id && bookProjectId && bookQuestionId
    && hasFullProjectAccess(foundation?.project)
    && canWriteStoryQuestion(questionsDB[progress.currentIndex]));
  useEffect(() => {
    bookPhotoDraftRef.current = null;
    setBookAnswerPhotos([]);
    setBookPendingPhoto(null);
    setBookPhotoRetryError(false);
    setBookPhotoSaveState(bookPhotoEnabled ? 'loading' : 'idle');
    setBookPhotoCorrectionOpen(false);
    setBookVoiceCarryText(null);
    if (!bookPhotoEnabled) return undefined;
    const adapter = new BookAnswerPhotoDraft({ client: supabaseClient,
      userId: user.id, projectId: bookProjectId, questionId: bookQuestionId, deviceDraft: bookPhotoDeviceDraft });
    bookPhotoDraftRef.current = adapter;
    let cancelled = false;
    adapter.restore().then(pending => {
      if (!cancelled) setBookPendingPhoto(pending);
      return adapter.list();
    }).then(photos => {
      if (!cancelled) {
        setBookAnswerPhotos(photos);
        setBookPhotoSaveState(adapter.pending ? 'failed' : photos.length ? 'saved' : 'idle');
      }
    }).catch(() => { if (!cancelled) setBookPhotoSaveState('failed'); });
    return () => { cancelled = true; if (bookPhotoDraftRef.current === adapter) bookPhotoDraftRef.current = null; };
  }, [bookPhotoEnabled, user?.id, bookProjectId, bookQuestionId]);
  const [familyPhotoContext, setFamilyPhotoContext] = useState(null);
  const [storyRequestSummary, setStoryRequestSummary] = useState(null);
  useEffect(() => {
    const projectId = foundation?.project?.id;
    if (scene !== "home" || !projectId) return;
    let cancelled = false;
    setStoryRequestSummary(null);
    supabaseClient.functions.invoke("story-request", { body: { action: "list_owner", bookProjectId: projectId } })
      .then(({ data, error }) => {
        if (cancelled || error || !data?.success) return;
        setStoryRequestSummary(storyRequestHomeSummary(data.requests || []));
      });
    return () => { cancelled = true; };
  }, [scene, foundation?.project?.id]);
  const [recoverableRecordings, setRecoverableRecordings] = useState([]);
  const [localRecordingDrafts, setLocalRecordingDrafts] = useState([]);
  const [recordingRecoveryBusy, setRecordingRecoveryBusy] = useState(false);
  const [recordingRecoveryError, setRecordingRecoveryError] = useState('');
  const [recordingRecoveryDismissed, setRecordingRecoveryDismissed] = useState(false);
  const isObsoleteInitialRecording = attempt => {
    if (attempt.mode !== 'initial' || attempt.deferred_at) return false;
    const questionId = attempt.user_question_id || attempt.userQuestionId;
    return questionsDB.some(question => (
      questionId ? question.user_question_id === questionId
        : Number(question.sequence_order) === Number(attempt.sequence_order ?? attempt.sequenceOrder)
    ) && (question.status === 'answered' || Boolean(question.answered_at)));
  };
  useEffect(() => {
    if (!user?.id || !foundation?.project?.id || questionsDB.length === 0) {
      setRecoverableRecordings([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabaseClient.from('answer_recording_attempts')
        .select('id,answer_id,user_question_id,sequence_order,mode,storage_paths,created_at,deferred_at')
        .eq('user_id', user.id).eq('book_project_id', foundation.project.id)
        .eq('state', 'planned').order('created_at', { ascending: false }).limit(8);
      if (error || cancelled) return;
      const available = await Promise.all((data || []).filter(attempt => !isObsoleteInitialRecording(attempt)).map(async attempt => {
        const paths = attempt.storage_paths || [];
        if (!paths.length) return null;
        const urls = await Promise.all(paths.map(path => supabaseClient.storage
          .from('audio').createSignedUrl(path, 60)));
        return urls.every(result => !result.error && result.data?.signedUrl)
          ? { ...attempt, previewUrl: urls[0].data.signedUrl } : null;
      }));
      if (!cancelled) setRecoverableRecordings(available.filter(Boolean));
    })();
    return () => { cancelled = true; };
  }, [user?.id, foundation?.project?.id, scene, questionsDB]);
  useEffect(() => {
    if (!user?.id || !foundation?.project?.id || questionsDB.length === 0) {
      setLocalRecordingDrafts([]);
      return undefined;
    }
    let cancelled = false;
    listAnswerRecordingDrafts(user.id, foundation.project.id)
      .then(drafts => { if (!cancelled) setLocalRecordingDrafts(drafts.filter(draft => !isObsoleteInitialRecording(draft))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id, foundation?.project?.id, questionsDB]);
  const journeyRef = useRef(null);
  if (!journeyRef.current) journeyRef.current = createSupportJourney(supabaseClient, {
    enabled: import.meta.env.VITE_SUPPORT_JOURNEY_ENABLED === 'true',
    token: getDeliveryTokenFromUrl(),
    linkId: new URLSearchParams(location.search).get('journey_link')
  });
  const emitJourney = (event, options = {}) => journeyRef.current.emit(event, {
    projectId: foundation?.project?.id || null,
    questionId: questionsDB[progress.currentIndex]?.user_question_id || null,
    ...options
  });
  useEffect(() => {
    if (isInitializing || !user?.id) return;
    emitJourney('auth_success', {once:true});
    if (scene === 1) emitJourney('question_view', {once:true});
  }, [isInitializing, user?.id, scene, foundation?.project?.id, progress.currentIndex]);
  const [sharingPreference, setSharingPreference] = useState(null);
  const [legacySharingPerson, setLegacySharingPerson] = useState(null);
  const sharingSubject = foundation?.project?.subject_person_id;
  const showNenrinSharing = bookNenrinSharingEnabled && sharingSubject && legacySharingPerson !== sharingSubject;

  const [supportedProjects, setSupportedProjects] = useState([]);
  const [receivedProjects, setReceivedProjects] = useState([]);
  const [supportReviewEntry,setSupportReviewEntry]=useState(null);
  const [supportQuestionId, setSupportQuestionId] = useState(null);
  const [supportContext, setSupportContext] = useState(null);
  const supportRecordPhotos = useBookRecordPhotos(supabaseClient,user?.id,supportContext?.project?.family_id,supportContext?.project?.subject_person_id);
  const [supportVideoOpen, setSupportVideoOpen] = useState(false);
  const [supportVideoStories, setSupportVideoStories] = useState([]);
  const [roleInviteProjectId, setRoleInviteProjectId] = useState(null);
  const [roleInviteReturnScene, setRoleInviteReturnScene] = useState('home');
  const [supportNotificationPref, setSupportNotificationPref] = useState(null);
  const [receivedContext, setReceivedContext] = useState(null);
  const [acceptedConnection, setAcceptedConnection] = useState(null);
  const [pendingSupporterInvites, setPendingSupporterInvites] = useState([]);
  const [pendingStoryRelationshipInvites, setPendingStoryRelationshipInvites] = useState([]);
  const [postSupporterInviteScene, setPostSupporterInviteScene] = useState("home");
  const [hasAcceptedSupporterInvite, setHasAcceptedSupporterInvite] = useState(false);
  const [endTodayHasSavedAnswer, setEndTodayHasSavedAnswer] = useState(false);
  const [lifeOutlineIntroduction, setLifeOutlineIntroduction] = useState(null);
  const [lifeOutlineStatus, setLifeOutlineStatus] = useState("idle");
  const [lifeOutlineError, setLifeOutlineError] = useState("");
  const [lifeOutlineRecordingNotice, setLifeOutlineRecordingNotice] = useState("");
  const [lifeOutlineReturnScene, setLifeOutlineReturnScene] = useState(null);
  const [notificationSetupReturnScene, setNotificationSetupReturnScene] = useState(null);
  const [completedThemeOrder, setCompletedThemeOrder] = useState(null);
  const [storyRequestFromHome, setStoryRequestFromHome] = useState(false);
  const [selectedThemeExtraIds, setSelectedThemeExtraIds] = useState([]);
  const activeStoryThemes = storyThemesFor(questionsDB);
  const usesNewCurriculum = activeStoryThemes !== STORY_THEMES;
  const [themeExtrasBusy, setThemeExtrasBusy] = useState(false);
  const themeExtrasBusyRef = useRef(false);
  const themeExtraDraftKey = foundation?.project?.id && completedThemeOrder
    ? `theme-extra-selection:${foundation.project.id}:${completedThemeOrder}` : null;
  useEffect(() => {
    if (!themeExtraDraftKey) return;
    const theme = activeStoryThemes.find(item => item.order === completedThemeOrder);
    const available = new Set(themeExtraOptions(theme?.code, questionsDB).map(option => option.id));
    try {
      const stored = JSON.parse(localStorage.getItem(themeExtraDraftKey) || "[]");
      setSelectedThemeExtraIds(Array.isArray(stored) ? stored.filter(id => available.has(id)) : []);
    } catch { setSelectedThemeExtraIds([]); }
  }, [themeExtraDraftKey, questionsDB]);
  const changeSelectedThemeExtras = ids => {
    setSelectedThemeExtraIds(ids);
    if (themeExtraDraftKey) {
      try { localStorage.setItem(themeExtraDraftKey, JSON.stringify(ids)); } catch {}
    }
  };
  const [bookendBusy, setBookendBusy] = useState(false);
  const [bookendVideoKind, setBookendVideoKind] = useState(null);
  const [bookendVideoStories, setBookendVideoStories] = useState([]);
  const [themeMemoryReturnScene, setThemeMemoryReturnScene] = useState("theme_complete");
  const [savedNotice, setSavedNotice] = useState("");
  const [pendingBetaSurvey, setPendingBetaSurvey] = useState(null);
  const [accessMode, setAccessMode] = useState("session");
  const [deliveryToken, setDeliveryToken] = useState(null);
  const [deliveryTokenData, setDeliveryTokenData] = useState(null);
  const [deliveryAccountMismatch, setDeliveryAccountMismatch] = useState(false);
  const [deliveryLinkIssue, setDeliveryLinkIssue] = useState("invalid");
  const [purchaseStatus, setPurchaseStatus] = useState("idle");
  const [purchaseError, setPurchaseError] = useState("");
  const [trialRetention, setTrialRetention] = useState(null);
  const [trialRestarting, setTrialRestarting] = useState(false);
  const [trialRestartError, setTrialRestartError] = useState("");
  useLayoutEffect(() => {
    if (isInitializing || supportContext || receivedContext) return;
    if (foundation?.project?.access_status === "paid"
      && foundation.project.production_method_v2 === "interview_staff" && !foundation.project.interviewReleased) {
      if (scene !== "staff_contact_waiting") setScene("staff_contact_waiting");
      return;
    }
    const current = questionsDB[progress.currentIndex];
    if (openedOpeningQuestionId && openedOpeningQuestionId === current?.user_question_id
      && isOpeningFreeQuestion(current) && ([1, 2, 3, 3.5, 4].includes(scene) || scene === 'recording_mic_check')) return;
    const activeRitualScene = getActiveOnboardingRitualScene(foundation?.project);
    const allowBookHome = Boolean(pausedBookProjectId && pausedBookProjectId === foundation?.project?.id);
    const resolved = activeRitualScene
      ? resolveOnboardingRitualEntryScene(scene, foundation?.project, { allowBookHome })
      : resolvePaidOnboardingScene(scene, foundation?.project, questionsDB, {
        notificationPref, sharingPreference, notificationSetupReturnScene, allowBookHome
      });
    if (resolved !== scene) setScene(resolved);
    const index = paidConversationIndex(foundation?.project, questionsDB);
    if (!activeRitualScene && index >= 0 && questionsDB[progress.currentIndex]?.onboarding_group !== 'starting_conversation') {
      setProgress(previous => ({ ...previous, currentIndex: index }));
    }
  }, [isInitializing, scene, foundation?.project, questionsDB, notificationPref, sharingPreference,
    supportContext, receivedContext, progress.currentIndex, notificationSetupReturnScene, pausedBookProjectId, openedOpeningQuestionId]);

  const enterUnstartedConnections = (currentUser, connections) => {
    setUser(currentUser);
    setSupportedProjects(connections.supported);
    setReceivedProjects(connections.received);
    setPendingSupporterInvites(connections.pendingSupporter);
    setPendingStoryRelationshipInvites(connections.pendingRelationship);
    setPostSupporterInviteScene("connections_home");

    const inviteReference = getSupporterInviteReferenceFromUrl();
    const targetedInviteId = inviteReference && inviteReference !== "1"
      ? inviteReference : null;
    if (targetedInviteId && !connections.pendingSupporter.some(
      invite => invite.invite_id === targetedInviteId
    )) {
      setScene("supporter_invite_account_mismatch");
    } else if (connections.pendingRelationship.length) {
      setScene("story_relationship_invite_received");
    } else if (connections.pendingSupporter.length) {
      setHasAcceptedSupporterInvite(false);
      setScene("supporter_invite_received");
    } else {
      setScene("connections_home");
    }
  };

  useEffect(() => {
    if (!FREE_TRIAL_RETENTION_ENABLED || trialRetention?.status !== 'active' || !trialRetention.expires_at) return undefined;
    const expiryTime = new Date(trialRetention.expires_at).getTime();
    const expireOnScreen = () => {
      setTrialRetention(previous => previous?.status === 'active' ? { ...previous, status: 'expired' } : previous);
      setScene(current => current === 'trial_complete' || [0, 1, 3].includes(current)
        ? 'trial_expired' : current);
    };
    let timer;
    const schedule = () => {
      const remaining = expiryTime - Date.now();
      if (remaining <= 0) expireOnScreen();
      else timer = window.setTimeout(schedule, Math.min(remaining, 2_147_483_647));
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [trialRetention?.status, trialRetention?.expires_at]);
  const [purchaseFor, setPurchaseFor] = useState(() => getPurchaseForFromUrl());
  const [commerceV2Invitation, setCommerceV2Invitation] = useState(null);
  const [purchaseResult, setPurchaseResult] = useState(null);
  const pendingManagedGiftKey = 'tateyoko:pending-family-managed-gift:v1';

  async function openGiftPurchaseReceipt(purchaser) {
    const orderId = giftReceiptOrderId(window.location.search);
    if (!orderId) return false;
    try {
      const result = await loadGiftPurchaseReceipt(supabaseClient, orderId, purchaser.id);
      if (!result) {
        setScene('gift_receipt_unavailable');
        return true;
      }
      if (result.familyManaged && result.gift.claimed_at) {
        const projects = await loadSupportedStoryProjects({ required: true });
        const project = claimedManagedGiftProject(result.gift, projects);
        window.location.replace(familyBookProjectShelfHref(project.book_project_id));
        return true;
      }
      setUser(purchaser);
      setPurchaseResult(result);
      setPurchaseStatus('paid');
      setScene('gift_purchase_success');
    } catch {
      setScene('gift_receipt_unavailable');
    }
    return true;
  }
  const [bookBuilderOrderCompletedAt, setBookBuilderOrderCompletedAt] = useState(null);
  const [bookBuilderResumeStep, setBookBuilderResumeStep] = useState(0);
  const [storyPagesReturnScene, setStoryPagesReturnScene] = useState("home");
  const [storyPagesFocusAnswerId, setStoryPagesFocusAnswerId] = useState(null);
  const [giftClaimPreview, setGiftClaimPreview] = useState(null);
  const [familyInvitePreview, setFamilyInvitePreview] = useState(null);
  const [sentFamilyInvitations, setSentFamilyInvitations] = useState([]);
  const [familyPaymentInvitation, setFamilyPaymentInvitation] = useState(null);
  const [receivedFamilyInvitation, setReceivedFamilyInvitation] = useState(null);
  const checkoutSyncAttemptedRef = useRef(false);
  const guestPurchaseClaimAttemptedRef = useRef(false);
  const checkoutUrlRef = useRef("");

  useEffect(() => {
    if (!savedNotice) return undefined;
    const timer = window.setTimeout(() => setSavedNotice(""), 1800);
    return () => window.clearTimeout(timer);
  }, [savedNotice]);

  useEffect(
    () => scheduleScrollReset(),
    [scene, progress.currentIndex]
  );

  const [voiceData, setVoiceData] = useState({
    duration: 0,
    transcript: "",
    audioUrl: null,
    hasAudio: false,
    audioBlob: null,
    audioSegments: [],
    photoItems: [],
    storyOrigin: "question",
    photoStoryTitle: "",
    photoStoryTitleSource: null,
    photoStoryCaption: "",
    editedText: "",
    aiMirror: "",
    extractedSnippet: "",
    transcriptionStatus: "idle",
    transcriptionError: "",
    polishStatus: "idle",
    polishError: "",
    transcriptClean: "",
    transcriptReadable: "",
    transcriptEssay: "",
    selectedStyle: "readable",
    answerId: null,
    storagePath: null,
    storagePaths: [],
    appendMode: false,
    addMoreCount: 0,
    editRecordingMode: null,
    targetAnswerId: null,
    targetQuestionId: null,
    targetSequenceOrder: null,
    editBaseText: "",
    existingAudioPaths: [],
    returnQuestionIndex: null,
    editReturnScene: null
  });

  useEffect(() => {
    if (scene !== 3.5 || !voiceData.audioBlob ||
      (voiceData.transcriptionStatus !== 'processing' && voiceData.transcriptionFailureStage !== 'upload')) return undefined;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [scene, voiceData.audioBlob, voiceData.transcriptionStatus, voiceData.transcriptionFailureStage]);

  useEffect(() => {
    const checkoutReturn = getCheckoutReturnFromUrl();
    if (
      checkoutReturn.status !== "cancelled" ||
      checkoutReturn.context !== "book_builder"
    ) {
      return undefined;
    }

    const closeTimer = window.setTimeout(() => {
      try {
        window.close();
      } catch (_error) {}
    }, 0);

    return () => window.clearTimeout(closeTimer);
  }, []);

  useEffect(() => {
    const initApp = async () => {
      try {
        const checkoutReturn = getCheckoutReturnFromUrl();
        const initialDeliveryToken = getDeliveryTokenFromUrl();
        if (initialDeliveryToken) journeyRef.current.emit('link_access', {once:true});
        const { session, unavailable } = initialDeliveryToken
          ? await readDeliverySession(() => supabaseClient.auth.getSession())
          : { session: (await supabaseClient.auth.getSession()).data.session };
        const deliveryEntry = unavailable
          ? { kind: "unavailable" }
          : await resolveDeliveryEntry({ token: initialDeliveryToken, session, resolveToken: resolveDeliveryToken });
  if (deliveryEntry.kind === "invalid" || deliveryEntry.kind === "unavailable") {
    setDeliveryLinkIssue(deliveryEntry.kind);
    setScene("token_invalid");
    return;
  }
  if (deliveryEntry.kind === "authenticate") {
    journeyRef.current.emit('auth_view', {once:true});
    setAccessMode("session");
    setDeliveryToken(initialDeliveryToken);
    setDeliveryTokenData(deliveryEntry.tokenData);
    setDeliveryAccountMismatch(deliveryEntry.accountMismatch);
    setScene("token_auth");
    return;
  }

if (!session) {
  const initialGiftClaimToken = getGiftClaimTokenFromUrl();
  if (initialGiftClaimToken) {
    try {
      setGiftClaimPreview(await loadGiftClaimPreview(initialGiftClaimToken));
    } catch (giftPreviewError) {
      console.error("gift preview init error", giftPreviewError);
    }
  }

  const initialFamilyInviteToken = getFamilyInviteTokenFromUrl();
  if (initialFamilyInviteToken) {
    try {
      setFamilyInvitePreview(await loadFamilyInvitePreview(initialFamilyInviteToken));
    } catch (familyInvitePreviewError) {
      console.error("family invite preview init error", familyInvitePreviewError);
    }
  }

  setScene(-1);
  return;
}

        const profile = await ensureProfileExists(session.user);

        if (familyManagedBookId) {
          const projects = await loadSupportedStoryProjects({ required: true });
          const project = projects.find(item => item.book_project_id === familyManagedBookId);
          if (!project) throw Error('Supporter access unavailable');
          if (await getBookProductionPhase(supabaseClient,familyManagedBookId) !== 'producing') {
            window.location.replace(familyManagedBookHref || familyBookProjectShelfHref(familyManagedBookId));
            return;
          }
          const [bookData, preference] = await Promise.all([
            loadSupporterBookData(project), loadNotificationPreference(session.user.id, project.book_project_id)
          ]);
          setUser({...session.user,...profile,name:profile.display_name || 'あなた'});
          setSupportContext({project,...bookData});
          setSupportNotificationPref(preference || null);
          setScene('support_project_home');
          return;
        }

        let deliveryBook = null;
        if (initialDeliveryToken) {
          try {
            deliveryBook = await deliveryBookDestination(supabaseClient,deliveryEntry.tokenData?.book_project_id,session.user.id);
          } catch {
            setDeliveryLinkIssue('unavailable'); setScene('token_invalid'); return;
          }
          if (deliveryBook.href) { window.location.replace(deliveryBook.href); return; }
        }

        let notificationData = await loadNotificationPreference(session.user.id);

        setNotificationPref(notificationData || null);

        const currentUser = {
          id: session.user.id,
          ...profile,
          email: session.user.email || profile?.email || "",
          name: profile?.display_name || profile?.name || "あなた"
        };

        if (getProjectRoleInviteTokenFromUrl()) {
          setUser(currentUser);
          setScene('role_invite_received');
          return;
        }

        if (await openGiftPurchaseReceipt(currentUser)) return;
        let pendingManagedGift = null;
        try { pendingManagedGift = JSON.parse(window.localStorage.getItem(pendingManagedGiftKey) || 'null'); }
        catch { window.localStorage.removeItem(pendingManagedGiftKey); }
        if (!checkoutReturn.sessionId && !getGiftClaimTokenFromUrl() && !purchaseSelection) {
          try {
            const pendingOrder = await loadUnclaimedManagedGift(session.user.id);
            if (pendingOrder) {
              setUser(currentUser);
              setPurchaseResult({ ...pendingOrder, familyManaged: true });
              setPurchaseStatus('paid');
              setScene('gift_purchase_success');
              return;
            }
          } catch (error) {
            console.warn('managed gift recovery error', error);
          }
        }

        // Existing Gift B orders did not persist gift_mode. Keep their local
        // recovery key, but verify the gift is still unclaimed before showing
        // the start screen again.
        if (!checkoutReturn.sessionId && !getGiftClaimTokenFromUrl()
          && pendingManagedGift?.userId === session.user.id && pendingManagedGift?.order?.id
          && pendingManagedGift?.gift?.claim_token) {
          const { data: oldGift, error: oldGiftError } = await supabaseClient.from('gift_orders')
            .select('claim_token,recipient_name,claimed_at')
            .eq('commerce_order_id', pendingManagedGift.order.id).maybeSingle();
          if (!oldGiftError && oldGift?.claim_token === pendingManagedGift.gift.claim_token
            && !oldGift.claimed_at) {
            setUser(currentUser);
            setPurchaseResult({ order: pendingManagedGift.order, gift: oldGift, familyManaged: true });
            setPurchaseStatus('paid');
            setScene('gift_purchase_success');
            return;
          }
          if (!oldGiftError) window.localStorage.removeItem(pendingManagedGiftKey);
        }

const resumeSelection = deliveryBook || await checkOwnBookResume(session.user.id).catch(() => ({ failed:true }));
if (resumeSelection?.failed) { setScene('book_resume_unavailable'); return; }
if (resumeSelection?.href) return;
const unstartedConnections = resumeSelection ? null : await loadUnstartedConnections(session.user.id);
if (unstartedConnections && checkoutReturn.status !== 'success' && !purchaseSelection && !guestTrialClaimRequested() && !pendingGuestTrialProject()) {
  enterUnstartedConnections(currentUser, unstartedConnections);
  return;
}

const foundationData = await ensureUserFoundation(
  session.user.id,
  currentUser,
  resumeSelection?.projectId
);

let questionSet = await loadUserQuestionSet(
  session.user.id,
  foundationData
);
if (guestTrialClaimRequested() || pendingGuestTrialProject() === foundationData.project?.id) {
  try {
    const claimed = await connectGuestTrialPurchase(foundationData.project);
    if (claimed) questionSet = await loadUserQuestionSet(session.user.id, foundationData);
  } catch (claimError) {
    setUser(currentUser);
    setFoundation(foundationData);
    setGuestClaimError(claimError?.message || '無料3問を引き継げませんでした。');
    setScene('guest_claim_error');
    return;
  }
}

/*
 * loadUserQuestionSet内でuser_questions作成と
 * onboarding状態更新が行われる可能性があるため、
 * 最新のbook_projectsを取得し直す。
 */
let refreshedFoundationData = await ensureUserFoundation(
  session.user.id,
  currentUser,
  resumeSelection?.projectId
);

const initialGiftClaimToken = getGiftClaimTokenFromUrl();
let initialGiftPreview = null;
if (initialGiftClaimToken && refreshedFoundationData?.project?.id) {
  initialGiftPreview = await loadGiftClaimPreview(initialGiftClaimToken);
  setGiftClaimPreview(initialGiftPreview);
}

const initialFamilyInviteToken = getFamilyInviteTokenFromUrl();
let initialFamilyPreview = null;
if (initialFamilyInviteToken) {
  initialFamilyPreview = await loadFamilyInvitePreview(initialFamilyInviteToken);
  setFamilyInvitePreview(initialFamilyPreview);
}

const deliveryToken = getDeliveryTokenFromUrl();

let currentIndex = getAuthenticatedQuestionIndex(
  questionSet,
  refreshedFoundationData?.project,
  profile
);

let activeFoundationData = await ensureLifeOutlineReviewPhase({
  foundationData: refreshedFoundationData,
  questionSet,
  currentIndex
});

const loadedTrialRetention = hasRestrictedProjectAccess(activeFoundationData?.project)
  && !isFamilyGiftTrialMode(activeFoundationData?.project)
  ? await loadFreeTrialRetention(activeFoundationData?.project?.id)
  : null;
setTrialRetention(loadedTrialRetention);

setFoundation(activeFoundationData);
setCompletedThemeOrder(
  Number(activeFoundationData?.project?.theme_experience_state?.pending_transition_order) || null
);

notificationData = await loadNotificationPreference(
  session.user.id,
  activeFoundationData?.project?.id || null
);
setNotificationPref(notificationData || null);

const sharingPreferenceData = await loadStorySharingPreference(
  activeFoundationData?.project?.id
);

setSharingPreference(sharingPreferenceData);

let nextScene = getInitialSceneForProject({
  project: activeFoundationData?.project,
  notificationPref: notificationData || null,
  sharingPreference: sharingPreferenceData
});

nextScene = getCommercialEntryScene({
  project: activeFoundationData?.project,
  questionSet,
  defaultScene: nextScene
});

nextScene = getThemeResumeEntryScene({
  defaultScene: nextScene,
  project: activeFoundationData?.project,
  questionSet,
  currentIndex
});

nextScene = await getGiftThreeEntryScene(activeFoundationData?.project, questionSet) ?? nextScene;

if (getCheckoutReturnFromUrl().status === "cancelled" && getCheckoutReturnFromUrl().familyInvitationId) {
  nextScene = "home";
}

if (
  getEntryModeFromUrl() === "login" &&
  !currentUser?.__isNewProfile
) {
  nextScene = "home";
}

if (initialGiftClaimToken && (initialGiftPreview?.valid || initialGiftPreview?.claimed)) {
  nextScene = "gift_received";
}

if (initialFamilyInviteToken && (initialFamilyPreview?.valid || initialFamilyPreview?.claimed)) {
  nextScene = "family_invite_received";
}

const currentQuestion = questionSet[currentIndex] || null;
let resolvedDeliveryTokenData = null;

if (deliveryToken) {
  try {
    const tokenData = deliveryEntry.tokenData;
    resolvedDeliveryTokenData = tokenData;

    if (tokenData?.user_id) {
      setAccessMode("session");
      setDeliveryToken(deliveryToken);
      setDeliveryTokenData(tokenData);

      const continuationIndex = getCurrentDeliveryQuestionIndex(
        questionSet, activeFoundationData?.project, profile
      );
      if (continuationIndex >= 0) {
        currentIndex = continuationIndex;
        nextScene = getThemeResumeContext(questionSet, currentIndex)
          ? "theme_resume"
          : answerEntryScene("question");
      } else {
        nextScene = "home";
      }
    }
  } catch (tokenError) {
    console.error("delivery token handling error", tokenError);
    setDeliveryLinkIssue("unavailable");
    nextScene = "token_invalid";
  }
}


setUser(currentUser);
setQuestionsDB(questionSet);
const [supportedStoryProjects, receivedStoryProjects, pendingInvites, pendingRelationshipInvites, sentFamilyStories, receivedFamilyStory] = await Promise.all([
  loadSupportedStoryProjects(),
  loadReceivedStoryProjects(),
  loadPendingSupporterInvites(),
  loadPendingStoryRelationshipInvites(),
  loadSentFamilyInvitations(),
  loadReceivedFamilyInvitation(activeFoundationData?.project?.id)
]);

const supporterInviteReference = getSupporterInviteReferenceFromUrl();
const targetedSupporterInviteId =
  supporterInviteReference && supporterInviteReference !== "1"
    ? supporterInviteReference
    : null;
const orderedPendingInvites = targetedSupporterInviteId
  ? [...pendingInvites].sort((a, b) =>
      Number(b.invite_id === targetedSupporterInviteId) -
      Number(a.invite_id === targetedSupporterInviteId)
    )
  : pendingInvites;

setSupportedProjects(supportedStoryProjects);
setReceivedProjects(receivedStoryProjects);
setPendingSupporterInvites(orderedPendingInvites);
setPendingStoryRelationshipInvites(pendingRelationshipInvites);
setSentFamilyInvitations(sentFamilyStories);
setReceivedFamilyInvitation(receivedFamilyStory);

if (
  deliveryToken &&
  resolvedDeliveryTokenData?.book_project_id &&
  resolvedDeliveryTokenData.book_project_id !== activeFoundationData?.project?.id
) {
  const deliveredProject = supportedStoryProjects.find(project => (
    project.book_project_id === resolvedDeliveryTokenData.book_project_id
  ));

  if (deliveredProject) {
    window.location.replace(familyBookProjectShelfHref(deliveredProject.book_project_id));
    return;
  } else {
    setDeliveryLinkIssue("project_unavailable");
    nextScene = "token_invalid";
  }
}

setProgress({
  currentIndex,
  total: questionSet.length
});

await logActivity(supabaseClient, {
  actorUserId: session.user.id,
  subjectUserId: session.user.id,
  action: deliveryToken ? "delivery_link_opened" : "app_opened",
  entityType: "book_project",
  entityId: resolvedDeliveryTokenData?.book_project_id || activeFoundationData?.project?.id || null,
  bookProjectId: resolvedDeliveryTokenData?.book_project_id || activeFoundationData?.project?.id || null,
  metadata: deliveryToken
    ? { entry: "delivery_token", sequence_order: Number(resolvedDeliveryTokenData?.sequence_order || currentQuestion?.sequence_order || 0) || null }
    : { entry: getEntryModeFromUrl() || "direct" }
});

nextScene = await resolveMainExperienceEntryScene(
  activeFoundationData?.project, questionSet[currentIndex], nextScene
);
const pendingLineNotificationReturn = takeLineNotificationReturn(window.sessionStorage);
if (pendingLineNotificationReturn && hasLineIdentity(session.user)
  && activeFoundationData?.project?.onboarding_status === 'completed') {
  nextScene = 'notification_setup';
  setNotificationSetupReturnScene('home');
}
let sceneAfterInvite = resolveOnboardingRitualEntryScene(nextScene, activeFoundationData?.project);
if (isFreeTrialExpired(loadedTrialRetention)
  && getCheckoutReturnFromUrl().status !== "success") {
  sceneAfterInvite = "trial_expired";
}
if (purchaseSelection && getEntryModeFromUrl() === 'purchase') sceneAfterInvite = 'purchase_start';
if (getProjectRoleInviteTokenFromUrl()) {
  setScene('role_invite_received');
  return;
}

if (
  !purchaseSelection && isBetaMode() &&
  !initialFamilyInviteToken &&
  currentUser?.__isNewProfile &&
  session.user?.id &&
  supportedStoryProjects.length === 0 &&
  receivedStoryProjects.length === 0
) {
  const betaIntroSeenKey = getBetaIntroSeenKey(session.user.id);

  if (localStorage.getItem(betaIntroSeenKey) !== "1") {
    sceneAfterInvite = "beta_intro";
  }
}

if (
  !purchaseSelection && targetedSupporterInviteId &&
  !orderedPendingInvites.some(
    invite => invite.invite_id === targetedSupporterInviteId
  ) &&
  !deliveryToken &&
  !initialFamilyInviteToken
) {
  setPostSupporterInviteScene(sceneAfterInvite);
  setScene("supporter_invite_account_mismatch");
  return;
}

if (!purchaseSelection && pendingRelationshipInvites.length > 0 && !deliveryToken && !initialFamilyInviteToken) {
  setPostSupporterInviteScene(sceneAfterInvite);
  setScene("story_relationship_invite_received");
  return;
}

if (!purchaseSelection && orderedPendingInvites.length > 0 && !deliveryToken && !initialFamilyInviteToken) {
  setPostSupporterInviteScene(sceneAfterInvite);
  setHasAcceptedSupporterInvite(false);
  setScene("supporter_invite_received");
  return;
}

      setScene(sceneAfterInvite);


      } catch (e) {
        console.error("init error", e);
        setScene(familyManagedBookId ? 'support_entry_error' : -1);
      } finally {
        setIsInitializing(false);
      }
    };

    initApp();
  }, []);

const resetVoiceData = () => {
  setVoiceData({
    duration: 0,
    transcript: "",
    audioUrl: null,
    hasAudio: false,
    audioBlob: null,
    audioSegments: [],
    photoItems: [],
    storyOrigin: "question",
    photoStoryTitle: "",
    photoStoryTitleSource: null,
    photoStoryCaption: "",
    editedText: "",
    aiMirror: "",
    extractedSnippet: "",
    transcriptionStatus: "idle",
    transcriptionError: "",    
    polishStatus: "idle",
    polishError: "",
    transcriptClean: "",
    transcriptReadable: "",
    transcriptEssay: "",
    selectedStyle: "readable",
    answerId: null,
    storagePath: null,
    storagePaths: [],
    appendMode: false,
    addMoreCount: 0,
    editRecordingMode: null,
    targetAnswerId: null,
    targetQuestionId: null,
    targetSequenceOrder: null,
    editBaseText: "",
    existingAudioPaths: [],
    returnQuestionIndex: null,
    editReturnScene: null
  });
};

const finishThemeExtraQuestion = async (currentQuestion, nextIndex) => {
  if (currentQuestion?.question_role !== "theme_extra") return false;
  if (curriculumQuestion(currentQuestion)) {
    const queue = foundation.project.theme_experience_state?.extra_question_ids || [];
    const remaining = queue.slice(queue.indexOf(currentQuestion.user_question_id) + 1);
    const next = remaining.map(id => questionsDB.findIndex(question =>
      question.user_question_id === id && !isCompletedStoryQuestion(question))).find(index => index >= 0);
    resetVoiceData();
    if (next != null) {
      setProgress(previous => ({...previous, currentIndex:next}));
      await supabaseClient.from('profiles').update({current_sequence:questionsDB[next].sequence_order}).eq('id',user.id);
      setScene(1);
    } else {
      await savePendingThemeTransition(completedThemeOrder || activeStoryThemes.length, 'complete');
      setScene('theme_complete');
    }
    return true;
  }
  const nextQuestion = questionsDB[nextIndex];
  const moreExtras = nextQuestion?.question_role === "theme_extra" &&
    Number(nextQuestion.theme_order) === Number(currentQuestion.theme_order);
  if (!moreExtras) await savePendingThemeTransition(Number(currentQuestion.theme_order), "complete");
  resetVoiceData();
  setProgress(previous => ({ ...previous, currentIndex: Math.min(nextIndex, questionsDB.length - 1) }));
  setScene(moreExtras ? 1 : "theme_complete");
  return true;
};

const startSelectedThemeExtras = async (selected, allThemes = false) => {
  if (!foundation?.project?.id || !completedThemeOrder || !selected?.length) return;
  const theme = activeStoryThemes.find(item => item.order === completedThemeOrder);
  if (!theme) return;
  const { data: questionIds, error } = usesNewCurriculum
    ? await supabaseClient.rpc('select_versioned_book_extras', {
      input_project_id: foundation.project.id,
      input_question_ids: selected.map(option => option.id),
      input_theme_code: allThemes ? null : theme.code,
    })
    : await supabaseClient.rpc("select_theme_extra_questions", {
    input_book_project_id: foundation.project.id,
    input_theme_code: theme.code,
    input_selected: selected.map(option => ({ id: option.id, text: option.text }))
  });
  if (error) throw error;
  const [refreshedQuestions, refreshedProject] = await Promise.all([
    loadUserQuestionSet(user.id, foundation),
    supabaseClient.from("book_projects").select("*").eq("id", foundation.project.id).single()
  ]);
  if (refreshedProject.error) throw refreshedProject.error;
  const firstIndex = refreshedQuestions.findIndex(question => question.user_question_id === questionIds?.[0]);
  if (firstIndex < 0) throw new Error("追加した問いを読み込めませんでした");
  setFoundation(previous => ({ ...previous, project: refreshedProject.data }));
  setQuestionsDB(refreshedQuestions);
  setProgress({ currentIndex: firstIndex, total: refreshedQuestions.length });
  changeSelectedThemeExtras([]);
  resetVoiceData();
  setScene(1);
};

const goToNextQuestion = async () => {
  const currentQ = questionsDB[progress.currentIndex];
  const currentSeq = currentQ?.sequence_order || 1;

  const nextIndex = progress.currentIndex + 1;
  const nextQuestion = questionsDB[nextIndex] || null;
  const nextSeq = nextQuestion?.sequence_order || (currentSeq + 1);
  const completedTheme = Number(currentQ?.theme_order) > 0 &&
    Number(nextQuestion?.theme_order) !== Number(currentQ?.theme_order);

  if (user?.id) {
    await supabaseClient
      .from("profiles")
      .update({ current_sequence: nextSeq })
      .eq("id", user.id);
  }

  resetVoiceData();

  if (await finishThemeExtraQuestion(currentQ, nextIndex)) return;

  if (nextIndex >= questionsDB.length) {
    setProgress(p => ({
      ...p,
      currentIndex: Math.max(questionsDB.length - 1, 0)
    }));
    if (Number(currentQ?.theme_order) > 0) {
      await savePendingThemeTransition(Number(currentQ.theme_order));
      setScene("theme_complete");
    } else {
      setScene(6);
    }
    return;
  }

  setProgress(p => ({
    ...p,
    currentIndex: nextIndex
  }));

  if (completedTheme) {
    await savePendingThemeTransition(Number(currentQ.theme_order));
    setScene("theme_complete");
  } else {
    setScene(1);
  }
};

const handleSkipQuestion = async () => {
  setIsInitializing(true);

  try {
    const currentQ = questionsDB[progress.currentIndex];
    if (bookendKindForQuestion(currentQ)) {
      await markUserQuestionSkipped(currentQ.user_question_id);
      await finishBookend();
      return;
    }
    await markUserQuestionSkipped(currentQ?.user_question_id);
    setQuestionsDB(current => current.map(question =>
      question.user_question_id === currentQ?.user_question_id
        ? { ...question, status: "skipped" }
        : question
    ));
    if (currentQ?.onboarding_group === "starting_motivation" && foundation?.project?.id && foundation.project.onboarding_status !== "completed") {
      await skipOnboardingMotivation();
      return;
    }
    await goToNextQuestion();
  } catch (e) {
    console.error("skip question error", e);
    alert("次の問いへ進めませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const handleSupporterInviteAccountSwitch = async () => {
  try {
    setIsInitializing(true);
    await supabaseClient.auth.signOut();
    window.location.reload();
  } catch (e) {
    console.error("supporter invite account switch error", e);
    alert("アカウントを切り替えられませんでした。");
    setIsInitializing(false);
  }
};

const handleDevLogout = async () => {
  if (!isDevMode()) return;

  const ok = window.confirm("開発用ログアウトしますか？");
  if (!ok) return;

  try {
    await supabaseClient.auth.signOut();

    resetVoiceData();
    setUser(null);
    setQuestionsDB([]);
    setNotificationPref(null);
    setProgress({ currentIndex: 0, total: 0 });
    setFoundation(null);
    setPendingBetaSurvey(null);
    setScene(-1);
  } catch (e) {
    console.error("dev logout error", e);
    alert("ログアウトに失敗しました。");
  }
};

const openSupportedProject = supportedProject => {
  if (supportedProject?.book_project_id)
    window.location.assign(familyBookProjectShelfHref(supportedProject.book_project_id));
};

const openSupportedBookBuilder = async () => {
  const projectId = supportContext?.project?.book_project_id;
  if (!projectId) return;
  try {
    const { data, error } = await supabaseClient.rpc("get_supported_book_purchase_context", {
      input_book_project_id: projectId
    });
    if (error) throw error;
    if (!supportContext.project.can_build_book) throw new Error("この作品の仕上げ権限がありません");
    setSupportContext(previous => ({
      ...previous,
      project: { ...previous.project, ...(data || {}) }
    }));
    setScene("support_book_builder");
  } catch (error) {
    console.error("supported book context load error", error);
    alert("作品の購入情報を確認できませんでした。もう一度お試しください。");
  }
};

const reloadSupportVideoStories = async () => {
  const projectId = supportContext?.project?.book_project_id;
  if (!projectId) return;
  const { data, error } = await supabaseClient.from("video_stories")
    .select("*").eq("book_project_id", projectId).order("slot_order");
  if (error) throw error;
  setSupportVideoStories(data || []);
};

const openSupportVideoStory = async () => {
  try {
    await reloadSupportVideoStories();
    setSupportVideoOpen(true);
  } catch (error) {
    console.error("supported video load error", error);
    alert("動画の準備ができませんでした。もう一度お試しください。");
  }
};

const createFamilyStoryWithFacilitator = async ({ subjectName, relationshipLabel, creationKey }) => {
  if (!user?.id) return false;

  const stableCreationKey = creationKey || crypto.randomUUID();

  try {
    setIsInitializing(true);

    const createdProject = await createChildLedFamilyStory({
      subjectName,
      relationshipLabel,
      creationKey: stableCreationKey
    });
    const refreshedSupportedProjects = await loadSupportedStoryProjects();
    setSupportedProjects(refreshedSupportedProjects);

    const supportedProject = refreshedSupportedProjects.find(project => (
      project.book_project_id === createdProject?.book_project_id
    ));

    if (!supportedProject) {
      throw new Error("作成した物語を開けませんでした");
    }

    const [bookData, notificationData] = await Promise.all([
      loadSupporterBookData(supportedProject),
      loadNotificationPreference(user.id, supportedProject.book_project_id)
    ]);

    setSupportContext({ project: supportedProject, ...bookData });
    setSupportNotificationPref(notificationData || null);
    setScene("family_story_delivery_choice");
    return true;
  } catch (error) {
    console.error("child-led family story creation error", error);
    alert("家族の物語を追加できませんでした。もう一度お試しください。");
    return false;
  } finally {
    setIsInitializing(false);
  }
};

const openSupportDeliverySettings = async () => {
  if (!user?.id || !supportContext?.project?.book_project_id) return;

  setScene("support_project_delivery_choice");
};

const setSupportDeliveryMode = async (mode, nextScene) => {
  if (!user?.id || !supportContext?.project?.book_project_id) return false;

  try {
    setIsInitializing(true);
    const { error } = await supabaseClient.rpc("set_family_story_delivery_mode", {
      input_book_project_id: supportContext.project.book_project_id,
      input_mode: mode
    });
    if (error) throw error;

    const refreshedSupportedProjects = await loadSupportedStoryProjects();
    setSupportedProjects(refreshedSupportedProjects);
    const refreshedProject = refreshedSupportedProjects.find(project => (
      project.book_project_id === supportContext.project.book_project_id
    ));
    setSupportContext(previous => ({
      ...previous,
      project: refreshedProject || {
        ...previous.project,
        notification_recipient: mode
      }
    }));

    if (mode === "manual") {
      setSupportNotificationPref(null);
    } else {
      const notificationData = await loadNotificationPreference(
        user.id,
        supportContext.project.book_project_id
      );
      setSupportNotificationPref(notificationData || null);
    }

    setScene(nextScene);
    return true;
  } catch (error) {
    console.error("support delivery mode save error", error);
    alert("問いの受け取り方を保存できませんでした。");
    return false;
  } finally {
    setIsInitializing(false);
  }
};

const shareServiceWithFriend = async () => {
  const shareData = {
    title: "たて糸♾️よこ糸",
    text: "声で残す、家族の物語。たて糸♾️よこ糸を紹介します。",
    url: `${window.location.origin}${window.location.pathname}`
  };

  try {
    if (navigator.share) {
      await navigator.share(shareData);
      return;
    }

    await navigator.clipboard.writeText(shareData.url);
    alert("紹介ページのリンクをコピーしました。");
  } catch (error) {
    if (error?.name !== "AbortError") {
      console.error("service share error", error);
      alert("紹介リンクを共有できませんでした。");
    }
  }
};

const openReceivedProject = async (receivedProject) => {
  if (!receivedProject?.book_project_id) return;

  try {
    setIsInitializing(true);
    const storyData = await loadReceivedStoryData(receivedProject);
    setReceivedContext({ project: receivedProject, ...storyData });
    setScene("received_story_pages");
  } catch (error) {
    console.error("received project open error", error);
    alert("共有された物語を開けませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const refreshSupportedProject = async () => {
  if (!supportContext?.project) return;

  const bookData = await loadSupporterBookData(supportContext.project);

  setSupportContext(prev => ({
    ...prev,
    ...bookData
  }));
  return bookData;
};

const handleSupporterInviteResponse = async (invite, accept, identity) => {
  if (!invite?.invite_id) return;

  await respondToSupporterInvite(invite.invite_id, accept, identity);
  if (accept && identity) {
    // Updating the account name must never rename the story subject.
    setUser(previous => ({ ...previous, family_name: identity.familyName.trim(), given_name: identity.givenName.trim(),
      display_name: `${identity.familyName.trim()} ${identity.givenName.trim()}`, name: `${identity.familyName.trim()} ${identity.givenName.trim()}` }));
  }

  const remainingInvites = pendingSupporterInvites.filter(
    item => item.invite_id !== invite.invite_id
  );
  const acceptedAfterResponse = hasAcceptedSupporterInvite || accept;

  setPendingSupporterInvites(remainingInvites);
  setHasAcceptedSupporterInvite(acceptedAfterResponse);

  if (accept) {
    const refreshedSupportedProjects = await loadSupportedStoryProjects();
    setSupportedProjects(refreshedSupportedProjects);
    setAcceptedConnection({
      type: "supporter",
      ownerName: invite.subject_name || "ご家族",
      project: refreshedSupportedProjects.find(
        project => project.book_project_id === invite.book_project_id
      ) || null
    });
  }

  if (remainingInvites.length > 0) {
    return;
  }

  setScene(
    acceptedAfterResponse
      ? "connection_complete"
      : postSupporterInviteScene || "home"
  );
};

const handleStoryRelationshipInviteResponse = async (invite, accept) => {
  if (!invite?.invite_id) return;
  try {
    setIsInitializing(true);
    await respondToStoryRelationshipInvite(invite.invite_id, accept);
    const remaining = pendingStoryRelationshipInvites.filter(item => item.invite_id !== invite.invite_id);
    setPendingStoryRelationshipInvites(remaining);
    if (accept) {
      const refreshedReceivedProjects = await loadReceivedStoryProjects();
      setReceivedProjects(refreshedReceivedProjects);
      setAcceptedConnection({
        type: invite.invite_type,
        ownerName: invite.owner_name || "ご家族",
        relationshipLabel: invite.relationship_label || null,
        project: refreshedReceivedProjects.find(
          project => project.book_project_id === invite.book_project_id
        ) || refreshedReceivedProjects[0] || null
      });
    }
    setScene(
      remaining.length > 0
        ? "story_relationship_invite_received"
        : accept
          ? "connection_complete"
          : (postSupporterInviteScene || "home")
    );
  } catch (error) {
    console.error("story relationship invite response error", error);
    alert("依頼への回答を保存できませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const continueAfterTokenAuth = async () => {
  setIsInitializing(true);

  try {
    const {
      data: { session },
      error: sessionError
    } = await supabaseClient.auth.getSession();

    if (sessionError || !session) {
      throw new Error("ログイン情報を取得できませんでした");
    }

    const token = deliveryToken || getDeliveryTokenFromUrl();

    if (!token) {
      throw new Error("復帰リンクの情報が見つかりません");
    }

    const tokenData = deliveryTokenData || await resolveDeliveryToken(token);

    if (!tokenData?.user_id) {
      throw new Error("復帰リンクを確認できませんでした");
    }

    if (session.user.id !== tokenData.user_id) {
      await supabaseClient.auth.signOut();
      throw new Error("このリンクは別のアカウントのものです");
    }

    const profile = await ensureProfileExists(session.user);

    const currentUser = {
      id: session.user.id,
      ...profile,
      email: session.user.email || profile?.email || "",
      name: profile?.display_name || profile?.name || "あなた"
    };

    const destination = await deliveryBookDestination(supabaseClient,tokenData.book_project_id,session.user.id);
    if (destination.href) { window.location.replace(destination.href); return; }
    const foundationData = await ensureUserFoundation(session.user.id,currentUser,destination.projectId);
    setFoundation(foundationData);

    const questionSet = await loadUserQuestionSet(
      session.user.id,
      foundationData
    );

    const notificationData = await loadNotificationPreference(
      session.user.id,
      tokenData?.book_project_id || foundationData?.project?.id || null
    );

    const resumeIndex = getCurrentDeliveryQuestionIndex(
      questionSet, foundationData?.project, profile
    );

    setAccessMode("session");
    setDeliveryToken(token);
    setDeliveryTokenData(tokenData);
    setUser(currentUser);
    setNotificationPref(notificationData || null);
    setQuestionsDB(questionSet);
    setProgress({
      currentIndex: Math.max(resumeIndex, 0),
      total: questionSet.length
    });

    const requestedScene = resumeIndex < 0
      ? "home"
      : getThemeResumeContext(questionSet, resumeIndex)
        ? "theme_resume"
        : answerEntryScene("question");
    setScene(await resolveMainExperienceEntryScene(
      foundationData?.project, questionSet[resumeIndex], requestedScene
    ));
  } catch (e) {
    console.error("continue after token auth error", e);
    alert(e instanceof Error ? e.message : "物語の続きを開けませんでした。");
    setScene(-1);
  } finally {
    setIsInitializing(false);
  }
};

const pickTranscriptByStyle = (data, style) => {
  if (style === "clean") {
    return data.transcriptClean || data.transcriptReadable || data.editedText || data.transcript || "";
  }

  if (style === "essay") {
    return data.transcriptEssay || data.transcriptReadable || data.editedText || data.transcript || "";
  }

  return data.transcriptReadable || data.transcriptClean || data.editedText || data.transcript || "";
};

const buildRecordedVoiceData = (prev, txt, dur, url, blob) => {
  const previousTranscript = String(prev.transcript || "").trim();
  const newTranscript = String(txt || "").trim();

  const mergedTranscript = prev.appendMode
    ? joinStoryPassages(previousTranscript, newTranscript)
    : newTranscript;

  const mergedDuration = mergeRecordingDuration(prev.duration, dur, prev.appendMode);

  const newSegment = blob && blob.size > 0
    ? {
        url,
        blob,
        duration: dur || 0,
        transcript: newTranscript,
        createdAt: Date.now()
      }
    : null;

  const mergedSegments = prev.appendMode
    ? [
        ...(prev.audioSegments || []),
        ...(newSegment ? [newSegment] : [])
      ]
    : (newSegment ? [newSegment] : []);

  return {
    ...prev,
    transcript: mergedTranscript,
    duration: mergedDuration,
    audioUrl: newSegment?.url || prev.audioUrl,
    audioBlob: newSegment?.blob || prev.audioBlob,
    audioSegments: mergedSegments,
    hasAudio: mergedSegments.length > 0 || prev.hasAudio,
    appendMode: false,
    transcriptionStatus: "idle",
    transcriptionError: "",
    polishStatus: "idle",
    polishError: ""
  };
};

const handleRecordComplete = async (txt, dur, url, blob, details = {}) => {
  console.log("recorded blob", {
    type: blob?.type,
    size: blob?.size,
    duration: dur
  });

  const hasBlob = !!blob && blob.size > 0;
  const hasTranscript = !!String(txt || "").trim();

  if (!hasBlob && !hasTranscript) {
    alert("音声を取得できませんでした。ブラウザのマイク許可を確認して、もう一度お試しください。");
    resetVoiceData();
    setScene(3);
    return false;
  }

  const nextVoiceData = buildRecordedVoiceData(voiceData, txt, dur, url, blob);
  nextVoiceData.recordingStopReason = details.stopReason;
  const currentQ = questionsDB[progress.currentIndex];
  const shouldBackUp = Boolean(user?.id && foundation?.project?.id && currentQ?.user_question_id
    && usesStagedBookRecording(currentQ));
  if (shouldBackUp && hasBlob) {
    const draftId = crypto.randomUUID();
    try {
      const draft = {
        id: draftId, userId: user.id, projectId: foundation.project.id,
        sequenceOrder: Number(nextVoiceData.targetSequenceOrder || currentQ.sequence_order),
        userQuestionId: nextVoiceData.targetQuestionId || currentQ.user_question_id,
        mode: nextVoiceData.editRecordingMode || 'initial',
        answerId: nextVoiceData.targetAnswerId || null,
        createdAt: Date.now(),
        segments: nextVoiceData.audioSegments.map(segment => ({
          blob: segment.blob, duration: segment.duration || 0,
          transcript: segment.transcript || '', createdAt: segment.createdAt || Date.now(),
        })),
      };
      await saveAnswerRecordingDraft(draft);
      if (voiceData.localRecordingDraftId && voiceData.localRecordingDraftId !== draftId) {
        await deleteAnswerRecordingDraft(voiceData.localRecordingDraftId).catch(error =>
          console.warn('superseded recording backup cleanup failed', error));
      }
      nextVoiceData.localRecordingDraftId = draftId;
      nextVoiceData.recordingAttemptId = draftId;
      setLocalRecordingDrafts(previous => [draft, ...previous.filter(item =>
        item.id !== voiceData.localRecordingDraftId)]);
    } catch (error) {
      console.error('local recording backup failed', error);
      // Private browsing can deny IndexedDB. Continue the server upload; its
      // verified storage path can still be recovered after a reload.
      nextVoiceData.localRecordingBackupUnavailable = true;
    }
  }

  setVoiceData({
    ...nextVoiceData,
    transcriptionStatus: "processing",
    transcriptionError: ""
  });

  setScene(3.5);

  return await handleTranscribeForReview(nextVoiceData);
};


  const startPhotoStory = async photo => {
    if (!photo?.file) return;
    try {
      setIsInitializing(true);
      const prompt = "この写真について、覚えていることをお話しください。";
      const { data: newUserQuestionId, error } = await supabaseClient.rpc("add_custom_story_question", {
        input_book_project_id: foundation?.project?.id,
        input_question_text: prompt,
        input_chapter_title: "写真から残した記憶",
        input_position: "next"
      });
      if (error) throw error;
      const refreshed = await loadUserQuestionSet(user.id, foundation);
      const nextIndex = refreshed.findIndex(item => item.user_question_id === newUserQuestionId);
      setQuestionsDB(refreshed);
      setProgress({ currentIndex: nextIndex >= 0 ? nextIndex : 0, total: refreshed.length });
      resetVoiceData();
      setVoiceData(prev => ({
        ...prev,
        photoItems: [photo],
        storyOrigin: "photo",
        photoStoryTitle: "この一枚のこと",
        photoStoryTitleSource: "fallback"
      }));
      setScene(3);
    } catch (error) {
      console.error("photo story start error", error);
      alert("写真から語る準備ができませんでした。");
    } finally { setIsInitializing(false); }
  };

  const openPhotoStory = async () => {
    try {
      setIsInitializing(true);
      const access = await photoStoryAccess(supabaseClient, foundation?.project?.id);
      setFamilyPhotoContext(access.kind === 'family' ? access : null);
      setScene(access.kind === 'family' ? 'family_photo_story_start' : 'photo_story_start');
    } catch (error) {
      console.error('photo story access error', error);
      alert('写真から語る画面を開けませんでした。もう一度お試しください。');
    } finally { setIsInitializing(false); }
  };

  const leaveFamilyPhotoStory = async (destination = 'home') => {
    try {
      const refreshed = await loadUserQuestionSet(user.id, foundation);
      setQuestionsDB(refreshed);
    } catch (error) {
      console.warn('photo story refresh failed', error);
    }
    setFamilyPhotoContext(null);
    setScene(destination);
  };

const getAnswerTextForEditRecording = (answer) => (
  answer?.transcript_edited ||
  answer?.transcript_readable ||
  answer?.transcript_clean ||
  answer?.transcript_raw ||
  answer?.snippet ||
  ""
);

const startEditRecording = async (
  answer,
  mode,
  existingAudioPaths = [],
  editReturnScene = "story_pages"
) => {
  if (!answer?.id) return false;

  if (mode === "replace") {
    const { data: linked, error: linkedError } = await supabaseClient.rpc(
      'is_person_story_linked_answer', { input_answer_id: answer.id });
    if (linkedError) { alert('語りの状態を確認できませんでした。'); return false; }
    if (linked) {
      alert('年輪と共有中の音声は、現在差し替えできません。語り足すことはできます。');
      return false;
    }
    const alreadyReset = answer.meta_json?.narration_reset === true && !getSavedBody(answer);
    const ok = alreadyReset || window.confirm(
      "語り直すと、今保存されている音声と文章は新しい内容に置き換わります。写真は残ります。よろしいですか？"
    );
    if (!ok) return false;
  }

  if (mode === "append") {
    if ((existingAudioPaths || []).length >= MAX_AUDIO_PARTS_PER_QUESTION) {
      alert("語り足しの上限に達しました。\nここからは本文の編集で整えられます。");
      return false;
    }

    // The existing body is retained byte-for-byte; only the new speech is polished.
  }

  const targetIndex = questionsDB.findIndex(question => answer.user_question_id
    ? question.user_question_id === answer.user_question_id
    : Number(question.sequence_order) === Number(answer.sequence_order));

  if (targetIndex >= 0) {
    setProgress(prev => ({
      ...prev,
      currentIndex: targetIndex
    }));
  }

  const target = {
    mode,
    answerId: answer.id,
    sequenceOrder: answer.sequence_order,
    existingAudioPaths: existingAudioPaths || [],
    baseText: getAnswerTextForEditRecording(answer),
    baseTextRevision: Number(answer.text_revision || 0)
  };

  setVoiceData({
    duration: 0,
    transcript: "",
    audioUrl: null,
    hasAudio: false,
    audioBlob: null,
    audioSegments: [],
    photoItems: [],
    storyOrigin: "question",
    photoStoryTitle: "",
    photoStoryTitleSource: null,
    photoStoryCaption: "",
    editedText: "",
    aiMirror: "",
    extractedSnippet: "",
    transcriptionStatus: "idle",
    transcriptionError: "",
    polishStatus: "idle",
    polishError: "",
    transcriptClean: "",
    transcriptReadable: "",
    transcriptEssay: "",
    selectedStyle: "readable",
    answerId: answer.id,
    storagePath: null,
    storagePaths: [],
    appendMode: false,
    addMoreCount: 0,
    editRecordingMode: mode,
    targetAnswerId: answer.id,
    targetQuestionId: answer.user_question_id || null,
    targetSequenceOrder: questionsDB[targetIndex]?.sequence_order ?? answer.sequence_order,
    editBaseText: target.baseText,
    editBaseTextRevision: target.baseTextRevision,
    existingAudioPaths: target.existingAudioPaths,
    returnQuestionIndex: progress.currentIndex,
    editReturnScene
  });

  setScene(3);
  return true;
};


const handleTranscribeForReview = async (sourceVoiceData = voiceData) => {
  let telemetryAnswerId = sourceVoiceData.targetAnswerId || sourceVoiceData.answerId || null;
  const telemetryQuestion = questionsDB.find(question => sourceVoiceData.targetQuestionId
    ? question.user_question_id === sourceVoiceData.targetQuestionId
    : Number(question.sequence_order) === Number(sourceVoiceData.targetSequenceOrder))
    || questionsDB[progress.currentIndex];
  // A failed upload retries with new immutable paths; a transcription retry
  // reuses the already uploaded attempt and never uploads the same path twice.
  const retryingUploadedAttempt = sourceVoiceData.transcriptionFailureStage === 'transcription'
    && sourceVoiceData.recordingAttemptId
    && Array.isArray(sourceVoiceData.newAudioPaths)
    && sourceVoiceData.newAudioPaths.length > 0;
  let failureStage = retryingUploadedAttempt ? 'transcription' : 'upload';
  let failurePoint = 'prepare';
  const telemetryAttemptId = retryingUploadedAttempt
    ? sourceVoiceData.recordingAttemptId : crypto.randomUUID();
  setVoiceData(prev => ({
    ...prev,
    transcriptionStatus: "processing",
    transcriptionFailureStage: null,
    transcriptionError: ""
  }));

  try {
    const currentQ = telemetryQuestion;
    const currentSeq = currentQ?.sequence_order;


const editMode = sourceVoiceData.editRecordingMode || null;
const existingAudioPaths = sourceVoiceData.existingAudioPaths || [];

let targetAnswerId =
  sourceVoiceData.targetAnswerId ||
  sourceVoiceData.answerId ||
  crypto.randomUUID();
telemetryAnswerId = targetAnswerId;

if (!sourceVoiceData.targetAnswerId && !retryingUploadedAttempt) {
  const projectId = foundation?.project?.id || currentQ?.book_project_id || null;
  let existingAnswerQuery = supabaseClient
    .from("answers")
    .select("id")
    .match({
      user_id: user.id,
      sequence_order: currentSeq
    });
  existingAnswerQuery = projectId
    ? existingAnswerQuery.eq("book_project_id", projectId)
    : existingAnswerQuery.is("book_project_id", null);
  const { data: existingAnswer, error: existingAnswerError } = await existingAnswerQuery.maybeSingle();
  if (existingAnswerError) throw existingAnswerError;

  if (existingAnswer) targetAnswerId = existingAnswer.id;
  telemetryAnswerId = targetAnswerId;
}

// The first recording can be resumed after its upload permit has expired.
if ((!retryingUploadedAttempt || !editMode) && foundation?.project?.id && currentQ?.user_question_id) {
  failurePoint = retryingUploadedAttempt ? "retry_permission" : "reserve";
  const { error: permitError } = await supabaseClient.rpc('reserve_recording_audio_upload', {
    input_project_id: foundation.project.id,
    input_question_id: currentQ.user_question_id,
    input_answer_id: targetAnswerId
  });
  if (permitError) throw permitError;
}

let paths = [];


const audioSegments =
  sourceVoiceData.audioSegments && sourceVoiceData.audioSegments.length > 0
    ? sourceVoiceData.audioSegments
    : (
        sourceVoiceData.hasAudio && sourceVoiceData.audioBlob
          ? [{
              blob: sourceVoiceData.audioBlob,
              url: sourceVoiceData.audioUrl,
              duration: sourceVoiceData.duration || 0,
              transcript: sourceVoiceData.transcript || "",
              createdAt: Date.now()
            }]
          : []
      );

const uploadStartIndex =
  editMode === "append"
    ? existingAudioPaths.length
    : 0;

const useRecordingAttempt = Boolean(foundation?.project?.id && currentQ?.user_question_id && usesStagedBookRecording(currentQ));
const plannedUploads = audioSegments.map((segment, i) => {
  const contentType = segment?.blob?.type || 'audio/mp4';
  const ext = contentType.includes('mp4') ? 'mp4' : contentType.includes('aac') ? 'aac' : 'webm';
  const segmentNo = String(uploadStartIndex + i + 1).padStart(2, '0');
  const uniquePart = `part-${segmentNo}-${crypto.randomUUID()}`;
  return { segment, contentType,
    path: `${recordingStorageRoot(user.id, foundation.project.id, targetAnswerId)}/${uniquePart}.${ext}` };
}).filter(item => item.segment?.blob?.size);

if (useRecordingAttempt && !retryingUploadedAttempt && plannedUploads.length > 0) {
  failurePoint = "recording_attempt";
  const { error: attemptError } = await supabaseClient.from('answer_recording_attempts').insert({
    id: telemetryAttemptId,
    user_id: user.id,
    book_project_id: foundation.project.id,
    sequence_order: Number(currentSeq),
    answer_id: targetAnswerId,
    mode: editMode === 'replace' || editMode === 'append' || editMode === 'voice_only'
      ? editMode : 'initial',
    storage_paths: plannedUploads.map(item => item.path),
  });
  if (attemptError) throw attemptError;
}

if (retryingUploadedAttempt) {
  paths = [...sourceVoiceData.newAudioPaths];
} else for (let i = 0; i < plannedUploads.length; i++) {
      failurePoint = "storage";
      const { segment, contentType, path } = plannedUploads[i];
      const blob = segment?.blob;

      if (!blob || !blob.size) continue;

      const { error: uploadError } = await supabaseClient.storage
        .from("audio")
        .upload(path, blob, {
          contentType,
          upsert: false
        });

      if (uploadError) {
        console.error("storage upload error", uploadError);
        throw uploadError;
      }

      paths.push(path);
    }

const combinedStoragePaths =
  editMode === "append"
    ? [...existingAudioPaths, ...paths]
    : paths;

if (paths.length > 0) {
  void logActivity(supabaseClient, {
    actorUserId: user?.id,
    bookProjectId: foundation?.project?.id || currentQ?.book_project_id || null,
    answerId: targetAnswerId,
    action: "voice_upload_succeeded",
    source: "app",
    metadata: {
      user_question_id: currentQ?.user_question_id || null,
      attempt_id: telemetryAttemptId,
    },
  });
}

failureStage = "transcription";
failurePoint = "transcription";

setVoiceData(prev => ({
  ...prev,
  recordingAttemptId: useRecordingAttempt ? telemetryAttemptId : null,
  recordingSegmentTranscripts: null,
  recordingTranscriptRaw: '',
  newAudioPaths: paths,
  answerId: targetAnswerId,
  storagePath: combinedStoragePaths[combinedStoragePaths.length - 1] || prev.storagePath || null,
  storagePaths: combinedStoragePaths.length > 0 ? combinedStoragePaths : prev.storagePaths
}));

    const aiResult = await transcribeAudioOnServer({
      answerId: targetAnswerId,
      userQuestionId: currentQ?.user_question_id,
      audioPaths: paths,
      fallbackTranscript: sourceVoiceData.transcript,
      bookProjectId: foundation?.project?.id || currentQ?.book_project_id || null,
      questionText: currentQ?.content || "",
      previousTranscript:
        editMode === "append" ? sourceVoiceData.editBaseText || "" : ""
    });

const { text: newTranscriptRaw, segments: recordingSegmentTranscripts } =
  checkedBookTranscription(aiResult, paths.length);

void logActivity(supabaseClient, {
  actorUserId: user.id, bookProjectId: foundation.project.id, answerId: targetAnswerId,
  action: 'voice_transcription_succeeded', source: 'app',
});
const appendBase = editMode === "append" ? String(sourceVoiceData.editBaseText || "") : "";
const transcriptRaw = joinStoryPassages(appendBase, newTranscriptRaw);

const firstData = {
  ...sourceVoiceData,
  recordingAttemptId: useRecordingAttempt ? telemetryAttemptId : null,
  recordingSegmentTranscripts,
  newAudioPaths: paths,
  answerId: targetAnswerId,
  storagePath: combinedStoragePaths[combinedStoragePaths.length - 1] || sourceVoiceData.storagePath || null,
  storagePaths: combinedStoragePaths.length > 0 ? combinedStoragePaths : sourceVoiceData.storagePaths,

  transcript: transcriptRaw,
  recordingTranscriptRaw: newTranscriptRaw,
  transcriptClean: transcriptRaw,
  transcriptReadable: transcriptRaw,
  transcriptEssay: "",

  selectedStyle: "readable",
  editedText: transcriptRaw,

  aiMirror: "",
  extractedSnippet:
    transcriptRaw
      ? `「${transcriptRaw.slice(0, 45)}${transcriptRaw.length > 45 ? "…" : ""}」`
      : "「静かな時間が流れていました」",

  transcriptionStatus: "done",
  transcriptionFailureStage: null,
  transcriptionError: "",
  polishStatus: "processing",
  polishError: ""
};

if (sourceVoiceData.storyOrigin === "photo" && sourceVoiceData.photoStoryTitleSource !== "user") {
  firstData.photoStoryTitle = derivePhotoStoryTitle(transcriptRaw);
  firstData.photoStoryTitleSource = firstData.photoStoryTitle === "この一枚のこと" ? "fallback" : "generated";
}

setVoiceData(firstData);
setScene(3.5);

try {
  const polishResult = await polishTranscriptOnServer({
    answerId: targetAnswerId,
    userQuestionId: currentQ?.user_question_id,
    transcriptRaw: editMode === "append" ? newTranscriptRaw : transcriptRaw,
    questionText: currentQ?.content || "",
    bookProjectId: foundation?.project?.id || currentQ?.book_project_id || null
  });
    setVoiceData(prev => {
     if (prev.answerId !== targetAnswerId) return prev;
      const next = {
      ...prev,
      ...buildPolishedStoryVariants(prev, polishResult, newTranscriptRaw, appendBase),

      extractedSnippet:
        polishResult.extracted_snippet ||
        prev.extractedSnippet,

      polishStatus: "done",
      polishError: ""
    };

    if (next.storyOrigin === "photo" && next.photoStoryTitleSource !== "user") {
      const titleBase = polishResult.transcript_readable || polishResult.transcript_clean || transcriptRaw;
      next.photoStoryTitle = derivePhotoStoryTitle(titleBase);
      next.photoStoryTitleSource = next.photoStoryTitle === "この一枚のこと" ? "fallback" : "generated";
    }

    return {
      ...next,
      editedText: prev.editedText || prev.transcript
    };
  });
} catch (polishError) {
  console.error("polish transcript error", polishError);

  setVoiceData(prev => {
    if (prev.answerId !== targetAnswerId) return prev;
    return {
      ...prev,
      polishStatus: "error",
      polishError: "文章の整形に失敗しました。文字起こし本文は利用できます。"
    };
  });
}

    // A staged attempt keeps its uploaded files for later recovery.
    return Boolean(useRecordingAttempt && paths.length > 0);
  } catch (error) {
    console.error(error);

    // Operational telemetry uses stable identifiers and allowlisted error codes
    // only. Never include audio, transcripts, storage paths or error messages.
    const safeCode = typeof error?.code === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(error.code)
      ? error.code : null;
    const safeStatus = Number(error?.statusCode || error?.status || error?.context?.status || 0);
    void logActivity(supabaseClient, {
      actorUserId: user?.id,
      bookProjectId: foundation?.project?.id || telemetryQuestion?.book_project_id || null,
      answerId: telemetryAnswerId,
      action: failureStage === "upload" ? "voice_upload_failed" : "voice_transcription_failed",
      source: "app",
      outcome: "failure",
      metadata: {
        stage: failureStage,
        failure_point: failurePoint,
        user_question_id: telemetryQuestion?.user_question_id || null,
        attempt_id: telemetryAttemptId,
        error_code: safeCode,
        http_status: Number.isInteger(safeStatus) && safeStatus >= 400 && safeStatus <= 599 ? safeStatus : null,
      },
    });

  setVoiceData(prev => ({
    ...prev,
    transcriptionStatus: "error",
    transcriptionFailureStage: failureStage,
    transcriptionFailurePoint: failurePoint,
    transcriptionError: failureStage === "upload"
      ? "音声をサーバーに保存できませんでした。"
      : "文字起こしに失敗しました。",
    editedText:
      prev.editedText ||
      prev.transcriptReadable ||
      prev.transcriptClean ||
      prev.transcript ||
      ""
  }));

    setScene(3.5);
    return false;
  }
};

const resumeStagedRecording = async attempt => {
  if (recordingRecoveryBusy) return;
  try {
    setRecordingRecoveryBusy(true);
    setRecordingRecoveryError('');
    const questionIndex = questionsDB.findIndex(question => attempt.user_question_id
      ? question.user_question_id === attempt.user_question_id
      : Number(question.sequence_order) === Number(attempt.sequence_order));
    if (questionIndex < 0) throw new Error('この問いを確認できませんでした');
    if (attempt.mode === 'initial') {
      const { data: savedAnswer, error: savedAnswerError } = await supabaseClient.from('answers')
        .select('id').eq('user_id', user.id).eq('book_project_id', foundation.project.id)
        .eq(attempt.user_question_id ? 'user_question_id' : 'sequence_order',
          attempt.user_question_id || attempt.sequence_order).maybeSingle();
      if (savedAnswerError) throw savedAnswerError;
      if (savedAnswer) throw new Error('この問いは保存済みです。制作の続きから進めてください。');
    }
    let answer = null;
    let existingAudioPaths = [];
    if (attempt.mode !== 'initial') {
      const { data, error } = await supabaseClient.from('answers')
        .select('id,user_question_id,sequence_order,selected_style,transcript_essay,transcript_edited,transcript_readable,transcript_clean,transcript_raw,snippet,text_revision')
        .eq('id', attempt.answer_id).eq('user_id', user.id).single();
      if (error || !data) throw new Error('元の文章を確認できませんでした');
      answer = data;
      if (attempt.mode === 'append') {
        const { data: media, error: mediaError } = await supabaseClient.from('media_assets')
          .select('storage_path').eq('answer_id', answer.id).eq('asset_type', 'audio')
          .order('created_at', { ascending: true });
        if (mediaError) throw mediaError;
        existingAudioPaths = (media || []).map(item => item.storage_path).filter(Boolean);
      }
    }
    const source = {
      audioSegments: [], audioBlob: null, audioUrl: attempt.previewUrl,
      hasAudio: true, duration: 0, transcript: '', editedText: '',
      recordingAttemptId: attempt.id, newAudioPaths: attempt.storage_paths,
      localRecordingDraftId: localRecordingDrafts.find(draft =>
        Number(draft.sequenceOrder) === Number(attempt.sequence_order)
        && draft.mode === attempt.mode)?.id || null,
      transcriptionFailureStage: 'transcription',
      deferredReturn: attempt.deferred_at ? { scene: scene === 1 ? 'question_library' : scene, index: progress.currentIndex } : null,
      targetAnswerId: attempt.answer_id, answerId: attempt.answer_id,
      targetQuestionId: attempt.user_question_id || answer?.user_question_id || null,
      targetSequenceOrder: questionsDB[questionIndex].sequence_order,
      editRecordingMode: attempt.mode === 'initial' ? null : attempt.mode,
      editBaseText: answer ? getAnswerTextForEditRecording(answer) : '',
      editBaseTextRevision: Number(answer?.text_revision || 0),
      existingAudioPaths, returnQuestionIndex: questionIndex,
      editReturnScene: 'story_pages', storyOrigin: 'question',
      photoItems: [], selectedStyle: 'readable',
    };
    setProgress(previous => ({ ...previous, currentIndex: questionIndex }));
    setVoiceData(source);
    setRecordingRecoveryDismissed(true);
    await handleTranscribeForReview(source);
  } catch (error) {
    setRecordingRecoveryError(error?.message || '録音を再開できませんでした。');
  } finally {
    setRecordingRecoveryBusy(false);
  }
};

const resumeLocalRecording = async draft => {
  if (recordingRecoveryBusy) return;
  try {
    setRecordingRecoveryBusy(true);
    setRecordingRecoveryError('');
    let answer = null;
    let existingAudioPaths = [];
    if (draft.mode !== 'initial') {
      const { data, error } = await supabaseClient.from('answers')
        .select('id,user_question_id,sequence_order,selected_style,transcript_essay,transcript_edited,transcript_readable,transcript_clean,transcript_raw,snippet,text_revision')
        .eq('id', draft.answerId).eq('user_id', user.id)
        .eq('book_project_id', foundation.project.id).single();
      if (error || !data) throw new Error('元の文章を確認できませんでした');
      answer = data;
      if (draft.mode === 'append') {
        const { data: media, error: mediaError } = await supabaseClient.from('media_assets')
          .select('storage_path').eq('answer_id', answer.id).eq('asset_type', 'audio')
          .order('created_at', { ascending: true });
        if (mediaError) throw mediaError;
        existingAudioPaths = (media || []).map(item => item.storage_path).filter(Boolean);
      }
    } else {
      const { data, error } = await supabaseClient.from('answers').select('id')
        .eq('user_id', user.id).eq('book_project_id', foundation.project.id)
        .eq(draft.userQuestionId ? 'user_question_id' : 'sequence_order',
          draft.userQuestionId || draft.sequenceOrder).maybeSingle();
      if (error) throw error;
      if (data) throw new Error('この問いの回答はすでに保存されています。録音の控えは端末に残っています。');
    }
    const questionId = draft.userQuestionId || answer?.user_question_id;
    const questionIndex = questionsDB.findIndex(question => questionId
      ? question.user_question_id === questionId
      : Number(question.sequence_order) === Number(draft.sequenceOrder));
    if (questionIndex < 0) throw new Error('この問いを確認できませんでした');
    const segments = draft.segments.map(segment => ({
      ...segment, url: URL.createObjectURL(segment.blob),
    }));
    const last = segments[segments.length - 1];
    const source = {
      audioSegments: segments, audioBlob: last.blob, audioUrl: last.url,
      hasAudio: true, duration: segments.reduce((sum, segment) => sum + segment.duration, 0),
      transcript: segments.map(segment => segment.transcript).filter(Boolean).join('\n\n'),
      editedText: '', recordingAttemptId: crypto.randomUUID(),
      localRecordingDraftId: draft.id,
      targetAnswerId: answer?.id || null, answerId: answer?.id || null,
      targetQuestionId: questionId || null,
      targetSequenceOrder: questionsDB[questionIndex].sequence_order,
      editRecordingMode: draft.mode === 'initial' ? null : draft.mode,
      editBaseText: answer ? getAnswerTextForEditRecording(answer) : '',
      editBaseTextRevision: Number(answer?.text_revision || 0),
      existingAudioPaths, returnQuestionIndex: questionIndex,
      editReturnScene: 'story_pages', storyOrigin: 'question',
      photoItems: [], selectedStyle: 'readable',
    };
    setProgress(previous => ({ ...previous, currentIndex: questionIndex }));
    setVoiceData(source);
    setRecordingRecoveryDismissed(true);
    setScene(3.5);
    void handleTranscribeForReview(source);
  } catch (error) {
    setRecordingRecoveryError(error?.message || '録音を再開できませんでした。');
  } finally {
    setRecordingRecoveryBusy(false);
  }
};

const getLifeOutlineSourceAnswers = async () => {
  const lifeOutlineQuestions = questionsDB
    .filter(question => question?.onboarding_group === "life_outline")
    .sort((a, b) => Number(a.sequence_order) - Number(b.sequence_order));

  const sequenceOrders = lifeOutlineQuestions
    .map(question => Number(question.sequence_order))
    .filter(Number.isFinite);

  if (!user?.id || sequenceOrders.length === 0) {
    return [];
  }

  const { data, error } = await supabaseClient
    .from("answers")
    .select(`
      id,
      sequence_order,
      transcript_raw,
      transcript_clean,
      transcript_readable,
      transcript_essay,
      transcript_edited,
      selected_style
    `)
    .eq("user_id", user.id)
    .in("sequence_order", sequenceOrders)
    .order("sequence_order", { ascending: true });

  if (error) {
    console.error("life outline source answers load error", error);
    throw new Error("人生の輪郭の語りを読み込めませんでした");
  }

  return (data || []).map(answer => {
    const question = lifeOutlineQuestions.find(
      item => Number(item.sequence_order) === Number(answer.sequence_order)
    );

    const selectedText =
      answer.transcript_edited ||
      (
        answer.selected_style === "essay"
          ? answer.transcript_essay
          : answer.transcript_readable
      ) ||
      answer.transcript_readable ||
      answer.transcript_clean ||
      answer.transcript_raw ||
      "";

    return {
      ...answer,
      questionText: question?.content || "",
      selectedText: String(selectedText || "").trim()
    };
  });
};

const loadLifeOutlineAudioItems = async (sourceAnswerIds, additions = []) => {
  const audioRows = [];

  if (sourceAnswerIds.length > 0) {
    const { data, error } = await supabaseClient
      .from("media_assets")
      .select("id, answer_id, storage_path, meta_json, created_at")
      .in("answer_id", sourceAnswerIds)
      .eq("asset_type", "audio")
      .order("created_at", { ascending: true });

    if (error) {
      console.warn("life outline audio load error", error);
    } else {
      audioRows.push(...(data || []).map(row => ({
        id: row.id,
        answerId: row.answer_id,
        storagePath: row.storage_path,
        duration: Number(row.meta_json?.duration_seconds || 0),
        createdAt: row.created_at,
        source: "answer"
      })));
    }
  }

  audioRows.push(
    ...additions
      .filter(item => item?.storage_path)
      .map(item => ({
        id: item.id || item.storage_path,
        answerId: null,
        storagePath: item.storage_path,
        duration: Number(item.duration_seconds || 0),
        createdAt: item.created_at || null,
        source: "addition"
      }))
  );

  const withUrls = await Promise.all(
    audioRows.map(async item => {
      const { data } = await supabaseClient.storage
        .from("audio")
        .createSignedUrl(item.storagePath, 60 * 60);

      return {
        ...item,
        url: data?.signedUrl || null
      };
    })
  );

  return withUrls.filter(item => item.url);
};

const normalizeLifeOutlineIntroduction = async (row, sourceAnswers = []) => {
  const meta = row?.meta_json || {};
  const additions = Array.isArray(meta.additional_audio)
    ? meta.additional_audio
    : [];

  const readable =
    String(meta.transcript_readable || row?.body_text || "").trim();

  const essay =
    String(meta.transcript_essay || readable || row?.body_text || "").trim();

  const selectedStyle =
    meta.selected_style === "essay" ? "essay" : "readable";

  const audioItems = await loadLifeOutlineAudioItems(
    sourceAnswers.map(answer => answer.id),
    additions
  );

  return {
    ...row,
    meta_json: meta,
    transcriptReadable: readable,
    transcriptEssay: essay,
    selectedStyle,
    selectedText:
      String(
        row?.body_text ||
        (selectedStyle === "essay" ? essay : readable)
      ).trim(),
    additions,
    additionCount: additions.length,
    audioItems,
    sourceAnswers
  };
};

const buildLifeOutlineRecoveryDraft = ({
  sourceAnswers = [],
  additions = [],
  editorialBase = ""
}) => {
  const currentAnswer = sourceAnswers[0] || null;
  const chronologicalAnswers = [
    ...sourceAnswers.slice(1),
    currentAnswer
  ].filter(Boolean);

  const answerParagraphs = chronologicalAnswers
    .map(answer => String(answer?.selectedText || "").trim())
    .filter(Boolean);

  const additionParagraphs = additions
    .map(item => String(item?.transcript_raw || "").trim())
    .filter(Boolean);

  const editedParagraph = String(editorialBase || "").trim();

  return [
    ...answerParagraphs,
    ...additionParagraphs,
    ...(editedParagraph ? [editedParagraph] : [])
  ].join("\n\n");
};

const generateLifeOutlineIntroduction = async ({
  existingIntroduction = null,
  additionsOverride = null,
  editorialBase = "",
  useFallbackOnly = false
} = {}) => {
  if (!user?.id || !foundation?.project?.id) {
    throw new Error("「私の歩み」の保存先が見つかりません");
  }

  setLifeOutlineStatus("generating");
  setLifeOutlineError("");

  let recoveryAnswers = [];
  let recoveryDraft = "";

  try {
    const sourceAnswers = await getLifeOutlineSourceAnswers();
    recoveryAnswers = sourceAnswers;

    if (sourceAnswers.length === 0) {
      throw new Error("人生の輪郭の回答が見つかりません");
    }

    let introduction = existingIntroduction;

    if (!introduction) {
      const { data, error } = await supabaseClient
        .from("project_introductions")
        .select("*")
        .eq("book_project_id", foundation.project.id)
        .eq("introduction_type", "life_outline")
        .maybeSingle();

      if (error) throw error;
      introduction = data || null;
    }

    const currentMeta = introduction?.meta_json || {};
    const additions = additionsOverride || (
      Array.isArray(currentMeta.additional_audio)
        ? currentMeta.additional_audio
        : []
    );

    recoveryDraft = buildLifeOutlineRecoveryDraft({
      sourceAnswers,
      additions,
      editorialBase
    });

    const sourceSections = sourceAnswers
      .filter(answer => answer.selectedText)
      .map((answer, index) => (
        `【語り ${index + 1}】\n` +
        `${answer.questionText ? `問い：${answer.questionText}\n` : ""}` +
        `答え：${answer.selectedText}`
      ));

    const additionSections = additions
      .filter(item => String(item?.transcript_raw || "").trim())
      .map((item, index) => (
        `【語り足し ${index + 1}】\n${String(item.transcript_raw).trim()}`
      ));

    const editedSection =
      String(editorialBase || "").trim()
        ? [`【現在の編集済み文章】\n${String(editorialBase).trim()}`]
        : [];

    const sourceText = [
      ...sourceSections,
      ...additionSections,
      ...editedSection
    ].join("\n\n");

    const generationId = introduction?.id || crypto.randomUUID();
    const generated = useFallbackOnly
      ? {
          transcript_clean: recoveryDraft,
          transcript_readable: recoveryDraft,
          transcript_essay: recoveryDraft
        }
      : await polishTranscriptOnServer({
          answerId: generationId,
          transcriptRaw: sourceText,
          questionText:
            "複数の語りを重複なく一つにつなぎ、後から読む人に、その人の生まれ育ち、家族、学校生活、仕事や役割、暮らしの大きな変化、現在の生活が自然に伝わる人物紹介文「私の歩み」にまとめてください。語った順番が現在から始まっていても、文章は生まれ育ちから現在へ自然に並べ替えてください。本人が話していない年代や事実は推測せず、問いや見出しは本文に残さないでください。",
          mode: "life_outline",
          bookProjectId: foundation.project.id
        });

    const readable = String(
      generated.transcript_readable ||
      generated.transcript_clean ||
      sourceText
    ).trim();

    const essay = String(
      generated.transcript_essay ||
      readable
    ).trim();

    const selectedStyle =
      currentMeta.selected_style === "essay" ? "essay" : "readable";

    const selectedBody =
      selectedStyle === "essay" ? essay : readable;

    const nextMeta = {
      ...currentMeta,
      transcript_readable: readable,
      transcript_essay: essay,
      selected_style: selectedStyle,
      additional_audio: additions,
      addition_count: additions.length,
      source_answer_ids: sourceAnswers.map(answer => answer.id)
    };

    const { data: savedIntroduction, error: saveError } = await supabaseClient
      .from("project_introductions")
      .upsert({
        id: generationId,
        book_project_id: foundation.project.id,
        person_id: foundation?.person?.id || null,
        introduction_type: "life_outline",
        title: "私の歩み",
        body_text: selectedBody,
        generation_status: "generated",
        generation_version:
          useFallbackOnly ? "recovery-draft-v1" : "polish-transcript-v1",
        is_user_edited: false,
        generated_at: new Date().toISOString(),
        edited_at: null,
        meta_json: nextMeta
      }, {
        onConflict: "book_project_id,introduction_type"
      })
      .select()
      .single();

    if (saveError) {
      console.error("life outline introduction save error", saveError);
      throw new Error("「私の歩み」を保存できませんでした");
    }

    const sourceLinks = sourceAnswers.map((answer, index) => ({
      project_introduction_id: savedIntroduction.id,
      answer_id: answer.id,
      include_in_text: true,
      include_in_audio: true,
      text_order: index + 1,
      audio_order: index + 1
    }));

    const { error: sourceError } = await supabaseClient
      .from("project_introduction_sources")
      .upsert(sourceLinks, {
        onConflict: "project_introduction_id,answer_id"
      });

    if (sourceError) {
      console.warn("life outline source link save error", sourceError);
    }

    const normalized = await normalizeLifeOutlineIntroduction(
      savedIntroduction,
      sourceAnswers
    );

    setLifeOutlineIntroduction(normalized);
    setLifeOutlineStatus("ready");
    return normalized;
  } catch (error) {
    console.error("life outline generation error", error);

    if (recoveryAnswers.length > 0) {
      setLifeOutlineIntroduction(prev => ({
        ...(prev || {}),
        transcriptReadable: recoveryDraft,
        transcriptEssay: recoveryDraft,
        selectedStyle: "readable",
        selectedText: recoveryDraft,
        sourceAnswers: recoveryAnswers,
        recoveryDraft: true
      }));
    }

    setLifeOutlineStatus("error");
    setLifeOutlineError(
      "録音が短い、音声が不鮮明、または通信が混み合っている可能性があります。"
    );
    throw error;
  }
};

const loadLifeOutlineIntroduction = async ({ generateIfMissing = true } = {}) => {
  if (!foundation?.project?.id) return null;

  setLifeOutlineStatus("loading");
  setLifeOutlineError("");

  try {
    const sourceAnswers = await getLifeOutlineSourceAnswers();

    const { data, error } = await supabaseClient
      .from("project_introductions")
      .select("*")
      .eq("book_project_id", foundation.project.id)
      .eq("introduction_type", "life_outline")
      .maybeSingle();

    if (error) throw error;

    if (!data?.body_text && generateIfMissing) {
      return await generateLifeOutlineIntroduction({
        existingIntroduction: data || null
      });
    }

    if (!data) {
      setLifeOutlineStatus("error");
      setLifeOutlineError("「私の歩み」がまだ作成されていません");
      return null;
    }

    const normalized = await normalizeLifeOutlineIntroduction(
      data,
      sourceAnswers
    );

    setLifeOutlineIntroduction(normalized);
    setLifeOutlineStatus("ready");
    return normalized;
  } catch (error) {
    console.error("life outline introduction load error", error);
    setLifeOutlineStatus("error");
    setLifeOutlineError(
      error instanceof Error
        ? error.message
        : "「私の歩み」を読み込めませんでした"
    );
    return null;
  }
};

const persistLifeOutlineText = async ({
  style,
  text,
  isUserEdited
}) => {
  if (!lifeOutlineIntroduction?.id) return;

  const selectedStyle = style === "essay" ? "essay" : "readable";
  const nextText = String(text || "").trim();
  const currentMeta = lifeOutlineIntroduction.meta_json || {};
  const nextMeta = {
    ...currentMeta,
    selected_style: selectedStyle,
    transcript_readable:
      selectedStyle === "readable"
        ? nextText
        : lifeOutlineIntroduction.transcriptReadable,
    transcript_essay:
      selectedStyle === "essay"
        ? nextText
        : lifeOutlineIntroduction.transcriptEssay
  };

  const optimistic = {
    ...lifeOutlineIntroduction,
    body_text: nextText,
    selectedStyle,
    selectedText: nextText,
    transcriptReadable: nextMeta.transcript_readable,
    transcriptEssay: nextMeta.transcript_essay,
    is_user_edited:
      isUserEdited ? true : lifeOutlineIntroduction.is_user_edited,
    meta_json: nextMeta
  };

  setLifeOutlineIntroduction(optimistic);

  const { error } = await supabaseClient
    .from("project_introductions")
    .update({
      body_text: nextText,
      is_user_edited:
        isUserEdited ? true : lifeOutlineIntroduction.is_user_edited,
      edited_at:
        isUserEdited
          ? new Date().toISOString()
          : lifeOutlineIntroduction.edited_at,
      meta_json: nextMeta
    })
    .eq("id", lifeOutlineIntroduction.id);

  if (error) {
    console.error("life outline text save error", error);
    setLifeOutlineError("文章の変更を保存できませんでした");
  }
};

const handleLifeOutlineAddRecording = async (txt, dur, _url, blob, details = {}) => {
  setLifeOutlineRecordingNotice(details.stopReason === "limit" ? RECORDING_LIMIT_NOTICE : "");
  const introduction = lifeOutlineIntroduction;
  const additions = introduction?.additions || [];

  if (!introduction?.id) {
    alert("「私の歩み」を読み込んでから、もう一度お試しください。");
    setScene("life_outline_summary");
    return false;
  }

  if (additions.length >= MAX_LIFE_OUTLINE_ADDITIONS) {
    alert("語り足しはここまでです。文章の編集で仕上げられます。");
    setScene("life_outline_summary");
    return false;
  }

  setScene("life_outline_summary");
  setLifeOutlineStatus("generating");
  setLifeOutlineError("");

  try {
    const additionId = crypto.randomUUID();
    let storagePath = null;

    if (blob?.size) {
      const contentType = blob.type || "audio/mp4";
      const ext = contentType.includes("mp4")
        ? "mp4"
        : contentType.includes("aac")
          ? "aac"
          : "webm";

      storagePath =
        `${EXPERIENCE_V2_ENABLED ? `${user.id}/${foundation.project.id}` : user.id}/introductions/${introduction.id}/` +
        `addition-${String(additions.length + 1).padStart(2, "0")}-${additionId}.${ext}`;

      const { error: uploadError } = await supabaseClient.storage
        .from("audio")
        .upload(storagePath, blob, {
          contentType,
          upsert: false
        });

      if (uploadError) {
        console.error("life outline addition upload error", uploadError);
        throw new Error("追加の音声を保存できませんでした");
      }
    }

    let transcriptRaw = String(txt || "").trim();

    if (storagePath) {
      try {
        const transcription = await transcribeAudioOnServer({
          answerId: introduction.id,
          audioPaths: [storagePath],
          fallbackTranscript: transcriptRaw,
          bookProjectId: foundation.project.id,
          questionText: "これまでの歩みを補足してください。",
          previousTranscript:
            introduction.body_text || introduction.selectedText || ""
        });

        transcriptRaw = String(
          transcription.transcript_raw ||
          transcription.transcript ||
          transcriptRaw
        ).trim();
      } catch (error) {
        if (!transcriptRaw) throw error;
        console.warn("life outline addition transcription fallback", error);
      }
    }

    if (!transcriptRaw) {
      throw new Error("追加した語りを文字にできませんでした");
    }

    const nextAddition = {
      id: additionId,
      storage_path: storagePath,
      duration_seconds: Number(dur || 0),
      transcript_raw: transcriptRaw,
      created_at: new Date().toISOString()
    };

    const nextAdditions = [...additions, nextAddition];
    const nextMeta = {
      ...(introduction.meta_json || {}),
      additional_audio: nextAdditions,
      addition_count: nextAdditions.length
    };

    const { error: additionSaveError } = await supabaseClient
      .from("project_introductions")
      .update({ meta_json: nextMeta })
      .eq("id", introduction.id);

    if (additionSaveError) {
      throw new Error("追加した語りを保存できませんでした");
    }

    const introductionWithAddition = {
      ...introduction,
      meta_json: nextMeta,
      additions: nextAdditions,
      additionCount: nextAdditions.length
    };

    setLifeOutlineIntroduction(introductionWithAddition);

    await generateLifeOutlineIntroduction({
      existingIntroduction: introductionWithAddition,
      additionsOverride: nextAdditions,
      editorialBase:
        introduction.is_user_edited
          ? introduction.body_text
          : ""
    });
    return true;
  } catch (error) {
    console.error("life outline add recording error", error);
    setLifeOutlineStatus("error");
    setLifeOutlineError(
      error instanceof Error
        ? error.message
        : "語り足した内容を反映できませんでした"
    );
    return false;
  }
};

const startLifeOutlineAnswerRetake = async (answer) => {
  if (!answer?.id) return;

  try {
    const { data, error } = await supabaseClient
      .from("media_assets")
      .select("storage_path")
      .eq("answer_id", answer.id)
      .eq("asset_type", "audio")
      .order("created_at", { ascending: true });

    if (error) throw error;

    await startEditRecording(
      answer,
      "replace",
      (data || []).map(item => item.storage_path).filter(Boolean),
      "life_outline_summary"
    );
  } catch (error) {
    console.error("life outline answer retake start error", error);
    alert("語り直しを始められませんでした。");
  }
};

const updateOnboardingRitualStep = async (step, patch = {}) => {
  if (!foundation?.project?.id) return foundation?.project || null;

  const { data: updatedProject, error } = await supabaseClient
    .from("book_projects")
    .update({
      ...patch,
      onboarding_ritual_step: step
    })
    .eq("id", foundation.project.id)
    .select()
    .single();

  if (error) throw error;

  setFoundation(previous => ({
    ...previous,
    project: updatedProject
  }));

  return updatedProject;
};

const persistThemeExperienceState = async patch => {
  const nextState = { ...(foundation.project.theme_experience_state || {}), ...patch };
  const { data: updatedProject, error } = await supabaseClient
    .from("book_projects")
    .update({ theme_experience_state: nextState })
    .eq("id", foundation.project.id)
    .select()
    .single();

  if (!error) return updatedProject;
  if (error.code !== "PGRST116") throw error;

  // Self-owned stories with a family subject binding use a restrictive RLS
  // policy. Keep that policy intact and save only navigation fields by RPC.
  const { data: savedState, error: rpcError } = await supabaseClient.rpc(
    "save_self_subject_theme_state",
    { input_book_project_id: foundation.project.id, input_patch: patch }
  );
  if (rpcError) throw rpcError;
  return { ...foundation.project, theme_experience_state: savedState };
};

const savePendingThemeTransition = async (themeOrder, phase = "complete") => {
  const normalizedOrder = Number(themeOrder) || null;
  setCompletedThemeOrder(normalizedOrder);

  if (!foundation?.project?.id) return;

  const updatedProject = await persistThemeExperienceState({
    pending_transition_order: normalizedOrder,
    pending_transition_phase: normalizedOrder ? phase : null
  });
  setFoundation(previous => ({ ...previous, project: updatedProject }));
};

const updateBookendState = async patch => {
  if (!foundation?.project?.id) throw new Error("語りの保存先を確認できませんでした。");
  const data = await persistThemeExperienceState(patch);
  setFoundation(previous => ({ ...previous, project: data }));
  return data;
};

const beginBookend = async (kind, returnScene) => {
  const order = kind === "intro" ? 1 : activeStoryThemes.length;
  setBookendBusy(true);
  try {
    await updateBookendState({
      pending_transition_order: order,
      pending_transition_phase: `bookend_${kind}`,
      bookend_kind: kind,
      bookend_return_scene: returnScene,
      bookend_resume_sequence: questionsDB[progress.currentIndex]?.sequence_order || null
    });
    setCompletedThemeOrder(order);
    setScene(`bookend_${kind}`);
  } finally { setBookendBusy(false); }
};

const finishBookend = async () => {
  const state = foundation?.project?.theme_experience_state || {};
  const kind = state.bookend_kind;
  if (!BOOKEND_PROMPTS[kind]) return;
  const returnScene = state.bookend_return_scene === "theme_intro" ? "theme_intro" : "story_pages";
  setBookendBusy(true);
  try {
    const nextState = {
      pending_transition_order: returnScene === "theme_intro" ? 1 : null,
      pending_transition_phase: returnScene === "theme_intro" ? "intro" : null,
      bookend_kind: null,
      bookend_return_scene: null,
      bookend_resume_sequence: null,
      [`bookend_${kind}_shown`]: true
    };
    await updateBookendState(nextState);
    const refreshed = await loadUserQuestionSet(user.id, foundation);
    setQuestionsDB(refreshed);
    const resumeIndex = refreshed.findIndex(question => Number(question.sequence_order) === Number(state.bookend_resume_sequence));
    if (resumeIndex >= 0) {
      setProgress({ currentIndex: resumeIndex, total: refreshed.length });
      await supabaseClient.from("profiles").update({ current_sequence: refreshed[resumeIndex].sequence_order }).eq("id", user.id);
    }
    setBookendVideoKind(null);
    resetVoiceData();
    setScene(returnScene);
  } finally { setBookendBusy(false); }
};

const advanceAfterTheme = async order => {
  const kind = order === 1 ? "intro" : !usesNewCurriculum && order === activeStoryThemes.length ? "outro" : null;
  if (kind && !foundation?.project?.theme_experience_state?.[`bookend_${kind}_shown`]) {
    await beginBookend(kind, kind === "intro" ? "theme_intro" : "story_pages");
    return;
  }
  const nextQuestion = nextThemeQuestion(questionsDB, order);
  if (nextQuestion) {
    const nextOrder = Number(questionsDB[nextQuestion.index]?.theme_order);
    await savePendingThemeTransition(nextOrder - 1, "intro");
    setScene("theme_intro");
  } else {
    await savePendingThemeTransition(null);
    setScene("story_pages");
  }
};

const startBookendVoice = async kind => {
  setBookendBusy(true);
  try {
    const { data: questionId, error } = await supabaseClient.rpc("ensure_bookend_voice_question", {
      input_book_project_id: foundation.project.id, input_kind: kind
    });
    if (error) throw error;
    const refreshed = await loadUserQuestionSet(user.id, foundation);
    const index = refreshed.findIndex(question => question.user_question_id === questionId);
    if (index < 0) throw new Error("問いを読み込めませんでした。");
    await updateBookendState({ pending_transition_phase: "bookend_voice" });
    const { error: progressError } = await supabaseClient.from("profiles")
      .update({ current_sequence: refreshed[index].sequence_order }).eq("id", user.id);
    if (progressError) throw progressError;
    setQuestionsDB(refreshed);
    setProgress({ currentIndex: index, total: refreshed.length });
    resetVoiceData();
    setScene(1);
  } catch (error) {
    console.error("bookend voice start error", error);
    alert("声で語る画面を開けませんでした。もう一度お試しください。");
  } finally { setBookendBusy(false); }
};

const startBookendVideo = async kind => {
  setBookendBusy(true);
  try {
    const { data, error } = await supabaseClient.from("video_stories")
      .select("*").eq("book_project_id", foundation.project.id).order("slot_order");
    if (error) throw error;
    if ((data || []).length >= 2) {
      alert("ビデオは2本までです。声で残すか、『これまでの語り』でビデオを整理してください。");
      return;
    }
    setBookendVideoStories(data || []);
    await updateBookendState({ pending_transition_phase: "bookend_video" });
    setBookendVideoKind(kind);
  } catch (error) {
    console.error("bookend video start error", error);
    alert("ビデオで語る画面を開けませんでした。");
  } finally { setBookendBusy(false); }
};

const openFirstThemeIntroduction = async trialCarryDecision => {
  try {
    setIsInitializing(true);
    await confirmExperienceBoundary(foundation.project.id, "paid");
    const mainStart = await confirmExperienceBoundary(foundation.project.id, "main", trialCarryDecision);
    if (TRIAL_CARRY_CHOICE_ENABLED) {
      setFoundation(current => current ? {
        ...current,
        project: { ...current.project, trial_carry_decision: mainStart?.trial_carry_decision || null }
      } : current);
    }
    // Ring answers become eligible at the main boundary. Load them before
    // displaying childhood so this first visit also works without a reload.
    setQuestionsDB(await loadUserQuestionSet(user.id, foundation));
    await updateOnboardingRitualStep("theme_intro");
    const {data:status,error}=await supabaseClient.rpc("journey_status",{p:foundation.project.id});
    if(error)throw error;
    if(status.intro_shown)setScene("theme_intro");
    else await beginBookend("intro","theme_intro");
  } catch (error) {
    console.error("first theme introduction error", error);
    alert("最初のテーマを開けませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const openNextThemeIntroduction = async () => {
  if (!completedThemeOrder) return;

  try {
    setIsInitializing(true);
    await advanceAfterTheme(completedThemeOrder);
  } catch (error) {
    console.error("next theme introduction error", error);
    alert("次のテーマを開けませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const returnToCompletedTheme = async () => {
  if (!completedThemeOrder) return;
  try {
    setIsInitializing(true);
    await savePendingThemeTransition(completedThemeOrder, "complete");
    setScene("theme_complete");
  } catch (error) {
    console.error("return to completed theme error", error);
    alert("前のテーマへ戻れませんでした。もう一度お試しください。");
  } finally {
    setIsInitializing(false);
  }
};

const beginSelectedThemeExtras = async () => {
  if (themeExtrasBusyRef.current) return;
  const theme = activeStoryThemes.find(item => item.order === completedThemeOrder);
  const options = themeExtraOptions(theme?.code, questionsDB);
  const selected = options.filter(option => selectedThemeExtraIds.includes(option.id));
  if (!selected.length) return;
  themeExtrasBusyRef.current = true;
  setThemeExtrasBusy(true);
  try { await startSelectedThemeExtras(selected); }
  catch (error) {
    console.error("selected theme extras start error", error);
    alert("追加の問いを開けませんでした。選んだ内容は保持しています。もう一度お試しください。");
  } finally {
    themeExtrasBusyRef.current = false;
    setThemeExtrasBusy(false);
  }
};

const leaveThemeTransition = async nextScene => {
  try {
    setIsInitializing(true);
    const nextQuestion = nextThemeQuestion(questionsDB, completedThemeOrder);
    if (!nextQuestion) throw new Error("次のテーマの問いを確認できません");
    const { error: progressError } = await supabaseClient.from("profiles")
      .update({ current_sequence: nextQuestion.sequenceOrder }).eq("id", user.id);
    if (progressError) throw progressError;
    setProgress(previous => ({ ...previous, currentIndex: nextQuestion.index }));
    await savePendingThemeTransition(null);
    resetVoiceData();
    setScene(nextScene);
  } catch (error) {
    console.error("theme transition completion error", error);
    alert("次の画面へ進めませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const openThemeGuideAfterConversation = async () => {
  try {
    setIsInitializing(true);
    await updateOnboardingRitualStep("theme_guide");
    setScene("theme_guide");
  } catch (error) {
    console.error("starting conversation transition error", error);
    alert("次の案内を開けませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const completeThemeGuide = async () => {
  try {
    setIsInitializing(true);
    await updateOnboardingRitualStep("preferences", {
      theme_guide_completed_at:
        foundation?.project?.theme_guide_completed_at || new Date().toISOString()
    });
    setScene("onboarding_preferences");
  } catch (error) {
    console.error("theme guide completion error", error);
    alert("次の準備へ進めませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const completeLifeOutlineReview = async () => {
  if (!foundation?.project?.id) return;

  setIsInitializing(true);

  try {
    const firstStoryIndex = getFirstMainStoryIndex(questionsDB);
    const nextIndex = firstStoryIndex >= 0
      ? firstStoryIndex
      : progress.currentIndex;
    const firstStoryQuestion = questionsDB[nextIndex] || null;

    const { data: updatedProject, error } = await supabaseClient
      .from("book_projects")
      .update({
        onboarding_status: "life_outline_completed",
        current_onboarding_user_question_id:
          firstStoryQuestion?.user_question_id || null,
        life_outline_completed_at: new Date().toISOString()
      })
      .eq("id", foundation.project.id)
      .select()
      .single();

    if (error) throw error;

    setFoundation(prev => ({
      ...prev,
      project: updatedProject
    }));

    setProgress(prev => ({
      ...prev,
      currentIndex: nextIndex
    }));

    resetVoiceData();
    setScene("life_outline_complete");
  } catch (error) {
    console.error("life outline completion error", error);
    alert("人生の輪郭を完了できませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

  async function finishInitialBookSharing(liveScope) {
    try {
      setIsInitializing(true);

      const savedPreference = await upsertStorySharingPreference({
        bookProjectId: foundation?.project?.id,
        ownerPersonId:
          foundation?.project?.subject_person_id ||
          foundation?.person?.id,
        liveScope
      });

      setSharingPreference(savedPreference);
      clearOnboardingSharingDraft(foundation?.project?.id);
      if (foundation?.project?.onboarding_status !== "completed") {
        await updateOnboardingRitualStep("support");
      } else if (getActiveOnboardingRitualScene(foundation?.project)) {
        await updateOnboardingRitualStep("support");
      }
      setScene("supporter_invite_initial");
      return true;
    } catch (error) {
      console.error("initial sharing setup error", error);
      alert("共有範囲を保存できませんでした。");
      return false;
    } finally {
      setIsInitializing(false);
    }
  }

  async function saveBookNenrinAudience(scope, groups) {
    const { error } = await supabaseClient.rpc('set_book_nenrin_audience', {
      input_project: foundation?.project?.id, input_scope: scope, input_groups: groups,
    });
    if (error) throw error;
  }

const saveOnboardingPreferencesDraft = async draft => {
  if (!foundation?.project?.id) throw new Error("Project is unavailable");
  const { data: updatedProject, error } = await supabaseClient
    .from("book_projects")
    .update({
      onboarding_preferences: {
        ...(foundation.project.onboarding_preferences || {}),
        ...draft,
        version: 1
      }
    })
    .eq("id", foundation.project.id)
    .select()
    .single();

  if (error) throw error;
  setFoundation(previous => ({ ...previous, project: updatedProject }));
};

const saveOnboardingPreferences = async preferences => {
  if (!foundation?.project?.id) return;

  setIsInitializing(true);

  try {
    const { data: updatedProject, error } = await supabaseClient
      .from("book_projects")
      .update({
        onboarding_preferences: {
          ...(foundation.project.onboarding_preferences || {}),
          expectations: preferences?.expectations || [],
          preferred_themes: preferences?.preferredThemes || [],
          people: preferences?.people || [],
          draft_step: null,
          draft_updated_at: null,
          version: 1
        },
        onboarding_preferences_completed_at: new Date().toISOString(),
        onboarding_ritual_step: "notification"
      })
      .eq("id", foundation.project.id)
      .select()
      .single();

    if (error) throw error;

    setFoundation(prev => ({
      ...prev,
      project: updatedProject
    }));
    clearOnboardingPreferenceDraft(updatedProject.id);
    setScene("notification_setup");
    return true;
  } catch (error) {
    console.error("onboarding preferences save error", error);
    alert("選んだ内容を保存できませんでした。");
    return false;
  } finally {
    setIsInitializing(false);
  }
};


const skipOnboardingMotivation = async () => {
  if (!foundation?.project?.id) {
    setScene("hajimari_complete");
    return;
  }

  setIsInitializing(true);

  try {
    const firstStoryIndex = getFirstMainStoryIndex(questionsDB);
    const firstStoryQuestion = questionsDB[firstStoryIndex] || null;
    const completedAt = new Date().toISOString();
    const { data: updatedProject, error } = await supabaseClient
      .from("book_projects")
      .update({
        onboarding_status: "life_outline_completed",
        current_onboarding_user_question_id:
          firstStoryQuestion?.user_question_id || null,
        starting_motivation_completed_at: completedAt,
        onboarding_ritual_step: "chapter_complete"
      })
      .eq("id", foundation.project.id)
      .select()
      .single();

    if (error) throw error;

    setFoundation(prev => ({
      ...prev,
      project: updatedProject
    }));
    setScene("hajimari_complete");
  } catch (error) {
    console.error("starting motivation skip error", error);
    alert("次の案内へ進めませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const leaveLifeOutlineMilestone = async ({ continueNow }) => {
  if (!foundation?.project?.id) return;

  setIsInitializing(true);

  try {
    const firstStoryIndex = getFirstMainStoryIndex(questionsDB);
    const nextIndex = firstStoryIndex >= 0
      ? firstStoryIndex
      : progress.currentIndex;
    const firstStoryQuestion = questionsDB[nextIndex] || null;

    const { data: updatedProject, error } = await supabaseClient
      .from("book_projects")
      .update({
        onboarding_status: "completed",
        current_onboarding_user_question_id: null,
        onboarding_completed_at: new Date().toISOString(),
        life_outline_completed_at:
          foundation.project.life_outline_completed_at ||
          new Date().toISOString(),
        theme_guide_completed_at:
          foundation.project.theme_guide_completed_at || new Date().toISOString(),
        onboarding_ritual_step: "completed",
        // The first theme is now active. Keeping its intro transition would
        // interpret a reload as an invitation to start theme 2 instead.
        theme_experience_state: firstMainStoryTransitionState(
          foundation.project.theme_experience_state
        )
      })
      .eq("id", foundation.project.id)
      .select()
      .single();

    if (error) throw error;

    setFoundation(prev => ({
      ...prev,
      project: updatedProject
    }));

    setProgress(prev => ({
      ...prev,
      currentIndex: nextIndex
    }));

    if (firstStoryQuestion) {
      await supabaseClient
        .from("profiles")
        .update({ current_sequence: firstStoryQuestion.sequence_order })
        .eq("id", user.id);
    }

    if (hasRestrictedProjectAccess(updatedProject)) {
      resetVoiceData();
      replaceCommercialEntryUrl("trial");
      setScene("trial_complete");
      return;
    }

    if (continueNow && firstStoryQuestion) {

      resetVoiceData();

      setScene(1);
      return;
    }

    setScene("home");
  } catch (error) {
    console.error("life outline milestone leave error", error);
    alert("次の画面へ進めませんでした。");
  } finally {
    setIsInitializing(false);
  }
};

const resumeThemeQuestion = async () => {
  const resumeContext = getThemeResumeContext(
    questionsDB,
    progress.currentIndex
  );

  if (!resumeContext) {
    setScene("home");
    return;
  }

  if (!isProjectOnboardingComplete(foundation?.project)) {
    await leaveLifeOutlineMilestone({ continueNow: true });
    return;
  }

  try {
    const entryScene = await resolveMainExperienceEntryScene(
      foundation?.project, questionsDB[resumeContext.questionIndex], "theme_resume"
    );
    if (entryScene === "hajimari_complete") {
      setScene(entryScene);
      return;
    }
  } catch (error) {
    console.error("main experience entry error", error);
    alert("本編の開始状態を確認できませんでした。もう一度お試しください。");
    return;
  }

  setProgress(previous => ({
    ...previous,
    currentIndex: resumeContext.questionIndex
  }));

  const nextScene = 1;
  const hasPendingThemeTransition =
    Number(foundation?.project?.theme_experience_state?.pending_transition_order) > 0;

  if (hasPendingThemeTransition) {
    await leaveThemeTransition(nextScene);
    return;
  }

  resetVoiceData();
  setScene(nextScene);
};

useEffect(() => {
  if (
    scene !== "life_outline_summary" ||
    !user?.id ||
    !foundation?.project?.id
  ) {
    return;
  }

  if (
    lifeOutlineStatus === "idle" ||
    (!lifeOutlineIntroduction && lifeOutlineStatus !== "generating")
  ) {
    loadLifeOutlineIntroduction();
  }
}, [
  scene,
  user?.id,
  foundation?.project?.id
]);

useEffect(() => {
  if (!user?.id || !foundation?.project?.id || !hasFullProjectAccess(foundation.project)
    || pendingGuestTrialProject() !== foundation.project.id
    || guestPurchaseClaimAttemptedRef.current) return;
  guestPurchaseClaimAttemptedRef.current = true;
  void (async () => {
    try {
      await claimGuestTrialForProject(supabaseClient, foundation.project.id);
      setQuestionsDB(await loadUserQuestionSet(user.id, foundation));
      clearGuestTrialClaimRequest();
    } catch (cause) {
      setGuestClaimError(cause?.message || '無料3問を引き継げませんでした。');
      setScene('guest_claim_error');
    }
  })();
}, [user?.id, foundation?.project?.id, foundation?.project?.access_status]);

const finishGiftCheckoutAsPaid = async data => {
  setPurchaseFor("gift");
  const purchaseIntent = readCommercePurchaseIntent(window.localStorage);
  const familyManaged = giftPurchaseMode(data.order, purchaseIntent,
    data.gift?.recipient_name) === 'family_managed';
  // Reopening a paid Checkout return must resume the already claimed Gift B
  // project. Showing the unclaimed start screen would attempt a second claim.
  if (familyManaged && data.gift?.claimed_at) {
    const projects = await loadSupportedStoryProjects({ required: true });
    const selected = claimedManagedGiftProject(data.gift, projects);
    window.localStorage.removeItem(pendingManagedGiftKey);
    clearCommercePurchaseIntent(window.localStorage);
    window.location.replace(familyBookProjectShelfHref(selected.book_project_id));
    return;
  }
  setPurchaseResult({ order: data.order, gift: data.gift, familyManaged });
  if (familyManaged && data.order?.id && data.gift?.claim_token) {
    window.localStorage.setItem(pendingManagedGiftKey, JSON.stringify({
      userId: user.id,
      order: { id: data.order.id },
      gift: { claim_token: data.gift.claim_token, recipient_name: data.gift.recipient_name }
    }));
  }
  setPurchaseStatus("paid");
  setPurchaseError("");
  const url = new URL(window.location.href);
  url.searchParams.delete('purchase_review');
  url.searchParams.delete('purchase_handoff');
  window.history.replaceState({}, '', url.toString());
  replaceCommercialEntryUrl("purchased");
  setScene("gift_purchase_success");
};

useEffect(() => {
  const checkoutReturn = getCheckoutReturnFromUrl();

  if (
    checkoutReturn.status !== "success" ||
    !checkoutReturn.sessionId ||
    !user?.id ||
    !foundation?.project?.id ||
    checkoutSyncAttemptedRef.current
  ) {
    return;
  }

  checkoutSyncAttemptedRef.current = true;

  const finishSelfCheckoutAsPaid = project => {
    setFoundation(prev => ({ ...prev, project }));
    setPurchaseFor("self");
    setPurchaseStatus("paid");
    setPurchaseError("");
    if (checkoutReturn.context === "book_builder") {
      setBookBuilderOrderCompletedAt(Date.now());
    }
    replaceCommercialEntryUrl("purchased");
    setScene(project?.production_method_v2 === "interview_staff" && !project.interviewReleased
      ? "staff_contact_waiting"
      : checkoutReturn.context === "book_builder" ? "book_builder" : "purchase_success");
  };

  const syncCheckout = async () => {
    setPurchaseStatus("checking");
    setPurchaseError("");

    try {
      // The webhook can finish before this return page is opened. In that
      // case the project already contains the authoritative paid state and
      // there is no need to depend on a second Stripe lookup.
      if (
        !EXPERIENCE_V2_ENABLED && checkoutReturn.purchaseFor === "self" &&
        checkoutReturn.context !== "book_builder" &&
        hasFullProjectAccess(foundation.project)
      ) {
        finishSelfCheckoutAsPaid(foundation.project);
        return;
      }

      const { data, error } = await supabaseClient.functions.invoke(
        "sync-checkout-session",
        { body: { sessionId: checkoutReturn.sessionId } }
      );

      if (error || !data?.success) {
        throw new Error(data?.error || "購入状況を確認できませんでした");
      }

      if (!data.paid) {
        throw new Error("お支払いの完了をまだ確認できませんでした");
      }
      if (data.accessStopped) {
        setPurchaseError("この購入は返金手続き中、または返金済みです。契約・データ管理で確認してください。");
        setScene("experience_contract_settings");
        return;
      }

      if (["gift", "family_trial_package"].includes(data.orderType) && checkoutReturn.familyInvitationId) {
        if (ALLOW_FAMILY_NOTIFICATIONS) {
          await supabaseClient.functions.invoke("send-family-story-invite", {
            body: { invitationId: checkoutReturn.familyInvitationId }
          });
        }
        setSentFamilyInvitations(await loadSentFamilyInvitations());
        setPurchaseResult({ order: data.order, gift: data.gift, familyInvitationId: checkoutReturn.familyInvitationId });
        setPurchaseStatus("paid");
        setPurchaseError("");
        replaceCommercialEntryUrl("purchased");
        setScene("family_invite_purchase_success");
        return;
      }

      if (data.orderType === "gift") {
        await finishGiftCheckoutAsPaid(data);
        return;
      }

      if (!data.project) {
        throw new Error("購入した物語を確認できませんでした");
      }

      finishSelfCheckoutAsPaid(data.project);
    } catch (error) {
      console.error("checkout sync error", error);

      // A successful webhook is the source of truth. If the optional return
      // page sync failed or timed out, read the project once more before
      // showing an error so a completed purchase never looks unpaid.
      if (!EXPERIENCE_V2_ENABLED && checkoutReturn.purchaseFor === "self") {
        const { data: refreshedProject, error: refreshError } =
          await supabaseClient
            .from("book_projects")
            .select("*")
            .eq("id", foundation.project.id)
            .maybeSingle();

        let checkoutFinished = checkoutReturn.context !== "book_builder"
          && hasFullProjectAccess(refreshedProject);

        if (checkoutReturn.context === "book_builder") {
          const { data: returnedOrder, error: orderRefreshError } =
            await supabaseClient
              .from("commerce_orders")
              .select("id, status")
              .eq("stripe_checkout_session_id", checkoutReturn.sessionId)
              .eq("purchaser_user_id", user.id)
              .maybeSingle();
          if (orderRefreshError) {
            console.error("checkout order refresh error", orderRefreshError);
          }
          checkoutFinished = returnedOrder?.status === "paid";
        }
        if (!refreshError && checkoutFinished) {
          finishSelfCheckoutAsPaid(refreshedProject);
          return;
        }

        if (refreshError) {
          console.error("checkout project refresh error", refreshError);
        }
      }

      setPurchaseStatus("error");
      setPurchaseError(
        error?.message ||
          "購入状況を確認できませんでした。少し時間をおいて、もう一度お試しください。"
      );
      setScene("purchase_start");
    }
  };

  syncCheckout();
}, [
  user?.id,
  foundation?.project?.id,
  foundation?.project?.access_status
]);

const startPurchase = async ({
  orderType = "self",
  discountCode = "",
  includeGiftPackage = false,
  standardExtraCopyCount = 0,
  premiumCopyCount = 0,
  shippingAddress = {},
  returnContext = "purchase",
  gift = {},
  familyInvitationId = null,
  expectedAmount = null,
  expectedPolicyVersion = null,
  checkoutWindow = null,
  subjectConfirmed = false,
  bookProductionVersion = 1
} = {}) => {
  if (orderType === "self" && !foundation?.project?.id) {
    closeCheckoutWindow(checkoutWindow);
    setPurchaseError("物語の準備が完了していません。画面を再読み込みしてください。");
    return false;
  }

  setPurchaseFor(orderType);
  setPurchaseStatus("starting");
  setPurchaseError("");

  try {
    const { data, error } = await supabaseClient.functions.invoke(
      "create-checkout-session",
      {
        body: {
          projectId: foundation?.project?.id || null,
          orderType,
          discountCode,
          includeGiftPackage,
          standardExtraCopyCount,
          premiumCopyCount,
          shippingAddress,
          returnContext,
          gift,
          expectedAmount,
          expectedPolicyVersion,
          familyInvitationId,
          subjectConfirmed,
          bookProductionVersion
        }
      }
    );

    if (error || !data?.success) {
      throw new Error(
        data?.error ||
          await getFunctionInvokeErrorMessage(
            error,
            "購入手続きを完了できませんでした。画面を再読み込みして、もう一度お試しください。"
          )
      );
    }

    if (data.completed || data.alreadyPurchased) {
      closeCheckoutWindow(checkoutWindow);
      if (familyInvitationId && orderType !== "self") {
        if (ALLOW_FAMILY_NOTIFICATIONS) {
        await supabaseClient.functions.invoke("send-family-story-invite", {
          body: { invitationId: familyInvitationId }
        });
        }
        setSentFamilyInvitations(await loadSentFamilyInvitations());
        setPurchaseResult({ order: { id: data.orderId }, familyInvitationId });
        setPurchaseStatus("paid");
        replaceCommercialEntryUrl("purchased");
        setScene("family_invite_purchase_success");
        return true;
      }
      const refreshedFoundation = await ensureUserFoundation(user.id, user);
      setFoundation(refreshedFoundation);
      setPurchaseStatus("paid");
      if (returnContext === "book_builder") {
        setBookBuilderOrderCompletedAt(Date.now());
      }
      replaceCommercialEntryUrl("purchased");
      setScene(returnContext === "book_builder" ? "book_builder" : "purchase_success");
      return true;
    }

    if (!data.checkoutUrl) {
      closeCheckoutWindow(checkoutWindow);
      throw new Error("購入画面を開けませんでした");
    }

    checkoutUrlRef.current = data.checkoutUrl;
    if (checkoutWindow && !checkoutWindow.closed) {
      checkoutWindow.location.replace(data.checkoutUrl);
      setPurchaseStatus("checkout_opened");
      return true;
    }

    window.location.assign(data.checkoutUrl);
    return true;
  } catch (error) {
    closeCheckoutWindow(checkoutWindow);
    console.error("checkout start error", error);
    setPurchaseStatus("error");
    setPurchaseError(
      error?.message ||
        "購入手続きを開始できませんでした。少し時間をおいて、もう一度お試しください。"
    );
    return false;
  }
};

const reopenCheckout = () => {
  const checkoutUrl = checkoutUrlRef.current;
  if (!checkoutUrl) return false;

  const checkoutWindow = window.open(checkoutUrl, "_blank");
  if (checkoutWindow) {
    checkoutWindow.opener = null;
  } else {
    window.location.assign(checkoutUrl);
  }
  return true;
};

const restartFreeTrial = async ({ confirmReplace = true } = {}) => {
  if (!FREE_TRIAL_RETENTION_ENABLED || !foundation?.project?.id || trialRestarting) return false;
  if (confirmReplace && !window.confirm('最初からやり直すと、現在の無料体験の内容は置き換わります。よろしいですか？')) return false;
  setTrialRestarting(true);
  setTrialRestartError('');
  try {
    const { error } = await supabaseClient.rpc('restart_free_trial', {
      input_project_id: foundation.project.id
    });
    if (error) throw error;
    const refreshed = await loadUserQuestionSet(user.id, foundation);
    setQuestionsDB(refreshed);
    setProgress({ currentIndex: getFreeTrialResumeQuestionIndex(refreshed), total: refreshed.length });
    setTrialRetention({ status: 'not_started', retention_days: freeTrialRetentionDays(trialRetention) });
    resetVoiceData();
    replaceCommercialEntryUrl('trial');
    setScene(0);
    return true;
  } catch (error) {
    console.error('free trial restart error', error);
    setTrialRestartError('無料体験を開始できませんでした。時間をおいて、もう一度お試しください。');
    return false;
  } finally {
    setTrialRestarting(false);
  }
};

const handleSaveAnswer = async (tag = null) => {
  emitJourney('save_start');
  setIsInitializing(true);
  let telemetrySaveAnswerId = voiceData.targetAnswerId || voiceData.answerId || null;
  const recordingKey = voiceData.recordingAttemptId || voiceData.answerId || voiceData.audioUrl;
  const finishRecordedAnswer = async question => {
    if (indexEntry) leaveIndexedQuestion();
    else await advanceAfterBookAnswer(question, 'この語りを残しました');
    pendingVoiceNavigation.current = null;
    resetVoiceData();
  };

  try {
    const currentQ = questionsDB[progress.currentIndex];
    if (recordingKey && pendingVoiceNavigation.current === recordingKey) {
      await finishRecordedAnswer(currentQ);
      return;
    }

    // A delivery link or an old open tab may bypass the introduction screen.
    // Never turn a save attempt into the main-start event that ends a gift guarantee.
    if (!voiceData.recordingAttemptId && requiresMainExperienceStart(currentQ) && foundation?.project?.id) {
      const { data: access, error: accessError } = await supabaseClient.rpc("get_experience_access", {
        input_project_id: foundation.project.id
      });
      if (accessError) throw accessError;
      if (access?.policy_version && access.policy_version !== "legacy" && !access.main_started_at) {
        setScene(access.production_started_at ? "hajimari_complete" : "onboarding_overview");
        return;
      }
    }

    if (FREE_TRIAL_RETENTION_ENABLED && currentQ?.onboarding_group === 'trial_experience'
      && !(voiceData.storagePaths?.length || voiceData.storagePath)) {
      throw new Error('無料体験の音声を確認できませんでした。もう一度お試しください。');
    }

    const currentSeq = voiceData.targetSequenceOrder || currentQ?.sequence_order;

      const editMode = voiceData.editRecordingMode || null;
      const isEditRecording = editMode === "replace" || editMode === "append" || editMode === "voice_only";
      const answerProjectId = foundation?.project?.id || currentQ?.book_project_id || null;
      let ansId = voiceData.targetAnswerId || voiceData.answerId || crypto.randomUUID();
      if (!voiceData.recordingAttemptId && editMode === 'replace' && voiceData.targetAnswerId) {
        const { data: linked, error: linkedError } = await supabaseClient.rpc(
          'is_person_story_linked_answer', { input_answer_id: voiceData.targetAnswerId });
        if (linkedError) throw linkedError;
        if (linked) throw new Error('年輪と共有中の音声は差し替えできません。');
      }
      if (!voiceData.targetAnswerId && !voiceData.answerId) {
        let existingAnswerQuery = supabaseClient.from("answers").select("id")
          .eq("user_id", user.id).eq("sequence_order", currentSeq);
        existingAnswerQuery = answerProjectId
          ? existingAnswerQuery.eq("book_project_id", answerProjectId)
          : existingAnswerQuery.is("book_project_id", null);
        const { data: existingAnswer, error: existingAnswerError } = await existingAnswerQuery.maybeSingle();
        if (existingAnswerError) throw existingAnswerError;
        if (existingAnswer?.id) ansId = existingAnswer.id;
      }
      telemetrySaveAnswerId = ansId;

      const acceptRecordingSave = (committed, commitError) => {
        if (commitError) throw commitError;
        if (committed?.status === 'main_start_required') {
          setScene(committed.production_started ? "hajimari_complete" : "onboarding_overview");
          return false;
        }
        if (committed?.status === 'linked_audio_protected') {
          throw Object.assign(new Error('年輪と共有中の音声は差し替えできません。'), {code:'linked_audio'});
        }
        if (committed?.status !== 'saved') throw new Error(committed?.status || '音声を確定できませんでした');
        void logActivity(supabaseClient, {
          actorUserId: user.id, bookProjectId: answerProjectId, answerId: committed.answer_id,
          action: 'book_voice_save_succeeded', source: 'app',
        });
        return true;
      };
      if (isEditRecording && voiceData.recordingAttemptId) {
        const { data: committed, error: commitError } = await supabaseClient.rpc('commit_answer_recording_with_segments', {
          input_attempt_id: voiceData.recordingAttemptId,
          input_base_text_revision: Number(voiceData.editBaseTextRevision || 0),
          input_body: editMode === 'voice_only' ? null : voiceData.editedText,
          input_transcript_raw: voiceData.transcriptionStatus === 'error' ? '' :
            voiceData.recordingTranscriptRaw || voiceData.transcript || '',
          input_transcript_clean: voiceData.transcriptClean || '',
          input_transcript_readable: voiceData.transcriptReadable || '',
          input_transcript_essay: voiceData.transcriptEssay || '',
          input_selected_style: voiceData.selectedStyle || 'readable',
          input_segment_transcripts: voiceData.recordingSegmentTranscripts ?? null,
          input_allow_rewrite: editMode === 'append' && voiceData.allowWholeTextRewrite === true,
        });
        if (!acceptRecordingSave(committed, commitError)) return;
        if (voiceData.localRecordingDraftId) {
          await deleteAnswerRecordingDraft(voiceData.localRecordingDraftId)
            .then(() => setLocalRecordingDrafts(previous => previous.filter(item => item.id !== voiceData.localRecordingDraftId)))
            .catch(error => console.warn('recording backup cleanup failed', error));
        }
        const returnQuestionIndex = Number.isInteger(voiceData.returnQuestionIndex)
          ? voiceData.returnQuestionIndex : progress.currentIndex;
        const editReturnScene = voiceData.editReturnScene || 'story_pages';
        resetVoiceData();
        if (editReturnScene === 1 && indexEntry) {
          leaveIndexedQuestion();
          return;
        }
        setProgress(prev => ({ ...prev, currentIndex: Math.min(returnQuestionIndex,
          Math.max(questionsDB.length - 1, 0)) }));
        if (editReturnScene === 'life_outline_summary') {
          setScene('life_outline_summary');
          setLifeOutlineStatus('generating');
          try { await generateLifeOutlineIntroduction({
            existingIntroduction: lifeOutlineIntroduction,
            editorialBase: lifeOutlineIntroduction?.is_user_edited
              ? lifeOutlineIntroduction.body_text : ''
          }); } catch (_error) { /* Summary can be retried. */ }
        } else {
          setScene(editReturnScene);
        }
        return;
      }

      const isInitialStagedRecording = !isEditRecording && Boolean(voiceData.recordingAttemptId);
      const stagedBookPhotoIds = bookPhotoEnabled ? bookAnswerPhotos.map(photo => photo.id) : [];
      if (stagedBookPhotoIds.length && bookPhotoSaveState !== 'saved') {
        throw new Error('写真の保存が完了していません。保存を確認してから進んでください。');
      }
      if ((stagedBookPhotoIds.length || bookVoiceCarryText || privateBookAnswer) && !isInitialStagedRecording) {
        throw new Error('録音と写真を一緒に確定する準備ができていません。録音を確認してください。');
      }
      let stagedAnswerId = null;
      if (isInitialStagedRecording) {
        const { data: committed, error: commitError } = await saveBookAnswerWithPrivacy(supabaseClient, stagedBookPhotoIds.length || bookVoiceCarryText
          ? 'complete_book_recording_with_photos' : 'commit_answer_recording_with_segments', {
          input_attempt_id: voiceData.recordingAttemptId,
          input_base_text_revision: 0,
          input_body: bookVoiceCarryText
            ? `${bookVoiceCarryText.body}\n\n${voiceData.editedText || ''}` : voiceData.editedText,
          input_transcript_raw: voiceData.transcriptionStatus === 'error' ? '' :
            voiceData.recordingTranscriptRaw || voiceData.transcript || '',
          input_transcript_clean: voiceData.transcriptClean || '',
          input_transcript_readable: voiceData.transcriptReadable || '',
          input_transcript_essay: voiceData.transcriptEssay || '',
          input_selected_style: voiceData.selectedStyle || 'readable',
          input_segment_transcripts: voiceData.recordingSegmentTranscripts ?? null,
          input_allow_rewrite: false,
          ...(stagedBookPhotoIds.length || bookVoiceCarryText ? { input_photo_ids: stagedBookPhotoIds } : {}),
          ...(bookVoiceCarryText ? {
            input_carry_body: bookVoiceCarryText.body,
            input_carry_device_id: bookVoiceCarryText.deviceId,
            input_carry_generation: bookVoiceCarryText.generation,
            input_carry_edit_number: bookVoiceCarryText.editNumber,
          } : {}),
        }, privateBookAnswer);
        if (!acceptRecordingSave(committed, commitError)) return;
        if (bookVoiceCarryText) {
          localStorage.removeItem(draftStorageKey(user.id, answerProjectId, Number(currentSeq)));
          setBookVoiceCarryText(null);
        }
        if (voiceData.localRecordingDraftId) {
          await deleteAnswerRecordingDraft(voiceData.localRecordingDraftId)
            .then(() => setLocalRecordingDrafts(previous => previous.filter(item => item.id !== voiceData.localRecordingDraftId)))
            .catch(error => console.warn('recording backup cleanup failed', error));
        }
        stagedAnswerId = committed.answer_id;
        if (voiceData.deferredReturn) {
          const destination = voiceData.deferredReturn;
          setRecoverableRecordings(items => items.filter(item => item.id !== voiceData.recordingAttemptId));
          setProgress(previous => ({ ...previous, currentIndex: destination.index }));
          resetVoiceData();
          if (indexEntry) leaveIndexedQuestion();
          else setScene(destination.scene);
          setSavedNotice('文字起こしした語りを保存しました');
          return;
        }
      }

      let finalAnswerId = stagedAnswerId || ansId;
      if (!isInitialStagedRecording) {
      const answerSave = editMode === "voice_only"
        ? supabaseClient.from("answers").select("id")
          .eq("id", ansId).eq("user_id", user.id).eq("book_project_id", answerProjectId).single()
        : supabaseClient
        .from("answers")
        .upsert({
          id: ansId,
          user_id: user.id,
          book_project_id: answerProjectId,
          speaker_person_id: foundation?.person?.id || null,
          subject_person_id: foundation?.project?.subject_person_id || foundation?.person?.id || null,
          user_question_id: currentQ?.user_question_id || null,
          question_id: currentQ?.question_id || currentQ?.id,
          sequence_order: currentSeq,
          transcript_raw: voiceData.transcript,
          transcript_clean: voiceData.transcriptClean || voiceData.editedText || voiceData.transcript,
          transcript_readable: voiceData.transcriptReadable || voiceData.editedText || voiceData.transcript,
          transcript_essay: voiceData.transcriptEssay || null,
          transcript_edited: voiceData.editedText,

          selected_style: voiceData.selectedStyle || "readable",

          ai_mirror: null,

          snippet: voiceData.extractedSnippet,
          meta_json: {
            meaning_tag: tag,
            story_origin: voiceData.storyOrigin || "question",
            print_title: voiceData.storyOrigin === "photo" ? (voiceData.photoStoryTitle || "この一枚のこと") : null,
            title_source: voiceData.storyOrigin === "photo" ? (voiceData.photoStoryTitleSource || "fallback") : null,
            photo_caption: voiceData.storyOrigin === "photo" ? (voiceData.photoStoryCaption || null) : null,
            hide_prompt_in_book: voiceData.storyOrigin === "photo",

            duration_seconds: voiceData.duration,
            transcript_chars: String(voiceData.transcript || "").trim().length,

            user_question_id: currentQ?.user_question_id || null,

            prompt_style: currentQ?.prompt_style || null,
            prompt_hint: currentQ?.prompt_hint || null,
            reassurance_text: currentQ?.reassurance_text || null,
            followup_hint: currentQ?.followup_hint || null,

            min_duration_seconds: currentQ?.min_duration_seconds || 25,
            min_transcript_chars: currentQ?.min_transcript_chars || 80,

            was_short_answer:
              (
                voiceData.duration > 0 &&
                voiceData.duration < (currentQ?.min_duration_seconds || 25)
              ) ||
              String(voiceData.transcript || "").trim().length < (currentQ?.min_transcript_chars || 80),

            add_more_count: voiceData.addMoreCount || 0,
            audio_segment_count: (voiceData.audioSegments || []).length,
            audio_segment_durations: (voiceData.audioSegments || []).map(s => s.duration || 0)
          }
        }, { onConflict: answerProjectId ? "book_project_id,user_id,sequence_order" : "id" })
        .select("id")
        .single();
      const { data: savedAnswer, error: dbError } = await answerSave;

      if (dbError) {
        console.error("answers save error", dbError);
        throw new Error("回答の記録に失敗しました");
      }

      finalAnswerId = savedAnswer?.id || ansId;

const storagePaths = voiceData.storagePaths && voiceData.storagePaths.length > 0
  ? voiceData.storagePaths
  : (voiceData.storagePath ? [voiceData.storagePath] : []);
let oldTrialAudioPaths = [];

if (editMode === "replace") {
  const { data: oldAudioRows, error: oldAudioSelectError } = await supabaseClient
    .from("media_assets")
    .select("storage_path")
    .eq("answer_id", finalAnswerId)
    .eq("user_id", user.id)
    .eq("asset_type", "audio");

  if (oldAudioSelectError) {
    console.warn("old audio media rows select error", oldAudioSelectError);
  }

  const oldAudioPaths = (oldAudioRows || [])
    .map(row => row.storage_path)
    .filter(Boolean)
    .filter(path => !storagePaths.includes(path));

  if (FREE_TRIAL_RETENTION_ENABLED && currentQ?.onboarding_group === "trial_experience") {
    oldTrialAudioPaths = oldAudioPaths;
  } else {
  if (oldAudioPaths.length > 0) {
    const { error: oldAudioStorageError } = await supabaseClient.storage
      .from("audio")
      .remove(oldAudioPaths);

    if (oldAudioStorageError) {
      console.warn("old audio storage delete error", oldAudioStorageError);
    }
  }

  const { error: deleteAudioRowsError } = await supabaseClient
    .from("media_assets")
    .delete()
    .eq("answer_id", finalAnswerId)
    .eq("user_id", user.id)
    .eq("asset_type", "audio");

  if (deleteAudioRowsError) {
    console.warn("old audio media rows delete error", deleteAudioRowsError);
  }
  }
}


const existingAudioPaths =
  editMode === "append"
    ? (voiceData.existingAudioPaths || [])
    : [];

const mediaStoragePaths =
  editMode === "append"
    ? storagePaths.filter(path => !existingAudioPaths.includes(path))
    : storagePaths;

if (mediaStoragePaths.length > 0) {
  const existingAudioCount = existingAudioPaths.length;

  const mediaRows = mediaStoragePaths.map((storagePath, index) => ({
    answer_id: finalAnswerId,
    user_id: user.id,
    family_id: foundation?.family?.id || null,
    book_project_id: foundation?.project?.id || currentQ?.book_project_id || null,
    person_id: foundation?.person?.id || null,
    asset_type: "audio",
    storage_path: storagePath,
    meta_json: {
      part: existingAudioCount + index + 1,
      total_parts: storagePaths.length,
      duration_seconds: voiceData.audioSegments?.[index]?.duration || null,
      transcript: voiceData.audioSegments?.[index]?.transcript || null
    }
  }));

  const { error: assetError } = await supabaseClient
    .from("media_assets")
    .upsert(mediaRows, { onConflict: "answer_id, asset_type, storage_path" });

  if (assetError) {
    console.error("media asset save error", assetError);
    throw new Error(currentQ?.onboarding_group === "trial_experience"
      ? "無料体験の音声を保存できませんでした。もう一度お試しください。"
      : "音声の情報を保存できませんでした。もう一度お試しください。");
  }
}

if (oldTrialAudioPaths.length > 0) {
  const { error: oldTrialRowsError } = await supabaseClient
    .from('media_assets').delete()
    .eq('answer_id', finalAnswerId).eq('user_id', user.id).eq('asset_type', 'audio')
    .in('storage_path', oldTrialAudioPaths);
  if (oldTrialRowsError) {
    console.warn('old trial audio rows retained', oldTrialRowsError);
  } else {
    const { error: oldTrialStorageError } = await supabaseClient.storage
      .from('audio').remove(oldTrialAudioPaths);
    if (oldTrialStorageError) console.warn('old trial audio retained in Storage', oldTrialStorageError);
  }
}
      }

      const photoItems = voiceData.photoItems || [];

      if (photoItems.length > 0) {
        const photoRows = [];

        for (let i = 0; i < photoItems.length; i++) {
          const photo = photoItems[i];
          const file = photo?.file;

          if (!file) continue;

          const contentType = file.type || "image/jpeg";
          const ext = contentType.includes("png")
            ? "png"
            : contentType.includes("webp")
              ? "webp"
              : "jpg";

          const photoNo = String(i + 1).padStart(2, "0");
          const photoPath = `${recordingStorageRoot(user.id, foundation.project.id, finalAnswerId)}/photo-${photoNo}.${ext}`;

          const { error: photoUploadError } = await supabaseClient.storage
            .from("photos")
            .upload(photoPath, file, {
              contentType,
              upsert: true
            });

          if (photoUploadError) {
            console.error("photo upload error", photoUploadError);
            throw new Error("写真の保存に失敗しました");
          }

          photoRows.push({
            answer_id: finalAnswerId,
            user_id: user.id,
            family_id: foundation?.family?.id || null,
            book_project_id: foundation?.project?.id || currentQ?.book_project_id || null,
            person_id: foundation?.person?.id || null,
            asset_type: "photo",
            storage_path: photoPath,
            meta_json: {
              part: i + 1,
              total_parts: photoItems.length,
              is_primary: i === 0,
              story_origin: voiceData.storyOrigin || "question",
              caption: i === 0 ? (voiceData.photoStoryCaption || null) : null,
              file_name: photo.name || null,
              content_type: contentType
            }
          });
        }

        if (photoRows.length > 0) {
          const { error: photoAssetError } = await supabaseClient
            .from("media_assets")
            .upsert(photoRows, { onConflict: "answer_id, asset_type, storage_path" });

          if (photoAssetError) {
            console.error("photo media asset save error", photoAssetError);
            throw new Error("写真の情報を保存できませんでした。もう一度お試しください。");
          }
        }
      }

      if (FREE_TRIAL_RETENTION_ENABLED && currentQ?.onboarding_group === "trial_experience") {
        setTrialRetention(await loadFreeTrialRetention(foundation?.project?.id));
      }

      if (!isInitialStagedRecording) {
        await markUserQuestionAnswered(currentQ?.user_question_id, {
          strict: currentQ?.onboarding_group !== 'trial_experience',
        });
      }
      emitJourney('save_complete');
      setQuestionsDB(current => current.map(question =>
        question.user_question_id === currentQ?.user_question_id
          ? {
              ...question,
              status: "answered",
              answered_at: new Date().toISOString()
            }
          : question
      ));

      if (!isEditRecording && canWriteStoryQuestion(currentQ) && !bookendKindForQuestion(currentQ) && !isBetaMode()) {
        pendingVoiceNavigation.current = recordingKey;
        await finishRecordedAnswer(currentQ);
        return;
      }
      if (!isEditRecording && isOpeningFreeQuestion(currentQ)) {
        resetVoiceData();
        setScene('starting_conversation_complete');
        return;
      }
      if (
  foundation?.project?.id &&
  foundation?.project?.onboarding_status !== "completed"
) {
  const nextQuestion = questionsDB[progress.currentIndex + 1] || null;

  const isCompletingStartingConversation =
    currentQ?.onboarding_group === "starting_conversation" &&
    (
      !nextQuestion ||
      nextQuestion?.onboarding_group !== "starting_conversation"
    );

  const isCompletingStartingMotivation =
    currentQ?.onboarding_group === "starting_motivation";

  const isCompletingLifeOutline =
    currentQ?.onboarding_group === "life_outline" &&
    (
      !nextQuestion ||
      nextQuestion?.onboarding_group !== "life_outline"
    );

  const onboardingUpdate = isCompletingStartingMotivation
    ? {
        onboarding_status: "life_outline_completed",
        current_onboarding_user_question_id:
          nextQuestion?.user_question_id || null,
        starting_motivation_completed_at: new Date().toISOString(),
        onboarding_ritual_step: "chapter_complete"
      }
    : isCompletingStartingConversation
    ? {
        onboarding_status: "life_outline_completed",
        current_onboarding_user_question_id:
          nextQuestion?.user_question_id || null,
        life_outline_completed_at: new Date().toISOString(),
        onboarding_ritual_step: "conversation_complete"
      }
    : isCompletingLifeOutline
      ? {
          onboarding_status: "introduction_review",
          current_onboarding_user_question_id:
            nextQuestion?.user_question_id || null
        }
    : {
        onboarding_status: "in_progress",
        current_onboarding_user_question_id:
          nextQuestion?.user_question_id || null
      };

  const { data: updatedProject, error: onboardingProgressError } =
    await supabaseClient
      .from("book_projects")
      .update(onboardingUpdate)
      .eq("id", foundation.project.id)
      .select()
      .single();

  if (onboardingProgressError) {
    console.warn(
      "onboarding progress update error",
      onboardingProgressError
    );
  } else if (updatedProject) {
    setFoundation(prev => ({
      ...prev,
      project: updatedProject
    }));
  }
}

      if (isEditRecording) {
        const returnQuestionIndex =
          Number.isInteger(voiceData.returnQuestionIndex)
            ? voiceData.returnQuestionIndex
            : progress.currentIndex;
        const editReturnScene =
          voiceData.editReturnScene || "story_pages";

        resetVoiceData();
        if (editReturnScene === 1 && indexEntry) {
          leaveIndexedQuestion();
          return;
        }

        setProgress(prev => ({
          ...prev,
          currentIndex: Math.min(
            returnQuestionIndex,
            Math.max(questionsDB.length - 1, 0)
          )
        }));

        if (editReturnScene === "life_outline_summary") {
          setScene("life_outline_summary");
          setLifeOutlineStatus("generating");

          try {
            await generateLifeOutlineIntroduction({
              existingIntroduction: lifeOutlineIntroduction,
              editorialBase:
                lifeOutlineIntroduction?.is_user_edited
                  ? lifeOutlineIntroduction.body_text
                  : ""
            });
          } catch (_error) {
            // まとめ画面側で再試行できるため、語り直しの保存は完了扱いにする。
          }
        } else {
          setScene(editReturnScene);
        }
        return;
      }

      if (bookendKindForQuestion(currentQ)) {
        await finishBookend();
        return;
      }

      const nextIndex = progress.currentIndex + 1;
      const nextSeq = questionsDB[nextIndex]?.sequence_order || (currentSeq + 1);

      await supabaseClient
        .from("profiles")
        .update({ current_sequence: nextSeq })
        .eq("id", user.id);

      setProgress(p => ({
        ...p,
        currentIndex: Math.min(nextIndex, questionsDB.length - 1)
      }));

      if (await finishThemeExtraQuestion(currentQ, nextIndex)) return;

localStorage.setItem("koe_last_visit", Date.now().toString());

const completedLifeOutline =
  currentQ?.onboarding_group === "life_outline" &&
  (
    !questionsDB[progress.currentIndex + 1] ||
    questionsDB[progress.currentIndex + 1]?.onboarding_group !== "life_outline"
  );

const completedStartingConversation =
  currentQ?.onboarding_group === "starting_conversation" &&
  (
    !questionsDB[progress.currentIndex + 1] ||
    questionsDB[progress.currentIndex + 1]?.onboarding_group !== "starting_conversation"
  );

const completedStartingMotivation =
  currentQ?.onboarding_group === "starting_motivation";

if (completedStartingConversation) {
  resetVoiceData();
  setScene("starting_conversation_complete");
  return;
}

if (completedStartingMotivation) {
  resetVoiceData();
  setScene("hajimari_complete");
  return;
}

const reachedFreeTrialLimit =
  hasRestrictedProjectAccess(foundation?.project) &&
  isLastFreeTrialQuestion(questionsDB, currentQ);

if (reachedFreeTrialLimit) {
  // v1.2: a completed trial is not a request to purchase. The new page records
  // an explicit recipient decision instead; keep legacy behaviour outside local preview.
  if (!TRIAL_CONVERSION_ENABLED && ALLOW_FAMILY_NOTIFICATIONS && !import.meta.env.DEV && foundation?.project?.onboarding_preferences?.family_invitation_id) {
    try {
      await supabaseClient.functions.invoke("notify-family-story-inviter", {
        body: { projectId: foundation.project.id }
      });
      setReceivedFamilyInvitation(previous => previous ? {
        ...previous,
        status: "trial_completed",
        trial_completed_at: previous.trial_completed_at || new Date().toISOString()
      } : previous);
    } catch (familyMilestoneError) {
      console.warn("family trial milestone notification error", familyMilestoneError);
    }
  }
  resetVoiceData();
  replaceCommercialEntryUrl("trial");
  setScene("trial_complete");
  return;
}

const betaSurvey = isBetaMode()
  ? getBetaSurveyForSequence(currentSeq)
  : null;

if (betaSurvey && user?.id) {
  const seenKey = getBetaSurveySeenKey(user.id, betaSurvey.key);
  const hasSeenSurvey = localStorage.getItem(seenKey) === "1";

  if (!hasSeenSurvey) {
    setPendingBetaSurvey({
      ...betaSurvey,
      sequenceOrder: currentSeq,
      seenKey,
      returnScene: 6
    });
    setScene("beta_survey_prompt");
    return;
  }
}

if (completedLifeOutline) {
  resetVoiceData();
  setLifeOutlineReturnScene(null);
  setScene("life_outline_summary");
  setIsInitializing(false);

  try {
    await generateLifeOutlineIntroduction();
  } catch (_error) {
    // まとめ画面側で再試行できるため、回答の保存自体は完了扱いにする。
  }

  return;
}

const isContinuingFormalOnboarding =
  isFormalOnboardingQuestion(currentQ);

/*
 * 「人生の輪郭」の途中では完了画面を挟まず、
 * すでにcurrentIndexへ設定された次の問いへ進む。
 */
if (isContinuingFormalOnboarding) {
  resetVoiceData();
  setScene(1);
  return;
}

const nextQuestion = questionsDB[nextIndex] || null;
const completedTheme = Number(currentQ?.theme_order) > 0 &&
  Number(nextQuestion?.theme_order) !== Number(currentQ?.theme_order);

resetVoiceData();

if (completedTheme) {
  await savePendingThemeTransition(Number(currentQ.theme_order));
  setScene("theme_complete");
  return;
}

setSavedNotice("この語りを残しました");
setScene(1);


    } catch (error) {
      console.error(error);
      void logActivity(supabaseClient, {
        actorUserId: user?.id,
        bookProjectId: foundation?.project?.id || questionsDB[progress.currentIndex]?.book_project_id || null,
        answerId: telemetrySaveAnswerId,
        action: "answer_save_failed",
        source: "app",
        outcome: "failure",
        metadata: {
          user_question_id: questionsDB[progress.currentIndex]?.user_question_id || null,
          error_code: typeof error?.code === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(error.code) ? error.code : null,
        },
      });
      alert(recordingKey && pendingVoiceNavigation.current === recordingKey
        ? "語りは保存済みです。画面を移動できなかったため、もう一度お試しください。"
        : error?.code === 'linked_audio' ? error.message
        : "語りを保存できませんでした。録音はこの画面に残っています。時間をおいて保存するか、BOOKホームへ戻れます。");
      emitJourney('save_failed');
      setScene(3.5);
    } finally {
      setIsInitializing(false);
    }
  };

  async function deferCurrentBookRecording() {
    const attemptId = voiceData.recordingAttemptId;
    const question = questionsDB[progress.currentIndex];
    if (!attemptId || !question || !voiceData.newAudioPaths?.length || voiceData.editRecordingMode) return;
    setIsInitializing(true);
    try {
      const {data,error} = await supabaseClient.rpc('defer_book_voice_transcription', {
        input_attempt_id: attemptId, input_private: privateBookAnswer,
      });
      if (error) throw error;
      if (data?.status === 'main_start_required') {
        setScene(data.production_started ? 'hajimari_complete' : 'onboarding_overview');
        return;
      }
      if (data?.status !== 'voice_saved') throw new Error('Voice could not be deferred');
      setRecordingRecoveryDismissed(false);
      const destination = voiceData.deferredReturn;
      if (indexEntry) leaveIndexedQuestion();
      else if (destination) {
        setProgress(previous => ({ ...previous, currentIndex: destination.index }));
        setScene(destination.scene);
      } else {
        await advanceAfterBookAnswer(question, '声を残しました。文字起こしはあとからできます。');
      }
      resetVoiceData();
      setSavedNotice('声を残しました。文字起こしはあとからできます。');
    } catch (error) {
      void logActivity(supabaseClient, {
        actorUserId: user.id, bookProjectId: foundation.project.id, answerId: voiceData.answerId,
        action: 'answer_save_failed', source: 'app', outcome: 'failure',
        metadata: { failure_point:'defer_recording', user_question_id:question.user_question_id,
          error_code:error?.code || null, attempt_id:attemptId },
      });
      setVoiceData(previous => ({...previous, deferError:'声を確定できませんでした。録音はこの画面に残っています。'}));
    } finally {
      setIsInitializing(false);
    }
  }

  function reportBookRecording(event, point) {
    if (!user?.id || !foundation?.project?.id) return;
    const failed = event !== 'recording_end';
    void logActivity(supabaseClient, {
      actorUserId:user.id, bookProjectId:foundation.project.id, source:'app',
      action:failed ? 'voice_recording_failed' : 'voice_recording_succeeded',
      outcome:failed ? 'failure' : 'success',
      metadata:{user_question_id:questionsDB[progress.currentIndex]?.user_question_id || null, failure_point:point},
    });
  }

  const reviewQuestion=questionsDB[progress.currentIndex];
  const reviewQuestionId=reviewQuestion?.user_question_id;
  const [reviewAttempt,setReviewAttempt]=useState(0);
  const [reviewError,setReviewError]=useState('');
  const [justAnswered,setJustAnswered]=useState(null);
  useEffect(()=>{
    if (scene!==1 || reviewQuestion?.status!=='answered' || !reviewQuestionId || !user?.id || !bookProjectId) return;
    let active=true;
    setReviewError('');
    loadBookSavedAnswerReview(reviewQuestion,indexEntry?.questionId===reviewQuestionId ? indexEntry.answerId : null,()=>active).catch(()=>{
      if(active)setReviewError('保存済みの語りを読み込めませんでした。');
    });
    return ()=>{active=false;};
  },[scene,reviewQuestionId,reviewQuestion?.status,user?.id,bookProjectId,reviewAttempt,indexEntry]);

  if (scene === 'support_entry_error') return <BookLoading
    message="お手伝いする物語を開けませんでした。" onRetry={()=>location.reload()} backHref="/app"/>;
  if (scene === 'gift_receipt_unavailable') return <main className="mx-auto max-w-lg space-y-4 p-6">
    <h1>贈りものの控えを開けませんでした</h1>
    <p>購入時のアカウントでログインしていることをご確認ください。</p>
    <button type="button" onClick={async () => {
      await supabaseClient.auth.signOut();
      window.location.reload();
    }}>別のアカウントで開く</button>
  </main>;
  if (scene === 'book_resume_unavailable') return <BookLoading
    message="BOOKの制作状況を確認できませんでした。" onRetry={()=>location.reload()} backHref="/app"/>;
  if (isInitializing) return <BookLoading/>;

  const currentQ = questionsDB[progress.currentIndex] || {
    chapter: "...",
    chapter_label: "...",
    chapter_description: "...",
    content: "問いを取得できませんでした"
  };
  const renderBookRecorder=controlsOnly=>(<Scene_Recording controlsOnly={controlsOnly}
  question={currentQ}
  lightMode={hasFullProjectAccess(foundation?.project) || currentQ?.onboarding_group === 'trial_experience'}
  progress={progress}
  storyProgress={getMainStoryProgress(questionsDB, progress.currentIndex)}
  userName={user?.name || "あなた"}
  pairedQuestion
  referencePhotos={bookAnswerPhotos.map(photo => photo.url)}
  onBack={() => setScene(1)}
  registerExitGuard={guard => { recordingExitGuardRef.current = guard; }}
  onJourneyEvent={emitJourney}
  onRecordingStatus={reportBookRecording}
  onComplete={handleRecordComplete}
/>);
  const advanceAfterBookAnswer = async (savedQuestion, notice = 'この文章を残しました') => {
    setWritingQuestion(null);
            setQuestionsDB(current => current.map(question =>
              question.user_question_id === savedQuestion?.user_question_id
                ? { ...question, status: 'answered', answered_at: new Date().toISOString() }
                : question
            ));
            if (isOpeningFreeQuestion(savedQuestion)) {
              setScene('starting_conversation_complete');
              return;
            }
            if (bookBackOriginIndex !== null && progress.currentIndex < bookBackOriginIndex) {
              setProgress(previous => ({ ...previous, currentIndex: bookBackOriginIndex }));
              setBookBackOriginIndex(null);
              setBookSavedAnswerReview(null);
              setScene(1);
              return;
            }
            const nextIndex = progress.currentIndex + 1;
            const nextSeq = questionsDB[nextIndex]?.sequence_order || Number(savedQuestion.sequence_order) + 1;
            const { error } = await supabaseClient.from('profiles')
              .update({ current_sequence: nextSeq }).eq('id', user.id);
            if (error) console.warn('text answer progress sync', error);
            const nextQuestion = questionsDB[nextIndex] || null;
            const chapterComplete = savedQuestion?.onboarding_group === "starting_conversation" &&
              nextQuestion?.onboarding_group !== "starting_conversation";
            const outlineComplete = savedQuestion?.onboarding_group === "life_outline" &&
              nextQuestion?.onboarding_group !== "life_outline";
            if (isFormalOnboardingQuestion(savedQuestion) && foundation?.project?.id &&
                foundation.project.onboarding_status !== "completed") {
              const onboardingUpdate = savedQuestion?.onboarding_group === "starting_motivation"
                ? { onboarding_status: "life_outline_completed",
                    current_onboarding_user_question_id: nextQuestion?.user_question_id || null,
                    starting_motivation_completed_at: new Date().toISOString(),
                    onboarding_ritual_step: "chapter_complete" }
                : chapterComplete
                  ? { onboarding_status: "life_outline_completed",
                      current_onboarding_user_question_id: nextQuestion?.user_question_id || null,
                      life_outline_completed_at: new Date().toISOString(),
                      onboarding_ritual_step: "conversation_complete" }
                  : outlineComplete
                    ? { onboarding_status: "introduction_review",
                        current_onboarding_user_question_id: nextQuestion?.user_question_id || null }
                    : { onboarding_status: "in_progress",
                        current_onboarding_user_question_id: nextQuestion?.user_question_id || null };
              const { data: updatedProject, error: onboardingError } = await supabaseClient
                .from("book_projects").update(onboardingUpdate)
                .eq("id", foundation.project.id).select().single();
              if (onboardingError) console.warn("written onboarding progress sync", onboardingError);
              else if (updatedProject) setFoundation(previous => ({ ...previous, project: updatedProject }));
            }
            localStorage.setItem("koe_last_visit", Date.now().toString());
            if (FREE_TRIAL_RETENTION_ENABLED && savedQuestion?.onboarding_group === "trial_experience") {
              try { setTrialRetention(await loadFreeTrialRetention(foundation?.project?.id)); }
              catch (retentionError) { console.warn("written trial retention sync", retentionError); }
            }
            const formalQuestion = isFormalOnboardingQuestion(savedQuestion);
            const completedTheme = !formalQuestion && Number(savedQuestion?.theme_order) > 0 &&
              Number(nextQuestion?.theme_order) !== Number(savedQuestion?.theme_order);
            if (!formalQuestion && await finishThemeExtraQuestion(savedQuestion, nextIndex)) return;
            if (completedTheme) await savePendingThemeTransition(Number(savedQuestion.theme_order));
            setProgress(previous => ({ ...previous,
              currentIndex: Math.min(nextIndex, questionsDB.length - 1) }));
            if (hasRestrictedProjectAccess(foundation?.project) &&
                isLastFreeTrialQuestion(questionsDB, savedQuestion)) {
              if (!TRIAL_CONVERSION_ENABLED && ALLOW_FAMILY_NOTIFICATIONS && !import.meta.env.DEV &&
                  foundation?.project?.onboarding_preferences?.family_invitation_id) {
                try {
                  await supabaseClient.functions.invoke("notify-family-story-inviter", {
                    body: { projectId: foundation.project.id }
                  });
                  setReceivedFamilyInvitation(previous => previous ? {
                    ...previous, status: "trial_completed",
                    trial_completed_at: previous.trial_completed_at || new Date().toISOString()
                  } : previous);
                } catch (familyMilestoneError) {
                  console.warn("family trial milestone notification error", familyMilestoneError);
                }
              }
              replaceCommercialEntryUrl("trial");
              setScene("trial_complete");
              return;
            }
            if (savedQuestion?.onboarding_group === "starting_conversation") {
              setScene(chapterComplete ? "starting_conversation_complete" : 1);
              return;
            }
            if (savedQuestion?.onboarding_group === "starting_motivation") {
              setScene("hajimari_complete");
              return;
            }
            if (outlineComplete) {
              setLifeOutlineReturnScene(null);
              setScene("life_outline_summary");
              setIsInitializing(false);
              try { await generateLifeOutlineIntroduction(); }
              catch (outlineError) { console.warn("written life outline summary", outlineError); }
              return;
            }
            if (isFormalOnboardingQuestion(savedQuestion)) {
              setScene(1);
              return;
            }
            if (completedTheme) {
              setScene('theme_complete');
            } else {
              setSavedNotice(notice);
              setScene(1);
            }
  };

  async function loadBookSavedAnswerReview(question, expectedAnswerId, isCurrent=()=>true) {
    if (!question || !user?.id || !bookProjectId || question.status !== 'answered') {
      setBookSavedAnswerReview(null);
      return;
    }
    const query=()=>supabaseClient.from('answers')
      .select('id,user_question_id,sequence_order,selected_style,transcript_essay,transcript_edited,transcript_readable,transcript_clean,transcript_raw,snippet,text_revision,meta_json')
      .eq('user_id',user.id).eq('book_project_id',bookProjectId);
    let result=await (expectedAnswerId ? query().eq('id',expectedAnswerId) : query()).eq('user_question_id',question.user_question_id).order('created_at',{ascending:false}).limit(1).maybeSingle();
    if (!result.error && !result.data) result=await query().is('user_question_id',null).eq('sequence_order',question.sequence_order).maybeSingle();
    if(result.error)throw result.error;
    const answer=result.data;
    if (expectedAnswerId && answer?.id !== expectedAnswerId) throw new Error('保存済みの語りを確認できませんでした。');
    if (!answer) throw new Error('保存済みの語りを確認できませんでした。');
    const { data: assets, error: mediaError } = await supabaseClient.from('media_assets')
      .select('id,asset_type,storage_path').eq('answer_id', answer.id)
      .in('asset_type', ['photo', 'audio']).order('created_at');
    if (mediaError) throw mediaError;
    const media = await Promise.all((assets || []).map(async asset => {
      const bucket = asset.asset_type === 'photo' ? 'photos' : 'audio';
      const { data, error: signedError } = await supabaseClient.storage.from(bucket)
        .createSignedUrl(asset.storage_path, 3600);
      if (signedError) throw signedError;
      return { ...asset, url: data.signedUrl };
    }));
    const review = { questionId: question.user_question_id, answer,
      photos: media.filter(item => item.asset_type === 'photo'),
      audio: media.filter(item => item.asset_type === 'audio') };
    if(isCurrent())setBookSavedAnswerReview(review);
    return review;
  };
  const currentBookReview = bookSavedAnswerReview?.questionId === currentQ?.user_question_id ? bookSavedAnswerReview : null;
  const narrationWasReset = currentBookReview?.answer?.meta_json?.narration_reset === true
    && !getSavedBody(currentBookReview.answer) && !currentBookReview.audio.length;

  async function resetQuestionNarration(review) {
    if(resettingNarration || !window.confirm('この問いの文章と録音を確認画面から取り除き、同じ問いを最初から表示します。写真は残ります。語り直しますか？'))return;
    setResettingNarration(true);
    try {
      const {error}=await supabaseClient.rpc('reset_book_question_narration',{
        input_project_id:bookProjectId,input_question_id:review.questionId,input_answer_id:review.answer.id,
        input_text_revision:review.answer.text_revision,input_audio_ids:review.audio.map(asset=>asset.id),
        input_expected_text:{style:review.answer.selected_style,body:review.answer.transcript_edited}
      });
      if(error)throw error;
      const cleared={...review.answer,transcript_edited:null,transcript_readable:null,transcript_clean:null,
        transcript_raw:null,transcript_essay:null,snippet:null,text_revision:Number(review.answer.text_revision)+1,
        meta_json:{...review.answer.meta_json,narration_reset:true}};
      setBookSavedAnswerReview(current=>current?.answer?.id===review.answer.id ? {...current,answer:cleared,audio:[]} : current);
    } catch(error) {
      alert(error?.code==='55000' ? 'ほかの記録や完成済みのBOOKで使われている語りはリセットできません。'
        : ['PT409','40001'].includes(error?.code) ? '語りが更新されました。開き直して内容を確認してください。'
        : '語りをリセットできませんでした。元の文章と録音は残っています。');
    } finally {setResettingNarration(false);}
  }
  async function openIndexedQuestion(question,answerId,origin="question_library",tab="questions") {
    if(!question)return;
    const index=questionsDB.findIndex(row=>row.user_question_id===question.user_question_id);
    if(index<0)return;
    if(hasRestrictedProjectAccess(foundation?.project) && !getFreeTrialQuestions(questionsDB).includes(question)){
      alert('この問いは制作開始後に開けます。');return;
    }
    if(question.status!=='answered' && getActiveOnboardingRitualScene(foundation?.project)){
      setScene(getActiveOnboardingRitualScene(foundation.project));return;
    }
    try {
      if(answerId)await loadBookSavedAnswerReview(question,answerId);
      setIndexEntry({questionId:question.user_question_id,answerId,origin,tab,previousIndex:progress.currentIndex});
      resetVoiceData();setProgress(prev=>({...prev,currentIndex:index}));setScene(1);
    } catch {alert('この語りを読み込めませんでした。一覧からもう一度お試しください。');}
  }
  function leaveIndexedQuestion(){
    if(indexEntry.origin==="question_library")setBookContentsTab(indexEntry.tab);
    setProgress(prev=>({...prev,currentIndex:indexEntry.previousIndex}));setScene(indexEntry.origin);
    setIndexEntry(null);setJustAnswered(null);setBookSavedAnswerReview(null);
  }
  function showSavedBookQuestion(question, written = false) {
    setWritingQuestion(null);
    setBookSavedAnswerReview(null);
    setJustAnswered({questionId:question.user_question_id,written});
    setQuestionsDB(rows=>rows.map(row=>row.user_question_id===question.user_question_id ? {...row,status:'answered'} : row));
    setReviewAttempt(value=>value+1);
    setScene(1);
  }
  const openCarriedAnswer = async (answerId, questionId) => {
    const question = questionsDB.find(item => item.user_question_id === questionId);
    try {
      const review = await loadBookSavedAnswerReview(question, answerId);
      if (!review) throw new Error('保存済みの問いを開けませんでした。');
      setCarriedReview({ question, review, returnScene:scene });
      setScene('carried_answer');
    } catch (error) { alert(error.message || '語りを開けませんでした。'); }
  };
  const stepBookQuestion = async (direction, targetIndex = progress.currentIndex + direction) => {
    const nextIndex = targetIndex;
    const next = questionsDB[nextIndex];
    if (!next || next.onboarding_group !== currentQ.onboarding_group ||
      (Number(currentQ.theme_order) > 0 && next.theme_order !== currentQ.theme_order)) {
      if (direction < 0) setScene(!isFormalOnboardingQuestion(currentQ) && resolvedThemeResumeContext
        ? 'theme_resume' : 0);
      else if (bookBackOriginIndex !== null) {
        setProgress(previous => ({ ...previous, currentIndex: bookBackOriginIndex }));
        setBookBackOriginIndex(null);
        setBookSavedAnswerReview(null);
        setScene(1);
      } else if (currentQ.onboarding_group === 'starting_conversation') {
        setScene('starting_conversation_complete');
      } else if (Number(currentQ.theme_order) > 0) {
        setScene('theme_complete');
      }
      return;
    }
    if (direction < 0 && bookBackOriginIndex === null) setBookBackOriginIndex(progress.currentIndex);
    if (direction > 0 && bookBackOriginIndex !== null && nextIndex >= bookBackOriginIndex)
      setBookBackOriginIndex(null);
    setProgress(previous => ({ ...previous, currentIndex: nextIndex }));
    try { await loadBookSavedAnswerReview(next); }
    catch { setBookSavedAnswerReview(null); alert('前の回答を読み込めませんでした。もう一度お試しください。'); }
    setScene(1);
  };

  const finishOpeningFreeQuestion = async () => {
    setIsInitializing(true);
    try {
      if (!['answered', 'skipped'].includes(currentQ.status)) {
        const target = () => supabaseClient.from('user_questions');
        const { data, error } = await target().update({ status: 'skipped' })
          .eq('id', currentQ.user_question_id).eq('book_project_id', bookProjectId)
          .not('status', 'in', '(answered,skipped)').select('status').maybeSingle();
        if (error) throw error;
        const latest = data || (await target().select('status')
          .eq('id', currentQ.user_question_id).eq('book_project_id', bookProjectId).maybeSingle()).data;
        if (!['answered', 'skipped'].includes(latest?.status)) throw new Error('追加の問いの進捗を更新できませんでした');
        setQuestionsDB(questions => questions.map(q => q.user_question_id === currentQ.user_question_id
          ? { ...q, status: latest.status } : q));
      }
      setOpenedOpeningQuestionId(null);
      setBookBackOriginIndex(null);
      setJustAnswered(null);
      setBookSavedAnswerReview(null);
      setScene('starting_conversation_complete');
    } catch (error) {
      console.error('opening question advance error', error);
      alert('次へ進めませんでした。もう一度お試しください。');
    } finally {
      setIsInitializing(false);
    }
  };

  const refreshBookAnswerPhotos = async (adapter = bookPhotoDraftRef.current) => {
    if (!adapter) throw new Error('写真の保存先を確認できません');
    const photos = await adapter.list();
    if (bookPhotoDraftRef.current === adapter) {
      setBookAnswerPhotos(photos);
      setBookPendingPhoto(adapter.pending);
      setBookPhotoSaveState(adapter.pending ? 'failed' : photos.length ? 'saved' : 'idle');
    }
    return photos;
  };
  const saveBookAnswerPhoto = async (adapter, save) => {
    setBookPhotoSaveState('saving');
    try {
      const result = await save();
      if (bookPhotoDraftRef.current !== adapter) return;
      if (result?.answerId) await loadBookSavedAnswerReview(currentQ, result.answerId);
      await refreshBookAnswerPhotos(adapter);
    } catch (error) {
      if (bookPhotoDraftRef.current === adapter) {
        setBookPendingPhoto(adapter.pending);
        setBookPhotoSaveState('failed');
      }
      throw error;
    }
  };
  const addBookAnswerPhoto = async file => {
    const adapter = bookPhotoDraftRef.current;
    if (!adapter) throw new Error('写真の保存先を確認できません');
    const review = bookSavedAnswerReview?.questionId === bookQuestionId ? bookSavedAnswerReview : null;
    await saveBookAnswerPhoto(adapter, () => review?.answer?.id
      ? adapter.attachToAnswer(file, review.answer.id, review.photos.length)
      : adapter.add(file, bookAnswerPhotos.length));
  };
  const retryBookAnswerPhoto = async () => {
    const adapter = bookPhotoDraftRef.current;
    if (!adapter || bookPhotoSaveState === 'saving') return;
    setBookPhotoRetryError(false);
    try {
      await saveBookAnswerPhoto(adapter, async () => {
        if (!adapter.pending) await adapter.restore();
        return adapter.retry();
      });
    }
    catch { if (bookPhotoDraftRef.current === adapter && adapter.pending) setBookPhotoRetryError(true); }
  };
  const removeBookAnswerPhoto = async photo => {
    const adapter = bookPhotoDraftRef.current;
    if (!adapter || !photo?.id) return;
    setBookPhotoSaveState('saving');
    try { await adapter.remove(photo.id); await refreshBookAnswerPhotos(); }
    catch { setBookPhotoSaveState('failed'); alert('写真を外せませんでした。もう一度お試しください。'); }
  };
  const finishPhotoOnlyBookAnswer = async () => {
    if (!bookPhotoEnabled || bookPhotoSaveState !== 'saved' || bookPhotoFinishing || !bookAnswerPhotos.length) return;
    setBookPhotoFinishing(true);
    try {
      await bookPhotoDraftRef.current.completePhotoOnly(Number(currentQ.sequence_order),
        bookAnswerPhotos.map(photo => photo.id), privateBookAnswer);
      showSavedBookQuestion(currentQ);
    } catch (error) {
      setBookPhotoSaveState('failed');
      if (error?.message?.includes('Written draft must be included')) {
        setBookPhotoSaveState('saved');
        setWritingQuestion(currentQ);
        alert('書きかけの文章があります。文章を確認してから、写真と一緒にこの問いを終えてください。');
      } else {
        alert(error?.message || '写真の回答を確定できませんでした。');
      }
    } finally { setBookPhotoFinishing(false); }
  };

  const resolvedThemeResumeContext = getThemeResumeContext(
    questionsDB,
    progress.currentIndex
  );
  const themeResumeContext =
    scene === "theme_resume" || isProjectOnboardingComplete(foundation?.project)
      ? resolvedThemeResumeContext
      : null;
  const showGlobalHome =
    Boolean(user?.id) &&
    !String(scene).startsWith("support_") &&
    !onboardingSetupScenes.has(scene) &&
    foundation?.project?.onboarding_status === "completed" &&
    scene !== "home" &&
    scene !== 0 &&
    scene !== 1 &&
    scene !== 3 &&
    scene !== "theme_complete" &&
    scene !== "theme_more" &&
    scene !== "theme_intro" &&
    scene !== "theme_resume" &&
    scene !== "theme_memory_request" &&
    scene !== "theme_memory_manager" &&
    scene !== "story_request" &&
    scene !== -1 &&
    scene !== "supporter_invite_received" &&
    scene !== "family_invite_received" &&
    scene !== "gift_received" &&
    scene !== "family_story_invite_flow" &&
    scene !== "family_invite_purchase_success" &&
    scene !== "story_relationship_invite_received" &&
    scene !== "supporter_invite_account_mismatch";
  const showSupportedStoryHeader = Boolean(supportContext) && (
    String(scene).startsWith("support_") ||
    (scene === 'project_role_invite_issue' && roleInviteReturnScene === 'support_project_home')
  );
  const showOwnedBookHeader = Boolean(user?.id && !supportContext && hasFullProjectAccess(foundation?.project)
    && !getDeliveryTokenFromUrl() && [
      'home', 0, 1, 2, 3, 3.5, 4, 6, 'question_library', 'story_pages', 'carried_answer',
      'book_builder', 'bookend_intro', 'bookend_outro', 'photo_story_start', 'end_today',
      'daily_mic_check', 'recording_mic_check', 'starting_conversation_complete', 'hajimari_complete',
      'life_outline_summary', 'life_outline_complete', 'life_outline_recording',
      'theme_guide', 'theme_intro', 'theme_resume', 'theme_complete', 'theme_more',
      'theme_memory_request', 'theme_memory_manager', 'theme_memory_legacy_manager', 'story_request',
      'settings', 'notification_setup', 'sharing_privacy', 'private_story_settings', 'supporter_management',
      'book_participant_roles', 'profile_settings', 'experience_contract_settings',
    ].includes(scene));
  const showBookHeader = showSupportedStoryHeader || showOwnedBookHeader;
  const bookHeaderHome = scene==='home' || scene==='support_project_home';
  const checkBookHeaderReturn = () => {
    const state = bookHeaderGuards.check();
    if (state==='busy' || bookPhotoFinishing || bookPhotoSaveState==='saving' ||
        (scene===3.5 && ['processing','uploading'].includes(voiceData.transcriptionStatus))) return 'busy';
    if (state==='unsaved' || (scene===3.5 && Boolean(voiceData.audioBlob)) ||
        (scene===1 && bookAnswerPhotos.length>0 && !currentBookReview)) return 'unsaved';
    return null;
  };

  const finishReturningHome = (safeRecorded = false) => {
    const hasUnsavedVoice =
      ([2, 3, 4].includes(scene) || (scene === 3.5 && !voiceData.recordingAttemptId)) &&
      (
        voiceData.hasAudio ||
        voiceData.audioBlob ||
        String(voiceData.transcript || "").trim()
      );

    if (
      hasUnsavedVoice && !safeRecorded &&
      !window.confirm("まだ保存していない録音があります。内容を破棄してホームへ戻りますか？")
    ) {
      return;
    }

    resetVoiceData();
    setSupportContext(null);
    setNotificationSetupReturnScene(null);
    setDeliveryToken(null);
    setDeliveryTokenData(null);
    if (getDeliveryTokenFromUrl()) {
      window.history.replaceState(window.history.state, "", withoutDeliveryToken(window.location.href));
    }
    setOpenedOpeningQuestionId(null);
    setPausedBookProjectId(foundation?.project?.id || null);
    setScene("home");
  };
  const returnToHome = () => {
    if (scene === 3.5 && voiceData.transcriptionStatus === 'processing') {
      alert('音声を保存しています。完了するまでお待ちください。');
      return;
    }
    if (scene === 3.5 && voiceData.audioBlob && voiceData.transcriptionFailureStage === 'upload') {
      alert('音声はまだ保存できていません。保存を再試行してから移動してください。');
      return;
    }
    if (recordingExitGuardRef.current) {
      recordingExitGuardRef.current(() => finishReturningHome(true));
      return;
    }
    finishReturningHome();
  };
  const bookQuestionFlow = showBookHeader && hasFullProjectAccess(foundation?.project);
  const legacyBookNeighbors = bookQuestionFlow && questionsDB[progress.currentIndex]
    ? adjacentBookQuestions(questionsDB.map(q => ({ ...q, available:q.is_active !== false && (q.status==='answered' || canWriteStoryQuestion(q)) })), currentQ)
    : null;
  const legacyQuestionNavigation = legacyBookNeighbors && !indexEntry && !writingQuestion ? {
    disabled: bookPhotoSaveState === 'saving' || bookPhotoFinishing,
    onPrevious: legacyBookNeighbors.previous && (()=>void stepBookQuestion(-1,
      questionsDB.findIndex(q=>q.user_question_id===legacyBookNeighbors.previous.user_question_id))),
    nextLabel: isOpeningFreeQuestion(currentQ) ? '次へ→' : undefined,
    onNext: isOpeningFreeQuestion(currentQ) ? finishOpeningFreeQuestion
      : legacyBookNeighbors.next && (()=>void stepBookQuestion(1,
        questionsDB.findIndex(q=>q.user_question_id===legacyBookNeighbors.next.user_question_id))),
  } : null;
  const returnFromBookHeader = () => {
    if (bookHeaderHome) {
      const destination = showSupportedStoryHeader
        ? familyManagedBookHref || familyBookProjectShelfHref(supportContext.project.book_project_id)
        : familyBookShelfHref(foundation.person?.id,foundation.family?.id);
      window.location.assign(destination);
      return;
    }
    if (showSupportedStoryHeader) {
      setSupportReviewEntry(null);
      setSupportQuestionId(null);
      setScene('support_project_home');
      return;
    }
    setWritingQuestion(null);
    if (indexEntry) leaveIndexedQuestion();
    finishReturningHome(true);
  };

  return (
    <BookHeaderGuards.Provider value={showBookHeader ? bookHeaderGuards.register : null}>
    <BookQuestionFlow.Provider value={bookQuestionFlow}>
    <div className={`app-container app-container--book-light ${scene === "family_invite_received" ? "app-container--family-invitation" : ""} ${TRIAL_CONVERSION_ENABLED && scene === "trial_complete" ? "app-container--trial-conversion" : ""} ${["onboarding_preferences", "notification_setup", "sharing_setup"].includes(scene) ? "app-container--desktop-setup" : ""} ${showBookHeader ? "app-container--supported-story" : ""}`}>
      <PersistentStorySkyBackdrop active={QUESTION_BACKGROUND === "sky" && (scene === 1 || scene === 3)} />
      {showBookHeader && <SupporterContextFrame
        key={scene}
        headerOnly
        compactQuestion={[1,3,3.5,'carried_answer','support_recording_assist'].includes(scene)}
        name={showSupportedStoryHeader ? supportContext.project.subject_name : user?.name}
        role={showSupportedStoryHeader ? supportContext.project.support_role : 'subject'}
        returnDestination={bookHeaderHome ? '家族アプリ' : 'BOOKホーム'}
        bookExitConfirmation
        confirmBeforeReturn={scene==='book_builder' || scene==='support_book_builder'}
        checkBeforeReturn={checkBookHeaderReturn}
        onReturn={returnFromBookHeader}
      />}
      {showGlobalHome && !showBookHeader && (
        <button
          type="button"
          onClick={returnToHome}
          className="fixed right-[max(1rem,calc((100vw-600px)/2+1rem))] top-[calc(env(safe-area-inset-top)+0.75rem)] z-[70] w-10 h-10 rounded-full border border-white/10 bg-[#0f172a]/80 backdrop-blur-md flex items-center justify-center"
          aria-label="ホームへ戻る"
        >
          <Home size={18} className="text-white/62" strokeWidth={1.7} />
        </button>
      )}
      {savedNotice && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] z-[90] flex justify-center px-6">
          <p className="rounded-full border border-white/10 bg-slate-950/90 px-5 py-3 text-sm text-white/62 shadow-2xl backdrop-blur-md">
            ✓ {savedNotice}
          </p>
        </div>
      )}
      {!recordingRecoveryDismissed && (recoverableRecordings.length > 0 || localRecordingDrafts.length > 0)
        && !writingQuestion && ![-1, 3, 3.5, 'story_pages'].includes(scene) && (
        <div role="status" className="fixed inset-x-4 bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-[95] mx-auto max-w-xl rounded-2xl border border-white/20 bg-[#172337] p-5 text-white shadow-2xl">
          <p className="text-lg">{recoverableRecordings[0]?.deferred_at ? '文字起こし待ちの声があります' : '保存途中の声があります'}</p>
          <p className="text-sm text-white/65 mt-2">同じ録音で、文字起こしと保存を再開できます。</p>
          {recordingRecoveryError && <p role="alert" className="mt-2 text-amber-200 text-sm">{recordingRecoveryError}</p>}
          <button type="button" onClick={() => {
            if (recoverableRecordings[0]) void resumeStagedRecording(recoverableRecordings[0]);
            else if (localRecordingDrafts[0]) void resumeLocalRecording(localRecordingDrafts[0]);
          }}
            disabled={recordingRecoveryBusy} className="mt-4 w-full min-h-12 rounded-xl bg-white text-slate-900 disabled:opacity-40">
            {recordingRecoveryBusy ? '準備しています…' : recoverableRecordings[0]?.deferred_at ? '文字起こしを再開する' : '声の保存を再開する'}
          </button>
          <button type="button" onClick={() => setRecordingRecoveryDismissed(true)}
            className="mt-2 w-full min-h-11 text-white/60">あとで</button>
        </div>
      )}
      {scene === -1 && (
        <Scene_Login
          giftPreview={giftClaimPreview}
          familyInvitePreview={familyInvitePreview}
          onLogin={async (u) => {
            setIsInitializing(true);
            try {
              setUser(u);
              if (await openGiftPurchaseReceipt(u)) return;

const resumeSelection = await checkOwnBookResume(u.id).catch(() => ({ failed:true }));
if (resumeSelection?.failed) { setScene('book_resume_unavailable'); return; }
if (resumeSelection?.href) return;
const unstartedConnections = resumeSelection ? null : await loadUnstartedConnections(u.id);
if (unstartedConnections && getCheckoutReturnFromUrl().status !== 'success' && !purchaseSelection && !guestTrialClaimRequested() && !pendingGuestTrialProject()) {
  enterUnstartedConnections(u, unstartedConnections);
  return;
}

const foundationData = await ensureUserFoundation(u.id, u, resumeSelection?.projectId);

let questionSet = await loadUserQuestionSet(
  u.id,
  foundationData
);
if (guestTrialClaimRequested() || pendingGuestTrialProject() === foundationData.project?.id) {
  try {
    const claimed = await connectGuestTrialPurchase(foundationData.project);
    if (claimed) questionSet = await loadUserQuestionSet(u.id, foundationData);
  } catch (claimError) {
    setFoundation(foundationData);
    setGuestClaimError(claimError?.message || '無料3問を引き継げませんでした。');
    setScene('guest_claim_error');
    return;
  }
}

let refreshedFoundationData = await ensureUserFoundation(
  u.id,
  u,
  resumeSelection?.projectId
);

const loginGiftClaimToken = getGiftClaimTokenFromUrl();
let loginGiftPreview = null;
if (loginGiftClaimToken && refreshedFoundationData?.project?.id) {
  loginGiftPreview = await loadGiftClaimPreview(loginGiftClaimToken);
  setGiftClaimPreview(loginGiftPreview);
}

const loginFamilyInviteToken = getFamilyInviteTokenFromUrl();
let loginFamilyInvitePreview = familyInvitePreview;
if (loginFamilyInviteToken) {
  loginFamilyInvitePreview = await loadFamilyInvitePreview(loginFamilyInviteToken);
  setFamilyInvitePreview(loginFamilyInvitePreview);
}

const notificationData = await loadNotificationPreference(
  u.id,
  refreshedFoundationData?.project?.id || null
);

const sharingPreferenceData = await loadStorySharingPreference(
  refreshedFoundationData?.project?.id
);

setNotificationPref(notificationData || null);
setSharingPreference(sharingPreferenceData);

setQuestionsDB(questionSet);

const currentIndex = getAuthenticatedQuestionIndex(
  questionSet,
  refreshedFoundationData?.project,
  u
);

const activeFoundationData = await ensureLifeOutlineReviewPhase({
  foundationData: refreshedFoundationData,
  questionSet,
  currentIndex
});

const loadedTrialRetention = hasRestrictedProjectAccess(activeFoundationData?.project)
  && !isFamilyGiftTrialMode(activeFoundationData?.project)
  ? await loadFreeTrialRetention(activeFoundationData?.project?.id)
  : null;
setTrialRetention(loadedTrialRetention);

setFoundation(activeFoundationData);
setCompletedThemeOrder(
  Number(activeFoundationData?.project?.theme_experience_state?.pending_transition_order) || null
);

setProgress({
  currentIndex,
  total: questionSet.length
});

let nextScene = getInitialSceneForProject({
  project: activeFoundationData?.project,
  notificationPref: notificationData || null,
  sharingPreference: sharingPreferenceData
});

nextScene = getCommercialEntryScene({
  project: activeFoundationData?.project,
  questionSet,
  defaultScene: nextScene
});

nextScene = getThemeResumeEntryScene({
  defaultScene: nextScene,
  project: activeFoundationData?.project,
  questionSet,
  currentIndex
});

nextScene = await getGiftThreeEntryScene(activeFoundationData?.project, questionSet) ?? nextScene;

if (getCheckoutReturnFromUrl().status === "cancelled" && getCheckoutReturnFromUrl().familyInvitationId) {
  nextScene = "home";
}

if (
  getEntryModeFromUrl() === "login" &&
  !u?.__isNewProfile
) {
  nextScene = "home";
}

if (loginGiftClaimToken && (loginGiftPreview?.valid || loginGiftPreview?.claimed)) {
  nextScene = "gift_received";
}

if (loginFamilyInviteToken && (loginFamilyInvitePreview?.valid || loginFamilyInvitePreview?.claimed)) {
  nextScene = "family_invite_received";
}

const [supportedStoryProjects, pendingInvites, pendingRelationshipInvites, sentFamilyStories, receivedFamilyStory] = await Promise.all([
  loadSupportedStoryProjects(),
  loadPendingSupporterInvites(),
  loadPendingStoryRelationshipInvites(),
  loadSentFamilyInvitations(),
  loadReceivedFamilyInvitation(activeFoundationData?.project?.id)
]);

const supporterInviteReference = getSupporterInviteReferenceFromUrl();
const targetedSupporterInviteId =
  supporterInviteReference && supporterInviteReference !== "1"
    ? supporterInviteReference
    : null;
const orderedPendingInvites = targetedSupporterInviteId
  ? [...pendingInvites].sort((a, b) =>
      Number(b.invite_id === targetedSupporterInviteId) -
      Number(a.invite_id === targetedSupporterInviteId)
    )
  : pendingInvites;

setSupportedProjects(supportedStoryProjects);
setPendingSupporterInvites(orderedPendingInvites);
setPendingStoryRelationshipInvites(pendingRelationshipInvites);
setSentFamilyInvitations(sentFamilyStories);
setReceivedFamilyInvitation(receivedFamilyStory);

let sceneAfterInvite = resolveOnboardingRitualEntryScene(nextScene, activeFoundationData?.project);
if (isFreeTrialExpired(loadedTrialRetention)
  && getCheckoutReturnFromUrl().status !== "success") {
  sceneAfterInvite = "trial_expired";
}
if (purchaseSelection && getEntryModeFromUrl() === 'purchase') sceneAfterInvite = 'purchase_start';
if (getProjectRoleInviteTokenFromUrl()) {
  setScene('role_invite_received');
  return;
}

            if (!purchaseSelection && isBetaMode() && !loginFamilyInviteToken && u?.__isNewProfile && u?.id) {
              const betaIntroSeenKey = getBetaIntroSeenKey(u.id);

              if (localStorage.getItem(betaIntroSeenKey) !== "1") {
                sceneAfterInvite = "beta_intro";
              }
            }

            if (
              !purchaseSelection && targetedSupporterInviteId &&
              !orderedPendingInvites.some(
                invite => invite.invite_id === targetedSupporterInviteId
              ) &&
              !loginFamilyInviteToken
            ) {
              setPostSupporterInviteScene(sceneAfterInvite);
              setScene("supporter_invite_account_mismatch");
              return;
            }

            if (!purchaseSelection && pendingRelationshipInvites.length > 0 && !loginFamilyInviteToken) {
              setPostSupporterInviteScene(sceneAfterInvite);
              setScene("story_relationship_invite_received");
              return;
            }

            if (!purchaseSelection && orderedPendingInvites.length > 0 && !loginFamilyInviteToken) {
              setPostSupporterInviteScene(sceneAfterInvite);
              setHasAcceptedSupporterInvite(false);
              setScene("supporter_invite_received");
              return;
            }

            setScene(sceneAfterInvite);

            } finally {
              setIsInitializing(false);
            }
          }}
        />
      )}

      {scene === "purchase_start" && (
        COMMERCE_V2_ENABLED ? (
          purchaseSelection ? <CommerceV2Purchase client={supabaseClient} projectId={foundation?.project?.id}
            projectAccessStatus={foundation?.project?.access_status}
            phase="review" initialSelection={purchaseSelection}
            onCompleted={finishGiftCheckoutAsPaid}
            initialOrderType={purchaseSelection?.purchaseFor || purchaseFor}
            familyInvitation={commerceV2Invitation || (
              receivedFamilyInvitation && ['awaiting_payment', 'continuation_awaiting_payment', 'trial_completed'].includes(receivedFamilyInvitation.status)
                ? receivedFamilyInvitation : null
            )}
            onTryFree={() => {
              replaceCommercialEntryUrl("trial");
              setScene(isFreeTrialExpired(trialRetention)
                ? "trial_expired"
                : hasCompletedFreeTrial(questionsDB) ? "trial_complete" : 0);
            }} /> : <PurchaseSelectionEntry client={supabaseClient} projectId={foundation?.project?.id}
              onBack={() => {
                const url = new URL(window.location.href);
                if (guestTrialClaimRequested(url.search)) {
                  window.location.assign(guestTrialReturnUrl(url.search));
                  return;
                }
                url.searchParams.delete('entry');
                url.searchParams.delete('purchase_review');
                window.history.replaceState({}, '', url);
                setScene('home');
              }}
              projectAccessStatus={foundation?.project?.access_status}
              initialOrderType={purchaseFor}
              familyInvitation={commerceV2Invitation || receivedFamilyInvitation}
              onTryFree={() => {
                replaceCommercialEntryUrl("trial");
                setScene(isFreeTrialExpired(trialRetention)
                  ? "trial_expired"
                  : hasCompletedFreeTrial(questionsDB) ? "trial_complete" : 0);
              }} />
        ) :
        <Scene_PurchaseStart
          initialOrderType={purchaseFor}
          familyInvitation={receivedFamilyInvitation}
          checkoutWasCancelled={getCheckoutReturnFromUrl().status === "cancelled"}
          status={purchaseStatus}
          error={purchaseError}
          onPurchase={options => startPurchase({
            ...options,
            familyInvitationId: options?.orderType === "self"
              ? receivedFamilyInvitation?.id || null
              : options?.familyInvitationId || null
          })}
          onReopenCheckout={reopenCheckout}
          onTryFree={() => {
            setPurchaseStatus("idle");
            setPurchaseError("");
            replaceCommercialEntryUrl("trial");
            setScene(isFreeTrialExpired(trialRetention)
              ? "trial_expired"
              : hasCompletedFreeTrial(questionsDB) ? "trial_complete" : 0);
          }}
        />
      )}

      {scene === 'guest_claim_error' && <section className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col justify-center px-7 py-12 text-center text-white">
        <h1 className="text-2xl">無料3問の引き継ぎを確認しています</h1>
        <p role="alert" className="mt-7 leading-loose text-white/70">{guestClaimError}</p>
        <button type="button" className="mt-10 rounded-full bg-[#e8e4d8] px-6 py-4 text-[#152336]"
          onClick={() => window.location.reload()}>もう一度試す</button>
        <a href={guestTrialReturnUrl()} className="mt-6 text-sm text-white/65 underline">無料3問の語りに戻る</a>
      </section>}

      {scene === "trial_expired" && (
        <section className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col justify-center px-7 py-12 text-white">
          <p className="mb-5 text-sm tracking-[0.18em] text-white/50">無料体験</p>
          <h1 className="text-3xl leading-relaxed">前回の語りの保存期間が終わりました。</h1>
          <p className="mt-6 text-base leading-loose text-white/70">
            もう一度、3つの問いに答えてみませんか。新しく残した内容は、最後に回答を保存した日から{freeTrialRetentionDays(trialRetention)}日間保存されます。
          </p>
          {trialRestartError && <p role="alert" className="mt-5 text-sm text-rose-200">{trialRestartError}</p>}
          <button type="button" disabled={trialRestarting}
            className="mt-9 min-h-14 rounded-full bg-[#e8e4d8] px-6 text-[#152336] disabled:opacity-50"
            onClick={() => restartFreeTrial({ confirmReplace: false })}>もう一度、3問に答える</button>
          <button type="button" className="mt-5 min-h-12 text-sm text-white/65 underline underline-offset-4"
            onClick={() => setScene('purchase_start')}>本編から始める</button>
        </section>
      )}

      {scene === 'gift_three_existing' && (
        <section className="mx-auto flex min-h-[70vh] w-full max-w-lg flex-col justify-center px-7 py-12 text-white">
          <h1 className="text-3xl leading-relaxed">このアカウントでは、すでに作品を制作しています。</h1>
          <p className="mt-6 text-base leading-loose text-white/70">三つの問いを受け取る方ご自身のアカウントで始めてください。このアカウントの語りが贈り主へ共有されることはありません。</p>
          <button type="button" className="mt-9 min-h-14 rounded-full bg-[#e8e4d8] px-6 text-[#152336]"
            onClick={async () => { await supabaseClient.auth.signOut({ scope: 'local' }); location.assign(`/gift-three-questions.html?gift_three=${encodeURIComponent(getGiftThreeTokenFromUrl())}`); }}>
            別のアカウントで始める
          </button>
          <button type="button" className="mt-5 min-h-12 text-sm text-white/65 underline underline-offset-4"
            onClick={() => location.assign('/?app=1')}>自分のホームへ戻る</button>
        </section>
      )}

      {scene === "trial_complete" && getEntryModeFromUrl() === 'trial' && new URLSearchParams(location.search).has('gift_three') && (
        <TrialCompletionConnected
          client={supabaseClient}
          photos={bookAnswerPhotos}
          photoSaveState={bookPhotoSaveState}
          onPhotoRetry={retryBookAnswerPhoto}
          onPhotoRemove={removeBookAnswerPhoto}
          onPhoto={() => { setWritingQuestion(null); setBookPhotoCorrectionOpen(true); }}
          project={foundation?.project}
          person={foundation?.person}
          questions={getFreeTrialQuestions(questionsDB)}
          purchaseFor={purchaseFor}
          paid={hasFullProjectAccess(foundation?.project)}
          giftThreeToken={new URLSearchParams(location.search).get('gift_three')}
          retentionDays={freeTrialRetentionDays(trialRetention)}
        />
      )}

      {scene === "trial_complete" && (getEntryModeFromUrl() !== 'trial' || !new URLSearchParams(location.search).has('gift_three')) && (
        <>
        {trialRetention?.expires_at && trialRetention.status !== 'handed_off' && (
          <p className="mx-auto w-full max-w-lg px-6 pt-5 text-center text-[0.9375rem] leading-[1.7] text-white/78">
            残した内容は{freeTrialExpiryLabel(trialRetention)}まで保存されています。
          </p>
        )}
        {FREE_TRIAL_RETENTION_ENABLED && trialRetention?.status === 'active' && (
          <button type="button" className="mx-auto block min-h-11 px-6 text-[0.9375rem] text-white/78 underline underline-offset-4"
            disabled={trialRestarting} onClick={() => restartFreeTrial()}>
            最初から3問に答え直す
          </button>
        )}
        {trialRestartError && <p role="alert" className="mx-auto max-w-lg px-6 text-center text-sm text-rose-200">{trialRestartError}</p>}
        <Scene_TrialComplete
          key={`${user?.id}:${foundation?.project?.id}:${foundation?.project?.subject_person_id}`}
          client={supabaseClient}
          project={foundation?.project}
          person={foundation?.person}
          questions={getFreeTrialQuestions(questionsDB)}
          purchaseFor={purchaseFor}
          paid={hasFullProjectAccess(foundation?.project)}
          onInvite={() => setScene("trial_parent_invite")}
          onContracts={() => setScene("experience_contract_settings")}
          status={purchaseStatus}
          error={purchaseError}
          familyInvitation={receivedFamilyInvitation}
          onPurchase={async options => {
            if (options?.orderType) {
              return startPurchase({ ...options, checkoutWindow: null });
            }
            if (options?.resumePaid || receivedFamilyInvitation?.offer_type === "full_gift" || hasFullProjectAccess(foundation?.project)) {
              try {
                await confirmExperienceBoundary(foundation.project.id, "paid");
                const nextPreferences = {
                  ...(foundation?.project?.onboarding_preferences || {}),
                  family_start_mode: "full",
                  family_trial_preview_completed_at: new Date().toISOString()
                };
                const { data: updatedProject, error: updateError } = await supabaseClient
                  .from("book_projects")
                  .update({ onboarding_preferences: nextPreferences })
                  .eq("id", foundation.project.id)
                  .select("*")
                  .single();
                if (updateError) throw updateError;
                setFoundation(previous => ({ ...previous, project: updatedProject }));
                const url = new URL(window.location.href);
                url.searchParams.delete("entry");
                url.searchParams.set("app", "1");
                window.history.replaceState({}, "", url.toString());
                setScene(paidOnboardingCheckpoint(updatedProject, questionsDB, { notificationPref, sharingPreference }) ?? getInitialSceneForProject({
                  project: updatedProject, notificationPref, sharingPreference
                }));
              } catch (continueError) {
                console.error("family gift trial continue error", continueError);
                setPurchaseError("続きを開けませんでした。少し時間をおいて、もう一度お試しください。");
                if (TRIAL_CONVERSION_ENABLED) throw new Error("続きを開けませんでした。開始を取り消した場合は、このまま戻れます。");
              }
              return;
            }
            setPurchaseFor("self");
            setPurchaseStatus("idle");
            setPurchaseError("");
            setScene("purchase_start");
          }}
          onFinish={() => window.location.assign("/")}
        />
        </>
      )}

      {scene === "purchase_success" && (
        <Scene_PurchaseSuccess
          hasTrial={hasCompletedFreeTrial(questionsDB)}
          onContinue={() => {
            setPurchaseStatus("idle");
            const checkpoint = paidOnboardingCheckpoint(foundation?.project, questionsDB, { notificationPref, sharingPreference });
            if (checkpoint !== null) { setScene(checkpoint); return; }
            if (hasCompletedFreeTrial(questionsDB)) {
              setScene(getInitialSceneForProject({
                project: foundation?.project,
                notificationPref,
                sharingPreference
              }));
              return;
            }
            setScene("onboarding_overview");
          }}
        />
      )}

      {scene === "staff_contact_waiting" && (
        <Scene_StaffContactWaiting projectId={foundation?.project?.id} preparing={foundation?.project?.interviewPreparing} />
      )}

      {scene === "gift_purchase_success" && (
        <Scene_GiftPurchaseSuccess
          order={purchaseResult?.order}
          gift={purchaseResult?.gift}
          familyManaged={purchaseResult?.familyManaged}
          onStartManaged={async () => {
            if (!purchaseResult?.gift?.claim_token || !purchaseResult?.order?.id || !user?.id) throw new Error('購入内容を確認できませんでした');
            const storageKey = `tateyoko:gift-managed-creation:${purchaseResult.order.id}`;
            let creationKey = window.localStorage.getItem(storageKey);
            if (!creationKey) {
              creationKey = crypto.randomUUID();
              window.localStorage.setItem(storageKey, creationKey);
            }
            const created = await createChildLedFamilyStory({
              subjectName: purchaseResult.gift.recipient_name,
              relationshipLabel: 'parent', creationKey
            });
            if (!created?.book_project_id) throw new Error('作品を作成できませんでした');
            const { error: claimError } = await supabaseClient.rpc('claim_family_managed_gift', {
              input_claim_token: purchaseResult.gift.claim_token,
              input_book_project_id: created.book_project_id,
              input_subject_consent: true
            });
            if (claimError) throw claimError;
            const projects = await loadSupportedStoryProjects();
            const selected = projects.find(project => project.book_project_id === created.book_project_id);
            if (!selected) throw new Error('作品を開けませんでした');
            window.localStorage.removeItem(pendingManagedGiftKey);
            clearCommercePurchaseIntent(window.localStorage);
            window.location.replace(familyBookProjectShelfHref(selected.book_project_id));
          }}
          onFinish={() => {
            if (!purchaseResult?.familyManaged) clearCommercePurchaseIntent(window.localStorage);
            setPurchaseStatus("idle");
            setPurchaseResult(null);
            window.location.assign("/");
          }}
        />
      )}

      {scene === "family_invite_purchase_success" && (
        <Scene_FamilyInvitePurchaseSuccess
          onFinish={() => {
            setPurchaseStatus("idle");
            setPurchaseResult(null);
            setScene("home");
          }}
        />
      )}

      {scene === "gift_received" && (
        <Scene_GiftReceived
          preview={giftClaimPreview}
          onContinue={async () => {
            const giftToken = getGiftClaimTokenFromUrl();
            if (!giftToken || !foundation?.project?.id || !user?.id) {
              throw new Error("贈りものを確認できませんでした。");
            }
            let targetProjectId = foundation.project.id;
            if (!giftClaimPreview?.claimed && (foundation.project.access_status !== 'trial' || foundation.project.commerce_order_id)) {
              const savedKey = `tateyoko:gift-recipient-project:${giftToken.slice(0, 16)}`;
              const savedProjectId = window.localStorage.getItem(savedKey);
              if (savedProjectId) {
                const { data: savedProject } = await supabaseClient.from('book_projects')
                  .select('id').eq('id', savedProjectId).eq('owner_user_id', user.id)
                  .eq('access_status', 'trial').is('commerce_order_id', null).maybeSingle();
                if (savedProject?.id) targetProjectId = savedProject.id;
              }
              if (targetProjectId === foundation.project.id) {
                const defaultQuestionSet = await getDefaultQuestionSet();
                const { data: newProject, error: newProjectError } = await supabaseClient
                  .from('book_projects').insert({
                    family_id: foundation.family.id, owner_user_id: user.id,
                    subject_person_id: foundation.person.id, project_type: 'koebook',
                    title: `${foundation.person.display_name}さんのたて糸♾️よこ糸`,
                    status: 'active', base_question_set_id: defaultQuestionSet.id,
                    onboarding_status: 'not_started'
                  }).select('id').single();
                if (newProjectError) throw newProjectError;
                targetProjectId = newProject.id;
                window.localStorage.setItem(savedKey, targetProjectId);
              }
            }
            const claim = await claimGiftForProject(giftToken, targetProjectId);
            targetProjectId = claim?.project_id || targetProjectId;
            const refreshedFoundation = await ensureUserFoundation(user.id, user, targetProjectId);
            const refreshedQuestions = await loadUserQuestionSet(user.id, refreshedFoundation);
            setFoundation(refreshedFoundation);
            setQuestionsDB(refreshedQuestions);
            setProgress({
              currentIndex: Math.max(getAuthenticatedQuestionIndex(refreshedQuestions, refreshedFoundation.project, user), 0),
              total: refreshedQuestions.length
            });
            window.localStorage.setItem(`tateyoko:active-book-project:${user.id}`, targetProjectId);
            window.localStorage.removeItem(`tateyoko:gift-recipient-project:${giftToken.slice(0, 16)}`);
            const url = new URL(window.location.href);
            url.searchParams.delete("gift");
            url.searchParams.delete("entry");
            url.searchParams.delete("purchase_for");
            window.history.replaceState({}, "", url.toString());
            setScene(paidOnboardingCheckpoint(refreshedFoundation.project, refreshedQuestions, {
              notificationPref, sharingPreference
            }) ?? getInitialSceneForProject({
              project: refreshedFoundation.project, notificationPref, sharingPreference
            }));
          }}
        />
      )}

      {scene === "family_invite_received" && (
        <Scene_FamilyInvitationReceived
          preview={familyInvitePreview}
          onContinue={async ({ acceptSupport, startMode = "trial" }) => {
            const claimToken = getFamilyInviteTokenFromUrl();
            if (!claimToken || !foundation?.project?.id || !user?.id) {
              throw new Error("家族招待を確認できませんでした。");
            }
            const { data: claim, error: claimError } = await supabaseClient.rpc("claim_family_story_invitation", {
              input_claim_token: claimToken,
              input_book_project_id: foundation.project.id,
              input_accept_support: Boolean(acceptSupport)
            });
            if (claimError || !claim?.success) throw new Error(claimError?.message || "招待を受け取れませんでした");

            const { data: claimedProject, error: claimedProjectError } = await supabaseClient
              .from("book_projects")
              .select("onboarding_preferences")
              .eq("id", foundation.project.id)
              .single();
            if (claimedProjectError) throw claimedProjectError;
            const { error: startModeError } = await supabaseClient
              .from("book_projects")
              .update({
                onboarding_preferences: {
                  ...(claimedProject?.onboarding_preferences || {}),
                  family_start_mode: startMode
                }
              })
              .eq("id", foundation.project.id);
            if (startModeError) throw startModeError;

            if (familyInvitePreview?.offer_type === "full_gift" && familyInvitePreview?.gift_claim_token) {
              await claimGiftForProject(familyInvitePreview.gift_claim_token, foundation.project.id);
            }

            const refreshedFoundation = await ensureUserFoundation(user.id, user);
            setFoundation(refreshedFoundation);
            setReceivedFamilyInvitation(await loadReceivedFamilyInvitation(refreshedFoundation?.project?.id));
            const url = new URL(window.location.href);
            url.searchParams.delete("family_invite");
            url.searchParams.delete("gift");
            url.searchParams.set("app", "1");
            if (familyInvitePreview?.offer_type !== "full_gift" || startMode === "trial") {
              url.searchParams.set("entry", "trial");
            } else {
              url.searchParams.delete("entry");
            }
            window.history.replaceState({}, "", url.toString());
            setScene(0);
          }}
        />
      )}

      {scene === "token_auth" && (
        <Scene_TokenAuthRequired
          token={deliveryToken}
          tokenData={deliveryTokenData}
          accountMismatch={deliveryAccountMismatch}
          onAuthenticated={continueAfterTokenAuth}
          onInvalid={() => {
            window.location.assign(withoutDeliveryToken(window.location.href));
          }}
        />
      )}

      {scene === "token_invalid" && (
        <Scene_TokenInvalid
          issue={deliveryLinkIssue}
          onRetry={() => window.location.reload()}
          onBack={() => {
            setAccessMode("session");
            setDeliveryToken(null);
            setDeliveryTokenData(null);
            window.location.assign(withoutDeliveryToken(window.location.href));
          }}
        />
      )}

      {scene === "beta_intro" && (
        <Scene_BetaIntro
          onNext={() => {
            if (user?.id) {
              localStorage.setItem(getBetaIntroSeenKey(user.id), "1");
            }

            setScene(getInitialSceneForProject({
              project: foundation?.project,
              notificationPref,
              sharingPreference
            }));
          }}
        />
      )}

      {scene === "onboarding_overview" && (
        <Scene_OnboardingOverview
          onNext={async () => {
            try { await confirmExperienceBoundary(foundation.project.id, "paid"); setScene("onboarding_pace"); }
            catch (error) { alert(error.message || "開始できませんでした。"); }
          }}
        />
      )}

      {scene === "onboarding_pace" && (
        <Scene_OnboardingPace
          onNext={async () => {
            try {
              setIsInitializing(true);
              const firstConversationIndex = questionsDB.findIndex(
                question => question?.onboarding_group === "starting_conversation"
              );
              const firstConversationQuestion = questionsDB[firstConversationIndex] || null;

              const { data: updatedProject, error } = await supabaseClient
                .from("book_projects")
                .update({
                  onboarding_overview_completed_at: new Date().toISOString(),
                  onboarding_status: "in_progress",
                  onboarding_ritual_step: "starting_conversation",
                  current_onboarding_user_question_id:
                    firstConversationQuestion?.user_question_id || null
                })
                .eq("id", foundation?.project?.id)
                .select()
                .single();

              if (error) throw error;

              setFoundation(prev => ({
                ...prev,
                project: updatedProject
              }));

              if (firstConversationQuestion) {
                await supabaseClient
                  .from("profiles")
                  .update({ current_sequence: firstConversationQuestion.sequence_order })
                  .eq("id", user.id);
                setProgress(previous => ({
                  ...previous,
                  currentIndex: firstConversationIndex
                }));
              }
              setScene(0);
            } catch (error) {
              console.error("onboarding overview completion error", error);
              alert("初回の準備を完了できませんでした。");
            } finally {
              setIsInitializing(false);
            }
          }}
        />
      )}

      {scene === "onboarding_preferences" && (
        <Scene_OnboardingPreferences
          key={foundation?.project?.id}
          projectId={foundation?.project?.id}
          initialValue={foundation?.project?.onboarding_preferences}
          completedAt={foundation?.project?.onboarding_preferences_completed_at}
          onDraftChange={saveOnboardingPreferencesDraft}
          onComplete={saveOnboardingPreferences}
        />
      )}

      {scene === "starting_conversation_complete" && (
        <BookChapterEnd client={supabaseClient} projectId={foundation?.project?.id}
          current={{group:'starting_conversation'}} questions={supportedQuestions(questionsDB)}
          onContinue={openThemeGuideAfterConversation} onBack={async()=>{
            const last=questionsDB.filter(q=>q.onboarding_group==='starting_conversation').at(-1);
            if(!last)return;
            const review=await loadBookSavedAnswerReview(last);
            setBookSavedAnswerReview(review);
            setProgress(p=>({...p,currentIndex:questionsDB.indexOf(last)}));setScene(1);
          }} onOpenExtra={async id=>{
            const rows=await loadUserQuestionSet(user.id,foundation);
            const index=rows.findIndex(q=>q.user_question_id===id);
            if(index<0)throw Error('Question unavailable');
            const review = await loadBookSavedAnswerReview(rows[index]);
            setOpenedOpeningQuestionId(id);
            setQuestionsDB(rows);setProgress({total:rows.length,currentIndex:index});
            resetVoiceData();setBookSavedAnswerReview(review);setScene(1);
          }}/>
      )}


      {scene === "theme_guide" && (
        <Scene_ThemeGuide
          themes={activeStoryThemes}
          onContinue={completeThemeGuide}
        />
      )}

      {scene === "hajimari_complete" && (
        <Scene_HajimariComplete themeCount={activeStoryThemes.length}
          onContinue={openFirstThemeIntroduction}
          hasTrialStories={TRIAL_CARRY_CHOICE_ENABLED && foundation?.project?.has_childhood_trial_stories === true}
        />
      )}

      {scene === "theme_intro" && foundation?.project?.onboarding_status !== "completed" && (
        <Scene_ThemeIntro
          theme={activeStoryThemes[0]}
          isFirstTheme
          carriedTrial={{ client: supabaseClient, userId: user?.id, projectId: foundation?.project?.id }}
          onReviewCarriedTrial={openCarriedAnswer}
          notificationLabel={formatNextNotificationLabel(notificationPref, new Date(), Boolean(user?.email))}
          onChangeDelivery={() => {
            setNotificationSetupReturnScene("theme_intro");
            setScene("notification_setup");
          }}
          onWait={() => leaveLifeOutlineMilestone({ continueNow: false })}
          onContinue={() => leaveLifeOutlineMilestone({ continueNow: true })}
        />
      )}

      {scene === "theme_resume" && themeResumeContext && (
        <Scene_ThemeResume
          theme={themeResumeContext.theme}
          questionNumber={themeResumeContext.questionNumber}
          carriedTrial={{ client: supabaseClient, userId: user?.id, projectId: foundation?.project?.id }}
          onReviewCarriedTrial={openCarriedAnswer}
          onResume={resumeThemeQuestion}
          onHome={returnToHome}
        />
      )}

      {scene === "setup_intro" && (
        <Scene_SetupIntro
          onNext={() => setScene("story_theme_setup")}
        />
      )}

      {scene === "story_theme_setup" && (
        <Scene_StoryThemeSetup
          user={user}
          onComplete={(updatedProfile) => {
            if (updatedProfile) {
              setUser(prev => ({
                ...prev,
                ...updatedProfile,
                name: updatedProfile?.display_name || updatedProfile?.name || prev?.name || "あなた"
              }));
            }

            setScene("supporter_invite");
          }}
        />
      )}

      {scene === "supporter_invite" && (
        <Scene_SupporterInvite
          user={user}
          foundation={foundation}
          sharingPreference={sharingPreference}
          onInviteLink={() => { setRoleInviteProjectId(foundation?.project?.id); setRoleInviteReturnScene('supporter_invite'); setScene('project_role_invite_issue'); }}
          onComplete={() => setScene("notification_setup")}
        />
      )}

      {scene === "sharing_setup" && (showNenrinSharing ?
        <BookNenrinSharing key={sharingSubject} client={supabaseClient} personId={sharingSubject}
          onUnavailable={setLegacySharingPerson}
          onSave={async (scope, groups) => {
            await saveBookNenrinAudience(scope, groups);
            if (!await finishInitialBookSharing(scope === "tree" ? "family" : "private")) {
              throw new Error("Unable to finish sharing setup");
            }
          }}/> :
        <Scene_SharingSetup
          key={foundation?.project?.id}
          projectId={foundation?.project?.id}
          initialScope={foundation?.project?.onboarding_preferences?.sharing_scope_draft || sharingPreference?.live_scope || "family"}
          onScopeChange={scope => saveOnboardingPreferencesDraft({ sharing_scope_draft: scope })}
          onComplete={finishInitialBookSharing}
        />
      )}

      {scene === "supporter_invite_initial" && (
        <Scene_SupporterInvite
          user={user}
          foundation={foundation}
          sharingPreference={sharingPreference}
          isInitialSetup
          onInviteLink={() => { setRoleInviteProjectId(foundation?.project?.id); setRoleInviteReturnScene('supporter_invite_initial'); setScene('project_role_invite_issue'); }}
          onSharingPreferenceChange={setSharingPreference}
          onComplete={async () => {
            try {
              setIsInitializing(true);

              const completedPreference = await upsertStorySharingPreference({
                bookProjectId: foundation?.project?.id,
                ownerPersonId:
                  foundation?.project?.subject_person_id ||
                  foundation?.person?.id,
                liveScope: sharingPreference?.live_scope || "family",
                markInitialSetupComplete: true
              });

              setSharingPreference(completedPreference);
              if (foundation?.project?.onboarding_status !== "completed") {
                await skipOnboardingMotivation();
              } else {
                if (getActiveOnboardingRitualScene(foundation?.project)) {
                  await updateOnboardingRitualStep("completed");
                }
                setScene(1);
              }
            } catch (error) {
              console.error("initial supporter setup completion error", error);
              alert("設定を完了できませんでした。");
            } finally {
              setIsInitializing(false);
            }
          }}
        />
      )}

      {scene === "supporter_invite_received" && pendingSupporterInvites[0] && (
        <Scene_SupporterInviteReceived
          key={pendingSupporterInvites[0]?.invite_id}
          user={user}
          invite={pendingSupporterInvites[0]}
          remainingCount={pendingSupporterInvites.length}
          onAccept={identity =>
            handleSupporterInviteResponse(pendingSupporterInvites[0], true, identity)
          }
          onDecline={() =>
            handleSupporterInviteResponse(pendingSupporterInvites[0], false)
          }
        />
      )}

      {scene === 'project_role_invite_issue' && <main className="fp-app">
        <header className="fp-header"><button type="button" onClick={() => setScene(roleInviteReturnScene)}>← 戻る</button></header>
        <FamilyInvitation client={supabaseClient} projectId={roleInviteProjectId} kind="collaborator"/>
      </main>}

      {scene === 'support_co_manager_sharing' && supportContext && <CoManagerSharingPanel
        client={supabaseClient} projectId={supportContext.project.book_project_id}
        onBack={() => setScene('support_project_home')} />}

      {scene === 'role_invite_received' && <ProjectRoleInvitePanel
        client={supabaseClient} token={getProjectRoleInviteTokenFromUrl() || ''}
        onAccepted={async projectId => {
          const url = new URL(window.location.href);
          url.searchParams.delete('role_invite');
          window.history.replaceState({}, '', url.toString());
          const projects = await loadSupportedStoryProjects({ required: true });
          setSupportedProjects(projects);
          const selected = projects.find(project => project.book_project_id === projectId);
          if (!selected) throw new Error('参加した物語を開けませんでした');
          await openSupportedProject(selected);
        }}
        onBack={() => window.location.assign('/?app=1')} />}

      {scene === "story_relationship_invite_received" && pendingStoryRelationshipInvites[0] && (
        <Scene_StoryRelationshipInviteReceived
          invite={pendingStoryRelationshipInvites[0]}
          remainingCount={pendingStoryRelationshipInvites.length}
          onAccept={() => handleStoryRelationshipInviteResponse(pendingStoryRelationshipInvites[0], true)}
          onDecline={() => handleStoryRelationshipInviteResponse(pendingStoryRelationshipInvites[0], false)}
        />
      )}

      {scene === "supporter_invite_account_mismatch" && (
        <Scene_SupporterInviteAccountMismatch
          currentEmail={user?.email}
          onSwitchAccount={handleSupporterInviteAccountSwitch}
        />
      )}

 {scene === "notification_setup" && (
  <Scene_NotificationSetup
    user={user}
    bookProjectId={foundation?.project?.id || null}
    keepOnboardingDraft={!notificationSetupReturnScene && foundation?.project?.onboarding_ritual_step === "notification"}
    initialPreference={notificationPref}
    onPreferenceSaved={setNotificationPref}
    onBack={notificationSetupReturnScene ? () => {
      const returnScene = notificationSetupReturnScene;
      setNotificationSetupReturnScene(null);
      setScene(returnScene);
    } : null}
    onComplete={async () => {
      if (notificationSetupReturnScene) {
        const returnScene = notificationSetupReturnScene;
        setNotificationSetupReturnScene(null);
        setScene(returnScene);
        return;
      }
      setIsInitializing(true);

      try {
        const foundationData =
          foundation || (await ensureUserFoundation(user.id, user));

        const questionSet = await loadUserQuestionSet(
          user.id,
          foundationData
        );

        const refreshedFoundationData =
          await ensureUserFoundation(user.id, user);

        const notificationData = await loadNotificationPreference(
          user.id,
          refreshedFoundationData?.project?.id || null
        );

        setFoundation(refreshedFoundationData);
        setNotificationPref(notificationData || null);
        setQuestionsDB(questionSet);

        const currentIndex = getProjectQuestionIndex(
          questionSet,
          refreshedFoundationData?.project,
          user
        );

        setProgress({
          currentIndex,
          total: questionSet.length
        });

        if (
          refreshedFoundationData?.project?.onboarding_status !== "completed" ||
          getActiveOnboardingRitualScene(refreshedFoundationData?.project)
        ) {
          const { data: ritualProject, error: ritualError } = await supabaseClient
            .from("book_projects")
            .update({ onboarding_ritual_step: "sharing" })
            .eq("id", refreshedFoundationData?.project?.id)
            .select()
            .single();

          if (ritualError) throw ritualError;

          setFoundation(previous => ({
            ...(previous || refreshedFoundationData),
            project: ritualProject
          }));
          setScene("sharing_setup");
        } else if (!sharingPreference?.initial_setup_completed_at) {
          setScene("sharing_setup");
        } else {
          setScene(1);
        }
      } finally {
        setIsInitializing(false);
      }
    }}
  />
)}

{scene === "life_outline_summary" && (
  <Scene_LifeOutlineSummary
    data={lifeOutlineIntroduction}
    status={lifeOutlineStatus}
    error={lifeOutlineError}
    recordingNotice={lifeOutlineRecordingNotice}
    isRevisit={lifeOutlineReturnScene === "story_pages"}
    onRetry={() => {
      generateLifeOutlineIntroduction({
        existingIntroduction: lifeOutlineIntroduction,
        editorialBase:
          lifeOutlineIntroduction?.is_user_edited
            ? lifeOutlineIntroduction.body_text
            : ""
      }).catch(() => {});
    }}
    onUseDraft={() => {
      generateLifeOutlineIntroduction({
        existingIntroduction: lifeOutlineIntroduction,
        editorialBase:
          lifeOutlineIntroduction?.is_user_edited
            ? lifeOutlineIntroduction.body_text
            : "",
        useFallbackOnly: true
      }).catch(() => {});
    }}
    onSelectStyle={(style) => {
      const text =
        style === "essay"
          ? lifeOutlineIntroduction?.transcriptEssay
          : lifeOutlineIntroduction?.transcriptReadable;

      persistLifeOutlineText({
        style,
        text,
        isUserEdited: false
      });
    }}
    onUpdateText={(style, text) => {
      persistLifeOutlineText({
        style,
        text,
        isUserEdited: true
      });
    }}
    onAddMore={() => {
      if (
        (lifeOutlineIntroduction?.additionCount || 0) >=
        MAX_LIFE_OUTLINE_ADDITIONS
      ) {
        alert("語り足しはここまでです。文章の編集で仕上げられます。");
        return;
      }

      setScene("life_outline_recording");
    }}
    onRetakeAnswer={startLifeOutlineAnswerRetake}
    onFinish={() => {
      if (lifeOutlineReturnScene === "story_pages") {
        setLifeOutlineReturnScene(null);
        setScene("story_pages");
        return;
      }

      completeLifeOutlineReview();
    }}
  />
)}

{scene === "life_outline_complete" && (
  <Scene_LifeOutlineComplete
    notificationLabel={formatNextNotificationLabel(notificationPref, new Date(), Boolean(user?.email))}
    needsNotificationSetup={!notificationPref}
    needsSharingSetup={!sharingPreference?.initial_setup_completed_at}
    onContinue={() => leaveLifeOutlineMilestone({ continueNow: true })}
    onEndToday={() => leaveLifeOutlineMilestone({ continueNow: false })}
  />
)}

{scene === "life_outline_recording" && (
  <Scene_Recording
    question={{
      onboarding_group: "life_outline",
      flow_type: "onboarding",
      chapter: "人生の輪郭",
      content: "もう少し、残しておきたいことをお話しください。"
    }}
    progress={{ currentIndex: 0, total: 1 }}
    userName={user?.name || "あなた"}
    autoStart
    registerExitGuard={guard => { recordingExitGuardRef.current = guard; }}
    onComplete={handleLifeOutlineAddRecording}
  />
)}

      {scene === "home" && (
       <Scene_Home hasFamilyHeader={showBookHeader}
         bookProjectId={foundation?.project?.id || null}
         userName={user?.name || "あなた"}
         questionSet={questionsDB}
         trialCarryDecision={foundation?.project?.trial_carry_decision}
         currentIndex={progress.currentIndex}
         returnToFamilyHref={familyBookShelfHref(foundation?.person?.id,foundation?.family?.id)}
         onStartTalking={() => {
           setPausedBookProjectId(null);
           const project = foundation?.project;
           const activeRitualScene = getActiveOnboardingRitualScene(project);
           const checkpoint = activeRitualScene ?? paidOnboardingCheckpoint(project, questionsDB, {
             notificationPref, sharingPreference
           });
           if (checkpoint !== null) {
             if (checkpoint === 0) {
               const nextIndex = paidConversationIndex(project, questionsDB);
               if (nextIndex >= 0) setProgress(previous => ({ ...previous, currentIndex: nextIndex }));
             }
             setScene(checkpoint);
             return;
           }
           if (
             foundation?.project?.life_outline_completed_at &&
             !sharingPreference?.initial_setup_completed_at
           ) {
             setScene("sharing_setup");
             return;
           }

           setScene(themeResumeContext ? "theme_resume" : 0);
         }}
         onOpenStoryPages={() => { setStoryPagesReturnScene("home"); setStoryPagesFocusAnswerId(null); setScene("story_pages"); }}
         canOpenThemeMemories={hasCompletedStoryTheme(questionsDB, 1)}
         storyRequestSummary={storyRequestSummary}
         onOpenThemeMemories={() => {
           setThemeMemoryReturnScene("home");
           setScene("theme_memory_manager");
         }}
         onStartPhotoStory={openPhotoStory}
         onOpenBookBuilder={() => { setBookBuilderResumeStep(0); setScene("book_builder"); }}
         onOpenQuestionLibrary={() => {setBookContentsTab("questions");setScene("question_library");}}
         onOpenStoryRequest={hasFullProjectAccess(foundation?.project) ? () => {
           setStoryRequestFromHome(true);
           setScene("story_request");
         } : undefined}
         onOpenSettings={() => setScene("settings")}
         onOpenLineDelivery={import.meta.env.VITE_LINE_AUTH_ENABLED === 'true' && user?.email && foundation?.project?.onboarding_status === 'completed' && notificationPref && !notificationPref.line_enabled ? () => {
           setNotificationSetupReturnScene('home');
           setScene('notification_setup');
         } : null}
         onContinueFamilyTrial={async invitation => {
           if (!invitation?.invitation_id) return;
           try {
             if (invitation.status === "trial_completed") {
               const { error: decisionError } = await supabaseClient.rpc("decide_family_invitation_continuation", {
                 input_invitation_id: invitation.invitation_id,
                 input_decision: "gift"
               });
               if (decisionError) throw decisionError;
             }
             const { data: decision, error: invitationError } = await supabaseClient.from("family_story_invitations")
               .select("*").eq("id", invitation.invitation_id).maybeSingle();
             if (invitationError || !decision) throw new Error("家族招待を確認できませんでした");
             setFamilyPaymentInvitation(decision);
             setScene("family_story_payment_review");
           } catch (error) {
             console.error("family payment review error", error);
             alert(error?.message || "お支払い内容を確認できませんでした。");
           }
         }}
         onDeclineFamilyTrial={async invitation => {
           if (!invitation?.invitation_id || !window.confirm("今回はここまでにしますか？\n相手の方には、ご自身で続ける選択肢が表示されます。")) return;
           const { error } = await supabaseClient.rpc("decide_family_invitation_continuation", {
             input_invitation_id: invitation.invitation_id,
             input_decision: "decline"
           });
           if (error) {
             alert("変更できませんでした。");
             return;
           }
           setSentFamilyInvitations(await loadSentFamilyInvitations());
         }}
         onShareWithFriend={shareServiceWithFriend}
         onDevLogout={isDevMode() ? handleDevLogout : null}
      />
      )}

      {scene === "family_story_invite_flow" && (
        <FamilyStoryInviteFlow
          allowNotifications={ALLOW_FAMILY_NOTIFICATIONS}
          supabaseClient={supabaseClient}
          inviterName={user?.display_name || user?.name || user?.preferred_name || "ご家族"}
          onBack={() => setScene("home")}
          onStartCheckout={async ({ invitation, orderType, discountCode, includeGiftPackage, gift }) => {
            if (COMMERCE_V2_ENABLED) {
              setCommerceV2Invitation(invitation);
              setPurchaseFor(orderType);
              setScene("purchase_start");
              return true;
            }
            const checkoutWindow = openCheckoutWindow();
            const started = await startPurchase({
              orderType,
              discountCode,
              includeGiftPackage,
              gift,
              familyInvitationId: invitation.id,
              checkoutWindow
            });
            if (!started) closeCheckoutWindow(checkoutWindow);
            return started;
          }}
          onComplete={async () => {
            setSentFamilyInvitations(await loadSentFamilyInvitations());
            setScene("home");
          }}
        />
      )}

      {scene === "trial_parent_invite" && (
        <FamilyStoryInviteFlow
          conversionProjectId={TRIAL_CONVERSION_ENABLED ? foundation?.project?.id : null}
          allowNotifications={ALLOW_FAMILY_NOTIFICATIONS}
          supabaseClient={supabaseClient}
          initialOfferType="trial_gift"
          inviterName={user?.display_name || user?.name || "ご家族"}
          onBack={() => setScene("trial_complete")}
          onComplete={() => setScene("trial_complete")}
        />
      )}

      {scene === "family_story_payment_review" && familyPaymentInvitation && (
        COMMERCE_V2_ENABLED ?
        <PurchaseSelectionEntry client={supabaseClient} projectId={foundation?.project?.id}
          onBack={() => {setFamilyPaymentInvitation(null);setScene('home');}}
          initialOrderType="gift" familyInvitation={familyPaymentInvitation} /> :
        TRIAL_CONVERSION_ENABLED && familyPaymentInvitation.pricing_policy_version === '2.0' ?
        <TrialGiftPurchaseReview key={familyPaymentInvitation.id} client={supabaseClient}
          projectId={foundation?.project?.id} invitation={familyPaymentInvitation}
          onBack={() => {setFamilyPaymentInvitation(null);setScene('home');}}
          onPurchase={options => startPurchase({...options,checkoutWindow:null})} /> :
        <FamilyStoryInviteFlow
          allowNotifications={ALLOW_FAMILY_NOTIFICATIONS}
          key={`payment-${familyPaymentInvitation.id}`}
          supabaseClient={supabaseClient}
          inviterName={user?.display_name || user?.name || user?.preferred_name || "ご家族"}
          existingInvitation={familyPaymentInvitation}
          onBack={() => {
            setFamilyPaymentInvitation(null);
            setScene("home");
          }}
          onStartCheckout={async ({ invitation, orderType, discountCode, includeGiftPackage, gift }) => {
            if (COMMERCE_V2_ENABLED) {
              setCommerceV2Invitation(invitation);
              setPurchaseFor(orderType);
              setScene("purchase_start");
              return true;
            }
            const checkoutWindow = openCheckoutWindow();
            const started = await startPurchase({
              orderType,
              discountCode,
              includeGiftPackage,
              gift,
              familyInvitationId: invitation.id,
              checkoutWindow
            });
            if (!started) closeCheckoutWindow(checkoutWindow);
            return started;
          }}
        />
      )}

      {scene === "family_story_mode" && (
        <Scene_FamilyStoryMode
          onChooseFacilitator={() => import.meta.env.VITE_FAMILY_CONNECTION_TEST === 'true' ? window.location.assign('/?app=1&family=1&create=1') : setScene("family_story_facilitator_setup")}
          onBack={() => setScene("home")}
        />
      )}

      {scene === "family_story_facilitator_setup" && (
        <Scene_ChildLedFamilyStorySetup
          onCreate={createFamilyStoryWithFacilitator}
          onBack={() => setScene("family_story_mode")}
        />
      )}

      {scene === "family_story_delivery_choice" && supportContext && (
        <Scene_FamilyStoryDeliveryChoice
          storyName={supportContext.project.subject_name}
          selectedMode={supportContext.project.notification_recipient || "manual"}
          onChooseManual={() => setSupportDeliveryMode("manual", "support_project_home")}
          onChooseDelivery={() => setSupportDeliveryMode("facilitator", "family_story_delivery")}
          onBack={() => setScene("support_project_home")}
        />
      )}

      {scene === "family_story_delivery" && supportContext && (
        <Scene_NotificationSetup
          user={user}
          bookProjectId={supportContext.project.book_project_id}
          storyName={supportContext.project.subject_name}
          recipientMode="facilitator"
          initialPreference={supportNotificationPref}
          onPreferenceSaved={setSupportNotificationPref}
          onBack={() => setScene("family_story_mode")}
          onComplete={() => window.location.assign(familyBookProjectShelfHref(supportContext.project.book_project_id))}
          completeLabel="この内容で始める"
          showCompleteButton
        />
      )}

      {scene === "connections_home" && (
        <main className="fp-section"><h1>家族アプリ</h1>
          <p>家族のBOOKは、家族アプリの人物ページから開けます。</p>
          <a className="fp-primary" href="/app">家族アプリを開く</a>
        </main>
      )}

      {scene === "own_story_entry" && (
        <Scene_OwnStoryEntry
          onBack={() => setScene("connections_home")}
          onTryFree={() => openOwnStoryEntry("trial")}
          onPurchase={() => openOwnStoryEntry("purchase")}
        />
      )}

      {scene === "connection_complete" && acceptedConnection && (
        <Scene_ConnectionComplete
          connection={acceptedConnection}
          onOpen={() => {
            if (acceptedConnection.type === "supporter" && acceptedConnection.project) {
              openSupportedProject(acceptedConnection.project);
              return;
            }
            if (acceptedConnection.project) {
              openReceivedProject(acceptedConnection.project);
              return;
            }
            setScene("connections_home");
          }}
          onConnectionsHome={() => setScene("connections_home")}
        />
      )}

      {scene === "photo_story_start" && (
        <Scene_PhotoStoryStart recordPhotos={bookRecordPhotos} onStart={startPhotoStory} onBack={() => setScene("home")} />
      )}
      {scene === 'family_photo_story_start' && familyPhotoContext && (
        <React.Suspense fallback={<p className="text-white">写真の画面を開いています…</p>}>
          <FamilyPhotoStoryFlow
            key={familyPhotoContext.workspace.project_id}
            client={supabaseClient}
            api={familyPhotoContext.api}
            workspace={familyPhotoContext.workspace}
            recordFamilyId={foundation?.project?.family_id} session={{user}}
            onBack={() => leaveFamilyPhotoStory()}
            onStories={() => leaveFamilyPhotoStory('story_pages')}
          />
        </React.Suspense>
      )}

      {scene === 'book_participant_roles' && <BookParticipantRoles client={supabaseClient}
        projectId={supportContext?.project.book_project_id || foundation?.project?.id}
        onBack={()=>setScene(supportContext ? 'support_project_home' : 'settings')}/>}
      {scene === "settings" && (
        <Scene_SettingsHome
          onOpenParticipants={import.meta.env.VITE_PUBLIC_TEST_MODE==='true' && foundation?.project?.id ? ()=>setScene('book_participant_roles') : undefined}
          notificationPref={notificationPref}
          emailAvailable={Boolean(user?.email)}
          sharingPreference={sharingPreference}
          onOpenDelivery={() => {
            setNotificationSetupReturnScene("settings");
            setScene("notification_setup");
          }}
          onOpenPrivacy={() => setScene("sharing_privacy")}
          onOpenSupporters={() => setScene("supporter_management")}
          onOpenProfile={() => setScene("profile_settings")}
          onOpenContract={EXPERIENCE_V2_ENABLED ? () => setScene("experience_contract_settings") : null}
          onBack={() => setScene("home")}
        />
      )}

      {scene === "experience_contract_settings" && EXPERIENCE_V2_ENABLED && (
        <ExperienceContractSettings client={supabaseClient} onBack={() => setScene("settings")} />
      )}

      {scene === "sharing_privacy" && (
        <Scene_SharingPrivacySettings
          foundation={foundation}
          nenrinSettings={showNenrinSharing ? <BookNenrinSharing compact key={sharingSubject}
            client={supabaseClient} personId={sharingSubject} onUnavailable={setLegacySharingPerson}
            onSave={saveBookNenrinAudience}/> : null}
          initialPreference={sharingPreference}
          onSavePreference={async ({ familyEnabled, selectedEnabled }) => {
            try {
              const savedPreference = await upsertStorySharingPreference({
                bookProjectId: foundation?.project?.id,
                ownerPersonId:
                  foundation?.project?.subject_person_id ||
                  foundation?.person?.id,
                familyEnabled,
                selectedEnabled,
                markInitialSetupComplete: true
              });

              setSharingPreference(savedPreference);
            } catch (error) {
              console.error("sharing preference update error", error);
              alert("共有範囲を保存できませんでした。");
              throw error;
            }
          }}
          onOpenPrivateStories={() => setScene("private_story_settings")}
          onBack={() => setScene("settings")}
        />
      )}

      {scene === "private_story_settings" && (
        <Scene_PrivateStorySettings
          user={user}
          projectId={foundation?.project?.id || null}
          questionSet={questionsDB}
          onBack={() => setScene("sharing_privacy")}
        />
      )}

      {scene === "supporter_management" && (
        <Scene_SupporterManagement
          user={user}
          foundation={foundation}
          sharingPreference={sharingPreference}
          onSharingPreferenceChange={setSharingPreference}
          onIssueLink={() => { setRoleInviteProjectId(foundation?.project?.id); setRoleInviteReturnScene('supporter_management'); setScene('project_role_invite_issue'); }}
          onBack={() => setScene("settings")}
        />
      )}

      {scene === "profile_settings" && (
        <Scene_ProfileSettings
          user={user}
          onSaved={(updatedUser) => {
            setUser(updatedUser);
          }}
          onBack={() => setScene(supportContext ? "support_project_home" : "settings")}
        />
      )}

      {scene === "question_library" && <BookContents initialTab={bookContentsTab} client={supabaseClient} projectId={foundation.project.id}
        questions={questionsDB} canPrepare onRefresh={async()=>{
          const rows=await loadUserQuestionSet(user.id,foundation);setQuestionsDB(rows);
          setProgress(prev=>({...prev,total:rows.length}));
        }}
        onBack={()=>setScene("home")} onPhoto={openPhotoStory}
        onMemories={hasCompletedStoryTheme(questionsDB,1)?()=>{setThemeMemoryReturnScene('question_library');setScene('theme_memory_manager');}:undefined}
        onStory={(a,q)=>openIndexedQuestion(q,a.id,"question_library","stories")}
        onAnswer={q=>openIndexedQuestion(q)}/>}


      {scene === "support_project_home" && supportContext && (
        <Scene_SupportProjectHome
          project={supportContext.project}
          onOpenParticipants={import.meta.env.VITE_PUBLIC_TEST_MODE==='true' ? ()=>setScene('book_participant_roles') : undefined}
          questionSet={supportContext.questionSet}
          onQuestionList={() => {setBookContentsTab("questions");setScene("support_question_list");}}
          onOpenQuestions={async () => {
            setSupportQuestionId(null);
            try {
              await confirmExperienceBoundary(supportContext.project.book_project_id, "paid");
              setScene("support_recording_assist");
            } catch (error) {
              console.error("supported story start error", error);
              alert("制作を開始できませんでした。もう一度お試しください。");
            }
          }}
          onOpenStories={() => setScene("support_story_pages")}
          onStartPhotoStory={() => setScene("support_story_pages")}
          videoAllowed={supportContext.videoAllowed}
          bookAllowed={supportContext.bookAllowed}
          onOpenVideo={openSupportVideoStory}
          onOpenBookBuilder={openSupportedBookBuilder}
          onInviteLink={() => { setRoleInviteProjectId(supportContext.project.book_project_id); setRoleInviteReturnScene('support_project_home'); setScene('project_role_invite_issue'); }}
          onSharing={() => setScene('support_co_manager_sharing')}
          onBack={() => {
            setSupportContext(null);
            window.location.assign(familyManagedBookHref || '/app');
          }}
        />
      )}

      {scene === "support_project_delivery_choice" && supportContext && (
        <Scene_FamilyStoryDeliveryChoice
          storyName={supportContext.project.subject_name}
          selectedMode={supportContext.project.notification_recipient || "manual"}
          onChooseManual={() => setSupportDeliveryMode("manual", "support_project_home")}
          onChooseDelivery={() => setSupportDeliveryMode("facilitator", "support_project_delivery")}
          onBack={() => setScene("support_project_home")}
        />
      )}

      {scene === "support_project_delivery" && supportContext && (
        <Scene_NotificationSetup
          user={user}
          bookProjectId={supportContext.project.book_project_id}
          storyName={supportContext.project.subject_name}
          recipientMode="facilitator"
          initialPreference={supportNotificationPref}
          onPreferenceSaved={setSupportNotificationPref}
          onBack={() => setScene("support_project_home")}
        />
      )}

      {scene === "received_story_pages" && receivedContext && (
        <Scene_SupportedStoryPages
          project={receivedContext.project}
          questionSet={receivedContext.questionSet}
          storyRows={receivedContext.storyRows}
          mediaByAnswerId={receivedContext.mediaByAnswerId}
          mode="received"
          onBack={() => {
            setReceivedContext(null);
            setScene("connections_home");
          }}
        />
      )}

      {scene === "support_question_list" && supportContext && <BookContents initialTab={bookContentsTab} client={supabaseClient} projectId={supportContext.project.book_project_id}
        questions={supportContext.questionSet} visibleAnswers={supportContext.storyRows} mediaByAnswerId={supportContext.mediaByAnswerId}
        canPrepare={['facilitator','co_manager'].includes(supportContext.project.support_role)} onRefresh={refreshSupportedProject}
        onStory={supportContext.project.can_operate_recording ? (a,q)=>{setSupportReviewEntry({id:a.id,questionId:q.user_question_id,origin:'support_question_list',tab:'stories'});setSupportQuestionId(q.user_question_id);setScene('support_recording_assist');}:null}
        onPhoto={supportContext.project.can_manage_photos?()=>setScene('support_story_pages'):undefined} onVideo={supportContext.videoAllowed?openSupportVideoStory:undefined}
        onBack={()=>setScene("support_project_home")} onAnswer={!supportContext.project.can_operate_recording?null:async q=>{
          const id=q.user_question_id;
          const chosen = supportContext.questionSet.find(q => q.user_question_id === id);
          if (!chosen || !supportContext.project.can_operate_recording) return;
          if (!chosen.answer_id && chosen.status !== 'answered') {
            try {await confirmExperienceBoundary(supportContext.project.book_project_id, "paid");}
            catch {alert("制作を開始できませんでした。もう一度お試しください。");return;}
          }
          setSupportReviewEntry({id:chosen.answer_id,questionId:id,origin:"support_question_list",tab:"questions"});
          setSupportQuestionId(id);
          setScene("support_recording_assist");
        }}/>}
      {scene === "support_recording_assist" && supportContext && (
        <Scene_SupportRecordingAssist
          user={user}
          project={supportContext.project}
          questionSet={supportContext.questionSet}
          initialId={supportQuestionId} reviewEntry={supportReviewEntry}
          onReturnFromReview={()=>{if(supportReviewEntry.tab)setBookContentsTab(supportReviewEntry.tab);setScene(supportReviewEntry.origin);setSupportReviewEntry(null);}}
          storyRows={supportContext.storyRows}
          media={supportContext.mediaByAnswerId}
          onStories={() => setScene("support_story_pages")}
          onSaved={refreshSupportedProject}
          onBack={() => setScene("support_project_home")}
          registerExitGuard={guard => { recordingExitGuardRef.current = guard; }}
        />
      )}

      {scene === "support_story_pages" && supportContext && (
        <Scene_SupportedStoryPages
          project={supportContext.project}
          questionSet={supportContext.questionSet}
          storyRows={storyPagesReturnScene==='support_question_list' && storyPagesFocusAnswerId ? supportContext.storyRows.filter(a=>a.id===storyPagesFocusAnswerId):supportContext.storyRows}
          mediaByAnswerId={supportContext.mediaByAnswerId}
          onSaveStory={['co_manager', 'facilitator'].includes(supportContext.project.support_role) ? async (answerId, textValue, isPrivate) => {
            const { error } = await supabaseClient.rpc('update_co_manager_story', {
              input_answer_id: answerId, input_book_text: textValue, input_private: isPrivate
            });
            if (error) throw error;
            await refreshSupportedProject();
          } : null}
          recordPhotos={supportRecordPhotos}
          onAttachPhoto={supportContext.project.can_manage_photos ? async (answerId,file)=>{
            const question=supportContext.questionSet.find(q=>q.answer_id===answerId);
            if(!question)throw new Error('写真を添える問いを確認できませんでした。');
            const adapter=new BookAnswerPhotoDraft({client:supabaseClient,userId:user.id,
              projectId:supportContext.project.book_project_id,questionId:question.user_question_id});
            await adapter.attachToAnswer(file,answerId,0);
            await refreshSupportedProject();
          } : null}
          onAttachMedia={['co_manager', 'facilitator'].includes(supportContext.project.support_role) ? async (answerId, file) => {
            const type = file.type.startsWith('image/') ? 'photo' : file.type.startsWith('video/') ? 'video' : null;
            if (!type || file.size > 50 * 1024 * 1024) throw new Error('写真・動画は50MB以下のファイルを選んでください');
            const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || (type === 'photo' ? 'jpg' : 'mp4');
            const path = `${user.id}/${supportContext.project.book_project_id}/${answerId}/${crypto.randomUUID()}.${extension}`;
            const { error: uploadError } = await supabaseClient.storage.from(type === 'photo' ? 'photos' : 'videos')
              .upload(path, file, { contentType: file.type, upsert: false });
            if (uploadError) throw uploadError;
            const { error: attachError } = await supabaseClient.rpc('attach_collaborator_media', {
              input_answer_id: answerId, input_asset_type: type, input_storage_path: path
            });
            if (attachError) throw attachError;
            await refreshSupportedProject();
          } : null}
          onBack={()=>{setScene(storyPagesReturnScene==='support_question_list'?'support_question_list':'support_project_home');setStoryPagesReturnScene('home');setStoryPagesFocusAnswerId(null);}}
        />
      )}

      {scene === "support_book_builder" && supportContext && (
        <Scene_BookBuilder
          user={user}
          finishedBookHref={familyManagedBookHref || familyBookProjectShelfHref(supportContext.project.book_project_id)}
          bookProjectId={supportContext.project.book_project_id || supportContext.project.id}
          project={supportContext.project}
          questionSet={supportContext.questionSet}
          initialBookStories={supportContext.storyRows}
          initialBookMediaByAnswerId={supportContext.mediaByAnswerId}
          mayFinalize={canFinalizeBookAsSupportRole(supportContext.project.support_role)}
          mayPay={canPayForBookAsSupportRole(supportContext.project.support_role)}
          orderCompletedAt={bookBuilderOrderCompletedAt}
          initialStepIndex={getCheckoutReturnFromUrl().status === 'cancelled' ? 3 : bookBuilderResumeStep}
          checkoutWasCancelled={getCheckoutReturnFromUrl().status === 'cancelled'}
          onOpenStories={supportContext.project.can_operate_recording ? (id,q)=>{if(!q)return;setSupportReviewEntry({id,questionId:q.user_question_id,origin:'support_book_builder'});setSupportQuestionId(q.user_question_id);setScene('support_recording_assist');}:undefined}
          onBack={() => setScene("support_project_home")}
        />
      )}
      <VideoStoryFlow
        open={supportVideoOpen && Boolean(supportContext?.videoAllowed)}
        user={user}
        foundation={supportContext ? {
          project: { id: supportContext.project.book_project_id, subject_person_id: supportContext.project.subject_person_id },
          person: { id: supportContext.project.subject_person_id }
        } : null}
        answers={supportContext?.storyRows || []}
        questionSet={supportContext?.questionSet || []}
        stories={supportVideoStories}
        supabaseClient={supabaseClient}
        onReload={reloadSupportVideoStories}
        onClose={() => setSupportVideoOpen(false)}
      />

      {scene === "book_builder" && (
        <Scene_BookBuilder
          user={user}
          finishedBookHref={familyBookShelfHref(foundation?.person?.id,foundation?.family?.id)}
          bookProjectId={foundation?.project?.id}
          project={{ ...foundation?.project, subject_name: foundation?.person?.display_name || foundation?.project?.subject_name }}
          questionSet={questionsDB}
          purchaseStatus={purchaseStatus}
          purchaseError={purchaseError}
          orderCompletedAt={bookBuilderOrderCompletedAt}
          initialStepIndex={
            getCheckoutReturnFromUrl().status === "cancelled" &&
            getCheckoutReturnFromUrl().context === "book_builder"
              ? 3
              : bookBuilderResumeStep
          }
          checkoutWasCancelled={
            getCheckoutReturnFromUrl().status === "cancelled" &&
            getCheckoutReturnFromUrl().context === "book_builder"
          }
          onPurchase={startPurchase}
          onReopenCheckout={reopenCheckout}
          onOpenStories={(answerId,q)=>{setBookBuilderResumeStep(1);void openIndexedQuestion(q,answerId,'book_builder');}}
          onBack={() => setScene("home")}
        />
      )}
      {scene === 0 && (
        isChildhoodTrial(getFreeTrialQuestions(questionsDB)) && hasRestrictedProjectAccess(foundation?.project) ? <ChildhoodTrialIntro
          resuming={getFreeTrialQuestions(questionsDB).some(question => question.status === 'answered')}
          retentionDays={freeTrialRetentionDays(trialRetention)}
          retentionEnabled={FREE_TRIAL_RETENTION_ENABLED && trialRetention?.enabled === true}
          onRestart={() => restartFreeTrial()}
          restartError={trialRestartError}
          onStart={() => setScene(answerEntryScene("question"))}
        /> : <Scene0_Door
          onHome={foundation?.project?.onboarding_status === "completed" ? returnToHome : null}
          onNext={() => setScene(answerEntryScene("question"))}
        />
      )}

      {scene === "daily_mic_check" && (
        <Scene_DailyMicCheck
          onComplete={({ verified }) => {
            if (verified) markMicCheckDone();
            setScene(1);
          }}
        />
      )}
      {scene === "recording_mic_check" && (
        <QuestionMicCheck question={currentQ} userName={user?.name || "あなた"}
          storyProgress={getMainStoryProgress(questionsDB, progress.currentIndex)}
          onBack={() => setScene(1)} photos={<RecordingReferencePhotos urls={bookAnswerPhotos.map(photo => photo.url)} />}
          onComplete={({verified}) => {
            if (verified) markMicCheckDone();
            resetVoiceData();
            setScene(3);
          }}/>
      )}

      {scene === 'carried_answer' && carriedReview && (
        <Scene1_MyPage question={carriedReview.question} userName={user?.name}
          editingSaved={Boolean(writingQuestion)} lightMode sectionLabel="幼い頃" savedAnswer={carriedReview.review}
          storyProgress={{ currentIndex:Math.max(0, CHILDHOOD_TRIAL_QUESTIONS.findIndex(q => q.id === carriedReview.question.question_id)), total:3 }}
          onBack={writingQuestion && bookQuestionFlow ? ()=>inlineBookWritingBackRef.current?.() : ()=>setScene(carriedReview.returnScene)}
          savedExtraActions={<SavedAnswerPrivacyControl key={carriedReview.review.answer.id} client={supabaseClient}
            projectId={bookProjectId} answerId={carriedReview.review.answer.id}/>}
          savedFinishLabel="幼い頃に戻る" onSavedAnswerNext={() => setScene(carriedReview.returnScene)}
          onPhoto={hasFullProjectAccess(foundation?.project) ? ()=>setBookPhotoCorrectionOpen(true) : undefined}
          onWrite={() => setWritingQuestion(carriedReview.question)}
          onRestartVoice={() => startEditRecording(carriedReview.review.answer, 'replace',
            carriedReview.review.audio.map(asset => asset.storage_path), carriedReview.returnScene)}
          onAppendVoice={() => startEditRecording(carriedReview.review.answer, 'append',
            carriedReview.review.audio.map(asset => asset.storage_path), carriedReview.returnScene)} />
      )}
      {scene === 1 && (currentQ.status==='answered' && bookSavedAnswerReview?.questionId!==currentQ.user_question_id ?
        <section aria-live="polite" className="answer-light p-6">
          {bookQuestionFlow ? <QuestionFlowTopBar theme={recordingSectionLabel(currentQ)} position={currentQ.chapterPosition}
            questionNavigation={legacyQuestionNavigation} onBack={indexEntry ? leaveIndexedQuestion : undefined}/>
            : <button onClick={returnToHome}>← 戻る</button>}<p>{reviewError || '語りを読み込んでいます…'}</p>
          {reviewError && <button onClick={()=>setReviewAttempt(value=>value+1)}>もう一度読み込む</button>}</section> :
        <Scene1_MyPage
          progress={progress}
          storyProgress={getMainStoryProgress(questionsDB, progress.currentIndex)}
          question={currentQ}
          lightMode={hasFullProjectAccess(foundation?.project) || currentQ?.onboarding_group === 'trial_experience'}
          userName={user?.name || "あなた"}
          questionNavigation={legacyQuestionNavigation}
          onBack={bookQuestionFlow && writingQuestion ? ()=>inlineBookWritingBackRef.current?.() : () => indexEntry ? leaveIndexedQuestion() : bookPhotoEnabled && progress.currentIndex > 0
            ? void stepBookQuestion(-1)
            : setScene(!isFormalOnboardingQuestion(currentQ) && !bookendKindForQuestion(currentQ) && resolvedThemeResumeContext ? "theme_resume" : 0)}
          editingSaved={Boolean(writingQuestion)}
          savedAnswer={(narrationWasReset && !writingQuestion ? null : currentBookReview) || (writingQuestion ? {audio:[],photos:bookAnswerPhotos} : null)}
          savedExtraActions={recoverableRecordings.some(item => item.deferred_at && Number(item.sequence_order) === Number(currentQ.sequence_order)) &&
            <button type="button" className="answer-review__finish" disabled={recordingRecoveryBusy}
              onClick={() => void resumeStagedRecording(recoverableRecordings.find(item => item.deferred_at && Number(item.sequence_order) === Number(currentQ.sequence_order)))}>
              保存した声を文字起こしする
            </button>}
          savedPrivacyControl={currentBookReview?.answer?.id ? onSavingChange => <SavedAnswerPrivacyControl key={currentBookReview.answer.id}
            client={supabaseClient} projectId={bookProjectId} answerId={currentBookReview.answer.id} onSavingChange={onSavingChange}/> : undefined}
          writtenReview={justAnswered?.questionId===currentQ.user_question_id && justAnswered.written}
          savedRestartLabel="文章、音声をリセットして語り直す"
          onRestartVoice={currentBookReview && !currentBookReview.unavailable && !resettingNarration ? ()=>resetQuestionNarration(currentBookReview) : undefined}
          onAppendVoice={currentBookReview && !resettingNarration ? ()=>startEditRecording(currentBookReview.answer,'append',currentBookReview.audio.map(asset=>asset.storage_path),1) : undefined}
          savedFinishLabel={indexEntry?.origin==='question_library' ? bookContentsReturnLabels[indexEntry.tab] : indexEntry ? '戻る' : undefined}
          onSavedAnswerNext={() => {
            if(indexEntry){leaveIndexedQuestion();return;}
            if(justAnswered?.questionId===currentQ.user_question_id){setJustAnswered(null);void advanceAfterBookAnswer(currentQ);}
            else void stepBookQuestion(1);
          }}
          onNext={() => {
            if(narrationWasReset){void startEditRecording(currentBookReview.answer,'replace',[],1);return;}
            resetVoiceData();
            setScene(answerEntryScene("record", hasRecentMicCheck()));
          }}
          onWrite={canWriteStoryQuestion(currentQ) && !resettingNarration
            ? () => setWritingQuestion(currentQ) : null}
          onPhoto={bookPhotoEnabled ? () => setBookPhotoCorrectionOpen(true) : null}
          photoDisabled={Boolean(bookPendingPhoto) || ['loading','saving'].includes(bookPhotoSaveState)}
          pendingPhoto={bookPendingPhoto}
          photoRetryError={bookPhotoRetryError}
          photos={narrationWasReset ? currentBookReview.photos : bookAnswerPhotos}
          photoSaveState={bookPhotoSaveState}
          onPhotoRetry={retryBookAnswerPhoto}
          onPhotoRemove={narrationWasReset ? undefined : removeBookAnswerPhoto}
          onPhotoFinish={narrationWasReset ? undefined : finishPhotoOnlyBookAnswer}
          photoFinishing={bookPhotoFinishing}
          beforePhotoFinish={mayChooseAnswerPrivacy && <AnswerPrivacyControl locked={privateBookAnswer}
            onChange={chooseBookAnswerPrivacy} disabled={bookPhotoFinishing} />}
          onSkip={handleSkipQuestion}
          onEndToday={() => {
            setEndTodayHasSavedAnswer(false);
            setScene("end_today");
          }}
        />
      )}
      <PhotoCorrectionFlow open={bookPhotoCorrectionOpen && (bookPhotoEnabled || scene==='carried_answer')}
        awaitCompletion prepareDeviceDraft={scene !== 'carried_answer'} recordPhotos={bookRecordPhotos}
        onClose={() => setBookPhotoCorrectionOpen(false)}
        onComplete={scene==='carried_answer' ? async file=>{
          const q=carriedReview.question;
          if(carriedPhotoDraftRef.current?.questionId!==q.user_question_id)carriedPhotoDraftRef.current=new BookAnswerPhotoDraft({
            client:supabaseClient,userId:user.id,projectId:bookProjectId,questionId:q.user_question_id});
          await carriedPhotoDraftRef.current.attachToAnswer(file,carriedReview.review.answer.id,carriedReview.review.photos.length);
          const review=await loadBookSavedAnswerReview(q,carriedReview.review.answer.id);
          setCarriedReview(previous=>({...previous,review}));
        } : addBookAnswerPhoto} />
      {writingQuestion && user?.id && foundation?.project?.id && (
        <WrittenAnswerEditor inline={scene==='carried_answer' || scene===1}
          inlineBackRef={bookQuestionFlow ? inlineBookWritingBackRef : undefined}
          userId={user.id}
          projectId={foundation.project.id}
          question={writingQuestion}
          lightMode={hasFullProjectAccess(foundation?.project) || writingQuestion?.onboarding_group === 'trial_experience'}
          answer={scene==='carried_answer' ? carriedReview.review.answer : bookSavedAnswerReview?.questionId === writingQuestion.user_question_id
            ? bookSavedAnswerReview.answer : null}
          themeLabel={scene === 'carried_answer' ? '幼い頃' : recordingSectionLabel(writingQuestion)}
          progressLabel={scene === 'carried_answer' ? carriedReview.question.progress_label || '幼い頃' : `${getMainStoryProgress(questionsDB, progress.currentIndex).currentIndex + 1} / ${getMainStoryProgress(questionsDB, progress.currentIndex).total}`}
          client={supabaseClient}
          photos={bookPhotoEnabled && scene!=='carried_answer' && !bookSavedAnswerReview ? bookAnswerPhotos : []}
          photoSaveState={bookPhotoSaveState}
          privacyChoice={mayChooseAnswerPrivacy && scene !== 'carried_answer' && !bookSavedAnswerReview ? privateBookAnswer : null}
          onPhotoRetry={retryBookAnswerPhoto}
          onPhoto={bookPhotoEnabled && !bookPendingPhoto && scene !== 'carried_answer' ? () => setBookPhotoCorrectionOpen(true) : null}
          onClose={() => setWritingQuestion(null)}
          onVoice={carry => { setBookVoiceCarryText(carry); setWritingQuestion(null);
            resetVoiceData(); setScene(answerEntryScene("record", hasRecentMicCheck())); }}
          onSaved={async () => {
            if (scene !== 'carried_answer') return showSavedBookQuestion(writingQuestion, true);
            const review = await loadBookSavedAnswerReview(writingQuestion, carriedReview.review.answer.id);
            setCarriedReview({ ...carriedReview, review });
            setWritingQuestion(null);
          }}
        />
      )}

      {scene===3 && (voiceData.editRecordingMode==='append' && bookSavedAnswerReview?.questionId===currentQ.user_question_id ?
        <Scene1_MyPage question={currentQ} userName={user?.name} lightMode storyProgress={getMainStoryProgress(questionsDB, progress.currentIndex)}
          onBack={()=>recordingExitGuardRef.current ? recordingExitGuardRef.current(()=>setScene(1)) : setScene(1)} savedAnswer={bookSavedAnswerReview}
          recordingControls={renderBookRecorder(true)} /> : renderBookRecorder(false))}
      {scene === 3.5 && (

<Scene3_5_VoiceCheck
  questionView={{question:currentQ,userName:user?.name,storyProgress:getMainStoryProgress(questionsDB,progress.currentIndex),
    onBack:bookQuestionFlow ? ()=>setScene(3) : undefined}}
  existingAudio={voiceData.editRecordingMode==='append' && bookSavedAnswerReview?.questionId===currentQ.user_question_id ? bookSavedAnswerReview.audio : []}
  data={voiceData}
  photos={bookAnswerPhotos}
  carryText={bookVoiceCarryText?.body || ''}
  onAddPhoto={bookPhotoEnabled && !bookPendingPhoto && !['loading','saving'].includes(bookPhotoSaveState) ? () => setBookPhotoCorrectionOpen(true) : null}
  canCommitMedia={!bookPhotoEnabled || !['loading','failed','saving'].includes(bookPhotoSaveState)}
  photoSaveState={bookPhotoSaveState}
  onPhotoRetry={retryBookAnswerPhoto}
  saveLabel={voiceData.editRecordingMode
    ? indexEntry && voiceData.editReturnScene === 1 ? '保存・戻る' : undefined
    : canWriteStoryQuestion(currentQ) && !isBetaMode() && !bookendKindForQuestion(currentQ)
      ? indexEntry ? '保存・戻る' : '保存・次へ'
      : undefined}
  beforeProceed={mayChooseAnswerPrivacy && voiceData.recordingAttemptId && !voiceData.editRecordingMode &&
    <AnswerPrivacyControl locked={privateBookAnswer} onChange={chooseBookAnswerPrivacy} />}
  light
  isLifeOutline={currentQ?.onboarding_group === "life_outline"}
  isLastLifeOutline={
    currentQ?.onboarding_group === "life_outline" &&
    questionsDB[progress.currentIndex + 1]?.onboarding_group !== "life_outline"
  }
  onAddMore={() => {
    const audioPartCount = (voiceData.audioSegments || []).length;
    if (audioPartCount >= MAX_AUDIO_PARTS_PER_QUESTION) {
      alert("語り足しの上限に達しました。\nここからは本文の編集で整えられます。");
      return;
    }

    setVoiceData(prev => ({
      ...prev,
      appendMode: true,
      addMoreCount: (prev.addMoreCount || 0) + 1
    }));
    setScene(3);
  }}

onRetry={() => {
  if (voiceData.editRecordingMode) {
    setVoiceData(prev => ({
      ...prev,
      duration: 0,
      transcript: "",
      audioUrl: null,
      hasAudio: false,
      audioBlob: null,
      audioSegments: [],
      editedText: "",
      aiMirror: "",
      extractedSnippet: "",
      transcriptionStatus: "idle",
      transcriptionError: "",
      polishStatus: "idle",
      polishError: "",
      transcriptClean: "",
      transcriptReadable: "",
      transcriptEssay: "",
      storagePath: null,
      storagePaths: prev.editRecordingMode === "append" ? prev.existingAudioPaths : []
    }));
    setScene(3);
    return;
  }

  resetVoiceData();
  setScene(3);
}}

  onRetryTranscription={() => handleTranscribeForReview(voiceData)}
  onDeferTranscription={!voiceData.editRecordingMode && voiceData.recordingAttemptId && voiceData.newAudioPaths?.length
    ? deferCurrentBookRecording : undefined}
  onLeaveRecordingReview={() => {
    setRecordingRecoveryDismissed(false);
    if (indexEntry) leaveIndexedQuestion();
    else setScene('home');
  }}
  onSelectStyle={(style) => {
    setVoiceData(prev => {
      const next = {
        ...prev,
        selectedStyle: style,
        allowWholeTextRewrite: false,
        wholeTextCandidate: null,
      };

      return {
        ...next,
        editedText: pickTranscriptByStyle(next, style)
      };
    });
  }}
  onUpdateText={(style, text) => {
    setVoiceData(prev => {
      const next = {
        ...prev,
        selectedStyle: style,
        editedText: text,
        allowWholeTextRewrite: prev.editRecordingMode === 'append',
        wholeTextCandidate: null,
      };

      if (style === "clean") {
        next.transcriptClean = text;
      } else if (style === "essay") {
        next.transcriptEssay = text;
      } else {
        next.transcriptReadable = text;
      }

      return next;
    });
  }}
  polishText={text=>polishBookText(supabaseClient,foundation.project.id,currentQ,text)}
  onPolishWhole={async () => {
    const source = voiceData.editedText || '';
    if (!source.trim()) return;
    setVoiceData(prev => ({ ...prev, wholeTextPolishStatus: 'processing', wholeTextPolishError: '' }));
    try {
      const candidate=await polishBookText(supabaseClient,foundation.project.id,currentQ,source);
      setVoiceData(prev => prev.editedText === source
        ? { ...prev, wholeTextCandidate: { original: source, text: candidate }, wholeTextPolishStatus: 'done' }
        : { ...prev, wholeTextPolishStatus: 'idle', wholeTextPolishError: '文章が変わったため、候補を使わずに戻しました。' });
    } catch {
      setVoiceData(prev => ({ ...prev, wholeTextPolishStatus: 'error',
        wholeTextPolishError: '文章を整えられませんでした。元の文章は残っています。' }));
    }
  }}
  onUseWholeCandidate={() => setVoiceData(prev => ({ ...prev,
    editedText: prev.wholeTextCandidate?.text || prev.editedText,
    allowWholeTextRewrite: Boolean(prev.wholeTextCandidate), wholeTextCandidate: null }))}
  onDiscardWholeCandidate={() => setVoiceData(prev => ({ ...prev, wholeTextCandidate: null }))}
  onProceed={() => handleSaveAnswer(
    currentQ?.onboarding_group === "life_outline" ? "人生の輪郭" : null
  )}
/>

      )}

{scene === "beta_survey_prompt" && (
  <Scene_BetaSurveyPrompt
    survey={pendingBetaSurvey}
    onOpenSurvey={() => {
      if (pendingBetaSurvey?.url) {
        window.open(pendingBetaSurvey.url, "_blank", "noopener,noreferrer");
      }

      if (pendingBetaSurvey?.seenKey) {
        localStorage.setItem(pendingBetaSurvey.seenKey, "1");
      }
    }}
    onContinue={() => {
      if (pendingBetaSurvey?.seenKey) {
        localStorage.setItem(pendingBetaSurvey.seenKey, "1");
      }

      setPendingBetaSurvey(null);
      setScene(pendingBetaSurvey?.returnScene || 6);
    }}
  />
)}

{scene === 6 && (
  <Scene6_Completion
    onTalkMore={() => {
      resetVoiceData();
      setScene(1);
    }}
    onHome={() => setScene("home")}
    onEndToday={() => {
      setEndTodayHasSavedAnswer(true);
      setScene("end_today");
    }}
  />
)}
      {scene === "theme_complete" && (
        <Scene_ThemeComplete
          completedTheme={activeStoryThemes.find(theme => theme.order === completedThemeOrder) || null}
          hasNextTheme={Boolean(activeStoryThemes.find(theme => theme.order === completedThemeOrder + 1))}
          afterMain={usesNewCurriculum && completedThemeOrder === activeStoryThemes.length}
          hasExtraQuestions={themeExtraOptions(activeStoryThemes.find(theme => theme.order === completedThemeOrder)?.code, questionsDB).length > 0}
          selectedExtraCount={selectedThemeExtraIds.length}
          extraStartBusy={themeExtrasBusy}
          onStartExtras={beginSelectedThemeExtras}
          onMore={() => setScene(usesNewCurriculum && completedThemeOrder === activeStoryThemes.length ? "all_curriculum_extras" : "theme_more")}
          onRequestFamilyMemory={() => {
            setStoryRequestFromHome(false);
            setScene("story_request");
          }}
          onContinue={openNextThemeIntroduction}
          onFinish={async () => {
            if (!usesNewCurriculum) { await advanceAfterTheme(activeStoryThemes.length); return; }
            await savePendingThemeTransition(null);
            setBookBuilderResumeStep(0);
            setScene("book_builder");
          }}
        />
      )}
      {(scene === "bookend_intro" || scene === "bookend_outro") && (
        <BookendInvitation
          kind={scene === "bookend_intro" ? "intro" : "outro"}
          busy={bookendBusy}
          onVoice={() => startBookendVoice(scene === "bookend_intro" ? "intro" : "outro")}
          onVideo={() => startBookendVideo(scene === "bookend_intro" ? "intro" : "outro")}
          onSkip={() => finishBookend().catch(error => {
            console.error("bookend skip error", error);
            alert("次の画面へ進めませんでした。");
          })}
        />
      )}
      {scene === "all_curriculum_extras" && <BookCurriculumExtras
        groups={curriculumExtraGroups(questionsDB)} busy={themeExtrasBusy}
        onFree={() => { setBookContentsTab("questions"); setScene("question_library"); }}
        onBack={() => setScene('theme_complete')}
        onConfirm={async selected => {
          if (themeExtrasBusyRef.current) return;
          themeExtrasBusyRef.current = true;
          setThemeExtrasBusy(true);
          try { await startSelectedThemeExtras(selected, true); }
          catch { alert('追加の問いを開けませんでした。選んだ内容は保持しています。'); }
          finally { themeExtrasBusyRef.current = false; setThemeExtrasBusy(false); }
        }}/>}
      {scene === "theme_more" && (
        <ThemeMorePicker
          theme={activeStoryThemes.find(theme => theme.order === completedThemeOrder) || null}
          options={themeExtraOptions(activeStoryThemes.find(theme => theme.order === completedThemeOrder)?.code, questionsDB)}
          selectedIds={selectedThemeExtraIds}
          onSelectionChange={changeSelectedThemeExtras}
          onBack={() => setScene("theme_complete")}
        />
      )}
      {scene === "theme_memory_request" && (
        <ThemeMemoryRequestComposer
          supabaseClient={supabaseClient}
          bookProjectId={foundation?.project?.id}
          subjectName={foundation?.person?.preferred_name || foundation?.person?.display_name || user?.name || "あなた"}
          onBack={() => setScene(themeMemoryReturnScene || "home")}
          onSent={() => {}}
        />
      )}
      {scene === "story_request" && (
        <StoryRequestComposer
          client={supabaseClient}
          bookProjectId={foundation?.project?.id}
          initialTheme={storyRequestFromHome ? undefined : activeStoryThemes.find(theme => theme.order === completedThemeOrder)}
          questions={questionsDB}
          onBack={() => setScene(storyRequestFromHome ? "home" : "theme_complete")}
          backLabel={storyRequestFromHome ? "BOOK制作ホームに戻る" : "テーマ終了画面に戻る"}
        />
      )}
      {scene === "theme_memory_manager" && (
        <StoryRequestManager
          client={supabaseClient}
          bookProjectId={foundation?.project?.id}
          onBack={() => setScene("home")}
          onLegacy={() => setScene("theme_memory_legacy_manager")}
        />
      )}
      {scene === "theme_memory_legacy_manager" && (
        <ThemeMemoryRequestManager
          supabaseClient={supabaseClient}
          bookProjectId={foundation?.project?.id}
          onBack={() => setScene("theme_memory_manager")}
          onStartNew={() => setScene("theme_memory_manager")}
        />
      )}
      {scene === "theme_intro" && foundation?.project?.onboarding_status === "completed" && (
        <Scene_ThemeIntro
          theme={activeStoryThemes.find(theme => theme.order === completedThemeOrder + 1) || null}
          carriedTrial={{ client: supabaseClient, userId: user?.id, projectId: foundation?.project?.id }}
          onReviewCarriedTrial={openCarriedAnswer}
          onBack={returnToCompletedTheme}
          notificationLabel={formatNextNotificationLabel(notificationPref, new Date(), Boolean(user?.email))}
          onChangeDelivery={() => {
            setNotificationSetupReturnScene("theme_intro");
            setScene("notification_setup");
          }}
          onWait={() => leaveThemeTransition("home")}
          onContinue={() => leaveThemeTransition(1)}
        />
      )}
      {scene === "token_completion" && (
        <Scene_TokenCompletion
          onLogin={() => setScene(-1)}
        />
      )}

      {scene === "end_today" && (
        <Scene_EndToday
          notificationPref={notificationPref}
          hasSavedAnswer={endTodayHasSavedAnswer}
          onOpenStoryPages={() => { setStoryPagesReturnScene("home"); setStoryPagesFocusAnswerId(null); setScene("story_pages"); }}
          onResume={() => setScene(themeResumeContext ? "theme_resume" : 1)}
        />
      )}

      {scene === "story_pages" && (

<Scene_StoryPages
  user={user}
  foundation={foundation}
  questionSet={questionsDB}
  initialAnswerId={storyPagesFocusAnswerId}
  pendingNarrations={recoverableRecordings.filter(item => item.deferred_at).map(item => ({
    id:item.id,
    title:questionsDB.find(question => Number(question.sequence_order) === Number(item.sequence_order))?.content,
    resume:() => resumeStagedRecording(item),
  }))}
  pendingNarrationBusy={recordingRecoveryBusy}
  onOpenLifeOutline={() => {
    setLifeOutlineStatus("idle");
    setLifeOutlineReturnScene("story_pages");
    setScene("life_outline_summary");
  }}
  onTalkMore={() => {
    resetVoiceData();
    setScene(themeResumeContext ? "theme_resume" : 1);
  }}
  onEditRecord={startEditRecording}
  onOpenBookend={kind => beginBookend(kind, "story_pages")}
  onBack={() => { if (storyPagesReturnScene === "book_builder") setBookBuilderResumeStep(1); setScene(storyPagesReturnScene); setStoryPagesReturnScene("home"); setStoryPagesFocusAnswerId(null); }}
/>

      )}
      <VideoStoryFlow
        open={Boolean(bookendVideoKind)}
        user={user}
        foundation={foundation}
        questionSet={questionsDB}
        stories={bookendVideoStories}
        supabaseClient={supabaseClient}
        initialPrompt={bookendVideoKind ? {
          kind: "custom",
          label: BOOKEND_PROMPTS[bookendVideoKind].label,
          text: BOOKEND_PROMPTS[bookendVideoKind].text,
          bookendKind: bookendVideoKind
        } : null}
        onSaved={() => finishBookend()}
        onClose={() => {
          setBookendVideoKind(null);
          updateBookendState({ pending_transition_phase: `bookend_${foundation?.project?.theme_experience_state?.bookend_kind || "intro"}` })
            .catch(error => console.error("bookend video close error", error));
        }}
      />
    </div>
    </BookQuestionFlow.Provider>
    </BookHeaderGuards.Provider>
  );
}

function StoryThemeToggle({ label, value, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`w-full rounded-2xl border px-4 py-4 text-left transition ${
        value
          ? "bg-white/10 border-white/15 text-white"
          : "bg-black/25 border-white/5 text-white/38 opacity-75"
      }`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`w-6 h-6 rounded-full flex items-center justify-center text-sm shrink-0 ${
            value
              ? "bg-white/20 text-white"
              : "bg-white/5 text-white/30"
          }`}
        >
          {value ? "✓" : ""}
        </div>

        <p className="text-[0.95rem] leading-loose">
          {label}
        </p>
      </div>
    </button>
  );
}

function Scene_TokenAuthRequired({ token, tokenData, accountMismatch = false, onAuthenticated, onInvalid }) {
  const lineAuthEnabled = import.meta.env.VITE_LINE_AUTH_ENABLED === "true";
  const [step, setStep] = useState("ready");
  const [pin, setPin] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const emailAuthAvailable = Boolean(maskedEmail || tokenData?.email_masked);

  const continueWithLine = async () => {
    setLoading(true);
    try {
      const { error } = await startLineSignIn(supabaseClient, getAuthReturnUrlFromCurrentLocation());
      if (error) throw error;
      // The app resolves the delivery token again after OAuth and compares
      // its recipient to session.user.id before loading any story data.
    } catch {
      alert("LINEで確認できませんでした。少し時間をおいて、もう一度お試しください。");
      setLoading(false);
    }
  };

  const sendCode = async () => {
    try {
      setLoading(true);

      const result = await startTokenAuthOnServer(token);

      setMaskedEmail(result.maskedEmail || "");
      setStep("pin");
    } catch (e) {
      console.error("token auth send error", e);

      const message =
        e instanceof Error
          ? e.message
          : String(e || "unknown error");

      if (
        message.includes("otp_rate_limited") ||
        message.includes("送信回数")
      ) {
        setStep("pin");

        alert(
          "認証コードの送信回数が短時間で多くなっています。\n\nすでに届いている最新の認証コードを入力してください。届いていない場合は、少し時間を置いてから再送してください。"
        );
        return;
      }

      alert(`認証コードを送信できませんでした。\n${message}`);
    } finally {
      setLoading(false);
    }
  };



  const verifyCode = async () => {
    try {
      setLoading(true);

      const result = await verifyTokenAuthOnServer({
        token,
        pin
      });

      const session = result.session;

      const { error: sessionError } = await supabaseClient.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token
      });
      if (sessionError) throw sessionError;
      await onAuthenticated();
    } catch (e) {
      console.error("token auth verify error", e);

      const message =
        e instanceof Error
          ? e.message
          : String(e || "unknown error");

      alert(`認証コードが正しくありません。\n${message}`);
    } finally {
      setLoading(false);
    }
  };

  if (!token || !tokenData?.user_id) {
    return (
      <Scene_TokenInvalid onBack={onInvalid} />
    );
  }

  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-6 text-center">
      <div className="space-y-7 mb-12 text-narrative">
        <p className="text-white/90 text-[1.08rem]">
          物語の続きを開きます
        </p>

        <p className="text-white/62 text-[0.96rem] leading-loose">
          {accountMismatch && <>現在ログインしているアカウントとは、<br />この問いの宛先が異なります。<br /><br /></>}
          {lineAuthEnabled
            ? <>ご本人確認のため、<br />前回と同じログイン方法を選んでください。</>
            : <>ご本人確認のため、<br />登録済みのメールアドレスに<br />認証コードをお送りします。</>}
        </p>

        {(maskedEmail || tokenData.email_masked) && (
          <p className="text-white/42 text-sm leading-loose">
            送信先：{maskedEmail || tokenData.email_masked}
          </p>
        )}
      </div>

      {accountMismatch && <p className="mb-6 text-sm text-white/55">認証が完了すると、問いの宛先のアカウントに切り替わります。</p>}
      {lineAuthEnabled && step === "ready" && <div className="w-full max-w-[280px] mb-6 space-y-3">
        <button type="button" onClick={continueWithLine} disabled={loading}
          className={`btn-quiet bg-white/10 w-full py-4 rounded-full text-white ${loading ? "opacity-40" : ""}`}>
          LINEで確認して開く
        </button>
        <p className="ui-small">LINEで登録・連携した方はこちら</p>
      </div>}
      {step === "ready" && emailAuthAvailable ? (
        <button
          type="button"
          onClick={sendCode}
          disabled={loading}
          className={`btn-quiet bg-white/10 w-full max-w-[280px] py-4 rounded-full text-white ${
            loading ? "opacity-40" : ""
          }`}
        >
          {loading ? "確認中..." : lineAuthEnabled ? "メールに認証コードを送る" : "認証コードを送る"}
        </button>
      ) : step === "pin" ? (
        <div className="w-full max-w-[280px] space-y-6">
          <input
            type="text"
            className="quiet-input tracking-widest text-xl text-center"
            value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="メール記載の数字（6〜8桁）"
            maxLength="8"
          />

          <button
            type="button"
            onClick={verifyCode}
            disabled={!/^\d{6,8}$/.test(pin) || loading}
            className={`btn-quiet bg-white/10 w-full py-4 rounded-full text-white ${
              !/^\d{6,8}$/.test(pin) || loading ? "opacity-40" : ""
            }`}
          >
            {loading ? "確認中..." : "続きを開く"}
          </button>

          <button
            type="button"
            onClick={sendCode}
            disabled={loading}
            className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
          >
            認証コードを再送する
          </button>
        </div>
      ) : null}
      {accountMismatch && <button type="button" onClick={onInvalid} disabled={loading} className="mt-6 py-3 text-white/55 text-sm underline underline-offset-4">切り替えずに戻る</button>}
    </div>
  );
}

function Scene_TokenInvalid({ onBack, issue = "invalid", onRetry }) {
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-6 text-center">
      <div className="space-y-7 mb-12 text-narrative">
        <p className="text-white/90 text-[1.08rem]">
          {issue === "unavailable" ? "問いのリンクを確認できませんでした" : issue === "project_unavailable" ? "この問いの物語を開けませんでした" : "このリンクは開けませんでした"}
        </p>

        <p className="text-white/62 text-[0.96rem] leading-loose">
          {issue === "unavailable" ? <>通信またはサーバーで一時的な問題が発生しています。<br />少し時間をおいて、もう一度お試しください。</> : issue === "project_unavailable" ? <>このアカウントでは、問いの対象の物語を確認できませんでした。<br />ログインして、物語の続きを開いてください。</> : <>このリンクを確認できませんでした。<br />ログインして、物語の続きを開いてください。</>}
        </p>
      </div>

      {issue === "unavailable" && onRetry && <button type="button" onClick={onRetry} className="btn-quiet bg-white/10 w-full max-w-[280px] py-4 rounded-full text-white mb-4">もう一度確認する</button>}
      <button
        type="button"
        onClick={onBack}
        className="btn-quiet bg-white/10 w-full max-w-[280px] py-4 rounded-full text-white"
      >
        ログイン画面へ
      </button>
    </div>
  );
}


export function Scene_Login({ onLogin, giftPreview, familyInvitePreview,
  existingAccountOnly = false, familyPlaceLogin = false, familyTrialSave = false,
  familyLineInvite = false, authReturnUrlOverride = null, paidReceiptEmail = null, resumeEmailRecovery
}) {
  const supporterInvitationUrl = getSupporterInvitationUrlFromCurrentLocation();
  const authReturnUrl = authReturnUrlOverride || getAuthReturnUrlFromCurrentLocation();
  const preferEmailCode = familyPlaceLogin &&
    (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
  const isSupporterInviteLogin = Boolean(supporterInvitationUrl);
  const isTrialEntry = getEntryModeFromUrl() === "trial";
  const isGiftEntry = Boolean(getGiftClaimTokenFromUrl()) && Boolean(
    giftPreview?.valid || giftPreview?.claimed
  );
  const isFamilyInviteEntry = Boolean(getFamilyInviteTokenFromUrl()) && Boolean(
    familyInvitePreview?.valid || familyInvitePreview?.claimed
  );
  // Keep trial and invitation identity-claim flows unchanged until their
  // separate account-linking tests are complete.
  const lineAuthEnabled = import.meta.env.VITE_LINE_AUTH_ENABLED === "true"
    && !isTrialEntry && !isGiftEntry && !isFamilyInviteEntry && !isSupporterInviteLogin;
  const [recoveringEmailLink, setRecoveringEmailLink] = useState(Boolean(resumeEmailRecovery));
  const [resumeEmailTicket, setResumeEmailTicket] = useState(resumeEmailRecovery?.ticket || null);
  const [resumeEmailSent, setResumeEmailSent] = useState(false);
  const [emailSendError, setEmailSendError] = useState('');
  const [mode, setMode] = useState(
    paidReceiptEmail ? "paid_receipt" : isSupporterInviteLogin ? "supporter"
      : existingAccountOnly || recoveringEmailLink ? "returning" : "entry"
  ); // entry | new | returning | supporter | pin
  const [authMode, setAuthMode] = useState(null); // new | returning | supporter
  const [email, setEmail] = useState(paidReceiptEmail || "");
  const [familyName, setFamilyName] = useState("");
  const [givenName, setGivenName] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const sending = useRef(false);
  const [delivery, setDelivery] = useState(null);
  const [remaining, setRemaining] = useState(0);
  const waitingForCode = remaining > 0 && delivery?.mode === mode && delivery.address === email.trim().toLowerCase();
  const emailSendLabel = waitingForCode ? "認証コードの入力に戻る"
    : preferEmailCode ? "認証コードを送る" : "ログイン用メールを送る";
  useEffect(() => {
    if (!delivery?.until) return;
    const tick = () => {
      const left = secondsLeft(delivery.until);
      setRemaining(left);
      if (!left) clearInterval(timer);
    };
    const timer = setInterval(tick, 1000);
    const refresh = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [delivery]);
  const [loginPhone, setLoginPhone] = useState("");
  const [phoneCodeSent, setPhoneCodeSent] = useState(false);
  const [phoneLoginError, setPhoneLoginError] = useState("");
  const phoneLoginAvailable = !isTrialEntry && !isGiftEntry && !isFamilyInviteEntry &&
    !isSupporterInviteLogin && !paidReceiptEmail && !purchaseHandoffToken();

  async function continueWithPhone(event) {
    event.preventDefault();
    setLoading(true);
    setPhoneLoginError("");
    try {
      const phone = normalizeLoginPhone(loginPhone);
      if (!phoneCodeSent) {
        const { error } = await supabaseClient.auth.signInWithOtp({ phone, options: { shouldCreateUser: false } });
        if (error) throw error;
        setPhoneCodeSent(true);
      } else {
        const { data, error } = await supabaseClient.auth.verifyOtp({ phone, token: pin, type: "sms" });
        if (error || !data.user) throw error || new Error("Authentication incomplete");
        if (import.meta.env.VITE_FAMILY_CONNECTION_TEST === "true" && !data.user.email &&
            !hasLineIdentity(data.user)) return; // The family entry handles phone-only sessions.
        const profile = await ensureProfileExists(data.user);
        onLogin({ ...profile, id: data.user.id, email: data.user.email || "" });
      }
    } catch {
      setPhoneLoginError("電話番号または認証コードをご確認ください。");
    } finally {
      setLoading(false);
    }
  }

  const canVerifyPin = /^\d{6,8}$/.test(pin) && !loading;

  const handleReturningLineLogin = async () => {
    setLoading("line");
    try {
      // Returning sign-in must not reuse an abandoned registration draft.
      takeLineRegistrationDraft(window.sessionStorage);
      const { error } = await startLineSignIn(supabaseClient, authReturnUrl);
      if (error) throw error;
    } catch {
      alert("LINEで続けられませんでした。少し時間をおいて、もう一度お試しください。");
      setLoading(false);
    }
  };

  const handleStartLineRegistration = async () => {
    if (!familyPlaceLogin && (!familyName.trim() || !givenName.trim())) {
      alert("お名前を入力してください。");
      return;
    }
    setLoading("line");
    try {
      if (familyPlaceLogin) takeLineRegistrationDraft(window.sessionStorage);
      else saveLineRegistrationDraft(window.sessionStorage, { familyName, givenName });
      const { error } = await startLineSignIn(supabaseClient, authReturnUrl);
      if (error) throw error;
    } catch (error) {
      console.error("LINE sign-in failed", error);
      takeLineRegistrationDraft(window.sessionStorage);
      alert("LINEで続けられませんでした。少し時間をおいて、もう一度お試しください。");
      setLoading(false);
    }
  };

const checkExistingProfileByEmail = async (targetEmail) => {
  const normalizedEmail = String(targetEmail || "").trim().toLowerCase();

  if (!normalizedEmail) return false;

  const { data, error } = await supabaseClient.functions.invoke("check-existing-email", {
    body: {
      email: normalizedEmail
    }
  });

  if (error) {
    console.warn("existing profile email check function failed", error);
    return null;
  }

  return Boolean(data?.exists);
};

  const handleDevLogin = async () => {
    if (!isDevMode()) return;

    if (!DEV_LOGIN_EMAIL || !DEV_LOGIN_PASSWORD) {
      alert("開発用ログインのメールアドレスとパスワードを環境変数で設定してください。");
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabaseClient.auth.signInWithPassword({
        email: DEV_LOGIN_EMAIL,
        password: DEV_LOGIN_PASSWORD
      });

      if (error) {
        console.error("dev login error", error);
        alert("開発用ログインに失敗しました。");
        return;
      }

      const {
        data: { session },
        error: sessionError
      } = await supabaseClient.auth.getSession();

      if (sessionError || !session) {
        console.error("dev session error", sessionError);
        alert("ログイン情報の取得に失敗しました。");
        return;
      }

      const profile = await ensureProfileExists(session.user, {
        email: session.user.email
      });

      onLogin({
        id: session.user.id,
        ...profile,
        email: session.user.email || profile?.email || "",
        name: profile?.display_name || profile?.name || "あなた",
        family_name: profile?.family_name || "開発",
        given_name: profile?.given_name || "太郎",
        display_name: profile?.display_name || profile?.name || "開発 太郎",
        preferred_name: profile?.preferred_name || "太郎さん"
      });
    } catch (e) {
      console.error("dev login unexpected error", e);
      alert("開発用ログインでエラーが発生しました。");
    } finally {
      setLoading(false);
    }
  };

  async function resendToOriginalAddress() {
    setEmailSendError('');
    setLoading(true);
    try {
      const { data } = await supabaseClient.functions.invoke('resume-email-retry', {
        body: { action: 'resend', ticket: resumeEmailTicket },
      });
      if (data?.status === 'sent') {
        setResumeEmailSent(true);
      } else if (data?.status === 'wait') {
        setEmailSendError('少し時間をおいてから、もう一度お試しください。');
      } else {
        setResumeEmailTicket(null);
        setEmailSendError('登録したメールアドレスを入力して、もう一度お試しください。');
      }
    } catch {
      setResumeEmailTicket(null);
      setEmailSendError('登録したメールアドレスを入力して、もう一度お試しください。');
    } finally {
      setLoading(false);
    }
  }

  const handleSendPin = async (targetMode = mode) => {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const isNewMode = targetMode === "new";
    if (existingAccountOnly && isNewMode) return;
    const isSupporterMode = targetMode === "supporter";
    const isReturningMode = targetMode === "returning" || isSupporterMode;
    setEmailSendError('');

    if (!normalizedEmail) {
      alert("メールアドレスを入力してください。");
      return;
    }

    if (isNewMode && !familyPlaceLogin && (!familyName.trim() || !givenName.trim())) {
      alert("お名前を入力してください。");
      return;
    }

    if (sending.current || loading) return;
    if (delivery?.address === normalizedEmail && delivery.mode === targetMode && secondsLeft(delivery.until)) {
      setAuthMode(targetMode);
      setMode("pin");
      return;
    }
    sending.current = true;
    setLoading("email");
    try {
      // A family-app Auth user can exist before the required profile is complete.
      // Verify the contact first and let the authenticated family app resume the form.
      if (isNewMode && !familyPlaceLogin) {
        const exists = await checkExistingProfileByEmail(normalizedEmail);

        if (exists === null) {
          alert("メールアドレスの確認ができませんでした。少し時間をおいてから、もう一度お試しください。");
          return;
        }

        if (exists === true) {
          setEmail(normalizedEmail);
          setMode("returning");
          alert("このメールアドレスは、すでに登録されています。前回の続きを開くからお進みください。");
          return;
        }
      }

      try {
        await bindPurchaseHandoffEmail(supabaseClient, purchaseHandoffToken(), normalizedEmail);
      } catch (cause) {
        alert(cause?.message || '購入手続きを確認できませんでした。もう一度お試しください。');
        return;
      }

      let returningRedirect = authReturnUrl;
      if (targetMode === 'returning' && !familyTrialSave && !familyLineInvite && !authReturnUrlOverride
        && !isTrialEntry && !isGiftEntry && !isFamilyInviteEntry && canPrepareResumeEmailRetry(authReturnUrl)) {
        try {
          const { data } = await supabaseClient.functions.invoke('resume-email-retry', {
            body: { action: 'prepare', email: normalizedEmail, returnUrl: authReturnUrl },
          });
          const ticket = activeResumeEmailRetryTicket(data?.ticket);
          if (ticket) {
            const url = new URL(authReturnUrl);
            url.searchParams.set(resumeEmailRetryParam, ticket);
            returningRedirect = url.href;
          }
        } catch {
          // Email login remains available if the optional retry service is down.
        }
      }

      const { error } = await supabaseClient.auth.signInWithOtp({
        email: normalizedEmail,
        options: isNewMode
          ? familyPlaceLogin ? { emailRedirectTo: authReturnUrl } : {
              emailRedirectTo: authReturnUrl,
              data: {
                family_name: familyName.trim(),
                given_name: givenName.trim(),
                display_name: `${familyName.trim()} ${givenName.trim()}`.trim(),
                preferred_name: `${givenName.trim()}さん`
              }
            }
          : isReturningMode
            ? {
              shouldCreateUser: false,
              emailRedirectTo:
                isSupporterMode && supporterInvitationUrl
                  ? supporterInvitationUrl
                  : returningRedirect
              }
              : targetMode === "paid_receipt"
                ? { emailRedirectTo: authReturnUrl }
                : undefined
      }).catch(error => ({ error }));

      const feedback = emailFeedback(error);
      if (!feedback) {
        const message = String(error.message || "").toLowerCase();
        if (mode === "pin" || recoveringEmailLink) {
          setEmailSendError("メールを送れませんでした。宛先を確認して、もう一度お試しください。");
          return;
        }
        if (
          isReturningMode &&
          (
            message.includes("not found") ||
            message.includes("signup") ||
            message.includes("signups")
          )
        ) {
          alert("このメールアドレスの登録が見つかりませんでした。はじめて利用する方は、そちらからお進みください。");
          setMode("entry");
          return;
        }

        alert("認証メールを送れませんでした。メールアドレスをご確認のうえ、もう一度お試しください。");
        return;
      }

      setDelivery({ address: normalizedEmail, mode: targetMode, kind: feedback.kind,
        until: feedback.seconds ? Date.now() + feedback.seconds * 1000 : 0 });
      setRemaining(feedback.seconds);
      setEmail(normalizedEmail);
      setAuthMode(targetMode);
      if (mode !== "pin" || feedback.kind === "sent") setPin("");
      setMode("pin");
    } finally {
      sending.current = false;
      setLoading(false);
    }
  };

  const handleUseSupporterCode = () => {
    const normalizedEmail = String(email || "").trim().toLowerCase();

    if (!normalizedEmail) {
      alert("メールアドレスを入力してください。");
      return;
    }

    if (delivery?.address !== normalizedEmail || delivery.mode !== "supporter") setDelivery(null);
    setEmail(normalizedEmail);
    setAuthMode("supporter");
    setPin("");
    setMode("pin");
  };

  const handleVerifyPin = async () => {
    const normalizedEmail = String(email || "").trim().toLowerCase();

    setLoading(true);

    const { data, error } = await supabaseClient.auth.verifyOtp({
      email: normalizedEmail,
      token: pin,
      type: "email"
    });

    if (error) {
      setLoading(false);
      console.error(error);
      alert("コードが正しくありません。");
      return;
    }

    const {
      data: { session },
      error: sessionError
    } = await supabaseClient.auth.getSession();

    if (sessionError || !session) {
      setLoading(false);
      console.error("session error", sessionError);
      alert("ログイン情報の取得に失敗しました。もう一度お試しください。");
      return;
    }

    if (authMode === "paid_receipt") {
      setLoading(false);
      onLogin(session.user);
      return;
    }

    const userId = session.user.id;
    const fullName = `${familyName} ${givenName}`.trim();
    const preferredName = givenName ? `${givenName}さん` : fullName || "あなた";

    const registrationData =
      authMode === "new" && !familyPlaceLogin
        ? {
            email: normalizedEmail,
            familyName,
            givenName,
            fullName,
            preferredName
          }
        : {
            email: normalizedEmail
          };

    let profile;

    try {
      profile = await ensureProfileExists(session.user, registrationData);
    } catch (e) {
      setLoading(false);
      console.error(e);
      alert("プロフィールの保存に失敗しました。");
      return;
    }

    setLoading(false);

    setTimeout(() => {
      onLogin({
        id: userId,
        ...profile,
        email: session.user.email || normalizedEmail,
        name: profile?.display_name || profile?.name || fullName || "あなた",
        family_name: profile?.family_name || (authMode === "new" ? familyName : null),
        given_name: profile?.given_name || (authMode === "new" ? givenName : null),
        display_name: profile?.display_name || profile?.name || fullName || "あなた",
        preferred_name: profile?.preferred_name || (authMode === "new" ? preferredName : "あなた")
      });
    }, 100);
  };

  const goEntry = () => {
    setRecoveringEmailLink(false);
    setResumeEmailTicket(null);
    setResumeEmailSent(false);
    setEmailSendError('');
    setMode(isSupporterInviteLogin ? "supporter" : "entry");
    setAuthMode(null);
    setPin("");
  };

  if (familyLineInvite && lineAuthEnabled && mode === 'entry') {
    return <main className="fp-app">
      <section className="fp-section fp-form fp-invite-entry">
        <h1>家族からの招待</h1>
        <p>LINEでログインして、招待を受け取ります。</p>
        <button type="button" className="fp-primary" onClick={handleReturningLineLogin} disabled={loading}>
          {loading === 'line' ? 'LINEを開いています…' : 'LINEで続ける'}
        </button>
        <button type="button" className="fp-secondary" onClick={() => setMode('returning')} disabled={loading}>
          既存アカウントでログイン
        </button>
      </section>
    </main>;
  }

  return (
    <div className={`h-full flex flex-col items-center justify-center fade-enter px-4 text-center overflow-y-auto ${mode === 'entry' && !isFamilyInviteEntry && !isGiftEntry && !isTrialEntry && !familyPlaceLogin ? 'book-auth-entry' : ''}`}>
      {mode === "paid_receipt" && (
        <section className="w-full max-w-[320px] space-y-4 py-8">
          <h2>申込みの本人確認</h2>
          <p>申込時のメールアドレスに認証コードを送ります。</p>
          <button type="button" className="btn-quiet w-full rounded-full py-4"
            onClick={() => handleSendPin("paid_receipt")} disabled={loading}>
            {loading ? "送信中…" : "認証メールを送る"}
          </button>
        </section>
      )}
      {mode === "supporter" && (
        <div className="w-full max-w-[320px] space-y-8 py-10 fade-enter">
          <div className="space-y-5 text-narrative">
            <p className="text-white/40 text-xs tracking-[0.18em]">
              お手伝いの依頼
            </p>

            <p className="text-[1.1rem] text-white/90 leading-loose">
              お手伝いの依頼を開く
            </p>

            <p className="ui-small leading-loose">
              メールを受け取ったアドレスと、<br />
              メールに記載された認証コードを使います。
            </p>
          </div>

          <div>
            <p className="ui-label mb-2">メールアドレス</p>
            <input
              type="email"
              className="quiet-input"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>

          <div className="space-y-4">
            <button
              type="button"
              onClick={handleUseSupporterCode}
              disabled={!email || loading}
              className={`btn-quiet w-full py-4 rounded-full text-sm ${
                !email || loading ? "opacity-40" : ""
              }`}
            >
              認証コードを入力する
            </button>

            <button
              type="button"
              onClick={() => handleSendPin("supporter")}
              disabled={!email || loading}
              className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
            >
              {loading ? "送信中..." : "認証メールを送り直す"}
            </button>
          </div>
        </div>
      )}

      {mode === "entry" && (
        <div className="w-full max-w-[320px] space-y-8 py-10">
          <div className="space-y-5 text-narrative">
            {isFamilyInviteEntry ? (
              <>
                <p className="text-amber-100/42 text-xs tracking-[0.18em]">
                  たて糸♾️よこ糸への招待
                </p>
                <p className="text-[1.15rem] text-white/90 leading-loose">
                  {familyInvitePreview?.recipient_name || "あなた"}へ、<br />
                  {familyInvitePreview?.inviter_name || "ご家族"}さんから届きました
                </p>
                {familyInvitePreview?.personal_message && (
                  <p className="whitespace-pre-wrap rounded-2xl border border-amber-100/10 bg-amber-100/[0.035] px-5 py-4 text-[0.92rem] leading-loose text-amber-50/58">
                    {familyInvitePreview.personal_message}
                  </p>
                )}
                <p className="text-white/55 text-[0.95rem] leading-loose">
                  招待を受け取ると、サービスの紹介を見てから<br />
                  始め方を選べます。
                </p>
              </>
            ) : isGiftEntry ? (
              <>
                <p className="text-amber-100/42 text-xs tracking-[0.18em]">
                  A GIFT FOR YOU
                </p>

                <p className="text-[1.15rem] text-white/90 leading-loose">
                  {giftPreview?.recipient_name || "あなた"}へ、<br />
                  物語をたどる時間が届きました
                </p>

                {giftPreview?.gift_message && (
                  <p className="whitespace-pre-wrap rounded-2xl border border-amber-100/10 bg-amber-100/[0.035] px-5 py-4 text-[0.92rem] leading-loose text-amber-50/58">
                    {giftPreview.gift_message}
                  </p>
                )}

                <p className="text-white/55 text-[0.95rem] leading-loose">
                  {lineAuthEnabled ? (
                    <>お名前を入力してLINEで進むと、<br />{giftPreview?.purchaser_name || "ご家族"}からの贈りものを開けます。メールも選べます。</>
                  ) : (
                    <>お名前とメールアドレスを登録すると、<br />{giftPreview?.purchaser_name || "ご家族"}からの贈りものを開けます。</>
                  )}
                </p>
              </>
            ) : isTrialEntry ? (
              <>
                <p className="text-white/40 text-xs tracking-[0.18em]">
                  無料体験・3つの問い
                </p>

                <p className="text-[1.1rem] text-white/90 leading-loose">
                  まず、3つの問いを<br />
                  試してみませんか
                </p>

                <p className="text-white/55 text-[0.95rem] leading-loose">
                  声でも文章でも、物語づくりを体験できます。<br />
                  料金はかかりません。残した内容は、<br />
                  購入後もそのまま引き継がれます。
                </p>
              </>
            ) : familyPlaceLogin ? (
              <>
                <p className="text-[1.1rem] text-white/90">{familyTrialSave ? "語りを家族アプリに保存する" : "家族の物語をはじめる"}</p>
                <p className="text-white/55 text-[0.95rem] leading-loose">
                  はじめての方も、以前に利用した方も、同じアカウントで続けられます。
                </p>
              </>
            ) : (
              <>
                <p className="book-auth-entry-brand">たて糸♾️よこ糸BOOK</p>
                <p className="book-auth-entry-title text-[1.1rem] text-white/90">
                  この物語を開くために
                </p>

                <p className="book-auth-entry-copy text-white/55 text-[0.95rem] leading-loose">
                  {lineAuthEnabled ? (
                    <>はじめての方は、お名前を入力してLINEで進めます。<br />前回の続きも、同じ方法で開けます。メールも選べます。</>
                  ) : (
                    <>はじめて利用する方は、お名前とメールアドレスを登録します。<br />以前に利用した方は、メールアドレスで前回の続きが開けます。</>
                  )}
                </p>
              </>
            )}
          </div>

          <div className="space-y-4">
            {!existingAccountOnly && <button
              type="button"
              onClick={() => setMode("new")}
              disabled={loading}
              className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
            >
              {isFamilyInviteEntry ? "招待を受け取る" : isGiftEntry ? "贈りものを受け取る" : isTrialEntry ? "無料体験をはじめる" : familyTrialSave ? "新規登録" : "はじめて利用する"}
            </button>}

            <button
              type="button"
              onClick={() => setMode("returning")}
              disabled={loading}
              className="w-full py-4 rounded-full border border-white/10 text-white/65 text-sm"
            >
              {isFamilyInviteEntry || isGiftEntry ? "登録済みの方はこちら" : isTrialEntry ? "体験の続きを開く" : familyTrialSave ? "既存アカウントでログイン" : "前回の続きを開く"}
            </button>

            {isDevMode() && (
              <button
                type="button"
                onClick={handleDevLogin}
                disabled={loading}
                className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
              >
                開発用ログイン
              </button>
            )}
          </div>
        </div>
      )}

      {mode === "new" && (
        <div className="w-full max-w-[320px] space-y-8 py-10 fade-enter">
          <div className="space-y-4 text-narrative">
            <p className="text-[1.1rem] text-white/90">
              {isFamilyInviteEntry ? "招待を受け取る" : isGiftEntry ? "贈りものを受け取る" : isTrialEntry ? "無料体験をはじめる" : familyTrialSave ? "新規登録" : "はじめて利用する"}
            </p>

            <p className="ui-small">
              {familyPlaceLogin ? "LINEかメールアドレスを選んでください。お名前は認証後に登録できます。" : lineAuthEnabled ? "お名前を入力して、LINEかメールを選んでください。" : "お名前とメールアドレスを教えてください。"}
            </p>
          </div>

          {!familyPlaceLogin && <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="ui-label mb-2">姓</p>
              <input
                type="text"
                className="quiet-input"
                value={familyName}
                onChange={e => setFamilyName(e.target.value)}
              />
            </div>

            <div>
              <p className="ui-label mb-2">名</p>
              <input
                type="text"
                className="quiet-input"
                value={givenName}
                onChange={e => setGivenName(e.target.value)}
              />
            </div>
          </div>}

          {lineAuthEnabled && (
            <button
              type="button"
              onClick={handleStartLineRegistration}
              disabled={(!familyPlaceLogin && (!familyName.trim() || !givenName.trim())) || loading}
              className={`btn-quiet bg-white/10 w-full py-4 rounded-full text-white ${(!familyPlaceLogin && (!familyName.trim() || !givenName.trim())) || loading ? "opacity-40" : ""}`}
            >
              {loading === "line" ? "LINEを開いています..." : "LINEで続ける"}
            </button>
          )}

          <div>
            <p className="ui-label mb-2">メールアドレス</p>
            <input
              type="email"
              className="quiet-input"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>

          <button
            type="button"
            onClick={() => handleSendPin("new")}
            disabled={!email || (!familyPlaceLogin && (!familyName || !givenName)) || loading}
            className={`btn-quiet w-full py-4 rounded-full text-sm ${
              !email || (!familyPlaceLogin && (!familyName || !givenName)) || loading ? "opacity-40" : ""
            }`}
          >
            {loading === "email" ? "送信中..." : emailSendLabel}
          </button>

          {!existingAccountOnly && <button
            type="button"
            onClick={goEntry}
            disabled={loading}
            className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
          >
            戻る
          </button>}
        </div>
      )}

      {mode === "returning" && (
        <form className="w-full max-w-[320px] space-y-8 py-10 fade-enter"
          onSubmit={event => {
            event.preventDefault();
            if (loading || resumeEmailSent) return;
            if (resumeEmailTicket) void resendToOriginalAddress();
            else void handleSendPin("returning");
          }}>
          {recoveringEmailLink ? <div className="space-y-4 text-narrative">
            <h1 className="text-[1.1rem] text-white/90">
              {resumeEmailSent ? "新しいログインメールを送りました" : "新しいログインリンクを送る"}
            </h1>
            <p className="ui-small">{resumeEmailSent
              ? "この端末で、いま届いたメールのボタンを押してください。"
              : resumeEmailTicket
                ? "このリンクは使用済みか、有効期限が切れています。元の宛先に新しいリンクを送れます。"
                : "このリンクは使用済みか、有効期限が切れています。登録したメールアドレスに、新しいリンクを送ります。"}
            </p>
          </div> : <div className="space-y-4 text-narrative">
            <p className="text-[1.1rem] text-white/90">
              {familyPlaceLogin ? '家族のチカラを開く'
                : isGiftEntry ? "贈りものを開く" : isTrialEntry ? "体験の続きを開く" : familyTrialSave ? "既存アカウントでログイン" : "前回の続きを開く"}
            </p>

            <p className="ui-small">
              {lineAuthEnabled
                ? (familyPlaceLogin ? 'LINEまたはメールアドレスで続けてください。' : "前回と同じログイン方法を選んでください。")
                : <>登録したメールアドレスを入力してください。<br />同じメールアドレスで、前回の続きが開きます。</>}
            </p>
          </div>}

          {lineAuthEnabled && !recoveringEmailLink && (
            <div className="space-y-3">
              <button type="button" onClick={handleReturningLineLogin} disabled={loading}
                className={`btn-quiet bg-white/10 w-full py-4 rounded-full text-white ${loading ? "opacity-40" : ""}`}>
                {loading === "line" ? "LINEを開いています..." : "LINEで続ける"}
              </button>
              <p className="ui-small">{familyPlaceLogin
                ? 'LINEをご利用の方はこちら。PCでもLINEの認証画面から進めます。'
                : 'LINEで登録・連携した方はこちら。メールで登録した方は、下からお進みください。'}</p>
            </div>
          )}

          {!resumeEmailTicket && !resumeEmailSent && <div>
            <label htmlFor="returning-login-email" className="ui-label block mb-2">メールアドレス</label>
            <input
              type="email" id="returning-login-email" autoComplete="email" required
              className="quiet-input"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
          </div>}

          {!resumeEmailSent && <button
            type="submit"
            disabled={(!email && !resumeEmailTicket) || loading}
            className="btn-quiet w-full py-4 rounded-full text-sm disabled:opacity-40"
          >
            {loading && loading !== "line" ? "送信中..." : resumeEmailTicket ? "同じメールアドレスに送る"
              : recoveringEmailLink ? "新しいログインリンクを送る" : emailSendLabel}
          </button>}

          {emailSendError && <p role="alert" className="ui-small">{emailSendError}</p>}

          {phoneLoginAvailable && !recoveringEmailLink && <button type="button" className="w-full py-3 underline underline-offset-4"
            onClick={() => { setMode("phone"); setPhoneCodeSent(false); setPin(""); setPhoneLoginError(""); }}
            disabled={loading}>電話番号でログイン</button>}

          {!existingAccountOnly && <button
            type="button"
            onClick={goEntry}
            disabled={loading}
            className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
          >
            {recoveringEmailLink ? "ほかのアカウント・方法でログイン" : "戻る"}
          </button>}
        </form>
      )}

      {mode === "phone" && (
        <form className="w-full max-w-[320px] space-y-4 py-10" onSubmit={continueWithPhone}>
          <label htmlFor="book-phone-login">{phoneCodeSent ? "SMS認証コード" : "登録済みの携帯電話番号"}</label>
          {phoneCodeSent
            ? <input key="code" id="book-phone-login" className="quiet-input" inputMode="numeric"
                autoComplete="one-time-code" required pattern="[0-9]{6}" value={pin}
                onChange={event => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} />
            : <input key="phone" id="book-phone-login" type="tel" className="quiet-input"
                autoComplete="tel" required value={loginPhone} onChange={event => setLoginPhone(event.target.value)} />}
          <button type="submit" className="btn-quiet w-full rounded-full py-4" disabled={loading}>
            {phoneCodeSent ? "ログイン" : "認証コードを送る"}
          </button>
          {phoneLoginError && <p role="alert">{phoneLoginError}</p>}
          <button type="button" className="py-3" disabled={loading}
            onClick={() => setMode("returning")}>戻る</button>
        </form>
      )}

      {mode === "pin" && (
        <div className="w-full max-w-[280px] space-y-8 py-10 fade-enter">
          <div className="space-y-4 text-narrative">
            <p className="text-[1.1rem] text-white/90">
              {delivery?.kind === "uncertain" ? "メールは届いていますか？"
                : delivery?.kind === "limited" ? "受信メールをご確認ください"
                : recoveringEmailLink ? "新しいログインメールを送りました"
                : delivery?.kind === "sent" && familyPlaceLogin ? "認証メールを送りました" : "認証コードを入力"}
            </p>

            <p className="ui-small">
              {delivery?.kind === "uncertain" ? "送信の確認に時間がかかっています。届いた場合は認証コードを入力してください。"
                : delivery?.kind === "limited" ? "届いている最新の認証コードを入力できます。"
                : recoveringEmailLink && !preferEmailCode
                ? "この端末で、いま届いたメールのボタンを押してください。メールに記載された認証コードも使えます。"
                : authMode === "supporter"
                ? "お手伝いの依頼メールに記載された認証コードを入力してください"
                : authMode === "paid_receipt"
                  ? "メールに記載された認証コードを入力してください。"
                : commercePurchaseReviewRequested() && getEntryModeFromUrl() === 'purchase'
                  ? "購入内容と無料3問の語りを引き継ぐため、メールに記載された数字をこの画面に入力してください。メールのURLは開かないでください。"
                  : preferEmailCode
                    ? "届いたメールの認証コードを、この画面に入力してください。"
                    : familyPlaceLogin
                    ? "メールのログイン用URLを開くか、記載された認証コードをすべて入力してください"
                    : "メールのボタンを押すか、記載された数字を6〜8桁すべて入力してください"}
            </p>
          </div>

          <input
            type="text"
            className="quiet-input tracking-widest text-xl"
            value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="メール記載の数字（6〜8桁）"
            maxLength={8}
          />
          {preferEmailCode && <p className="ui-small">
            ログイン中は、次回からホーム画面のアイコンを押すだけで開けます。
          </p>}

          <button
            type="button"
            onClick={handleVerifyPin}
            disabled={!canVerifyPin}
            className={`btn-quiet w-full py-4 rounded-full text-sm ${
              !canVerifyPin ? "opacity-40" : ""
            }`}
          >
            {loading && loading !== "email"
              ? "確認中..."
              : authMode === "supporter"
                ? "依頼を確認する"
                : authMode === "paid_receipt"
                  ? "本人確認する"
                : authMode === "returning"
                  ? isTrialEntry
                    ? "体験の続きを開く"
                    : "続きを開く"
                  : isTrialEntry
                    ? "無料体験をはじめる"
                    : "物語をはじめる"}
          </button>

          {delivery && <div className="space-y-2">
            {emailSendError && <p role="alert" className="ui-small">{emailSendError}</p>}
            {delivery.kind === "limited" && !delivery.until && <p className="ui-small">届かない場合は、少し待ってから再送してください。</p>}
            <button type="button" className="w-full py-3 text-sm disabled:opacity-70"
              disabled={Boolean(loading || remaining)} onClick={() => handleSendPin(authMode)}>
              {loading === "email" ? "送信中…" : remaining ? `再送まであと${remaining}秒` : "認証メールを再送する"}
            </button>
          </div>}
          {authMode !== "paid_receipt" && <button
            type="button"
            onClick={() => {
              setEmailSendError("");
              setPin("");
              setMode(authMode);
            }}
            disabled={Boolean(loading)}
            className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
          >
            {familyPlaceLogin && authMode === "returning" ? "メールアドレス・ログイン方法を変更" : "メールアドレスを修正する"}
          </button>}

          {isDevMode() && (
            <button
              type="button"
              onClick={handleDevLogin}
              disabled={loading}
              className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
            >
              開発用ログイン
            </button>
          )}
        </div>
      )}
      <a href="/contact/?source=app" className="mt-5 py-2 text-sm text-white/60 underline underline-offset-4">お問い合わせ</a>
    </div>
  );
}


function Scene_PurchaseStart({
  initialOrderType = "self",
  familyInvitation = null,
  checkoutWasCancelled,
  status,
  error,
  onPurchase,
  onReopenCheckout,
  onTryFree
}) {
  const isPreparingCheckout = status === "starting" || status === "checking";
  const checkoutOpened = status === "checkout_opened";
  const isWorking = isPreparingCheckout || checkoutOpened;
  const [orderType, setOrderType] = useState(initialOrderType === "gift" ? "gift" : "self");
  const [includeGiftPackage, setIncludeGiftPackage] = useState(true);
  const [discountCode, setDiscountCode] = useState("");
  const [appliedCode, setAppliedCode] = useState("");
  const [quote, setQuote] = useState(null);
  const [quoteStatus, setQuoteStatus] = useState("loading");
  const [quoteError, setQuoteError] = useState("");
  const [gift, setGift] = useState({
    recipient_name: "",
    recipient_email: "",
    gift_message: "",
    shipping_address: {
      postal_code: "",
      prefecture: "",
      city: "",
      line1: "",
      line2: ""
    }
  });
  const hasFamilyInvitePrice = Boolean(familyInvitation && orderType === "self");
  const noPaymentRequired = quoteStatus === "ready" && Number(quote?.amount_total || 0) === 0;

  useEffect(() => {
    setOrderType(initialOrderType === "gift" ? "gift" : "self");
  }, [initialOrderType]);

  const refreshQuote = async code => {
    setQuoteStatus("loading");
    setQuoteError("");
    try {
      const loadedQuote = await loadCommerceQuote({
        discountCode: hasFamilyInvitePrice ? "" : code,
        includeGiftPackage: orderType === "gift" && includeGiftPackage
      });
      const nextQuote = hasFamilyInvitePrice
        ? (() => {
            const baseBookAmount = Number(loadedQuote.amount_subtotal || 0);
            const familyDiscountAmount = Math.round(baseBookAmount * FAMILY_INVITE_DISCOUNT_PERCENT / 100);
            return {
              ...loadedQuote,
              discount_amount: familyDiscountAmount,
              amount_total: Math.max(0, Number(loadedQuote.amount_total || 0) - familyDiscountAmount),
              campaign_name: "家族招待 特別価格"
            };
          })()
        : loadedQuote;
      setQuote(nextQuote);
      setAppliedCode(hasFamilyInvitePrice ? "" : code);
      setQuoteStatus("ready");
      return nextQuote;
    } catch (quoteLoadError) {
      console.error("commerce quote error", quoteLoadError);
      setQuoteError(
        quoteLoadError?.message || "金額を確認できませんでした。入力内容をご確認ください。"
      );
      setQuoteStatus("error");
      return null;
    }
  };

  useEffect(() => {
    refreshQuote(appliedCode);
  }, [orderType, includeGiftPackage, hasFamilyInvitePrice]);

  const updateGiftAddress = (key, value) => {
    setGift(current => ({
      ...current,
      shipping_address: { ...current.shipping_address, [key]: value }
    }));
  };

  const handlePurchase = () => {
    if (!quote || quoteStatus !== "ready") return;
    if (orderType === "gift" && !gift.recipient_name.trim()) {
      setQuoteError("贈る相手のお名前を入力してください。");
      return;
    }
    if (
      orderType === "gift" &&
      includeGiftPackage &&
      ![
        gift.shipping_address.postal_code,
        gift.shipping_address.prefecture,
        gift.shipping_address.city,
        gift.shipping_address.line1
      ].every(value => value.trim())
    ) {
      setQuoteError("ギフトパッケージの配送先を入力してください。");
      return;
    }
    const checkoutWindow = Number(quote.amount_total || 0) > 0
      ? prepareCheckoutWindow()
      : null;
    onPurchase({
      orderType,
      discountCode: appliedCode,
      includeGiftPackage: orderType === "gift" && includeGiftPackage,
      gift,
      checkoutWindow
    });
  };

  const inputClass =
    "w-full rounded-2xl border border-white/10 bg-white/[0.045] px-4 py-3.5 text-[0.92rem] text-white outline-none placeholder:text-white/22 focus:border-amber-100/35";

  return (
    <div className="h-full overflow-y-auto fade-enter px-5 py-10">
      <div className="mx-auto w-full max-w-[500px] pb-10">
        <p className="mb-5 text-[0.72rem] tracking-[0.3em] text-white/32">
          PURCHASE
        </p>
        <h1 className="text-narrative text-[1.55rem] leading-[1.8] text-white/92">
          たて糸♾️よこ糸のお申し込み
        </h1>

        <div className="mt-8 grid grid-cols-2 rounded-full border border-white/10 bg-white/[0.025] p-1">
          {[
            ["self", "自分の物語"],
            ["gift", "大切な方へ贈る"]
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setOrderType(value)}
              disabled={isWorking}
              className={`rounded-full px-3 py-3 text-sm transition ${
                orderType === value ? "bg-white text-slate-900" : "text-white/48"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-7 rounded-[1.7rem] border border-white/10 bg-white/[0.025] px-5 py-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[0.96rem] text-white/84">たて糸♾️よこ糸（ブック＋Webブック）</p>
              <p className="mt-1 text-xs leading-relaxed text-white/32">
                税込・国内送料込み
              </p>
            </div>
            <p className="shrink-0 text-[1.05rem] text-white/86">
              {quote ? formatYen(quote.amount_subtotal) : "—"}
            </p>
          </div>

          {hasFamilyInvitePrice && (
            <div className="mt-5 flex items-center justify-between gap-3 border-t border-amber-100/10 pt-4">
              <p className="text-xs tracking-[0.1em] text-amber-100/52">家族招待 特別価格</p>
              <p className="text-xs text-amber-50/60">30% OFF</p>
            </div>
          )}

          {orderType === "gift" && (
            <label className="mt-5 flex cursor-pointer items-start gap-3 border-t border-white/8 pt-5">
              <input
                type="checkbox"
                checked={includeGiftPackage}
                onChange={event => setIncludeGiftPackage(event.target.checked)}
                className="mt-1 h-4 w-4 accent-amber-100"
              />
              <span className="flex-1">
                <span className="flex items-start justify-between gap-3 text-sm text-white/72">
                  <span>ギフトパッケージを付ける（おすすめ）</span>
                  <span className="shrink-0">
                    {quote && includeGiftPackage
                      ? formatYen(quote.gift_package_amount)
                      : formatYen(3000)}
                  </span>
                </span>
                <span className="mt-2 block text-xs leading-[1.8] text-white/32">
                  コンセプトブック、使い方、ご挨拶、受取用コードを整えてお届けします。
                </span>
              </span>
            </label>
          )}
        </div>

        {orderType === "gift" && (
          <div className="mt-6 space-y-3 rounded-[1.7rem] border border-white/10 bg-white/[0.025] px-5 py-5">
            <p className="mb-4 text-sm tracking-[0.08em] text-white/62">贈りものの内容</p>
            <input
              value={gift.recipient_name}
              onChange={event => setGift(current => ({ ...current, recipient_name: event.target.value }))}
              placeholder="贈る相手のお名前（必須）"
              className={inputClass}
            />
            <input
              type="email"
              value={gift.recipient_email}
              onChange={event => setGift(current => ({ ...current, recipient_email: event.target.value }))}
              placeholder="贈る相手のメールアドレス（任意）"
              className={inputClass}
            />
            <textarea
              value={gift.gift_message}
              onChange={event => setGift(current => ({ ...current, gift_message: event.target.value }))}
              placeholder="贈る言葉（任意）"
              rows={3}
              className={`${inputClass} resize-none leading-relaxed`}
            />

            {includeGiftPackage && (
              <div className="space-y-3 border-t border-white/8 pt-5">
                <p className="text-xs tracking-[0.1em] text-white/38">パッケージのお届け先</p>
                <div className="grid grid-cols-[0.85fr_1.15fr] gap-3">
                  <input
                    value={gift.shipping_address.postal_code}
                    onChange={event => updateGiftAddress("postal_code", event.target.value)}
                    placeholder="郵便番号"
                    className={inputClass}
                  />
                  <input
                    value={gift.shipping_address.prefecture}
                    onChange={event => updateGiftAddress("prefecture", event.target.value)}
                    placeholder="都道府県"
                    className={inputClass}
                  />
                </div>
                <input
                  value={gift.shipping_address.city}
                  onChange={event => updateGiftAddress("city", event.target.value)}
                  placeholder="市区町村"
                  className={inputClass}
                />
                <input
                  value={gift.shipping_address.line1}
                  onChange={event => updateGiftAddress("line1", event.target.value)}
                  placeholder="番地・建物名"
                  className={inputClass}
                />
                <input
                  value={gift.shipping_address.line2}
                  onChange={event => updateGiftAddress("line2", event.target.value)}
                  placeholder="部屋番号など（任意）"
                  className={inputClass}
                />
              </div>
            )}
          </div>
        )}

        {!hasFamilyInvitePrice && <details className="mt-6 rounded-[1.7rem] border border-white/10 bg-white/[0.025] px-5 py-4">
          <summary className="cursor-pointer text-sm text-white/70">割引コードをお持ちの方</summary>
          <div className="mt-4 flex gap-2">
            <input
              aria-label="割引コード"
              value={discountCode}
              onChange={event => setDiscountCode(event.target.value.toUpperCase())}
              placeholder="コードを入力"
              className={`${inputClass} min-w-0 flex-1 uppercase tracking-[0.08em]`}
            />
            <button
              type="button"
              onClick={() => refreshQuote(discountCode.trim())}
              disabled={isWorking || quoteStatus === "loading"}
              className="shrink-0 rounded-2xl border border-white/12 px-4 text-sm text-white/66 disabled:opacity-40"
            >
              適用
            </button>
          </div>
          {quote?.campaign_name && appliedCode && (
            <p className="mt-3 text-xs text-emerald-200/60">
              {quote.campaign_name}を適用しました。
            </p>
          )}
        </details>}

        <div className="mt-6 space-y-3 border-y border-white/10 py-6 text-sm">
          <div className="flex justify-between text-white/42">
            <span>商品</span>
            <span>{quote ? formatYen(quote.amount_subtotal) : "—"}</span>
          </div>
          {Number(quote?.gift_package_amount || 0) > 0 && (
            <div className="flex justify-between text-white/42">
              <span>ギフトパッケージ</span>
              <span>{formatYen(quote.gift_package_amount)}</span>
            </div>
          )}
          {Number(quote?.discount_amount || 0) > 0 && (
            <div className="flex justify-between text-emerald-200/62">
              <span>割引</span>
              <span>−{formatYen(quote.discount_amount)}</span>
            </div>
          )}
          <div className="flex items-end justify-between border-t border-white/8 pt-4 text-white/88">
            <span>お支払い合計</span>
            <span className="text-[1.35rem]">
              {quoteStatus === "loading" ? "確認中…" : quote ? formatYen(quote.amount_total) : "—"}
            </span>
          </div>
        </div>

        {orderType === "gift" && (
          <div className="mt-6 rounded-2xl border border-amber-100/20 bg-amber-100/[0.055] px-5 py-4 text-sm leading-[1.8] text-amber-50/85">
            <p className="font-medium">贈り主へのお支払い総額 全額返金保証</p>
            <p className="mt-2">決済確定から45日以内、かつ受取人が「本編をはじめる」を選ぶ前まで申請できます。受取人が本編へ進むと保証は終了します。</p>
            <p className="mt-2 text-[0.82rem] text-amber-50/72">同一語り手につき1回。追加冊子・制作オプションも含め、この注文でお支払いいただいた全額が対象です。</p>
          </div>
        )}

        {checkoutWasCancelled && !error && (
          <p className="mt-5 text-sm leading-relaxed text-white/48">
            購入は確定していません。ここからいつでも再開できます。
          </p>
        )}

        {(error || quoteError) && (
          <p className="mt-5 rounded-2xl border border-red-200/15 bg-red-200/[0.05] px-5 py-4 text-sm leading-relaxed text-red-100/75">
            {error || quoteError}
          </p>
        )}

        <button
          type="button"
          onClick={checkoutOpened ? onReopenCheckout : handlePurchase}
          disabled={isPreparingCheckout || quoteStatus !== "ready"}
          className="btn-quiet mt-7 w-full rounded-full bg-white py-4 text-slate-900 disabled:opacity-45"
        >
          {checkoutOpened
            ? "決済画面を開き直す"
            : isPreparingCheckout
            ? noPaymentRequired
              ? "お申し込みを確定しています…"
              : "購入画面を準備しています…"
            : orderType === "gift"
              ? "この内容で贈る"
              : noPaymentRequired
                ? "この内容で申し込む"
                : "この内容で購入する"}
        </button>

        {orderType === "self" && (
          <>
            <button
              type="button"
              onClick={onTryFree}
              disabled={isWorking}
              className="mt-4 w-full rounded-full border border-white/12 py-4 text-white/72 disabled:opacity-45"
            >
              まず3つの問いを試す
            </button>
            <p className="mt-5 text-center text-xs leading-relaxed text-white/28">
              お試しに料金はかかりません。録音と文章は購入後も引き継がれます。
            </p>
          </>
        )}

        <p className="mt-5 text-center text-xs leading-relaxed text-white/24">
          {noPaymentRequired
            ? "お支払いは0円です。カード情報の入力は必要ありません。"
            : "カード情報はStripeの安全な決済画面で入力します。"}
        </p>
      </div>
    </div>
  );
}

export function Scene_TrialComplete({ status, error, familyInvitation, onPurchase, onFinish, ...connection }) {
  if (TRIAL_CONVERSION_ENABLED && !COMMERCE_V2_ENABLED) return <TrialCompletionConnected {...connection} familyInvitation={familyInvitation}
    onPurchase={onPurchase} onPaidContinue={() => onPurchase({resumePaid:true})} onFinish={onFinish} />;
  const isWorking = status === "starting" || status === "checking";
  const isPaidFamilyGift = familyInvitation?.offer_type === "full_gift";
  const alreadyPurchased = Boolean(connection.paid) || isPaidFamilyGift;
  const waitsForGiftSender = familyInvitation?.offer_type === "trial_gift"
    && ["trial_completed", "continuation_awaiting_payment"].includes(familyInvitation?.status);
  const hasFamilyPrice = Boolean(familyInvitation);

  return (
    <div className="h-full overflow-y-auto fade-enter px-6 py-12 text-center">
      <div className="mx-auto flex min-h-full w-full max-w-[440px] flex-col justify-center">
        <p className="text-[0.72rem] tracking-[0.3em] text-amber-100/42">
          3つの問いを終えました
        </p>
        <h1 className="text-narrative mt-6 text-[1.55rem] leading-[1.9] text-white/92">
          言葉にした時間が、<br />
          物語のはじまりになりました
        </h1>

        <div className="mx-auto my-9 h-px w-14 bg-amber-100/25" />

        <p className="mx-auto max-w-[350px] text-[0.94rem] leading-[2.1] text-white/56">
          続きでは、幼少期から今までを少しずつたどります。<br />
          声でも文章でも、思い出を写真とともに一冊へ育てていきます。
        </p>

        {alreadyPurchased ? (
          <div className="my-8 rounded-[1.7rem] border border-amber-100/12 bg-amber-100/[0.035] px-6 py-5">
            <p className="text-xs tracking-[0.16em] text-amber-50/42">贈られている内容</p>
            <p className="mt-3 text-[0.95rem] leading-[2] text-amber-50/72">{COMMERCE_V2_ENABLED ? 'たて糸♾️よこ糸ブック（Webブック付き）' : 'たて糸♾️よこ糸ブック・スタンダードプラン'}</p>
            <p className="mt-3 text-xs leading-loose text-white/34">追加のお支払いなく、そのまま続きを始められます。</p>
          </div>
        ) : waitsForGiftSender ? (
          <div className="my-8 rounded-[1.7rem] border border-amber-100/12 bg-amber-100/[0.035] px-6 py-5">
            <p className="text-[0.95rem] leading-[2] text-amber-50/66">三つの問いを終えたことを、贈り主へお知らせしました。</p>
            <p className="mt-3 text-xs leading-loose text-white/34">語りの中身は共有していません。続きを贈るか決まるまで、このままお待ちください。</p>
          </div>
        ) : (
          <div className="my-8 rounded-[1.7rem] border border-white/10 bg-white/[0.025] px-6 py-5">
            <p className="text-xs tracking-[0.16em] text-white/34">たて糸♾️よこ糸（ブック＋Webブック）</p>
            {COMMERCE_V2_ENABLED ? (
              <>
                <p className="mt-2 text-[1.4rem] tracking-[0.06em] text-white/86">スタンダード 35,000円〜 <span className="text-xs text-white/34">税込</span></p>
                <p className="mt-2 text-xs leading-relaxed text-white/48">装丁と制作方法は次の画面で選べます。家族招待でも通常価格です。</p>
              </>
            ) : hasFamilyPrice ? (
              <>
                <p className="mt-3 text-[0.9rem] tracking-[0.06em] text-amber-50/72">家族招待 特別価格</p>
                <p className="mt-2 text-[1.4rem] tracking-[0.06em] text-white/86"><span className="mr-2 text-xs text-white/28 line-through">49,800円</span>{formatYen(FAMILY_INVITE_PLAN_PRICE)} <span className="text-xs text-white/34">税込</span></p>
                <p className="mt-1 text-xs text-amber-100/42">30% OFF</p>
              </>
            ) : (
              <p className="mt-2 text-[1.4rem] tracking-[0.06em] text-white/86">49,800円 <span className="text-xs text-white/34">税込</span></p>
            )}
          </div>
        )}

        {error && (
          <p className="mb-5 rounded-2xl border border-red-200/15 bg-red-200/[0.05] px-5 py-4 text-sm leading-relaxed text-red-100/75">
            {error}
          </p>
        )}

        {!waitsForGiftSender && (
          <button type="button" onClick={onPurchase} disabled={isWorking} className="btn-quiet w-full rounded-full bg-white py-4 text-slate-900 disabled:opacity-45">
            {isWorking ? "準備しています…" : alreadyPurchased ? "このまま物語を続ける" : "この物語を続ける"}
          </button>
        )}

        <button
          type="button"
          onClick={onFinish}
          disabled={isWorking}
          className="mt-5 text-sm text-white/38 underline decoration-white/18 underline-offset-8 disabled:opacity-45"
        >
          今日はここまで
        </button>

        <p className="mt-5 text-xs leading-relaxed text-white/26">
          ここまでの録音と文章は保存されています。
        </p>
      </div>
    </div>
  );
}

function Scene_StaffContactWaiting({ preparing, projectId }) {
  if (preparing) return <div className="h-full flex flex-col items-center justify-center gap-4 px-6 text-center">
    <StudioPreparationNotice heading="h1"/>
  </div>;
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-6 text-center">
      <p className="text-[0.9375rem] tracking-[0.08em] text-amber-100/78">お申し込みが完了しました</p>
      <h1 className="text-narrative mt-7 text-[1.55rem] leading-[1.9] text-white/92">
        <ContactWaiting client={supabaseClient} projectId={projectId} />
      </h1>
      <p className="mt-7 max-w-[32rem] text-base leading-[1.8] text-white/78">
        おまかせプランの内容と日程をご案内します。
        この画面から録音を始める必要はありません。
      </p>
    </div>
  );
}

export function Scene_PurchaseSuccess({ hasTrial, onContinue }) {
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-6 text-center">
      <p className="text-[0.9375rem] tracking-[0.08em] text-amber-100/78">
        お手続きが完了しました
      </p>
      <h1 className="text-narrative mt-7 text-[1.55rem] leading-[1.9] text-white/92">
        あなたの物語づくりが、<br />
        ここから始まります
      </h1>
      <p className="mt-7 text-base leading-[1.8] text-white/78">
        {hasTrial
          ? "お試しで残した声も、そのまま続きにつながっています。"
          : "問いに答えながら、声と文章を少しずつ重ねていきます。"}
      </p>
      <button
        type="button"
        onClick={onContinue}
        className="btn-quiet mt-12 w-full max-w-[300px] rounded-full bg-white py-4 text-base font-medium text-slate-900"
      >
        続きをはじめる
      </button>
    </div>
  );
}

export function Scene_GiftPurchaseSuccess({ order, gift, familyManaged = false, onStartManaged, onFinish }) {
  const [copied, setCopied] = useState(false);
  const [receiptCopied, setReceiptCopied] = useState(false);
  const [consent, setConsent] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const claimUrl = gift?.claim_token
    ? (() => {
        const url = new URL(window.location.origin + window.location.pathname);
        url.searchParams.set("app", "1");
        url.searchParams.set("gift", gift.claim_token);
        return url.toString();
      })()
    : "";

  const copyClaimUrl = async () => {
    if (!claimUrl) return;
    try {
      await navigator.clipboard.writeText(claimUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (copyError) {
      console.error("gift url copy error", copyError);
    }
  };
  const receiptUrl = order?.id && ['recipient_led', 'family_managed'].includes(order?.metadata?.gift_mode)
    ? new URL(`/?app=1&gift_receipt=${encodeURIComponent(order.id)}`, window.location.origin).href : null;

  return (
    <div className="h-full overflow-y-auto fade-enter px-6 py-12 text-center">
      <div className="mx-auto flex min-h-full w-full max-w-[440px] flex-col justify-center">
        <p className="text-[0.72rem] tracking-[0.3em] text-amber-100/42">
          お手続きが完了しました
        </p>
        <h1 className="text-narrative mt-7 text-[1.55rem] leading-[1.9] text-white/92">
          {gift?.recipient_name || "大切な方"}への贈りものを、<br />
          お預かりしました
        </h1>
        <p className="mt-7 text-[0.92rem] leading-[2] text-white/50">
          {gift?.claimed_at ? 'この贈りものは受け取り済みです。' : familyManaged ? 'ご本人のスマホ操作なしで、購入者が制作を始められます。' : gift?.package_selected
            ? "パッケージを整え、発送の準備を進めます。"
            : "下の受取リンクから、贈られた方が物語を始められます。"}
        </p>

        {claimUrl && !familyManaged && (
          <div className="mt-8 rounded-[1.6rem] border border-white/10 bg-white/[0.025] p-5 text-left">
            <p className="text-xs tracking-[0.12em] text-white/35">受取リンク</p>
            <p className="mt-3 break-all text-xs leading-relaxed text-white/46">{claimUrl}</p>
            <button type="button" className="mt-4 w-full rounded-full bg-white py-3 text-sm text-slate-900" onClick={async () => {
              try {
                if (navigator.share) await navigator.share({ title: 'たて糸♾️よこ糸の贈り物', url: claimUrl });
                else await copyClaimUrl();
              } catch (error) { if (error?.name !== 'AbortError') console.error('gift share error', error); }
            }}>LINEなどで受取リンクを送る</button>
            <button
              type="button"
              onClick={copyClaimUrl}
              className="mt-4 w-full rounded-full border border-white/12 py-3 text-sm text-white/72"
            >
              {copied ? "コピーしました" : "受取リンクをコピー"}
            </button>
          </div>
        )}

        <p className="mt-6 text-xs leading-[1.9] text-white/28">
          ご注文番号: {order?.id ? String(order.id).slice(0, 8).toUpperCase() : "確認中"}
          <br />
          受取リンクには贈りものを開くための情報が含まれます。大切にお取り扱いください。
        </p>
        {receiptUrl && <div className="mt-4 space-y-2">
          <p className="text-sm text-white/70">あとで贈るときは、購入者用の控えから開けます。</p>
          <button type="button" className="min-h-11 underline underline-offset-4 text-sm text-white/80"
            onClick={async () => {
              try { await navigator.clipboard.writeText(receiptUrl); setReceiptCopied(true); }
              catch { window.location.assign(receiptUrl); }
            }}>{receiptCopied ? '控えのリンクをコピーしました' : '購入者用の控えをコピーする'}</button>
        </div>}

        {familyManaged && <div className="mt-8 text-left">
          <label className="flex gap-3 text-sm leading-7 text-white/85">
            <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
            <span>人生史を制作するご本人に、サービスの内容を説明し、制作・編集・管理を代わって行うことについて了承を得ています。</span>
          </label>
          {startError && <p role="alert" className="mt-4 text-sm text-rose-200">{startError}</p>}
          <button type="button" disabled={!consent || starting} className="btn-quiet mt-6 w-full rounded-full bg-white py-4 text-slate-900 disabled:opacity-50" onClick={async () => {
            setStarting(true); setStartError('');
            try { await onStartManaged(); }
            catch (error) { setStartError(error?.message || '制作を始められませんでした'); setStarting(false); }
          }}>この物語の制作を始める</button>
        </div>}

        <button
          type="button"
          onClick={onFinish}
          className="btn-quiet mt-10 w-full rounded-full bg-white py-4 text-slate-900"
        >
          {familyManaged ? '後で制作を始める' : gift?.claimed_at ? '完了' : 'あとで贈る'}
        </button>
      </div>
    </div>
  );
}

function Scene_FamilyInvitePurchaseSuccess({ onFinish }) {
  return (
    <div className="h-full flex items-center justify-center fade-enter px-6 text-center">
      <div className="w-full max-w-[420px]">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-100/20 bg-emerald-100/[0.07]"><Check size={25} className="text-emerald-100/76" /></div>
        <p className="mt-7 text-[0.72rem] tracking-[0.28em] text-amber-100/42">お手続きが完了しました</p>
        <h1 className="text-narrative mt-6 text-[1.5rem] leading-[1.9] text-white/92">家族の物語を、<br />お届けする準備ができました</h1>
        <p className="mt-7 text-sm leading-[2] text-white/48">メールの場合は招待を送りました。<br />ギフトパッケージは発送の準備を進めます。</p>
        <button type="button" onClick={onFinish} className="btn-quiet mt-10 w-full rounded-full bg-white py-4 text-slate-900">ホームへ戻る</button>
      </div>
    </div>
  );
}

export function Scene_GiftReceived({ preview, onContinue }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const openGift = async () => {
    setBusy(true);
    setError("");
    try {
      await onContinue();
    } catch (claimError) {
      console.error("gift claim error", claimError);
      setError(claimError?.message || "贈りものを開けませんでした。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto fade-enter px-6 py-12 text-center">
      <div className="mx-auto flex min-h-full w-full max-w-[430px] flex-col justify-center">
        <p className="text-[0.72rem] tracking-[0.3em] text-amber-100/42">
          A GIFT FOR YOU
        </p>
        <h1 className="text-narrative mt-7 text-[1.6rem] leading-[1.9] text-white/92">
          {preview?.recipient_name ? `${preview.recipient_name}へ` : "あなたへ"}、<br />
          物語をたどる時間が届きました
        </h1>

        {preview?.gift_message && (
          <div className="mt-8 rounded-[1.7rem] border border-amber-100/12 bg-amber-100/[0.035] px-6 py-6">
            <p className="text-narrative whitespace-pre-wrap text-[0.98rem] leading-[2] text-amber-50/66">
              {preview.gift_message}
            </p>
            <p className="mt-5 text-xs tracking-[0.12em] text-amber-50/34">
              {preview.purchaser_name}より
            </p>
          </div>
        )}

        <p className="mx-auto mt-8 max-w-[350px] text-[0.92rem] leading-[2.1] text-white/52">
          「はじまりの章」から、物語づくりを始められます。<br />
          声にしても、文章にしても、ご自身のペースでかまいません。
        </p>
        <p className="mt-5 text-xs leading-[1.9] text-white/28">
          招待する人や制作の進め方は、あとから選べます。
        </p>

        {error && (
          <p className="mt-6 rounded-2xl border border-red-200/15 bg-red-200/[0.05] px-5 py-4 text-sm leading-relaxed text-red-100/75">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={openGift}
          disabled={busy}
          className="btn-quiet mt-11 w-full rounded-full bg-white py-4 text-slate-900 disabled:opacity-45"
        >
          {busy ? "贈りものを開いています…" : "贈りものを開く"}
        </button>
      </div>
    </div>
  );
}

function Scene_FamilyInvitationReceived({ preview, onContinue }) {
  const [acceptSupport, setAcceptSupport] = useState(preview?.assistance_mode === "support_requested");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canChooseSupport = ["support_requested", "recipient_chooses"].includes(preview?.assistance_mode);
  const isFullGift = preview?.offer_type === "full_gift";
  const inviterName = preview?.inviter_name || "ご家族";
  const recipientName = preview?.recipient_name || "あなた";

  const receive = async (startMode = "trial") => {
    setBusy(true);
    setError("");
    try {
      await onContinue?.({ acceptSupport, startMode });
    } catch (receiveError) {
      console.error("family invitation claim error", receiveError);
      setError(receiveError?.message || "招待を受け取れませんでした。");
    } finally {
      setBusy(false);
    }
  };

  if (!preview?.valid && !preview?.claimed) {
    return (
      <div className="family-invite-invalid">
        <div><p>この招待は利用できません。</p><p>招待した方へご確認ください。</p></div>
      </div>
    );
  }

  return (
    <div className="family-invite-page fade-enter">
      <header className="family-invite-header">
        <img src="/site/hp-renewal/tateito-yokoito-wordmark.png" alt="たて糸♾️よこ糸" />
      </header>

      <main>
        <section className="family-invite-hero">
          <div className="family-invite-hero-copy">
            <p className="family-invite-kicker">たて糸♾️よこ糸への招待</p>
            <p className="family-invite-recipient">{inviterName}さんから、{recipientName}へ。</p>
            <h1>声で残す、<br />あなたの物語。</h1>
            <p className="family-invite-hero-lead">
              {isFullGift
                ? "たて糸♾️よこ糸の物語づくりが贈られました。"
                : "たて糸♾️よこ糸を体験できる、三つの問いが届きました。"}
            </p>
            {preview?.personal_message && (
              <blockquote>
                <p>{preview.personal_message}</p>
                <cite>{inviterName}さんより</cite>
              </blockquote>
            )}
          </div>
          <figure className="family-invite-hero-visual">
            <img src="/site/hero-book-logo-corrected.png" alt="深緑の布張りで仕上げたたて糸♾️よこ糸ブック" />
            <figcaption>声と写真が、一冊の物語になります。</figcaption>
          </figure>
        </section>

        <section className="family-invite-need">
          <div className="family-invite-section-copy">
            <p className="family-invite-section-number">01　WHY</p>
            <h2>大切な話ほど、<br />日々の会話では残しにくい。</h2>
            <p>家族がいつか聞いてみたいこと。自分でも忘れていた出来事。</p>
            <p>きっかけがないまま、言葉にならずに過ぎていく思い出があります。</p>
            <p>写真には残らない声や話し方も、その人らしさの一部です。</p>
          </div>
          <figure className="family-invite-life-figure">
            <img src="/site/lifestyle.jpg" alt="家族で物語を開き、思い出を語り合う時間" />
            <div className="family-invite-recording-card" aria-hidden="true">
              <span>声で語る</span>
              <div className="family-invite-wave"><i /><i /><i /><i /><i /><i /><i /></div>
              <Mic size={24} strokeWidth={1.4} />
            </div>
            <figcaption>話すことから、物語づくりは始まります。</figcaption>
          </figure>
        </section>

        <section className="family-invite-experience">
          <div className="family-invite-section-heading">
            <p className="family-invite-section-number">02　EXPERIENCE</p>
            <p className="family-invite-kicker">このために、たて糸♾️よこ糸は生まれました</p>
            <h2>問いが届く。<br />声で語る。<br />物語になる。</h2>
          </div>
          <ol className="family-invite-steps">
            <li><span>01</span><Mic size={27} strokeWidth={1.25} /><strong>声で語る</strong><p>スマートフォンに届く問いに、自分の言葉で答えます。</p></li>
            <li><span>02</span><Pencil size={27} strokeWidth={1.25} /><strong>文章になる</strong><p>語った声を文字にして、読みやすく整えられます。</p></li>
            <li><span>03</span><BookOpen size={27} strokeWidth={1.25} /><strong>本とWebに残る</strong><p>写真と共にまとめ、声も聴ける形で残します。</p></li>
          </ol>
          <p className="family-invite-voice-copy">うまく話さなくて、大丈夫です。<br />言い直しも、沈黙も、笑い声も。<br />その人らしい時間として残ります。</p>
        </section>

        <section className="family-invite-finish">
          <figure>
            <img src="/site/book-spread.jpg" alt="写真と文章、音声QRが入ったたて糸♾️よこ糸ブックの見開き" />
          </figure>
          <div className="family-invite-finish-copy">
            <p className="family-invite-section-number">03　MEMORY</p>
            <h2>開けば読めて、<br />かざせば声に会える。</h2>
            <p>語りはWebでいつでも読み返せます。完成した物語は、写真と文章を収めた冊子に。</p>
            <div className="family-invite-viewer" aria-label="Webで語りを見られる画面のイメージ">
              <div className="family-invite-viewer-head"><span>語りを見る</span><span>03 / 24</span></div>
              <p>家族と過ごした時間のこと</p>
              <div className="family-invite-audio"><Play size={14} fill="currentColor" /><i /><span>01:24</span></div>
            </div>
          </div>
        </section>

        <section className="family-invite-assurance">
          <div className="family-invite-assurance-inner">
            <p className="family-invite-section-number">04　YOUR STORY</p>
            <h2>あなたの物語は、<br />あなたのものです。</h2>
            <div className="family-invite-assurance-grid">
              <article><Lock size={23} strokeWidth={1.35} /><h3>勝手に共有されません</h3><p>語った内容が、贈り主へ自動で共有されることはありません。</p></article>
              <article><Users size={23} strokeWidth={1.35} /><h3>必要なときだけ頼めます</h3><p>録音や写真追加など、操作のお手伝いを頼むかはご本人が選べます。</p></article>
              <article><RotateCw size={23} strokeWidth={1.35} /><h3>自分のペースで</h3><p>一度に話さなくても大丈夫。いつでも休み、続きから再開できます。</p></article>
            </div>

            {canChooseSupport && (
              <button
                type="button"
                onClick={() => setAcceptSupport(value => !value)}
                className={`family-invite-support-choice ${acceptSupport ? "is-selected" : ""}`}
                aria-pressed={acceptSupport}
              >
                <span className="family-invite-choice-check">{acceptSupport && <Check size={16} />}</span>
                <span><strong>{inviterName}さんにお手伝いを頼む</strong><small>録音や写真追加などを、相手のスマートフォンからも手伝えるようにします。あとから変更できます。</small></span>
              </button>
            )}
          </div>
        </section>

        <section className="family-invite-cta">
          <p className="family-invite-kicker">THE FIRST STEP</p>
          <h2>まずは、声にしてみる。</h2>
          <p>{isFullGift ? "物語づくりは、すでに贈られています。" : "最初の三つの問いは、無料で試せます。"}</p>
          {isFullGift && <p className="family-invite-paid-note">追加のお支払いはありません。</p>}
          {preview?.offer_type === "referral" && <p className="family-invite-paid-note">三つの問いの先は、家族招待の特別価格 34,860円（30% OFF）で続けられます。</p>}

          {error && <p className="family-invite-error">{error}</p>}

          <div className="family-invite-cta-actions">
            {isFullGift && (
              <button type="button" onClick={() => receive("full")} disabled={busy} className="family-invite-primary-button">
                {busy ? "準備しています…" : "このまま始める"}<span aria-hidden="true">→</span>
              </button>
            )}
            <button type="button" onClick={() => receive("trial")} disabled={busy} className={isFullGift ? "family-invite-secondary-button" : "family-invite-primary-button"}>
              {busy ? "準備しています…" : isFullGift ? "まずは3問を試してみる" : "3問を試してみる"}<span aria-hidden="true">→</span>
            </button>
          </div>
          <p className="family-invite-cta-note">スマートフォンだけで始められます。</p>
        </section>
      </main>

      <footer className="family-invite-footer">
        <img src="/site/hp-renewal/tateito-yokoito-wordmark.png" alt="たて糸♾️よこ糸" />
        <p>人生を再発見し、家族が還れる場所をつくる。</p>
      </footer>
    </div>
  );
}

function Scene_BetaIntro({ onNext }) {
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-6 text-center">
      <div className="space-y-7 mb-12 text-narrative">
        <p className="text-white/90 text-[1.08rem]">
          β版先行体験へようこそ
        </p>

        <p className="text-white/62 text-[0.96rem] leading-loose">
          このβ版では、いくつかの問いに答えながら、<br />
          人生を少し振り返り、語った言葉が<br />
          文章として形になっていく体験をしていただきます。
        </p>

        <p className="text-white/52 text-[0.94rem] leading-loose">
          β版では、書籍の完成・製本までは行いません。<br />
          ただし、ここで語っていただいた内容は、<br />
          正式リリース版へ進む際に引き継ぐことができます。
        </p>

        <p className="text-white/45 text-[0.92rem] leading-loose">
          体験の途中で、短いアンケートへの<br />
          ご協力をお願いする場面があります。
        </p>
      </div>

      <button
        type="button"
        onClick={onNext}
        className="btn-quiet bg-white/10 w-full max-w-[280px] py-4 rounded-full text-white"
      >
        理解してはじめる
      </button>
    </div>
  );
}

export function Scene_OnboardingOverview({ onNext }) {
  return (
    <div className="flow-scene-shell fade-enter">
      <div className="mx-auto flex min-h-full w-full max-w-[520px] flex-col justify-center">
        <div className="text-center">
          <p className="text-[0.9375rem] tracking-[0.08em] text-amber-100/78">はじまりの章</p>
          <h1 className="mt-6 text-[1.35rem] leading-[1.9] text-white/92 text-narrative">
            物語の扉を、<br />ひらくところから
          </h1>
        </div>

        <ThemeMemoryVisual theme={STORY_THEMES[0]} />

        <div className="space-y-5 text-center">
          <p className="text-base leading-[1.85] text-white/84">
            聞いておきたかったこと。<br />
            いつか話そうと思っていたこと。
          </p>
          <p className="text-base leading-[1.8] text-white/78">
            大切な記憶ほど、日々の会話だけでは残しきれません。たて糸♾️よこ糸は、スマートフォンに届く問いに声で語りながら、思い出や考えを言葉にし、Webと一冊の本へまとめていくために生まれました。
          </p>
        </div>

        <div className="mt-8 grid grid-cols-3 gap-2 text-center">
          {["声で語る", "言葉に整う", "物語になる"].map((label, index) => (
            <div key={label} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] px-2 py-4">
              <p className="text-[0.9375rem] text-white/72">0{index + 1}</p>
              <p className="mt-2 text-[0.9375rem] leading-[1.5] text-white/84">{label}</p>
            </div>
          ))}
        </div>

        <button type="button" onClick={onNext} className="btn-quiet book-primary-action mt-10 w-full rounded-full bg-white/10 py-4 text-base font-medium text-white">
          サービスの進め方を見る
        </button>
      </div>
    </div>
  );
}


export function Scene_OnboardingPace({ onNext }) {
  return (
    <div className="flow-scene-shell flex flex-col fade-enter">
      <div className="flex-1 flex flex-col justify-center">
        <div className="text-center mb-8">
          <p className="text-white/90 text-[1.1rem] text-narrative">
            一つのテーマを、数回に分けて
          </p>
        </div>

        <div className="glass-card p-5 space-y-5 mb-6">
          {[
            "答えやすい問いから、少しずつ深めます",
            "話し足りないときは、そのまま続けられます",
            "答えにくい問いは飛ばせて、いつでも休めます"
          ].map(item => (
            <div key={item} className="flex gap-4 items-start">
              <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-white/65 shrink-0 mt-0.5">
                ✓
              </div>

              <p className="text-white/68 text-[0.94rem] leading-loose text-left">
                {item}
              </p>
            </div>
          ))}
        </div>

        <div className="glass-card px-5 py-5 text-center space-y-3">
          <p className="text-white/38 text-xs leading-loose">
            昔の写真や卒業アルバムなどがあれば、あとで見返しながら<br className="hidden sm:block" />
            お話しいただくのもおすすめです。なくても、そのまま進められます。
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onNext}
        className="btn-quiet book-primary-action mt-4 bg-white/10 w-full py-4 rounded-full text-white"
      >
        はじめの会話へ
      </button>
    </div>
  );
}

const ONBOARDING_PREFERENCE_STEPS = [
  {
    field: "expectations",
    title: "どんな時間にしたいですか",
    instructions: ["近いものを選んでください。", "(複数選択可)"],
    choices: ONBOARDING_EXPECTATION_OPTIONS,
    exclusive: "まだよく分からない",
  },
  {
    field: "preferred_themes",
    title: "特に話してみたいテーマ",
    instructions: ["テーマの順番は変わりません。", "話を深める参考にします。"],
    choices: [...STORY_THEMES.map(theme => theme.label), "まだ決めていない"],
    exclusive: "まだ決めていない",
  },
  {
    field: "people",
    title: "ご家族や大切な方",
    instructions: ["今後、話題にしてもよい方を選んでください"],
    choices: ONBOARDING_PEOPLE_OPTIONS,
    exclusive: "今回は選ばない",
  },
];

function OnboardingChoice({ label, selected, onClick }) {
  return (
    <button type="button" className="onboarding-choice" onClick={onClick} aria-pressed={selected}>
      <span className="onboarding-choice__check" aria-hidden="true"><span>✓</span></span>
      <span className="onboarding-choice__label">{label}</span>
    </button>
  );
}

function toggleOnboardingChoice(current, value, exclusiveValue) {
  if (value === exclusiveValue) {
    return current.includes(value) ? [] : [value];
  }

  const withoutExclusive = current.filter(item => item !== exclusiveValue);
  return withoutExclusive.includes(value)
    ? withoutExclusive.filter(item => item !== value)
    : [...withoutExclusive, value];
}

function Scene_OnboardingPreferences({ projectId, initialValue, completedAt, onDraftChange, onComplete }) {
  const [draft, setDraft] = useState(() =>
    readOnboardingPreferenceDraft(projectId, initialValue, completedAt)
  );
  const [saveState, setSaveState] = useState("idle");
  const saveQueueRef = useRef(Promise.resolve());
  const step = draft.draft_step;

  const persistDraft = next => {
    writeOnboardingPreferenceDraft(projectId, next);
    setSaveState("saving");
    const request = saveQueueRef.current.catch(() => undefined).then(() => onDraftChange(next));
    saveQueueRef.current = request;
    request.then(() => setSaveState("saved")).catch(error => {
      console.error("onboarding preferences draft save error", error);
      setSaveState("error");
    });
    return request;
  };

  const updateDraft = patch => {
    const next = { ...draft, ...patch, draft_updated_at: new Date().toISOString() };
    setDraft(next);
    persistDraft(next).catch(() => undefined);
  };

  useEffect(() => {
    scheduleScrollReset();
  }, [step]);

  useEffect(() => {
    if (draftTimestamp(draft.draft_updated_at) > draftTimestamp(initialValue?.draft_updated_at)) {
      persistDraft(draft).catch(() => undefined);
    }
  }, []);

  const advance = async () => {
    if (saveState === "saving") return;
    try {
      await saveQueueRef.current.catch(() => undefined);
      if (step < 3) {
        const next = { ...draft, draft_step: step + 1, draft_updated_at: new Date().toISOString() };
        await persistDraft(next);
        setDraft(next);
        return;
      }
      setSaveState("saving");
      const completed = await onComplete?.({
        expectations: draft.expectations,
        preferredThemes: draft.preferred_themes,
        people: draft.people
      });
      if (!completed) setSaveState("error");
    } catch (error) {
      console.error("onboarding preferences advance error", error);
      setSaveState("error");
    }
  };

  const goBack = async () => {
    if (step <= 1 || saveState === "saving") return;
    try {
      await saveQueueRef.current.catch(() => undefined);
      const next = { ...draft, draft_step: step - 1, draft_updated_at: new Date().toISOString() };
      await persistDraft(next);
      setDraft(next);
    } catch (error) {
      console.error("onboarding preferences back error", error);
      setSaveState("error");
    }
  };

  const { field, title, instructions, choices, exclusive } = ONBOARDING_PREFERENCE_STEPS[step - 1];
  const selected = draft[field];

  return (
    <div className="onboarding-preferences fade-enter">
      <div className="onboarding-preferences__inner">
        <header className="onboarding-preferences__heading">
          <p className="onboarding-preferences__step">設定 {step} / {ONBOARDING_PREFERENCE_STEPS.length}</p>
          <h1>{title}</h1>
          <p className="onboarding-preferences__help">
            {instructions.map(line => <span key={line}>{line}</span>)}
          </p>
        </header>
        <div className="onboarding-preferences__choices" role="group" aria-label={title}>
          {choices.map(option => (
            <OnboardingChoice
              key={option}
              label={option}
              selected={selected.includes(option)}
              onClick={() => updateDraft({ [field]: toggleOnboardingChoice(selected, option, exclusive) })}
            />
          ))}
        </div>
        <div className="onboarding-preferences__actions">
          {step > 1 && (
            <button type="button" onClick={goBack} disabled={saveState === "saving"}
              className="onboarding-preferences__back">
              戻る
            </button>
          )}
          <button type="button" onClick={advance} disabled={saveState === "saving"}
            className="onboarding-preferences__next">
            {step < 3 ? "次へ" : "この内容で進む"}
          </button>
        </div>
        {saveState === "error" && (
          <p role="alert" className="mt-3 text-center text-xs text-rose-200">
            保存できませんでした。もう一度お試しください。
          </p>
        )}
      </div>
    </div>
  );
}


function Scene_StartingConversationComplete({ onContinue }) {
  return (
    <div className="flow-scene-shell fade-enter answer-light-page">
      <div className="mx-auto flex min-h-full w-full max-w-[520px] flex-col justify-center text-center">
        <p className="text-[0.7rem] tracking-[0.28em] text-amber-100/42">
          はじまりの章
        </p>
        <h1 className="mt-7 text-[1.35rem] leading-[1.9] text-white/92 text-narrative">
          最初の三つの声を、<br />残しました
        </h1>

        <div className="mx-auto my-10 flex items-center gap-3" aria-hidden="true">
          {[0, 1, 2].map(index => (
            <span key={index} className="h-2.5 w-2.5 rounded-full bg-amber-100/45 shadow-[0_0_18px_rgba(254,243,199,0.2)]" />
          ))}
        </div>

        <div className="glass-card px-6 py-7 text-left">
          <p className="text-center text-[1rem] text-white/78 text-narrative">ここで、ひと呼吸</p>
          <p className="mt-5 text-sm leading-[2.05] text-white/48">
            これからは、一週に一つのテーマを目安に、問いを届けます。急いで答えを重ねるのではなく、写真を眺めたり、誰かと話したりする時間も、物語づくりの一部です。
          </p>
        </div>

        <button type="button" onClick={onContinue} className="btn-quiet mt-10 w-full rounded-full bg-white/10 py-4 text-white">
          これからの歩き方を見る
        </button>
      </div>
    </div>
  );
}

function ThemeMemoryVisual({ theme }) {
  if (theme?.image) {
    return (
      <figure className="relative my-6 h-40 overflow-hidden rounded-[1.75rem] border border-white/[0.08] bg-slate-900">
        <img
          src={theme.image}
          alt={theme.imageAlt || `${theme.label || "次のテーマ"}を思い浮かべる情景`}
          className="h-full w-full object-cover object-center"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/30 via-transparent to-slate-950/10" aria-hidden="true" />
      </figure>
    );
  }

  const paletteByVisual = {
    childhood: ["#9a7252", "#23334b"],
    youth: ["#6c7894", "#202a43"],
    likes: ["#8c655f", "#31334f"],
    living: ["#8b765a", "#243441"],
    work: ["#746b61", "#25303e"],
    connections: ["#7a6576", "#26354a"],
    family: ["#8b6b58", "#2b3443"],
    "turning-points": ["#736b79", "#223341"],
    "now-future": ["#a27b5d", "#26384a"]
  };
  const [glow, base] = paletteByVisual[theme?.visual] || paletteByVisual.childhood;
  const visual = theme?.visual || "childhood";

  return (
    <figure
      className="relative my-6 h-40 overflow-hidden rounded-[1.75rem] border border-white/[0.08]"
      style={{ background: `radial-gradient(circle at 68% 28%, ${glow}aa 0%, ${base} 42%, #111a2d 100%)` }}
      aria-label={`${theme?.label || "次のテーマ"}を思い浮かべる情景`}
    >
      <svg viewBox="0 0 520 220" className="absolute inset-0 h-full w-full" role="img" aria-hidden="true">
        <defs>
          <linearGradient id={`fade-${visual}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="white" stopOpacity="0.42" />
            <stop offset="1" stopColor="white" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <circle cx="365" cy="58" r="30" fill="white" opacity="0.15" />
        {visual === "childhood" && <>
          <path d="M0 168 C110 142 162 156 245 145 C335 133 410 145 520 118 L520 220 L0 220Z" fill="white" opacity="0.07" />
          <path d="M245 220 C252 190 270 162 318 129" fill="none" stroke="url(#fade-childhood)" strokeWidth="10" strokeLinecap="round" />
          <path d="M86 165 L86 108 M65 134 L86 108 L108 134" fill="none" stroke="white" strokeOpacity="0.22" strokeWidth="4" />
        </>}
        {visual === "youth" && <>
          <rect x="65" y="42" width="150" height="108" rx="4" fill="none" stroke="white" strokeOpacity="0.2" strokeWidth="4" />
          <path d="M140 42 V150 M65 96 H215 M276 164 Q344 114 426 151" fill="none" stroke="white" strokeOpacity="0.16" strokeWidth="4" />
          <path d="M270 177 H438" stroke="white" strokeOpacity="0.12" strokeWidth="6" strokeLinecap="round" />
        </>}
        {visual === "likes" && <>
          <circle cx="158" cy="120" r="52" fill="none" stroke="white" strokeOpacity="0.2" strokeWidth="5" />
          <circle cx="158" cy="120" r="15" fill="white" opacity="0.14" />
          <path d="M230 86 C287 47 339 157 397 91" fill="none" stroke="white" strokeOpacity="0.2" strokeWidth="5" strokeLinecap="round" />
          <circle cx="411" cy="84" r="9" fill="white" opacity="0.22" />
        </>}
        {visual === "living" && <>
          <path d="M70 151 L150 77 L230 151 V194 H70Z" fill="white" opacity="0.07" stroke="white" strokeOpacity="0.16" strokeWidth="4" />
          <rect x="126" y="134" width="48" height="60" fill="white" opacity="0.09" />
          <path d="M285 163 C330 139 391 139 452 163" fill="none" stroke="white" strokeOpacity="0.18" strokeWidth="4" />
          <path d="M286 176 H452" stroke="white" strokeOpacity="0.1" strokeWidth="4" />
        </>}
        {visual === "work" && <>
          <path d="M62 169 H458 M112 169 V91 H210 V169 M249 169 V61 H350 V169" fill="none" stroke="white" strokeOpacity="0.16" strokeWidth="4" />
          <path d="M268 91 H330 M268 113 H330 M268 135 H315" stroke="white" strokeOpacity="0.15" strokeWidth="5" strokeLinecap="round" />
        </>}
        {visual === "connections" && <>
          <path d="M112 150 L214 81 L306 147 L408 75" fill="none" stroke="white" strokeOpacity="0.17" strokeWidth="4" />
          {[[112,150],[214,81],[306,147],[408,75]].map(([x,y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="17" fill="white" opacity="0.16" />)}
        </>}
        {visual === "family" && <>
          <ellipse cx="260" cy="164" rx="150" ry="30" fill="white" opacity="0.08" />
          <path d="M180 151 Q190 94 220 90 Q250 96 250 151 M270 151 Q280 79 318 75 Q355 85 356 151" fill="none" stroke="white" strokeOpacity="0.18" strokeWidth="5" />
          <circle cx="220" cy="72" r="20" fill="white" opacity="0.15" /><circle cx="318" cy="53" r="22" fill="white" opacity="0.15" />
        </>}
        {visual === "turning-points" && <>
          <path d="M252 220 C253 175 252 133 222 96 C196 63 158 48 122 38 M252 146 C286 118 320 87 399 65" fill="none" stroke="white" strokeOpacity="0.2" strokeWidth="8" strokeLinecap="round" />
          <circle cx="252" cy="148" r="11" fill="white" opacity="0.18" />
        </>}
        {visual === "now-future" && <>
          <path d="M0 170 Q260 112 520 170" fill="none" stroke="white" strokeOpacity="0.14" strokeWidth="4" />
          <path d="M160 177 Q260 74 360 177" fill="white" opacity="0.08" />
          <path d="M260 127 V54 M212 75 L231 94 M308 75 L289 94" stroke="white" strokeOpacity="0.2" strokeWidth="5" strokeLinecap="round" />
        </>}
      </svg>
      <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-slate-950/55 to-transparent" />
    </figure>
  );
}

function ThemeDeliveryChoices({ notificationLabel, deliveryStatus, onChangeDelivery, onWait, onContinue }) {
  const nextDelivery = String(notificationLabel || "").replace(/^次の問い[　\s]*/, "");
  return <section className="theme-delivery" aria-labelledby="theme-delivery-choice-title">
    <h3 id="theme-delivery-choice-title">次の進み方を選ぶ</h3>
    <div className="theme-delivery-options">
      <button type="button" onClick={onContinue} className="theme-delivery-card theme-delivery-choice">
        <span className="theme-delivery-number">1</span><span>このまま 次のテーマへ進む</span><ChevronRight size={15} aria-hidden="true"/>
      </button>
      <div className="theme-delivery-card">
        <button type="button" onClick={onWait} className="theme-delivery-choice">
          <span className="theme-delivery-number">2</span><span>ここで終えて、次の問いを待つ</span><ChevronRight size={15} aria-hidden="true"/>
        </button>
        <div className="theme-delivery-summary">
          <span>次回の配信：{deliveryStatus ? (deliveryStatus==='loading' ? '確認中…' : '確認できませんでした')
            : <strong className={nextDelivery ? undefined : 'theme-delivery-unset'}>{nextDelivery || '未設定'}</strong>}</span>
          {onChangeDelivery && <button type="button" onClick={onChangeDelivery}><ChevronRight size={14} aria-hidden="true"/>配信設定を見る</button>}
        </div>
      </div>
    </div>
  </section>;
}

function ThemeResumeAction({ questionNumber, onResume }) {
  const normalizedQuestionNumber = Math.max(Number(questionNumber) || 1, 1);
  const label = normalizedQuestionNumber === 1
    ? "テーマ内の1問目から始める"
    : `テーマ内の${normalizedQuestionNumber}問目から再開する`;

  return (
    <div className="mt-5 border-t border-white/[0.08] pt-5">
      <button type="button" onClick={onResume} className="btn-quiet w-full rounded-full bg-white py-4 text-sm text-slate-900">
        {label}
      </button>
    </div>
  );
}

function ThemePreview({
  theme,
  eyebrow,
  reviewNotice,
  notificationLabel,
  deliveryStatus,
  onChangeDelivery,
  onWait,
  onContinue,
  resumeQuestionNumber,
  onResume
}) {
  if (!theme) return null;
  const isResume = typeof onResume === "function";

  return (
    <div className="theme-preview">
      <div className="text-center">
        <div className="flex flex-wrap items-baseline justify-center gap-x-2">
          <p className="text-[0.58rem] tracking-[0.1em] text-amber-100/42 min-[360px]:text-[0.64rem]">{eyebrow}</p>
          <h2 className="text-[1rem] leading-relaxed text-white/92 text-narrative min-[360px]:text-[1.12rem]">「{theme.label}」</h2>
        </div>
        <p className="mt-3 text-balance text-[0.7rem] leading-loose text-white/48 min-[360px]:text-[0.8rem]">{theme.summary}</p>
      </div>
      <ThemeMemoryVisual theme={theme} />
      {theme.opening && (
        <p className="text-center text-[0.98rem] leading-[2] text-white/64 text-narrative">{theme.opening}</p>
      )}
      <aside className={`${theme.opening ? "mt-6" : "mt-0"} rounded-2xl border-l-2 border-amber-200/35 bg-white/[0.025] px-5 py-5 text-left`}>
        <p className="text-[0.68rem] tracking-[0.16em] text-amber-100/48">💡 ヒント</p>
        <p className="mt-3 text-sm leading-[2] text-white/52">{theme.hint}</p>
      </aside>
      {reviewNotice}
      {isResume ? (
        <ThemeResumeAction
          questionNumber={resumeQuestionNumber}
          onResume={onResume}
        />
      ) : (
        <ThemeDeliveryChoices
          notificationLabel={notificationLabel}
          deliveryStatus={deliveryStatus}
          onChangeDelivery={onChangeDelivery}
          onWait={onWait}
          onContinue={onContinue}
        />
      )}
    </div>
  );
}

export function Scene_HajimariComplete({ onContinue, hasTrialStories = false, themeCount = STORY_THEMES.length }) {
  const [trialCarryDecision, setTrialCarryDecision] = useState(null);
  return (
    <div className="flow-scene-shell fade-enter answer-light-page">
      <div className="mx-auto flex min-h-full w-full max-w-[520px] flex-col justify-center text-center">
        <div>
          <h1 className="text-[1rem] leading-[2.1] text-white/92 text-narrative min-[360px]:text-[1.1rem]">
            <span className="block">「はじまりの章」を終え、</span>
            <span className="block text-balance">あなたの物語の扉がひらきました。</span>
          </h1>
        </div>

        <figure className="relative mt-9 aspect-[3/2] w-full overflow-hidden rounded-[2rem] border border-white/10 bg-white/[0.04] shadow-[0_24px_70px_rgba(0,0,0,0.24)]">
          <img
            src="/site/hajimari-doorway-v2.jpg"
            alt="風景写真をあしらった布張りの本を手に、朝の庭へ続く小道を眺める様子"
            className="h-full w-full object-cover"
          />
          <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1529]/55 via-transparent to-[#0d1529]/12" aria-hidden="true" />
        </figure>

        <p className="mt-9 text-[0.98rem] leading-[2] text-white/58 text-narrative">
          ここからは<br />{themeCount}つのテーマごとに進めていきます。
        </p>
        {hasTrialStories && <fieldset className="mt-9 rounded-[1.5rem] border border-white/15 p-5 text-left">
          <legend className="px-2 text-[0.95rem] leading-loose text-white/85">無料の3問で語ったことを、本編に引き継ぎますか？</legend>
          <p className="mb-4 text-[0.78rem] leading-[1.8] text-white/55">引き継ぐと「幼い頃」の語りに入り、似た問いは繰り返しません。引き継がない場合は本編に表示されません。</p>
          <div className="grid gap-3">
            {[['carry', '引き継ぐ'], ['do_not_carry', '引き継がない']].map(([value, label]) => <label key={value} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-white/15 px-4 text-[0.92rem] text-white/85 has-[:checked]:border-white/60 has-[:checked]:bg-white/10">
              <input type="radio" name="trial-carry-decision" value={value} checked={trialCarryDecision === value} onChange={() => setTrialCarryDecision(value)} className="h-5 w-5 accent-[#eee9dd]" />
              {label}
            </label>)}
          </div>
        </fieldset>}
        <button type="button" disabled={hasTrialStories && !trialCarryDecision} onClick={() => onContinue(trialCarryDecision)} className="btn-quiet book-primary-action mt-10 w-full rounded-full bg-white/10 py-4 text-white disabled:cursor-not-allowed disabled:opacity-40">
          {EXPERIENCE_V2_ENABLED ? "本編をはじめる" : "最初のテーマを見る"}
        </button>
      </div>
    </div>
  );
}

export function Scene_ThemeComplete({ onAdd, onBack, continueLabel, error, completedTheme, hasNextTheme, hasExtraQuestions, selectedExtraCount = 0, extraStartBusy = false, onStartExtras, onMore, onRequestFamilyMemory, onContinue, onFinish, afterMain = false }) {
  if (!completedTheme) return null;
  if (afterMain) return <main className="flow-scene-shell answer-light-page">
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-5 text-center">
      <h1 className="text-[1.3rem] text-narrative">もう少し、語っておきたいこと</h1>
      <p>人生を振り返る旅も、ひと巡りしました。</p>
      <p>語っておきたいことや、もう少し深く語りたいことはありますか？</p>
      <p>気になるテーマや質問を自由にお選びください。</p>
      <button type="button" className="book-primary-action rounded-full py-4" onClick={onFinish}>{continueLabel || 'BOOKの仕上げへ進む'}</button>
      {onMore && <button type="button" className="question-mic-secondary" onClick={onMore}>もう少し語る</button>}
      {onRequestFamilyMemory && <button type="button" className="question-mic-secondary" onClick={onRequestFamilyMemory}>他の人にも質問を送る</button>}
    </div>
  </main>;

  return (
    <div className="flow-scene-shell fade-enter answer-light-page">
      <div className="mx-auto flex min-h-full w-full max-w-[520px] flex-col justify-center text-center">
        {onBack && <button className="entry-back self-start" onClick={onBack}>← 戻る</button>}
        {error && <p role="alert">{error}</p>}
        <div>
          {completedTheme.order > 0 && <p className="text-[0.68rem] tracking-[0.22em] text-amber-100/40">テーマ {completedTheme.order} / {completedTheme.themeCount || STORY_THEMES.length}</p>}
          <h1 className="mt-5 text-[1.25rem] leading-[1.9] text-white/90 text-narrative">「{completedTheme.label}」を<br />終えました</h1>
          <p className="mt-5 text-sm leading-[2] text-white/50">{completedTheme.completion}</p>
        </div>

        <div className="mx-auto my-12 flex items-center gap-3" aria-hidden="true">
          <span className="h-px w-12 bg-gradient-to-r from-transparent to-amber-100/30" />
          <span className="h-3 w-3 rounded-full bg-amber-100/25 shadow-[0_0_22px_rgba(254,243,199,0.18)]" />
          <span className="h-px w-12 bg-gradient-to-l from-transparent to-amber-100/30" />
        </div>

        {hasNextTheme ? (
          <button type="button" onClick={onContinue} className="w-full rounded-xl bg-[#f5f3ed] py-4 font-medium text-[#18243a]">
            {continueLabel || '次のテーマに進む →'}
          </button>
        ) : (
          <div>
            <p className="text-[1.35rem] leading-[1.9] text-white/92 text-narrative">{completedTheme.themeCount ? `${completedTheme.themeCount}つ` : '九つ'}のテーマを、<br />すべてたどりました</p>
            <p className="mt-6 text-sm leading-[2] text-white/48">重ねてきた声が、あなたの物語の輪郭になりました。</p>
            <button type="button" onClick={onFinish} className="btn-quiet mt-10 w-full rounded-xl bg-[#f5f3ed] py-4 text-[#18243a]">物語を振り返る →</button>
          </div>
        )}
        {selectedExtraCount > 0 && <p className="mt-3 text-sm text-amber-100/75">追加の質問を{selectedExtraCount}件選択中</p>}
        <p className="mt-6 text-[1rem] font-medium text-white/75">このテーマを、もう少し深める</p>
        <div className="mt-3 grid gap-2">
          {onAdd && <button className="btn-quiet min-h-14" onClick={onAdd}>このテーマに語りを追加する</button>}
          {onMore && <button type="button" onClick={onMore} className="flex min-h-14 items-center justify-center gap-3 rounded-xl border border-white/25 text-[1rem] text-white/82"><Files size={20} strokeWidth={1.8}/>追加の質問を見る</button>}
          {onRequestFamilyMemory && <button type="button" onClick={onRequestFamilyMemory} className="flex min-h-14 items-center justify-center gap-3 rounded-xl border border-white/25 text-[1rem] text-white/82"><PaperHeartIcon/>他の人にも質問を送る</button>}
        </div>
        {selectedExtraCount > 0 && <button type="button" disabled={extraStartBusy} onClick={onStartExtras} className="mt-3 w-full rounded-xl bg-[#f5f3ed] py-4 font-medium text-[#18243a] disabled:opacity-50">{extraStartBusy ? "準備しています…" : `選んだ${selectedExtraCount}件に答える →`}</button>}
      </div>
    </div>
  );
}

function CarriedChildhoodTrialNotice({ theme, carriedTrial, onReview }) {
  const [answers, setAnswers] = useState([]);
  useEffect(() => {
    if (theme?.order !== 1 || !carriedTrial?.userId || !carriedTrial?.projectId) {
      setAnswers([]);
      return;
    }
    let active = true;
    carriedTrial.client.from('answers')
      .select('id,user_question_id,transcript_raw,transcript_readable,transcript_edited,meta_json')
      .eq('user_id', carriedTrial.userId)
      .eq('book_project_id', carriedTrial.projectId)
      .contains('meta_json', { guest_trial_version: 'childhood_v1' })
      .then(({ data, error }) => {
        if (active && !error) setAnswers(data || []);
      });
    return () => { active = false; };
  }, [theme?.order, carriedTrial?.client, carriedTrial?.userId, carriedTrial?.projectId]);
  if (!answers.length) return null;
  const ordered = CHILDHOOD_TRIAL_QUESTIONS.map(question => ({
    question,
    answer: answers.find(row => row.meta_json?.guest_trial_question_id === question.id)
  })).filter(item => item.answer);
  return <aside className="mt-5 rounded-2xl border border-amber-100/20 bg-white/[0.035] px-5 py-5 text-left">
    <p className="text-sm text-white/85">無料3問の語りを{answers.length}件、引き継ぎました</p>
    <div className="mt-3 space-y-3">{ordered.map(({ question, answer }) => <div key={answer.id} className="border-l border-amber-100/20 pl-3">
      <p className="text-xs leading-relaxed text-white/60">{question.content}</p>
      <p className="mt-1 text-sm leading-relaxed text-white/85">{(answer.transcript_edited || answer.transcript_readable || answer.transcript_raw || '').slice(0, 80)}{(answer.transcript_edited || answer.transcript_readable || answer.transcript_raw || '').length > 80 ? '…' : ''}</p>
    <button type="button" onClick={() => onReview(answer.id, answer.user_question_id)} className="min-h-11 text-sm underline underline-offset-4">この語りを開く</button>
    </div>)}</div>
    <p className="mt-3 text-xs leading-loose text-white/55">このまま進んでも回答は消えません。</p>
  </aside>;
}

export function Scene_ThemeIntro({ theme, isFirstTheme = false, carriedTrial, onReviewCarriedTrial, notificationLabel, deliveryStatus, onChangeDelivery, onWait, onContinue, onBack }) {
  if (!theme) return null;
  return (
    <div className="flow-scene-shell fade-enter theme-screen answer-light-page">
      <div className="mx-auto w-full max-w-[520px]">
        {onBack && <button type="button" onClick={onBack} className="mb-3 flex min-h-11 items-center gap-1 text-sm text-white/70"><ChevronLeft size={18}/>前のテーマの終了画面へ</button>}
        <ThemePreview
          theme={theme}
          eyebrow="テーマ"
          reviewNotice={<CarriedChildhoodTrialNotice theme={theme} carriedTrial={carriedTrial} onReview={onReviewCarriedTrial} />}
          notificationLabel={notificationLabel}
          deliveryStatus={deliveryStatus}
          onChangeDelivery={onChangeDelivery}
          onWait={onWait}
          onContinue={onContinue}
        />
      </div>
    </div>
  );
}

function Scene_ThemeResume({ theme, questionNumber, carriedTrial, onReviewCarriedTrial, onResume, onHome }) {
  if (!theme) return null;
  return (
    <div className="flow-scene-shell fade-enter theme-screen answer-light-page">
      <div className="mx-auto w-full max-w-[520px]">
        {onHome && <button type="button" onClick={onHome} className="mb-5 min-h-[44px] text-white/62 text-[1rem]">← ホームへ</button>}
        <ThemePreview
          theme={theme}
          eyebrow="テーマ"
          reviewNotice={<CarriedChildhoodTrialNotice theme={theme} carriedTrial={carriedTrial} onReview={onReviewCarriedTrial} />}
          resumeQuestionNumber={questionNumber}
          onResume={onResume}
        />
      </div>
    </div>
  );
}

export function Scene_ThemeGuide({ onContinue, themes = STORY_THEMES }) {
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  return (
    <div className="flow-scene-shell fade-enter answer-light-page book-theme-guide">
      <div className="mx-auto flex min-h-full w-full max-w-[520px] flex-col">
        <div className="flex-1 py-6">
          <h1 className="text-center text-[1.18rem] leading-loose text-narrative">
            テーマごとに<br />
            人生をたどっていきます
          </h1>

          <div className="mt-8 glass-card px-5 py-6">
            <div className="flex flex-wrap justify-center gap-2.5">
              {themes.map(theme => (
                <span
                  key={theme.code}
                  className="rounded-full border border-white/10 bg-white/[0.025] px-4 py-2 text-sm text-white/55"
                >
                  {theme.label}
                </span>
              ))}
            </div>
          </div>

          <div className="mt-7 rounded-2xl border border-white/[0.07] px-5 py-5 text-center">
            <p className="text-sm leading-[2] text-white/42">
              次に、話してみたいテーマや人物、<br className="hidden sm:block" />
              問いを受け取る時間と共有方法を整えます。
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-5">
          <button
            type="button"
            onClick={onContinue}
            className="btn-quiet book-primary-action w-full rounded-full bg-white/10 py-4 text-white"
          >
            これからの歩き方を整える
          </button>
        </div>
      </div>
    </div>
  );
}

export function Scene_LifeOutlineSummary({
  data,
  renderAudio,
  status,
  error,
  recordingNotice = "",
  isRevisit = false,
  onRetry,
  onUseDraft,
  onSelectStyle,
  onUpdateText,
  onAddMore,
  onRetakeAnswer,
  onFinish
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const audioRefs = useRef(new Map());

  const isBusy = status === "loading" || status === "generating";
  const selectedStyle = data?.selectedStyle || "readable";
  const displayText =
    data?.selectedText ||
    (
      selectedStyle === "essay"
        ? data?.transcriptEssay
        : data?.transcriptReadable
    ) ||
    "";

  const hasReachedAdditionLimit =
    (data?.additionCount || 0) >= MAX_LIFE_OUTLINE_ADDITIONS;

  useEffect(() => {
    setIsEditing(false);
    setDraftText("");
  }, [data?.id, selectedStyle]);

  useEffect(() => {
    return () => {
      for (const audio of audioRefs.current.values()) {
        audio?.pause();
      }
    };
  }, []);

  const startEditing = () => {
    setDraftText(displayText);
    setIsEditing(true);
  };

  const saveEdit = () => {
    const nextText = String(draftText || "").trim();

    if (!nextText) {
      alert("文章が空になっています。");
      return;
    }

    onUpdateText?.(selectedStyle, nextText);
    setIsEditing(false);
    setDraftText("");
  };

  const toggleAudio = async (audioId) => {
    const target = audioRefs.current.get(audioId);
    if (!target) return;

    for (const [id, audio] of audioRefs.current.entries()) {
      if (id !== audioId && audio && !audio.paused) {
        audio.pause();
        audio.currentTime = 0;
      }
    }

    if (!target.paused) {
      target.pause();
      setPlayingAudioId(null);
      return;
    }

    try {
      await target.play();
      setPlayingAudioId(audioId);
    } catch (playError) {
      console.warn("life outline audio play failed", playError);
      setPlayingAudioId(null);
    }
  };

  const formatDuration = (seconds) => {
    const total = Math.max(0, Math.round(Number(seconds || 0)));
    const minutes = Math.floor(total / 60);
    const remaining = String(total % 60).padStart(2, "0");
    return `${minutes}:${remaining}`;
  };

  const getAnswerAudioItems = answerId =>
    (data?.audioItems || []).filter(
      item => item.source === "answer" && item.answerId === answerId
    );

  const additionalAudioItems = (data?.audioItems || []).filter(
    item => item.source === "addition"
  );

  const renderAudioButton = (item, label = "録音") => {
    if (renderAudio) return renderAudio(item);
    const audioId = item.id || item.storagePath;
    const isPlaying = playingAudioId === audioId;

    return (
      <React.Fragment key={audioId}>
        <audio
          ref={node => {
            if (node) {
              audioRefs.current.set(audioId, node);
            } else {
              audioRefs.current.delete(audioId);
            }
          }}
          src={item.url}
          className="hidden"
          onEnded={() => setPlayingAudioId(null)}
        />
        <button
          type="button"
          onClick={() => toggleAudio(audioId)}
          className={`h-8 min-w-8 px-2 rounded-full border flex items-center justify-center gap-1.5 transition ${
            isPlaying
              ? "border-white/28 bg-white/[0.1] text-white/70"
              : "border-white/[0.08] text-white/38"
          }`}
          aria-label={isPlaying ? `${label}の再生を止める` : `${label}を再生する`}
        >
          <span className="text-[0.65rem]" aria-hidden="true">
            {isPlaying ? "Ⅱ" : "▶"}
          </span>
          {item.duration > 0 && (
            <span className="text-[0.62rem] tabular-nums">
              {formatDuration(item.duration)}
            </span>
          )}
        </button>
      </React.Fragment>
    );
  };

  return (
    <div className="h-full flex flex-col fade-enter px-4 pt-3 pb-8 overflow-hidden">
      <div className="text-center mb-6">
        <p className="text-white/38 text-xs tracking-[0.22em] mb-3">
          人生の輪郭
        </p>

        <h1 className="text-white/90 text-[1.15rem] text-narrative">
          {isRevisit
            ? "私の歩み"
            : "人生の輪郭がまとまりました"}
        </h1>
        {recordingNotice && <p role="status" className="mt-4 text-white/70 text-sm leading-loose">{recordingNotice}</p>}
      </div>

      <div className="flex-1 overflow-y-auto pb-6">
        {isBusy && (
          <div className="h-full min-h-[360px] flex flex-col items-center justify-center text-center">
            <div className="w-5 h-5 rounded-full border-2 border-white/15 border-t-white/65 animate-spin mb-6"></div>
            <p className="text-white/58 text-sm tracking-widest">
              {status === "generating"
                ? "語りを、ひとつの文章にまとめています"
                : "私の歩みを読み込んでいます"}
            </p>
          </div>
        )}

        {!isBusy && status === "error" && (
          <div className="glass-card p-6 text-center">
            <p className="text-white/72 text-sm leading-loose mb-3">
              うまくまとめられませんでした
            </p>

            <p className="text-white/42 text-xs leading-loose mb-6">
              {error || "通信を確認して、もう一度お試しください。"}
            </p>

            {(data?.sourceAnswers || []).length > 0 && (
              <div className="mb-6 rounded-2xl border border-white/[0.07] px-4 text-left">
                {(data.sourceAnswers || []).map((answer, index) => (
                  <div
                    key={answer.id}
                    className={`py-4 ${
                      index > 0 ? "border-t border-white/[0.07]" : ""
                    }`}
                  >
                    <p className="text-white/55 text-xs leading-relaxed mb-3">
                      {answer.questionText}
                    </p>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-white/28 text-[0.68rem]">
                        {String(answer.selectedText || "").trim().length > 20
                          ? "語りがあります"
                          : "短い、または不鮮明な可能性があります"}
                      </span>
                      <button
                        type="button"
                        onClick={() => onRetakeAnswer?.(answer)}
                        className="shrink-0 text-white/48 text-xs underline underline-offset-4"
                      >
                        語り直す
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              {String(data?.transcriptReadable || "").trim() && (
                <button
                  type="button"
                  onClick={onUseDraft}
                  className="btn-quiet bg-white/10 w-full py-3 rounded-full text-white text-sm"
                >
                  今ある内容で仮の輪郭を作る
                </button>
              )}

              <button
                type="button"
                onClick={onRetry}
                className="w-full py-3 text-white/42 text-sm underline underline-offset-4"
              >
                生成だけ、もう一度試す
              </button>
            </div>
          </div>
        )}

        {!isBusy && data && status !== "error" && (
          <>
            <div className="glass-card p-5 mb-5">
              <p className="text-white/38 text-xs tracking-widest mb-5">
                私の歩み
              </p>

              <div className="flex gap-3 mb-6">
                <button
                  type="button"
                  disabled={isEditing}
                  onClick={() => onSelectStyle?.("readable")}
                  className={`flex-1 py-2.5 rounded-full text-sm border ${
                    selectedStyle === "readable"
                      ? "bg-white/15 border-white/25 text-white"
                      : "border-white/10 text-white/45"
                  } ${isEditing ? "opacity-40" : ""}`}
                >
                  語り調
                </button>

                <button
                  type="button"
                  disabled={isEditing}
                  onClick={() => onSelectStyle?.("essay")}
                  className={`flex-1 py-2.5 rounded-full text-sm border ${
                    selectedStyle === "essay"
                      ? "bg-white/15 border-white/25 text-white"
                      : "border-white/10 text-white/45"
                  } ${isEditing ? "opacity-40" : ""}`}
                >
                  作品調
                </button>
              </div>

              {!isEditing && (
                <div>
                  <p className="text-white/80 text-[1rem] leading-[2.05] whitespace-pre-wrap text-narrative">
                    {displayText}
                  </p>

                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={startEditing}
                      className="w-8 h-8 flex items-center justify-center rounded-full opacity-80"
                      aria-label="私の歩みを修正する"
                    >
                      <Pencil
                        size={15}
                        className="text-white/32"
                        strokeWidth={1.7}
                      />
                    </button>
                  </div>
                </div>
              )}

              {isEditing && (
                <div>
                  <textarea
                    value={draftText}
                    onChange={event => setDraftText(event.target.value)}
                    className="w-full min-h-[260px] bg-transparent text-white/82 text-[1rem] leading-[2.05] outline-none resize-none text-narrative"
                    autoFocus
                  />

                  <div className="mt-5 flex gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditing(false);
                        setDraftText("");
                      }}
                      className="flex-1 py-3 rounded-full border border-white/10 text-white/45 text-sm"
                    >
                      キャンセル
                    </button>

                    <button
                      type="button"
                      onClick={saveEdit}
                      className="flex-1 btn-quiet bg-white/10 py-3 rounded-full text-white text-sm"
                    >
                      反映する
                    </button>
                  </div>
                </div>
              )}
            </div>

            {(data.sourceAnswers || []).length > 0 && (
              <div className="glass-card px-5 py-2 mb-5">
                <p className="text-white/34 text-xs tracking-widest py-3">
                  {(data.sourceAnswers || []).length}つの語りを見直す
                </p>

                {(data.sourceAnswers || []).map((answer, index) => (
                  <div
                    key={answer.id}
                    className={`py-4 ${
                      index > 0 ? "border-t border-white/[0.07]" : ""
                    }`}
                  >
                    <p className="text-white/62 text-sm leading-loose mb-3">
                      {answer.questionText}
                    </p>

                    <div className="flex items-center justify-end gap-2">
                      {getAnswerAudioItems(answer.id).map((item, audioIndex) =>
                        renderAudioButton(
                          item,
                          `${answer.questionText || "この語り"}の録音${
                            getAnswerAudioItems(answer.id).length > 1
                              ? ` ${audioIndex + 1}`
                              : ""
                          }`
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => onRetakeAnswer?.(answer)}
                        className="text-white/38 text-xs underline underline-offset-4"
                      >
                        語り直す
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {additionalAudioItems.length > 0 && (
              <div className="flex items-center justify-between gap-3 px-2 mb-5">
                <span className="text-white/30 text-xs">語り足した内容</span>
                <div className="flex items-center justify-end gap-2 flex-wrap">
                  {additionalAudioItems.map((item, index) =>
                    renderAudioButton(item, `語り足した録音 ${index + 1}`)
                  )}
                </div>
              </div>
            )}

            {hasReachedAdditionLimit && (
              <p className="text-center text-white/32 text-xs py-2">
                語り足しはここまでです
              </p>
            )}
          </>
        )}
      </div>

      {!isBusy && data && status !== "error" && !isEditing && (
        <div className="pt-5 border-t border-white/10 space-y-4">
          {!hasReachedAdditionLimit && (
            <button
              type="button"
              onClick={onAddMore}
              className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
            >
              少し語り足す
            </button>
          )}

          <button
            type="button"
            onClick={onFinish}
            className="btn-quiet w-full py-4 rounded-full text-white"
          >
            {isRevisit
              ? "これまでの語りへ戻る"
              : "この内容で人生の輪郭を残す"}
          </button>

          {!isRevisit && (
            <p className="text-center text-white/28 text-xs">
              あとからいつでも見直せます
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function MemoryJourneyVisual() {
  return (
    <div
      className="relative h-44 w-full max-w-[330px] mx-auto my-7 overflow-hidden rounded-[2rem] border border-white/[0.07] bg-white/[0.025]"
      aria-hidden="true"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_72%,rgba(251,191,36,0.10),transparent_48%)]" />

      <div className="absolute left-8 top-8 w-20 h-24 -rotate-6 rounded border border-amber-100/15 bg-amber-50/[0.035] shadow-xl">
        <div className="absolute left-3 right-3 top-3 h-12 rounded-sm bg-white/[0.04]">
          <div className="absolute left-4 right-4 bottom-2 h-5 border-l border-t border-r border-white/12" />
          <div className="absolute left-7 bottom-2 h-8 w-px bg-white/12" />
        </div>
        <div className="absolute left-3 right-6 bottom-5 h-px bg-white/10" />
        <div className="absolute left-3 right-4 bottom-3 h-px bg-white/[0.07]" />
      </div>

      <div className="absolute right-8 top-10 w-20 h-20 rotate-6 rounded-xl border border-white/10 bg-white/[0.035]">
        <div className="absolute left-5 top-4 w-10 h-10 rounded-full border border-white/10" />
        <div className="absolute left-9 top-3 w-px h-12 bg-white/10 rotate-45" />
      </div>

      <svg
        viewBox="0 0 330 176"
        className="absolute inset-0 w-full h-full"
      >
        <path
          d="M32 135 C82 118, 103 153, 150 126 S229 90, 299 120"
          fill="none"
          stroke="rgba(253,230,138,0.42)"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeDasharray="2 5"
        />
        <circle cx="151" cy="126" r="3" fill="rgba(253,230,138,0.75)" />
        <circle cx="299" cy="120" r="2.5" fill="rgba(253,230,138,0.55)" />
      </svg>

      <div className="absolute left-1/2 -translate-x-1/2 bottom-6 flex items-end">
        <div className="w-14 h-11 rounded-l-lg border border-r-0 border-white/15 bg-white/[0.045] -skew-y-6" />
        <div className="w-14 h-11 rounded-r-lg border border-l-0 border-white/15 bg-white/[0.045] skew-y-6" />
        <div className="absolute left-1/2 top-1 bottom-0 w-px bg-amber-100/25" />
      </div>
    </div>
  );
}

function Scene_LifeOutlineComplete({
  notificationLabel,
  needsNotificationSetup = false,
  needsSharingSetup = false,
  onContinue,
  onEndToday
}) {
  return (
    <div className="h-full flex flex-col fade-enter px-4 pt-5 pb-8 overflow-hidden">
      <div className="flex-1 overflow-y-auto pb-6 text-center">
        <p className="text-white/38 text-xs tracking-[0.22em] mb-4">
          人生の輪郭がまとまりました
        </p>

        <h1 className="text-white/92 text-[1.2rem] leading-loose text-narrative">
          物語づくりの、<br />
          最初の節目を迎えました。
        </h1>

        <p className="mt-5 text-white/52 text-sm leading-loose">
          ここまで語ってくださった時間が、<br />
          あなたの物語の土台になりました。
        </p>

        <MemoryJourneyVisual />

        <div className="glass-card px-5 py-6 text-left">
          <p className="text-center text-white/82 text-[1rem] leading-loose text-narrative mb-5">
            ここから、輪郭の内側へ
          </p>

          <p className="text-white/58 text-sm leading-[2]">
            ここまでで、人生全体の歩みが<br />
            ひとつの輪郭になりました。
          </p>

          <p className="mt-4 text-white/50 text-sm leading-[2]">
            毎週届く問いとともに、<br />
            一つひとつの出来事にある記憶や思いを、<br />
            少しずつ残していきます。
          </p>

          <p className="mt-4 text-white/36 text-xs leading-[2]">
            問いと問いの間に、昔の写真を眺めたり、<br />
            思い出の品に触れてみるのもよいかもしれません。
          </p>
        </div>
      </div>

      <div className="pt-5 border-t border-white/10 space-y-3">
        <button
          type="button"
          onClick={onContinue}
          className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
        >
          {needsNotificationSetup || needsSharingSetup
            ? "このまま進む"
            : "最初の問いをひらく"}
        </button>

        <button
          type="button"
          onClick={onEndToday}
          className="w-full rounded-2xl border border-white/10 px-4 py-3.5 text-white/58"
        >
          <span className="block text-sm">今日はここまで</span>
          {notificationLabel && (
            <span className="block mt-1.5 text-[0.72rem] text-white/32">
              {notificationLabel}
            </span>
          )}
          {!notificationLabel && (
            <span className="block mt-1.5 text-[0.72rem] text-white/32">
              次の問いの時間は、次回決められます
            </span>
          )}
        </button>
      </div>
    </div>
  );
}

function Scene_SetupIntro({ onNext }) {
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-4 text-center">
      <div className="space-y-7 mb-14 text-narrative">
        <p className="text-[1.1rem] text-white/90">
          物語を始める前に
        </p>

        <p className="text-white/65 text-[0.98rem] leading-loose">
          これから、語りやすくするための設定を<br />
          少しだけ整えます。
        </p>

        <p className="text-white/55 text-[0.95rem] leading-loose">
          ここで選ぶ内容は、<br />
          あとからいつでも変更できます。
        </p>
      </div>

      <button
        onClick={onNext}
        className="btn-quiet bg-white/10 w-full max-w-[280px] py-4 rounded-full text-sm text-white"
      >
        はじめる
      </button>
    </div>
  );
}

function Scene_StoryThemeSetup({ user, onComplete }) {
  const [hasSpouse, setHasSpouse] = useState(user?.has_spouse ?? true);
  const [hasChildren, setHasChildren] = useState(user?.has_children ?? true);
  const [hasGrandchildren, setHasGrandchildren] = useState(user?.has_grandchildren ?? true);
  const [canTalkAboutParents, setCanTalkAboutParents] = useState(user?.can_talk_about_parents ?? true);
  const [canTalkAboutPets, setCanTalkAboutPets] = useState(user?.can_talk_about_pets ?? true);
  const [loading, setLoading] = useState(false);

  const saveThemes = async () => {
    try {
      setLoading(true);

      const { data: updatedProfile, error } = await supabaseClient
        .from("profiles")
        .update({
          has_spouse: hasSpouse,
          has_children: hasChildren,
          has_grandchildren: hasGrandchildren,
          can_talk_about_parents: canTalkAboutParents,
          can_talk_about_pets: canTalkAboutPets
        })
        .eq("id", user.id)
        .select()
        .single();

      if (error) throw error;

      onComplete(updatedProfile);
    } catch (e) {
      console.error("theme setup save error", e);
      alert("設定の保存に失敗しました。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-4 text-center overflow-y-auto">
      <div className="w-full max-w-[340px] space-y-8 py-10">
        <div className="text-center space-y-4">
          <p className="text-white/75 text-base tracking-widest">
            今回の語りで
          </p>

          <p className="ui-help">
            今は話さなくてよいことや、<br />
            あてはまらないテーマがあれば<br />
            外してください。
          </p>
        </div>

        <div className="space-y-3">
          <StoryThemeToggle
            label="配偶者・パートナーのこと"
            value={hasSpouse}
            onToggle={() => setHasSpouse(prev => !prev)}
          />

          <StoryThemeToggle
            label="子どものこと"
            value={hasChildren}
            onToggle={() => setHasChildren(prev => !prev)}
          />

          <StoryThemeToggle
            label="孫のこと"
            value={hasGrandchildren}
            onToggle={() => setHasGrandchildren(prev => !prev)}
          />

          <StoryThemeToggle
            label="親や、育ててくれた人のこと"
            value={canTalkAboutParents}
            onToggle={() => setCanTalkAboutParents(prev => !prev)}
          />

          <StoryThemeToggle
            label="ペット・一緒に暮らした生きもののこと"
            value={canTalkAboutPets}
            onToggle={() => setCanTalkAboutPets(prev => !prev)}
          />
        </div>

        <button
          onClick={saveThemes}
          disabled={loading}
          className="btn-quiet bg-white/10 w-full py-4 rounded-full text-sm text-white"
        >
          {loading ? "保存中..." : "この内容で進む"}
        </button>
      </div>
    </div>
  );
}

function Scene_SharingSetup({ projectId, initialScope = "family", onScopeChange, onComplete }) {
  const [selectedScope, setSelectedScope] = useState(() =>
    readOnboardingSharingDraft(projectId, initialScope)
  );
  const [loading, setLoading] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const saveQueueRef = useRef(Promise.resolve());

  const chooseScope = scope => {
    setSelectedScope(scope);
    writeOnboardingSharingDraft(projectId, scope);
    setSaveError(false);
    const request = saveQueueRef.current.catch(() => undefined).then(() => onScopeChange?.(scope));
    saveQueueRef.current = request;
    request.catch(error => {
      console.error("onboarding sharing draft save error", error);
      setSaveError(true);
    });
  };

  const options = [
    {
      value: "family",
      label: "ファミリーへ共有する",
      note: "おすすめ"
    },
    {
      value: "selected",
      label: "選んだ人へ共有する"
    },
    {
      value: "private",
      label: "まずは自分だけで残す"
    }
  ];

  const proceed = async () => {
    try {
      setLoading(true);
      await saveQueueRef.current.catch(() => undefined);
      const completed = await onComplete(selectedScope);
      if (!completed) setSaveError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sharing-setup h-full flex flex-col items-center justify-center fade-enter px-4 text-center">
      <div className="sharing-setup__inner w-full max-w-[340px] space-y-9">
        <div className="space-y-5 text-narrative">
          <p className="text-[1.1rem] text-white/90 leading-loose">
            この物語を、<br />どなたと残していきますか？
          </p>

          <p className="text-white/48 text-sm leading-loose">
            共有範囲は、後からいつでも変更できます。
          </p>
        </div>

        <div className="sharing-setup__options space-y-3">
          {options.map(option => {
            const selected = selectedScope === option.value;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => chooseScope(option.value)}
                aria-pressed={selected}
                className={`sharing-setup__option w-full rounded-2xl border px-5 py-4 text-left transition ${
                  selected
                    ? "border-white/42 bg-white/[0.12] text-white"
                    : "border-white/10 bg-white/[0.035] text-white/62"
                }`}
              >
                <span className="flex items-center justify-between gap-4">
                  <span className="text-[0.98rem]">{option.label}</span>
                  {option.note && (
                    <span className="text-[0.72rem] text-white/42">
                      {option.note}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={proceed}
          disabled={loading}
          className="sharing-setup__submit btn-quiet bg-white/10 w-full py-4 rounded-full text-sm text-white"
        >
          {loading ? "保存中..." : "この内容で進む"}
        </button>
        {saveError && <p role="alert" className="text-xs text-rose-200">保存できませんでした。もう一度お試しください。</p>}
      </div>
    </div>
  );
}

async function createAndSendSupporterInvite({
  user,
  foundation,
  inviteeEmail,
  candidateId = null,
  sharingFlags
}) {
  // TEST must not create invitations or change sharing before a blocked email.
  if (SUPABASE_URL === TEST_SUPABASE_URL) {
    throw new Error("TESTでは追加の招待を送信しません。");
  }
  const { data: prepared, error: prepareError } = await supabaseClient.rpc('prepare_supporter_invite', {
    input_book_project_id: foundation?.project?.id, input_email: inviteeEmail, input_candidate_id: candidateId
  });
  if (prepareError) throw prepareError;
  const invite = Array.isArray(prepared) ? prepared[0] : prepared;

  let updatedPreference = null;

  if (!sharingFlags.selectedEnabled) {
    updatedPreference = await upsertStorySharingPreference({
      bookProjectId: foundation?.project?.id,
      ownerPersonId:
        foundation?.project?.subject_person_id ||
        foundation?.person?.id,
      familyEnabled: sharingFlags.familyEnabled,
      selectedEnabled: true
    });
  }

  const { data: sendResult, error: sendError } =
    await supabaseClient.functions.invoke("send-supporter-invite", {
      body: {
        inviteId: invite.id
      }
    });

  return {
    emailDelivered: !sendError && sendResult?.success !== false,
    sendError: sendError || (sendResult?.success === false ? sendResult : null),
    updatedPreference
  };
}

export function Scene_SupporterInvite({
  user,
  foundation,
  sharingPreference,
  isInitialSetup = false,
  initialEmail = "",
  onInviteLink,
  onSharing,
  onSharingPreferenceChange,
  onComplete
}) {
  const normalizedInitialEmail =
    typeof initialEmail === "string" ? initialEmail : "";
  const [supporterEmail, setSupporterEmail] = useState(normalizedInitialEmail);
  const [inviteChannel, setInviteChannel] = useState('email');
  const [candidateId, setCandidateId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmPrivateChange, setConfirmPrivateChange] = useState(false);
  const sharingFlags = getStorySharingFlags(sharingPreference);
  const isPrivateSharing =
    !sharingFlags.familyEnabled && !sharingFlags.selectedEnabled;

  useEffect(() => {
    setSupporterEmail(normalizedInitialEmail);
    setCandidateId(null);
  }, [normalizedInitialEmail]);

  const saveInvite = async () => {
    const inviteeEmail = supporterEmail.trim().toLowerCase();

    if (!inviteeEmail) {
      onComplete();
      return;
    }

    if (SUPABASE_URL === TEST_SUPABASE_URL) {
      alert(`TESTでは追加の招待を送信しません。「${isInitialSetup ? "今は設定しない" : "今はひとりで始める"}」から進めてください。`);
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteeEmail)) {
      alert("メールアドレスを確認してください。");
      return;
    }

    if (inviteeEmail === String(user?.email || "").trim().toLowerCase()) {
      alert("ご自身以外のメールアドレスを入力してください。");
      return;
    }

    if (
      isPrivateSharing &&
      !confirmPrivateChange
    ) {
      setConfirmPrivateChange(true);
      return;
    }

    try {
      setLoading(true);
      const result = await createAndSendSupporterInvite({
        user,
        foundation,
        inviteeEmail,
        candidateId,
        sharingFlags
      });

      if (result.updatedPreference) {
        onSharingPreferenceChange?.(result.updatedPreference);
      }

      if (!result.emailDelivered) {
        console.error("supporter invite email send error", result.sendError);
        alert(
          "依頼は保存しましたが、メールを送信できませんでした。もう一度お試しください。"
        );
        return;
      }

      onComplete();
    } catch (e) {
      console.error("supporter invite save error", e);
      alert("お手伝いの依頼を保存できませんでした。");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-4 text-center">
      <div className="w-full max-w-[320px] space-y-9">
        <div className="space-y-5 text-narrative">
          <p className="text-[1.1rem] text-white/90 leading-loose">
            物語づくりを、<br />ご家族に手伝ってもらいますか？
          </p>

          <p className="text-white/60 text-[0.98rem] leading-loose">
            録音の操作や写真の追加、<br />
            文章や本の形を整える作業をお願いできます。
          </p>
        </div>

        {confirmPrivateChange && (
          <div className="glass-card p-5 text-left space-y-3">
            <p className="text-white/82 text-sm leading-loose">
              この方にお手伝いを依頼すると、「自分だけ」の設定から「選んだ人へ共有」に変わります。よろしいですか？
            </p>

            <p className="text-white/45 text-xs leading-loose">
              「ずっと自分だけ」にした語りは表示されません。
            </p>
          </div>
        )}

        {onInviteLink && <button type="button" className="btn-quiet bg-white/10 w-full py-4 rounded-full text-sm text-white" onClick={onInviteLink}>LINEなどで招待を送る／リンクをコピー</button>}

        <div className="flex gap-4 justify-center" aria-label="依頼の送り方">
          <button type="button" aria-pressed={inviteChannel==='email'} onClick={()=>setInviteChannel('email')} className="text-white/75 text-sm underline">メール</button>
          <button type="button" aria-pressed={inviteChannel==='sms'} onClick={()=>setInviteChannel('sms')} className="text-white/75 text-sm underline">SMS</button>
        </div>
        {inviteChannel === 'sms' ? <SupporterSmsComposer client={supabaseClient} projectId={foundation?.project?.id} selectedSharingEnabled={sharingFlags.selectedEnabled} onSent={onComplete} /> : <>
        <SupporterFamilyCandidates client={supabaseClient} projectId={foundation?.project?.id} disabled={loading} onSelect={item => {
          setCandidateId(item.candidate_id); setSupporterEmail(item.invitee_email); setConfirmPrivateChange(false);
        }} />
        <div>
          <p className="ui-label mb-2">手伝ってもらう方のメールアドレス</p>
          <input
            type="email"
            className="quiet-input"
            value={supporterEmail}
            onChange={e => { setSupporterEmail(e.target.value); setCandidateId(null); setConfirmPrivateChange(false); }}
          />
        </div>
        </>}

        <div className="space-y-4">
          {inviteChannel === 'email' && <button
            onClick={saveInvite}
            disabled={loading}
            className="btn-quiet bg-white/10 w-full py-4 rounded-full text-sm text-white"
          >
            {loading
              ? "依頼を送っています..."
              : confirmPrivateChange
                ? "内容を確認して依頼する"
                : "手伝ってもらう方を招待する"}
          </button>}

          <button
            onClick={onComplete}
            disabled={loading}
            className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
          >
            {isInitialSetup ? "今は設定しない" : "今はひとりで始める"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Scene_SupporterInviteAccountMismatch({
  currentEmail,
  onSwitchAccount
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-4 text-center">
      <div className="w-full max-w-[340px] space-y-9">
        <div className="space-y-5 text-narrative">
          <p className="text-white/40 text-xs tracking-[0.18em]">
            お手伝いの依頼
          </p>

          <p className="text-[1.1rem] text-white/90 leading-loose">
            この依頼は、<br />
            別のメールアドレスに届いています。
          </p>

          <p className="text-white/58 text-sm leading-loose">
            メールを受け取ったアドレスで<br />
            開き直してください。
          </p>
        </div>

        {currentEmail && (
          <div className="glass-card p-5 text-left space-y-2">
            <p className="text-white/38 text-xs">現在開いているアカウント</p>
            <p className="text-white/72 text-sm break-all">{currentEmail}</p>
          </div>
        )}

        <button
          type="button"
          onClick={onSwitchAccount}
          className="btn-quiet bg-white/10 w-full py-4 rounded-full text-sm text-white"
        >
          別のアカウントで開く
        </button>
      </div>
    </div>
  );
}

export function Scene_SupporterInviteReceived({
  invite,
  user,
  remainingCount = 1,
  onAccept,
  onDecline
}) {
  const [loadingAction, setLoadingAction] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [identity, setIdentity] = useState(() => supporterIdentityFromProfile(user));
  const subjectName = withHonorific(invite?.subject_name || "ご家族");
  const inviterName = invite?.inviter_name ? withHonorific(invite.inviter_name) : "";
  const isSelfRequest =
    !inviterName ||
    inviterName.replace(/さん$/, "") === subjectName.replace(/さん$/, "");

  const respond = async action => {
    try {
      setLoadingAction(action);
      setErrorMessage("");

      if (action === "accept") {
        const validation = supporterIdentityError(identity);
        if (validation) { setErrorMessage(validation); return; }
        await onAccept(identity);
      } else {
        await onDecline();
      }
    } catch (error) {
      console.error("supporter invitation response error", error);
      setErrorMessage("招待への回答を保存できませんでした。もう一度お試しください。");
    } finally {
      setLoadingAction(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto flex flex-col items-center fade-enter px-4 py-8 text-center">
      <div className="w-full max-w-[340px] space-y-9">
        <div className="space-y-5 text-narrative">
          <p className="text-white/40 text-xs tracking-[0.18em]">
            お手伝いの依頼
          </p>

          <p className="text-[1.1rem] text-white/90 leading-loose">
            {subjectName}のお手伝い
          </p>

          {!isSelfRequest && (
            <p className="text-white/48 text-xs leading-loose">
              依頼者：{inviterName}
            </p>
          )}

        </div>

        <SupporterIdentityFields value={identity} onChange={setIdentity} subjectName={subjectName} disabled={Boolean(loadingAction)} />
        <p className="text-white/75 text-base text-left leading-relaxed">お名前は相手に表示されます。共有された語りだけを見られます。</p>

        {errorMessage && (
          <p className="text-rose-200/80 text-sm leading-relaxed">
            {errorMessage}
          </p>
        )}

        <div className="space-y-4">
          <button
            type="button"
            onClick={() => respond("accept")}
            disabled={Boolean(loadingAction) || Boolean(supporterIdentityError(identity))}
            className="btn-quiet bg-white/10 w-full py-4 rounded-full text-sm text-white"
          >
            {loadingAction === "accept"
              ? "承認しています..."
              : "お手伝いを引き受ける"}
          </button>

          <button
            type="button"
            onClick={() => respond("decline")}
            disabled={Boolean(loadingAction)}
            className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
          >
            {loadingAction === "decline" ? "保存しています..." : "今回は辞退する"}
          </button>
        </div>

        {remainingCount > 1 && (
          <p className="text-white/30 text-xs">
            このほかに {remainingCount - 1} 件の依頼があります
          </p>
        )}
      </div>
    </div>
  );
}

function HomeMenuButton({ icon: Icon, label, detail, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass-card w-full px-5 py-5 flex items-center gap-4 text-left"
    >
      <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center shrink-0">
        <Icon size={22} className="text-white/78" strokeWidth={1.8} />
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-white/88 text-[1.05rem] text-narrative">{label}</p>
        {detail && <p className="mt-1 text-white/34 text-xs leading-relaxed">{detail}</p>}
      </div>

      <ChevronRight size={20} className="text-white/35 shrink-0" strokeWidth={1.8} />
    </button>
  );
}

function DummyQrCode() {
  const cells = [
    1, 0, 1, 1, 0,
    0, 1, 0, 1, 1,
    1, 1, 0, 0, 1,
    1, 0, 1, 0, 0,
    0, 1, 1, 1, 0
  ];

  return (
    <div className="grid grid-cols-5 gap-[1px] w-7 h-7" aria-hidden="true">
      {cells.map((cell, index) => (
        <div
          key={index}
          className={cell ? "bg-slate-700" : "bg-slate-200"}
        />
      ))}
    </div>
  );
}

function formatBodyForPagePreview(text) {
  const raw = String(text || "").trim();

  if (!raw) return [];

  const existingParagraphs = raw
    .split(/\n+/)
    .map(item => item.trim())
    .filter(Boolean);

  if (existingParagraphs.length >= 2) {
    return existingParagraphs;
  }

  const sentences = raw
    .split(/(?<=。)/)
    .map(item => item.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    return [raw];
  }

  const paragraphs = [];
  let buffer = "";

  for (const sentence of sentences) {
    const next = buffer ? `${buffer}${sentence}` : sentence;

    if (next.length >= 85) {
      paragraphs.push(next);
      buffer = "";
    } else {
      buffer = next;
    }
  }

  if (buffer) {
    paragraphs.push(buffer);
  }

  return paragraphs;
}

function BookPagePreview({
  type = "left",
  pageNumber = 1,
  sequenceOrder = "",
  questionText = "",
  bodyParagraphs = [],
  headingPhoto = null,
  photo = null,
  isPhotoStory = false,
  photoSequence = null,
  photoCaption = ""
}) {
  if (type === "right") {
    return (
      <div
        className="relative mx-auto w-full min-w-0 min-h-0 max-w-[360px] aspect-[182/257] overflow-hidden bg-[#f7f4ed] text-slate-900 shadow-2xl rounded-[2px] px-[12%] pt-[11%] pb-[6.5%]"
        aria-label={`B5 右ページ ${pageNumber}`}
      >
        <div className="h-full min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden pt-[3%]">
            {bodyParagraphs.length > 0 ? (
              bodyParagraphs.slice(0, 10).map((paragraph, index) => (
                <p
                  key={index}
                  className="text-[0.7rem] leading-[2.05] text-slate-800 mb-4 whitespace-pre-wrap"
                >
                  {paragraph}
                </p>
              ))
            ) : (
              <p className="text-[0.72rem] leading-[2.05] text-slate-400">
                文章が入ります。
              </p>
            )}
          </div>

          <p className="absolute right-[10.5%] bottom-[4.2%] text-[0.58rem] tabular-nums text-slate-500 text-right">
            {pageNumber}
          </p>
        </div>
      </div>
    );
  }

  if (type === "photo") {
    return (
      <div
        className="relative mx-auto w-full min-w-0 min-h-0 max-w-[360px] aspect-[182/257] overflow-hidden bg-[#f7f4ed] text-slate-900 shadow-2xl rounded-[2px] px-[10.5%] pt-[10%] pb-[6.5%]"
        aria-label={`B5 写真ページ ${pageNumber}`}
      >
        <div className="h-full flex flex-col">
          <div className="flex-1 min-h-0 flex items-center justify-center pb-[5%]">
            {photo?.url ? (
              <img
                src={photo.url}
                alt=""
                className="w-full h-full min-h-0 object-contain"
              />
            ) : (
              <div className="w-full h-[55%]" />
            )}
          </div>

          <p className={`absolute bottom-[4.2%] text-[0.58rem] tabular-nums text-slate-500 ${
            Number(pageNumber) % 2 === 0
              ? "left-[10.5%] text-left"
              : "right-[10.5%] text-right"
          }`}>
            {pageNumber}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative mx-auto w-full min-w-0 min-h-0 max-w-[360px] aspect-[182/257] overflow-hidden bg-[#f7f4ed] text-slate-900 shadow-2xl rounded-[2px] px-[10.5%] pt-[9.5%] pb-[6.5%]"
      aria-label={`B5 左ページ ${pageNumber}`}
    >
      <div
        className="h-full grid min-h-0"
        style={{
          gridTemplateRows: isPhotoStory
            ? "17% 19% 56% 8%"
            : "18% 26% 48% 8%"
        }}
      >
        <div className="self-end text-left">
          <p className="text-[0.62rem] leading-[1.15] tracking-[0.02em] text-slate-500">
            {isPhotoStory ? "Photo" : "Story"}<br />
            {isPhotoStory
              ? String(photoSequence || 1).padStart(2, "0")
              : (sequenceOrder || pageNumber)}
          </p>

          <div className="mt-1.5">
            <DummyQrCode />
          </div>
        </div>

        <div className="flex items-center justify-center text-center px-[5%]">
          <p className="text-[0.78rem] leading-[1.95] text-slate-700 whitespace-pre-wrap">
            {questionText || "問い"}
          </p>
        </div>

        <figure
          className="absolute left-[10.5%] right-[10.5%] bottom-[11%] min-h-0 overflow-hidden flex flex-col justify-end"
          style={{ top: isPhotoStory ? "39%" : "53%" }}
        >
          <div className="min-h-0 flex-1 flex items-end justify-center overflow-hidden">
            {headingPhoto?.url ? (
              <img
                src={headingPhoto.url}
                alt=""
                className="w-auto h-auto max-w-full max-h-full object-contain object-center"
              />
            ) : (
              <div className="w-full h-full" />
            )}
          </div>

          {photoCaption && (
            <figcaption className="mt-1.5 text-[0.48rem] leading-relaxed text-slate-500 text-left">
              {photoCaption}
            </figcaption>
          )}
        </figure>

        <p className="absolute left-[10.5%] bottom-[4.2%] text-[0.58rem] tabular-nums text-slate-500 text-left">
          {pageNumber}
        </p>
      </div>
    </div>
  );
}

const PREMIUM_CLOTH_COLOR = "#1f3a36";
const CLOTH_COVER_COLORS = [
  { label: "深緑", value: PREMIUM_CLOTH_COLOR, image: "/site/book-covers/cloth-deep-green.png" },
  { label: "紺", value: "#132b49", image: "/site/book-covers/cloth-navy.png" },
  { label: "ブラック", value: "#18191b", image: "/site/book-covers/cloth-black.png" },
  { label: "水", value: "#6c8fa3", image: "/site/book-covers/cloth-water.png" }
];

const PRINT_COVER_COLORS = [
  { ...standardReprintColor("#a9bcb6"), shortLabel: "セージ", image: "/site/book-covers/print-sage-green.png", softcoverImage: "/site/book-covers/softcover-paper-sage-green.jpg" },
  { ...standardReprintColor("#c9aaa7"), shortLabel: "ローズ", image: "/site/book-covers/print-dusty-rose.png", softcoverImage: "/site/book-covers/softcover-paper-dusty-rose.jpg" },
  { ...STANDARD_MIST_LAVENDER, shortLabel: "ラベンダー", image: "/site/book-covers/print-ivory.png", softcoverImage: "/site/book-covers/softcover-paper-mist-lavender.jpg" },
  { ...standardReprintColor("#182b48"), shortLabel: "ネイビー", image: "/site/book-covers/print-navy.png", softcoverImage: "/site/book-covers/softcover-paper-smoky-navy.jpg" }
];

const LEGACY_IVORY_COVER = {
  ...LEGACY_STANDARD_IVORY, image: "/site/book-covers/print-ivory.png",
  softcoverImage: "/site/book-covers/softcover-paper-ivory.jpg"
};


const DEFAULT_COVER_SUGGESTIONS = [
  { title: "未来へつなぐ記憶", subtitle: "これまでの歩みを、次の世代へ" },
  { title: "ここまで、これから", subtitle: "歩んできた日々の記録" },
  { title: "受け継いでいくこと", subtitle: "家族へ残す人生のことば" },
  { title: "日々を織る", subtitle: "出会いと選択の軌跡" },
  { title: "記憶の向こうへ", subtitle: "いま振り返る、わたしの時間" }
];

const ALTERNATE_COVER_SUGGESTIONS = [
  { title: "歩いてきた道", subtitle: "心に残る日々をたどって" },
  { title: "人生のよりどころ", subtitle: "出会いに支えられた時間" },
  { title: "家族へつなぐ記憶", subtitle: "語り残したい、わたしの歩み" },
  { title: "小さな選択の先に", subtitle: "いまの自分へ続く物語" },
  { title: "風景を抱いて", subtitle: "忘れたくない時間の記録" }
];

const ALL_DEFAULT_COVER_SUGGESTIONS = [
  ...DEFAULT_COVER_SUGGESTIONS,
  ...ALTERNATE_COVER_SUGGESTIONS
];

const standardLandscapeChoices = [
  { label: "朝の入り江", url: "/site/book-covers/scene-bay.jpg" },
  { label: "緑の丘", url: "/site/book-covers/scene-hill.jpg" },
  { label: "雲の向こう", url: "/site/book-covers/scene-cloud.jpg" },
  { label: "夕映えの水辺", url: "/site/book-covers/scene-sunset.jpg" }
];
const editionCoverCopy = {
  standard: ["軽やかで、手に取りやすい一冊。", "上質なソフトカバー・表紙は4色"],
  premium: ["想いをのせる、特別な装い。", "布貼り上製本・箔押し"]
};
const DEFAULT_PRINT_COVER_TITLE = "私の人生";
const defaultCoverFooterMonth = productionStartedAt => {
  const started = typeof productionStartedAt === "string" ? new Date(productionStartedAt) : null;
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric", month: "long", timeZone: "Asia/Tokyo"
  }).format(started && !Number.isNaN(started.getTime()) ? started : new Date());
};

const EMPTY_BOOK_SHIPPING_ADDRESS = {
  recipient_name: "",
  postal_code: "",
  prefecture: "",
  city: "",
  line1: "",
  line2: ""
};

function normalizeBookShippingAddress(value = {}) {
  return Object.fromEntries(
    Object.keys(EMPTY_BOOK_SHIPPING_ADDRESS).map(key => [
      key,
      typeof value?.[key] === "string" ? value[key] : ""
    ])
  );
}

function getCoverPlaneTransform(width, height, bindingType) {
  if (!width || !height) return "none";

  // The softcover artwork uses a 1448 × 1086 photo. Use the front board
  // edges rather than the outer edge of the visible page block.
  const points = bindingType === "softcover"
    ? [[433, 97], [1012, 93], [1013, 974], [434, 939]]
      .map(([x, y]) => ({ x: (x - 432) * width / 580, y: (y - 92) * width / 580 }))
    : [
      { x: 0, y: height * 0.0075 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height * 0.964 }
    ];
  const [topLeft, topRight, bottomRight, bottomLeft] = points;
  const dx1 = topRight.x - bottomRight.x;
  const dx2 = bottomLeft.x - bottomRight.x;
  const dx3 = topLeft.x - topRight.x + bottomRight.x - bottomLeft.x;
  const dy1 = topRight.y - bottomRight.y;
  const dy2 = bottomLeft.y - bottomRight.y;
  const dy3 = topLeft.y - topRight.y + bottomRight.y - bottomLeft.y;
  const denominator = dx1 * dy2 - dx2 * dy1;
  const projectiveX = (dx3 * dy2 - dx2 * dy3) / denominator;
  const projectiveY = (dx1 * dy3 - dx3 * dy1) / denominator;
  const scaleX = topRight.x - topLeft.x + projectiveX * topRight.x;
  const skewX = bottomLeft.x - topLeft.x + projectiveY * bottomLeft.x;
  const scaleYFromX = topRight.y - topLeft.y + projectiveX * topRight.y;
  const scaleY = bottomLeft.y - topLeft.y + projectiveY * bottomLeft.y;

  return `matrix3d(${scaleX / width},${scaleYFromX / width},0,${projectiveX / width},${skewX / height},${scaleY / height},0,${projectiveY / height},0,0,1,0,${topLeft.x},${topLeft.y},0,1)`;
}

function CoverPerspectivePlane({ children, bindingType = "hardcover", planeClassName }) {
  const frameRef = useRef(null);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const node = frameRef.current;
    if (!node) return undefined;
    const update = () => setFrameSize({
      width: node.offsetWidth,
      height: node.offsetHeight
    });
    update();
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setFrameSize({ width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const planeClass = bindingType === "softcover"
    ? "book-cover-preview__standard-plane"
    : "absolute left-[32.15%] top-[9.77%] h-[83.71%] w-[38.67%]";

  return (
    <div className={planeClassName || planeClass}>
      <div
        ref={frameRef}
        className="absolute inset-0"
        style={{
          transform: getCoverPlaneTransform(frameSize.width, frameSize.height, bindingType),
          transformOrigin: "0 0",
          willChange: "transform"
        }}
      >
        {children}
      </div>
    </div>
  );
}

function BookCoverBackdrop({ src, alt, className, priority }) {
  const poster = bookCoverFirstPaint[src];
  const [decoded, setDecoded] = useState(false);

  return <>
    {poster && <img src={poster} alt={alt} className={className} data-cover-poster="" />}
    <img src={src} alt={poster ? "" : alt} aria-hidden={poster ? true : undefined}
      className={className} fetchPriority={priority ? "high" : "auto"}
      loading="eager" decoding="async" data-cover-full="" data-cover-decoded={decoded}
      style={poster && !decoded ? { opacity: 0 } : undefined}
      onLoad={async event => {
        const image = event.currentTarget;
        try { await image.decode(); } catch { return; }
        setDecoded(true);
      }} />
  </>;
}

function BookCoverPreview({
  title,
  subtitle,
  footerText,
  coverPhoto,
  sharedWebCover = false,
  priority = false,
  coverColor = CLOTH_COVER_COLORS[0].value,
  coverStyle = "cloth",
  bindingType = "hardcover"
}) {
  const isSoftcover = bindingType === "softcover";
  const isPrint = isSoftcover || coverStyle === "print";
  const normalizedColor = String(coverColor || "").toLowerCase();
  const coverOptions = isPrint ? [...PRINT_COVER_COLORS, LEGACY_IVORY_COVER] : CLOTH_COVER_COLORS;
  const selectedCover = coverOptions.find(
    ({ value }) => value.toLowerCase() === normalizedColor
  ) || coverOptions[0];
  const isPremiumCloth = !isPrint && selectedCover.value === PREMIUM_CLOTH_COLOR;
  const coverImage = isPremiumCloth ? "/site/book-covers/premium-cloth-matched-paper.jpg"
    : isSoftcover ? selectedCover.softcoverImage : selectedCover.image;
  const printInk = selectedCover.ink || "#26394a";
  const coverTextStyle = !isPrint
    ? {
        color: "#d9a94f",
        textShadow: "0 1px 0 rgba(63,35,6,.72), 0 -1px 0 rgba(255,239,166,.18)"
      }
    : {
        color: printInk,
        textShadow: selectedCover.value === "#182b48" ? "0 1px 2px rgba(0,0,0,.18)" : "none"
      };
  const titleValue = title || "わたしの物語";
  const titleLength = Array.from(titleValue).length;
  const subtitleLength = Array.from(subtitle || "").length;
  const footerLength = Array.from(footerText || "").length;
  const titleFontSize = titleLength > 28
    ? "1.2cqw"
    : titleLength > 20
      ? "1.4cqw"
      : titleLength > 13
        ? "1.7cqw"
        : "2.05cqw";
  const subtitleFontSize = subtitleLength > 44
    ? ".77cqw"
    : subtitleLength > 30
      ? ".9cqw"
      : subtitleLength > 18
        ? "1.05cqw"
        : "1.2cqw";
  const footerFontSize = footerLength > 24
    ? ".72cqw"
    : footerLength > 16
      ? ".86cqw"
      : "1.03cqw";

  return (
    <div className="flex justify-center" aria-label="表紙プレビュー">
      <div
        className={`book-cover-preview relative w-full max-w-[760px] overflow-hidden ${isPremiumCloth || isSoftcover ? "aspect-[4/3]" : "aspect-[1067/809]"}`}
        style={{ containerType: "inline-size" }}
      >
        <BookCoverBackdrop key={coverImage} src={coverImage} priority={priority}
          alt={`${isSoftcover ? "たて糸♾️よこ糸ブック-スタンダード冊子" : isPrint ? "プリントカバーのたて糸♾️よこ糸ブック-プレミアム冊子" : "布張りカバーのたて糸♾️よこ糸ブック-プレミアム冊子"}・${selectedCover.label}の完成イメージ`}
          className={isPremiumCloth || isSoftcover ? "absolute inset-0 h-full w-full object-contain"
            : "absolute left-[-20.34%] top-[-16.07%] h-[125.96%] w-[144.61%] max-w-none"} />

        <CoverPerspectivePlane bindingType={bindingType}
          planeClassName={isPremiumCloth ? "absolute left-[29.7%] top-[8.65%] h-[83.1%] w-[40.7%]" : undefined}>
          {isSoftcover ? (
            <StandardBookCoverFace title={title} subtitle={subtitle} footerText={footerText}
              coverPhoto={coverPhoto} coverColor={selectedCover.value} />
          ) : <>
            {isPrint && coverPhoto?.url && (
              <div className="absolute left-[11%] top-[33.69%] h-[36%] w-[78%]">
                <CoverPhotoFrame photo={coverPhoto} backgroundColor="transparent" className="relative h-full w-full" />
              </div>
            )}

            <div
              className={`absolute text-center ${isPrint ? "left-[2.64%] w-[97.23%]" : "left-[6.36%] w-[89.76%]"} ${isPrint ? "top-[15.03%]" : "top-[30.82%]"}`}
            >
              <p
                className="line-clamp-2 whitespace-pre-wrap text-balance text-narrative leading-[1.45] tracking-[0.08em]"
                style={{ ...coverTextStyle, fontSize: titleFontSize }}
              >
                {titleValue}
              </p>
              {subtitle && (
                <p
                  className="line-clamp-2 whitespace-pre-wrap text-balance text-narrative leading-[1.45] tracking-[0.07em] opacity-85"
                  style={{ ...coverTextStyle, fontSize: subtitleFontSize, marginTop: ".9cqw" }}
                >
                  {subtitle}
                </p>
              )}
            </div>

            {footerText && (
              <p
                className={`absolute line-clamp-1 whitespace-nowrap text-center text-narrative leading-none tracking-[0.08em] opacity-85 ${isPrint ? "bottom-[12.4%] left-[2.64%] w-[97.23%]" : "bottom-[11.92%] left-[6.36%] w-[89.76%]"}`}
                style={{ ...coverTextStyle, fontSize: footerFontSize }}
              >
                {footerText}
              </p>
            )}
          </>}
        </CoverPerspectivePlane>
        {sharedWebCover && (
          <span className="book-cover-preview__web-note">Web BOOKの<wbr />表紙にも使用</span>
        )}
      </div>
    </div>
  );
}

function CoverSuggestionPicker({ suggestions, status, message, footerOptions, preview, onClose, onGenerate, onSelect, onSelectFooter }) {
  const [kind, setKind] = useState("title");
  const [activeIndex, setActiveIndex] = useState(0);
  const [edits, setEdits] = useState({});
  const choiceRow = useRef(null);
  const visible = kind === "footer" ? footerOptions.map(line => ({ line })) : suggestions.slice(0, 10);
  const index = Math.min(activeIndex, visible.length - 1);
  const option = visible[index];
  const key = kind + ":" + index;
  const draft = edits[key] || option;
  const change = (field, value) => setEdits(previous => ({ ...previous, [key]: { ...draft, [field]: value } }));
  const selectKind = next => {
    setKind(next);
    setActiveIndex(0);
    choiceRow.current?.scrollTo({ left: 0 });
  };

  const scrollChoices = direction => {
    const row = choiceRow.current;
    row?.scrollBy({
      left: direction * row.clientWidth * .8,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"
    });
  };

  useEffect(() => {
    const escape = event => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onClose]);

  return createPortal(
    <div className="book-cover-suggestions fixed inset-0 z-[10001] flex items-end justify-center md:items-center md:p-4" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="cover-suggestion-title"
        className="book-cover-suggestions__panel book-cover-editor-dialog w-full border shadow-xl"
        onMouseDown={event => event.stopPropagation()}>
        <div className="book-cover-editor-dialog__bar">
          <h2 id="cover-suggestion-title">表紙のおすすめ</h2>
          <button type="button" autoFocus className="book-cover-suggestions__control" onClick={onClose}>閉じる</button>
        </div>
        <div className="book-finishing__suggestion-tabs" role="group" aria-label="おすすめの種類">
          <button type="button" className="book-cover-suggestions__control" aria-pressed={kind === "title"}
            onClick={() => selectKind("title")}>タイトルとサブタイトル</button>
          <button type="button" className="book-cover-suggestions__control" aria-pressed={kind === "footer"}
            onClick={() => selectKind("footer")}>表紙下部の一行</button>
        </div>
        {kind === "title" && status === "loading" && <p role="status">語り全体から候補を考えています…</p>}
        {kind === "title" && message && <p role="status">{message}</p>}
        {kind === "title" && status !== "loading" && status !== "ready" &&
          <button type="button" className="book-cover-suggestions__control" onClick={onGenerate}>語りから候補を作る</button>}
        {draft && !(kind === "title" && status === "loading") && <>
          <div className="book-cover-editor-dialog__choices" data-scrollable={visible.length > 3}>
            {visible.length > 3 && <button type="button" aria-label="候補を左にスクロール"
              className="book-cover-suggestions__control" onClick={() => scrollChoices(-1)}><ChevronLeft size={16} /></button>}
            <div ref={choiceRow} role="group" aria-label="おすすめ候補">
              {visible.map((item, position) => <button type="button" key={position}
                className="book-cover-suggestions__control" aria-pressed={position === index}
                onClick={() => setActiveIndex(position)}>
                {item.line || item.direction || item.title}
              </button>)}
            </div>
            {visible.length > 3 && <button type="button" aria-label="候補を右にスクロール"
              className="book-cover-suggestions__control" onClick={() => scrollChoices(1)}><ChevronRight size={16} /></button>}
          </div>
          <div className="book-cover-editor-dialog__preview">
            <BookCoverPreview {...preview}
              title={kind === "title" ? draft.title : preview.title}
              subtitle={kind === "title" ? draft.subtitle : preview.subtitle}
              footerText={kind === "footer" ? draft.line : preview.footerText} />
          </div>
          <div className="book-cover-editor-dialog__edit">
            <div className="book-cover-editor-dialog__fields">
              {kind === "footer"
                ? <label>表紙下部の一行<textarea value={draft.line} rows={2} maxLength={30} onChange={event => change("line", event.target.value)} /></label>
                : <>
                  <label>タイトル<textarea value={draft.title} rows={3} maxLength={40} onChange={event => change("title", event.target.value)} /></label>
                  <label>サブタイトル<textarea value={draft.subtitle} rows={4} maxLength={60} onChange={event => change("subtitle", event.target.value)} /></label>
                </>}
            </div>
            <div className="book-cover-editor-dialog__bar justify-end">
              <button type="button" className="book-cover-suggestions__action" disabled={kind === "title" && !draft.title.trim()}
                onClick={() => kind === "footer" ? onSelectFooter(draft.line) : onSelect(draft)}>採用する</button>
            </div>
          </div>
        </>}
      </div>
    </div>,
    document.body
  );
}

export function Scene_PhotoStoryStart({ onStart, onBack, recordPhotos }) {
  const [photo, setPhoto] = useState(null);
  const [photoCorrectionOpen, setPhotoCorrectionOpen] = useState(false);
  const choosePhoto = file => {
    if (!file?.type?.startsWith("image/")) return;
    if (photo?.url) { try { URL.revokeObjectURL(photo.url); } catch (_error) {} }
    setPhoto({ file, url: URL.createObjectURL(file), name: file.name || "photo", type: file.type || "image/jpeg", createdAt: Date.now() });
  };
  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <PhotoCorrectionFlow
        open={photoCorrectionOpen}
        title="写真から語る" recordPhotos={recordPhotos}
        onClose={() => setPhotoCorrectionOpen(false)}
        onComplete={choosePhoto}
      />
      <div className="relative flex items-center justify-center h-10 mb-8 shrink-0">
        <button type="button" onClick={onBack} className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"><ChevronLeft size={20} className="text-white/55" /></button>
        <p className="text-white/88 text-[1.02rem] text-narrative">写真から語る</p>
      </div>
      <div className="text-center mb-7">
        <p className="text-white/72 text-sm leading-loose">残したい一枚を選んでください。</p>
        <p className="text-white/34 text-xs leading-loose mt-2">写真を見ながら、覚えていることをそのままお話しいただけます。</p>
      </div>
      <button type="button" onClick={() => setPhotoCorrectionOpen(true)} className="glass-card min-h-[310px] w-full overflow-hidden flex items-center justify-center mb-7">
        {photo?.url ? <img src={photo.url} alt="選んだ写真" className="w-full max-h-[430px] object-contain" /> : (
          <div className="text-center"><ImageIcon size={38} className="text-white/25 mx-auto mb-4" strokeWidth={1.4} /><p className="text-white/52 text-sm">写真を選ぶ</p><p className="text-white/28 text-xs mt-2">切り抜きや傾きを整えられます</p></div>
        )}
      </button>
      <button type="button" onClick={() => onStart(photo)} disabled={!photo} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white disabled:opacity-35">この写真について語る</button>
    </div>
  );
}

function Scene_StoryRelationshipInviteReceived({ invite, remainingCount, onAccept, onDecline }) {
  const isFamily = invite?.invite_type === "family";
  const [loadingAction, setLoadingAction] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const respond = async action => {
    try {
      setLoadingAction(action);
      setErrorMessage("");
      await (action === "accept" ? onAccept() : onDecline());
    } catch (error) {
      console.error("story relationship response error", error);
      setErrorMessage("回答を保存できませんでした。通信を確認して、もう一度お試しください。");
    } finally {
      setLoadingAction(null);
    }
  };
  return (
    <div className="h-full flex flex-col justify-center fade-enter px-6 py-10 text-center">
      <p className="text-white/36 text-xs tracking-[0.2em] mb-8">
        {isFamily ? "ファミリーとしてつながる依頼" : "物語を共有する依頼"}
      </p>
      <h1 className="text-white/90 text-[1.3rem] leading-loose text-narrative mb-7">
        {invite?.owner_name || "ご家族"}の物語から、<br />依頼が届いています。
      </h1>
      <div className="glass-card p-6 text-left mb-9">
        <p className="text-white/66 text-sm leading-loose">
          {isFamily
            ? "承認すると、ファミリーとしてのつながりが確認され、共有されている物語を受け取れるようになります。"
            : "承認すると、この物語の共有相手として登録されます。"}
        </p>
        {isFamily && invite?.relationship_label && (
          <p className="text-white/36 text-xs mt-4">関係：{STORY_RELATIONSHIP_LABELS[invite.relationship_label] || "その他"}</p>
        )}
      </div>
      {errorMessage && <p className="text-rose-200/80 text-sm leading-relaxed mb-5">{errorMessage}</p>}
      <button type="button" onClick={() => respond("accept")} disabled={Boolean(loadingAction)} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white mb-4">
        {loadingAction === "accept" ? "つないでいます..." : "依頼を受ける"}
      </button>
      <button type="button" onClick={() => respond("decline")} disabled={Boolean(loadingAction)} className="w-full py-3 text-white/38 text-sm underline underline-offset-4">
        {loadingAction === "decline" ? "保存しています..." : "今回は辞退する"}
      </button>
      {remainingCount > 1 && <p className="text-white/28 text-xs mt-5">ほかに {remainingCount - 1} 件の依頼があります</p>}
    </div>
  );
}

function Scene_ConnectionComplete({ connection, onOpen, onConnectionsHome }) {
  const ownerName = withHonorific(connection?.ownerName || "ご家族");
  const isSupporter = connection?.type === "supporter";
  const relationship = STORY_RELATIONSHIP_LABELS[connection?.relationshipLabel];

  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-5 text-center">
      <div className="w-full max-w-[360px] space-y-9">
        <div className="space-y-5 text-narrative">
          <p className="text-white/38 text-xs tracking-[0.2em]">つながりました</p>
          <h1 className="text-white/92 text-[1.35rem] leading-loose">
            {ownerName}の物語に、<br />つながりました。
          </h1>
          <p className="text-white/54 text-sm leading-loose">
            {isSupporter
              ? "これから、物語づくりをお手伝いできます。"
              : "共有されている語りを、ここから受け取れます。"}
          </p>
          {relationship && <p className="text-white/34 text-xs">関係：{relationship}</p>}
        </div>

        <button type="button" onClick={onOpen} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white">
          {isSupporter ? "お手伝いする物語を開く" : "共有された物語を見る"}
        </button>
        <button type="button" onClick={onConnectionsHome} className="w-full py-3 text-white/42 text-sm underline underline-offset-4">
          つながっている物語の一覧へ
        </button>
      </div>
    </div>
  );
}

export function Scene_OwnStoryEntry({ onBack, onTryFree, onPurchase }) {
  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-10 shrink-0">
        <button type="button" onClick={onBack}
          className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"
          aria-label="お手伝いしている物語へ戻る">
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">自分の物語を始める</p>
      </div>

      <div className="space-y-5">
        <p className="text-center text-white/48 text-sm leading-loose mb-7">
          自分の物語は未開始です。<br />始め方を選んでください。
        </p>

        <button type="button" onClick={onTryFree} className="glass-card w-full p-6 text-left">
          <p className="text-white/40 text-xs tracking-[0.18em] mb-3">まず試したい</p>
          <p className="text-white/90 text-lg text-narrative">無料で3問、話してみる</p>
          <p className="mt-3 text-white/48 text-sm leading-loose">約10分・カード登録不要</p>
          <p className="mt-2 text-white/38 text-xs leading-loose">
            語った内容は最後に語った日から10日間保存され、本編を始めると引き継げます。
          </p>
          <span className="mt-5 flex items-center justify-between text-white/82 text-sm">
            無料で体験する <ChevronRight size={18} className="text-white/40" />
          </span>
        </button>

        <button type="button" onClick={onPurchase} className="glass-card w-full p-6 text-left">
          <p className="text-white/40 text-xs tracking-[0.18em] mb-3">本編から始めたい</p>
          <p className="text-white/90 text-lg text-narrative">人生を辿りはじめる</p>
          <p className="mt-3 text-white/48 text-sm leading-loose">
            テーマごとに人生をたどり、BOOKとWebブックへ。
          </p>
          <span className="mt-5 flex items-center justify-between text-white/82 text-sm">
            たて糸♾️よこ糸を始める <ChevronRight size={18} className="text-white/40" />
          </span>
        </button>
      </div>
    </div>
  );
}

function Scene_FamilyStoryMode({ onChooseFacilitator, onBack }) {
  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-10 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"
          aria-label="ホームへ戻る"
        >
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">家族の物語を追加</p>
      </div>

      <div className="flex-1 flex flex-col justify-center space-y-5">
        <div className="text-center mb-4 space-y-2">
          <p className="text-white/82 text-[1.08rem] text-narrative">どのように進めますか？</p>
          <p className="text-white/38 text-sm leading-loose">物語の本人は、どちらを選んでも親御さんです。</p>
        </div>

        <button
          type="button"
          onClick={onChooseFacilitator}
          className="glass-card w-full p-6 text-left"
        >
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-full bg-white/[0.09] flex items-center justify-center shrink-0">
              <Users size={21} className="text-white/76" strokeWidth={1.7} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-white/90 text-[1.02rem] text-narrative">私が一緒に進める</p>
              <p className="mt-3 text-white/46 text-sm leading-loose">
                このスマートフォンで、一緒に進めます。問いはホームから開けます。
              </p>
              <p className="mt-2 text-white/32 text-xs leading-relaxed">
                必要な場合だけ、あなたへの配信も設定できます。
              </p>
            </div>
            <ChevronRight size={19} className="mt-2 text-white/28 shrink-0" strokeWidth={1.7} />
          </div>
        </button>

        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.018] p-6 opacity-60">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-full bg-white/[0.06] flex items-center justify-center shrink-0">
              <Smartphone size={20} className="text-white/58" strokeWidth={1.7} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-white/72 text-[1.02rem] text-narrative">本人に進めてもらう</p>
                <span className="rounded-full border border-white/10 px-2 py-1 text-[0.62rem] text-white/36">準備中</span>
              </div>
              <p className="mt-3 text-white/38 text-sm leading-loose">
                親御さんへ問いを届け、あなたのスマートフォンからお手伝いできる方法です。
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Scene_ChildLedFamilyStorySetup({ onCreate, onBack }) {
  const [subjectName, setSubjectName] = useState("");
  const [relationshipLabel, setRelationshipLabel] = useState("parent");
  const [saving, setSaving] = useState(false);
  const creationKeyRef = useRef(crypto.randomUUID());
  const relationOptions = [
    ["parent", "親"],
    ["grandparent", "祖父母"],
    ["spouse", "配偶者・パートナー"],
    ["sibling", "きょうだい"],
    ["child", "子ども"],
    ["other", "その他"]
  ];

  const create = async () => {
    if (!subjectName.trim() || saving) return;
    setSaving(true);
    const succeeded = await onCreate?.({
      subjectName: subjectName.trim(),
      relationshipLabel,
      creationKey: creationKeyRef.current
    });
    if (!succeeded) setSaving(false);
  };

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-10 shrink-0">
        <button
          type="button"
          onClick={onBack}
          disabled={saving}
          className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center disabled:opacity-35"
          aria-label="進め方の選択へ戻る"
        >
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">物語の本人</p>
      </div>

      <div className="flex-1 flex flex-col justify-center">
        <div className="text-center mb-9 space-y-3">
          <p className="text-white/84 text-[1.08rem] text-narrative">どなたの物語ですか？</p>
          <p className="text-white/38 text-sm leading-loose">ここで登録する方が、物語の本人になります。</p>
        </div>

        <div className="space-y-6">
          <label className="block">
            <span className="block text-white/46 text-xs mb-2">お名前</span>
            <input
              type="text"
              value={subjectName}
              onChange={event => setSubjectName(event.target.value)}
              placeholder="例：菅原 花子"
              maxLength={80}
              autoComplete="off"
              className="quiet-input"
            />
          </label>

          <label className="block">
            <span className="block text-white/46 text-xs mb-2">あなたとの関係</span>
            <select
              value={relationshipLabel}
              onChange={event => setRelationshipLabel(event.target.value)}
              className="quiet-select"
            >
              {relationOptions.map(([value, label]) => (
                <option key={value} value={value} className="bg-slate-900">{label}</option>
              ))}
            </select>
          </label>

          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-4">
            <p className="text-white/58 text-sm leading-loose">
              あなたが進行役になります。問いの受け取り、録音、写真、本の準備をこのアカウントで行います。
            </p>
          </div>

          <button
            type="button"
            onClick={create}
            disabled={saving || !subjectName.trim()}
            className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white disabled:opacity-35"
          >
            {saving ? "物語を用意しています..." : "この方の物語を追加する"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Scene_FamilyStoryDeliveryChoice({
  storyName,
  selectedMode = "manual",
  onChooseManual,
  onChooseDelivery,
  onBack
}) {
  const [savingMode, setSavingMode] = useState("");

  const choose = async (mode, handler) => {
    if (savingMode) return;
    setSavingMode(mode);
    const succeeded = await handler?.();
    if (!succeeded) setSavingMode("");
  };

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-10 shrink-0">
        <button
          type="button"
          onClick={onBack}
          disabled={Boolean(savingMode)}
          className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center disabled:opacity-35"
          aria-label="前の画面へ戻る"
        >
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">問いの受け取り方</p>
      </div>

      <div className="flex-1 flex flex-col justify-center space-y-5">
        <div className="text-center mb-4 space-y-2">
          <p className="text-white/84 text-[1.08rem] text-narrative">
            {withHonorific(storyName || "ご家族")}の問い
          </p>
          <p className="text-white/38 text-sm leading-loose">物語の本人のスマートフォンには届きません。</p>
        </div>

        <button
          type="button"
          onClick={() => choose("manual", onChooseManual)}
          disabled={Boolean(savingMode)}
          className={`w-full rounded-2xl border p-6 text-left disabled:opacity-50 ${
            selectedMode === "manual"
              ? "border-white/25 bg-white/[0.075]"
              : "border-white/[0.08] bg-white/[0.025]"
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-white/90 text-[1.02rem] text-narrative">好きな時に開く</p>
                <span className="rounded-full border border-emerald-200/20 bg-emerald-200/[0.06] px-2 py-1 text-[0.62rem] text-emerald-100/65">おすすめ</span>
              </div>
              <p className="mt-3 text-white/44 text-sm leading-loose">
                配信はしません。会える時にホームから問いを開きます。
              </p>
            </div>
            {selectedMode === "manual" && <Check size={19} className="mt-1 text-white/62 shrink-0" strokeWidth={1.8} />}
          </div>
          {savingMode === "manual" && <p className="mt-3 text-white/32 text-xs">保存しています...</p>}
        </button>

        <button
          type="button"
          onClick={() => choose("facilitator", onChooseDelivery)}
          disabled={Boolean(savingMode)}
          className={`w-full rounded-2xl border p-6 text-left disabled:opacity-50 ${
            selectedMode === "facilitator"
              ? "border-white/25 bg-white/[0.075]"
              : "border-white/[0.08] bg-white/[0.025]"
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-white/90 text-[1.02rem] text-narrative">自分のスマートフォンに届ける</p>
              <p className="mt-3 text-white/44 text-sm leading-loose">
                あなたが選んだ曜日と時間に、この物語の問いを届けます。
              </p>
            </div>
            {selectedMode === "facilitator" && <Check size={19} className="mt-1 text-white/62 shrink-0" strokeWidth={1.8} />}
          </div>
          {savingMode === "facilitator" && <p className="mt-3 text-white/32 text-xs">保存しています...</p>}
        </button>

        <p className="text-center text-white/30 text-xs leading-loose">あとから、この物語のホームで変更できます。</p>
      </div>
    </div>
  );
}

export function Scene_Home(props) {
  const [bookPhase, setBookPhase] = useState(props.bookProjectId ? "loading" : "editing");
  const [seasonalPage, setSeasonalPage] = useState(null);
  const [seasonalSeason, setSeasonalSeason] = useState(null);
  useEffect(() => {
    if (!props.bookProjectId) { setBookPhase("editing"); return undefined; }
    let active = true;
    const client = props.supabaseClient || applicationSupabaseClient;
    const refreshBookPhase = async () => {
      try {
        const [workResult, statusResult] = await Promise.all([
          client.rpc("get_book_work", { input_project_id: props.bookProjectId }),
          client.functions.invoke("book-production-status", {
            body: { projectId: props.bookProjectId }
          })
        ]);
        if (!active) return;
        if (workResult.error || !workResult.data) {
          setBookPhase("loading");
          return;
        }
        if ((statusResult.data?.job?.webBookPublished || workResult.data.confirmed_at) && props.returnToFamilyHref) {
          window.location.replace(props.returnToFamilyHref);
          return;
        }
        setBookPhase(statusResult.data?.job?.webBookPublished ? "published"
          : workResult.data.confirmed_at ? "review" : "editing");
      } catch {
        if (active) setBookPhase("loading");
      }
    };
    setBookPhase("loading");
    refreshBookPhase();
    window.addEventListener("focus", refreshBookPhase);
    return () => { active = false; window.removeEventListener("focus", refreshBookPhase); };
  }, [props.bookProjectId, props.supabaseClient, props.returnToFamilyHref]);
  if (seasonalPage && bookPhase === 'published' && props.bookProjectId) {
    return <SeasonalMemoryFlow
      client={props.supabaseClient || applicationSupabaseClient}
      projectId={props.bookProjectId}
      questionSet={props.questionSet || []}
      initialPage={seasonalPage}
      initialSeason={seasonalSeason}
      onClose={() => setSeasonalPage(null)}
      onShelf={() => window.location.assign(props.returnToFamilyHref || '/app?tab=books')}
      renderRecorder={({question,onBack,onComplete,photoUrls}) => <Scene_Recording
        question={question} progress={{currentIndex:0,total:1}}
        userName={props.userName || 'あなた'} autoStart seasonalMode onBack={onBack}
        referencePhotos={photoUrls}
        onComplete={onComplete} />}
      renderPhotoCorrection={photoProps => <PhotoCorrectionFlow
        {...photoProps} awaitCompletion title="写真を添える" />}
    />;
  }
  return <ApprovedHome {...props} bookPhase={bookPhase}
    supabaseClient={props.supabaseClient || applicationSupabaseClient}
    onOpenSeasonal={(page, season) => { setSeasonalPage(page); setSeasonalSeason(season || null); }}
    themeProgress={getStoryThemeProgress(props.questionSet || [], props.currentIndex || 0)}
    invitationCards={props.sentFamilyInvitations?.length > 0 && <section className="ah-group"><h2>招待した家族の物語</h2><div className="ah-rows">{props.sentFamilyInvitations.map(invitation => <FamilyInvitationHomeCard key={invitation.invitation_id} invitation={invitation} onContinue={() => props.onContinueFamilyTrial?.(invitation)} onDecline={() => props.onDeclineFamilyTrial?.(invitation)} />)}</div></section>} />;
}

function LegacyScene_Home({
  userName,
  questionSet = [],
  currentIndex = 0,
  supportedProjects = [],
  receivedProjects = [],
  sentFamilyInvitations = [],
  onStartTalking,
  onOpenStoryPages,
  canOpenThemeMemories = false,
  onOpenThemeMemories,
  onStartPhotoStory,
  onOpenBookBuilder,
  onOpenQuestionLibrary,
  onOpenSettings,
  onOpenSupportedProject,
  onOpenReceivedProject,
  onContinueFamilyTrial,
  onDeclineFamilyTrial,
  onShareWithFriend,
  onDevLogout
}) {
  const themeProgress = getStoryThemeProgress(questionSet, currentIndex);

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="flex-1 flex flex-col justify-center min-h-fit">
        <div className="text-center mb-12">
          <p className="text-white/35 text-xs tracking-[0.22em] mb-3">
            たて糸♾️よこ糸ブック
          </p>

          <p className="text-white/82 text-[1.05rem] text-narrative">
            {withHonorific(userName)}の物語
          </p>
        </div>

        <div className="space-y-7">
          {themeProgress && (
            <section>
              <div className="glass-card px-5 py-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-white/34 text-[0.68rem] tracking-[0.18em]">
                      いまのテーマ
                    </p>
                    <p className="mt-2 text-white/86 text-[1.05rem] text-narrative">
                      {themeProgress.currentTheme.label}
                    </p>
                  </div>
                  <p className="text-white/36 text-xs">
                    {themeProgress.currentTheme.order}/{themeProgress.themeCount} テーマ
                  </p>
                </div>

                <div className="mt-5 h-1 overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-white/35 transition-[width]"
                    style={{
                      width: `${Math.max(
                        themeProgress.questionCount > 0
                          ? (themeProgress.answeredInTheme / themeProgress.questionCount) * 100
                          : 0,
                        5
                      )}%`
                    }}
                  />
                </div>
                <div className="mt-2 flex justify-between gap-4 text-[0.68rem] text-white/30">
                  <span>
                    このテーマ {themeProgress.answeredInTheme}/{themeProgress.questionCount}問
                  </span>
                  {themeProgress.nextTheme && (
                    <span>次は「{themeProgress.nextTheme.label}」</span>
                  )}
                </div>
              </div>
            </section>
          )}

          <section>
            <p className="text-white/34 text-xs tracking-[0.18em] px-1 mb-3">今日、語る</p>
            <div className="glass-card overflow-hidden">
              <button type="button" onClick={onStartTalking} className="w-full px-5 py-5 flex items-center gap-4 text-left">
                <div className="w-11 h-11 rounded-full bg-white/[0.08] flex items-center justify-center shrink-0">
                  <Mic size={21} className="text-white/70" strokeWidth={1.7} />
                </div>
                <p className="flex-1 text-white/86 text-[1rem] text-narrative">届いた問いから語る</p>
                <ChevronRight size={19} className="text-white/25" strokeWidth={1.7} />
              </button>
              <div className="mx-5 border-t border-white/[0.08]" />
              <button type="button" onClick={onStartPhotoStory} className="w-full px-5 py-5 flex items-center gap-4 text-left">
                <div className="w-11 h-11 rounded-full bg-white/[0.08] flex items-center justify-center shrink-0">
                  <ImageIcon size={21} className="text-white/70" strokeWidth={1.7} />
                </div>
                <p className="flex-1 text-white/86 text-[1rem] text-narrative">写真から語る</p>
                <ChevronRight size={19} className="text-white/25" strokeWidth={1.7} />
              </button>
            </div>
          </section>

          <section>
            <p className="text-white/34 text-xs tracking-[0.18em] px-1 mb-3">これまで</p>
            <div className="space-y-3">
              <HomeMenuButton
                icon={Files}
                label="語りを見る"
                onClick={onOpenStoryPages}
              />
              {canOpenThemeMemories && (
                <HomeMenuButton
                  icon={Users}
                  label="家族から聞いた記憶"
                  detail="お願いした思い出と、届いた回答を確認します"
                  onClick={onOpenThemeMemories}
                />
              )}
            </div>
          </section>

          <section className="pt-6 border-t border-white/[0.08]">
            <p className="text-white/34 text-xs tracking-[0.18em] px-1 mb-3">物語を一冊へ</p>
            <button type="button" onClick={onOpenBookBuilder} className="glass-card w-full px-5 py-5 flex items-center gap-4 text-left">
              <div className="w-11 h-11 rounded-full bg-white/[0.08] flex items-center justify-center shrink-0">
                <BookOpen size={21} className="text-white/70" strokeWidth={1.7} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white/86 text-[1rem] text-narrative">本に仕上げる</p>
                <p className="mt-1 text-white/32 text-xs">これまでの語りを、本の形に整えます</p>
              </div>
              <ChevronRight size={19} className="text-white/25" strokeWidth={1.7} />
            </button>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <HomeUtilityButton
              icon={Plus}
              label="問いを追加"
              onClick={onOpenQuestionLibrary}
            />
            <HomeUtilityButton
              icon={Settings}
              label="設定"
              onClick={onOpenSettings}
            />
          </div>

          {supportedProjects.length > 0 && (
            <div className="pt-7 border-t border-white/10 space-y-4">
              <p className="text-white/45 text-xs tracking-[0.18em] px-1">
                家族の物語
              </p>

              {supportedProjects.map(project => (
                <HomeMenuButton
                  key={project.supporter_id}
                  icon={Users}
                  label={`${project.subject_name || "ご家族"}の物語`}
                  detail={supportRoleLabel(project.support_role)}
                  onClick={() => onOpenSupportedProject?.(project)}
                />
              ))}
            </div>
          )}

          {receivedProjects.length > 0 && (
            <div className="pt-7 border-t border-white/10 space-y-4">
              <p className="text-white/45 text-xs tracking-[0.18em] px-1">受け取っている物語</p>
              {receivedProjects.map(project => (
                <HomeMenuButton
                  key={`received-${project.book_project_id}`}
                  icon={Files}
                  label={`${project.subject_name || "ご家族"}の物語`}
                  onClick={() => onOpenReceivedProject?.(project)}
                />
              ))}
            </div>
          )}

          {sentFamilyInvitations.length > 0 && (
            <div className="pt-7 border-t border-white/10 space-y-4">
              <p className="text-white/45 text-xs tracking-[0.18em] px-1">招待した家族の物語</p>
              {sentFamilyInvitations.map(invitation => (
                <FamilyInvitationHomeCard
                  key={invitation.invitation_id}
                  invitation={invitation}
                  onContinue={() => onContinueFamilyTrial?.(invitation)}
                  onDecline={() => onDeclineFamilyTrial?.(invitation)}
                />
              ))}
            </div>
          )}

          <section className="pt-7 border-t border-white/10 space-y-3">
            <p className="text-white/45 text-xs tracking-[0.18em] px-1 mb-4">
              物語を追加する
            </p>

            <button
              type="button"
              disabled
              className="w-full rounded-2xl border border-white/[0.06] bg-white/[0.018] px-5 py-4 flex items-center gap-4 text-left opacity-55"
            >
              <div className="w-10 h-10 rounded-full bg-white/[0.05] flex items-center justify-center shrink-0">
                <UserCircle size={20} className="text-white/52" strokeWidth={1.7} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white/64 text-sm text-narrative">自分の物語を追加する</p>
                <p className="mt-1 text-white/30 text-xs">今の物語が完成すると追加できます</p>
              </div>
            </button>

            <HomeMenuButton
              icon={Mail}
              label="友人に紹介する"
              detail="紹介ページのリンクを送ります"
              onClick={onShareWithFriend}
            />
          </section>

          {onDevLogout && (
            <button
              type="button"
              onClick={onDevLogout}
              className="w-full py-3 text-white/35 text-sm underline underline-offset-4"
            >
              開発用ログアウト
            </button>
          )}

        </div>
      </div>
    </div>
  );
}

function FamilyInvitationHomeCard({ invitation, onContinue, onDecline }) {
  const statusCopy = {
    awaiting_payment: "お支払いの途中です",
    ready: "お届けの準備中です",
    sent: "招待を送りました",
    opened: "招待が開かれました",
    accepted: "招待を受け取りました",
    trial_started: "3問のお試し中です",
    trial_completed: "3問を終えました",
    continuation_awaiting_payment: "続きを贈る準備中です",
    continuation_declined: "今回は3問まで",
    started: "物語づくりを始めました",
    book_preparation: "本の準備に進みました",
    completed: "物語が完成しました"
  };
  const canChooseContinuation = invitation.status === "trial_completed" && !invitation.continuation_decision;
  const canResumePayment = ["awaiting_payment", "continuation_awaiting_payment"].includes(invitation.status);

  return (
    <div className="glass-card w-full px-5 py-5">
      <div className="flex items-start gap-4">
        <div className="w-11 h-11 rounded-full bg-white/[0.08] flex items-center justify-center shrink-0">
          <Users size={20} className="text-white/70" strokeWidth={1.7} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-white/86 text-[1rem] text-narrative">{invitation.recipient_name}さんの物語</p>
          <p className="mt-1 text-white/38 text-xs">{statusCopy[invitation.status] || "準備中です"}</p>
          {invitation.trial_completed_at && (
            <p className="mt-2 text-white/28 text-xs leading-relaxed">語りの中身は共有されていません。</p>
          )}
        </div>
      </div>
      {canChooseContinuation && (
        <div className="mt-5 grid grid-cols-[1fr_auto] gap-3 border-t border-white/[0.07] pt-4">
          <button type="button" onClick={onContinue} className="rounded-full bg-white px-4 py-3 text-sm text-slate-900">{COMMERCE_V2_ENABLED || TRIAL_CONVERSION_ENABLED ? '購入して続きを贈る' : '続きを贈る（34,860円）'}</button>
          <button type="button" onClick={onDecline} className="px-3 py-3 text-xs text-white/38 underline underline-offset-4">{TRIAL_CONVERSION_ENABLED ? '本人が購入する方法へ' : '今回はここまで'}</button>
        </div>
      )}
      {canResumePayment && (
        <button type="button" onClick={onContinue} className="mt-5 w-full rounded-full border border-white/12 py-3 text-sm text-white/68">お支払いを再開</button>
      )}
    </div>
  );
}

function HomeUtilityButton({ icon: Icon, label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-4 flex items-center justify-center gap-3 text-white/58"
    >
      <Icon size={17} strokeWidth={1.7} />
      <span className="text-sm">{label}</span>
    </button>
  );
}

function SettingsMenuButton({ icon: Icon, label, detail, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="glass-card w-full px-5 py-4 flex items-center gap-4 text-left"
    >
      <div className="w-10 h-10 rounded-full bg-white/[0.07] flex items-center justify-center shrink-0">
        <Icon size={19} className="text-white/62" strokeWidth={1.7} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-white/82 text-[0.98rem] text-narrative">{label}</p>
        {detail && <p className="mt-1 text-white/34 text-xs truncate">{detail}</p>}
      </div>
      <ChevronRight size={18} className="text-white/25" strokeWidth={1.7} />
    </button>
  );
}

export function Scene_SettingsHome({
  onOpenParticipants,
  notificationPref,
  emailAvailable = true,
  sharingPreference,
  onOpenDelivery,
  onOpenPrivacy,
  onOpenSupporters,
  onOpenProfile,
  onOpenContract,
  onBack
}) {
  const sharingFlags = getStorySharingFlags(sharingPreference);
  const sharingLabel = sharingFlags.familyEnabled && sharingFlags.selectedEnabled
    ? "ファミリー＋選んだ人へ共有"
    : sharingFlags.familyEnabled
      ? "ファミリーへ共有"
      : sharingFlags.selectedEnabled
        ? "選んだ人へ共有"
        : "自分だけ";

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-10 shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"
          aria-label="ホームへ戻る"
        >
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.05rem] text-narrative">設定</p>
      </div>

      <div className="space-y-4">
        {onOpenContract && <SettingsMenuButton icon={Files} label="契約・データ管理" detail="購入情報・記録の保存" onClick={onOpenContract} />}
        <SettingsMenuButton
          icon={Bell}
          label="問いの届け方"
          detail={notificationPref ? formatNextNotificationLabel(notificationPref, new Date(), emailAvailable) : "未設定"}
          onClick={onOpenDelivery}
        />
        <SettingsMenuButton
          icon={Lock}
          label="共有とプライバシー"
          detail={sharingPreference ? sharingLabel : "未設定"}
          onClick={onOpenPrivacy}
        />
        {onOpenParticipants && <SettingsMenuButton icon={Users} label="参加者と役割" onClick={onOpenParticipants}/>}
        <SettingsMenuButton
          icon={UserCog}
          label="お手伝いする人"
          detail="依頼中・お手伝い中の方を確認"
          onClick={onOpenSupporters}
        />
        <SettingsMenuButton
          icon={UserCircle}
          label="プロフィール・アカウント"
          detail="登録氏名とメールアドレス"
          onClick={onOpenProfile}
        />
        <a href="/contact/?source=app" className="glass-card w-full px-5 py-4 flex items-center gap-4 text-left text-white/82">
          <div className="w-10 h-10 rounded-full bg-white/[0.07] flex items-center justify-center shrink-0"><Mail size={19} className="text-white/62" strokeWidth={1.7} /></div>
          <span className="flex-1 text-[0.98rem] text-narrative">お問い合わせ</span><ChevronRight size={18} className="text-white/25" strokeWidth={1.7} />
        </a>
      </div>
    </div>
  );
}

export function Scene_SharingPrivacySettings({
  foundation,
  initialPreference,
  nenrinSettings = null,
  onSavePreference,
  onOpenPrivateStories,
  onBack,
  adminPreview = null,
  adminPreviewClient = null
}) {
  const supabaseClient = adminPreviewClient || applicationSupabaseClient;
  const initialFlags = getStorySharingFlags(initialPreference, "family");
  const [familyEnabled, setFamilyEnabled] = useState(initialFlags.familyEnabled);
  const [selectedEnabled, setSelectedEnabled] = useState(initialFlags.selectedEnabled);
  const [saving, setSaving] = useState(false);
  const [relationships, setRelationships] = useState([]);
  const [supporters, setSupporters] = useState([]);
  const [loadingPeople, setLoadingPeople] = useState(true);
  const [addType, setAddType] = useState(null);
  const [inviteFamilyName, setInviteFamilyName] = useState("");
  const [inviteGivenName, setInviteGivenName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [relationshipLabel, setRelationshipLabel] = useState("child");
  const isPrivate = !familyEnabled && !selectedEnabled;

  useEffect(() => {
    const nextFlags = getStorySharingFlags(initialPreference, "family");
    setFamilyEnabled(nextFlags.familyEnabled);
    setSelectedEnabled(nextFlags.selectedEnabled);
  }, [
    initialPreference?.id,
    initialPreference?.family_sharing_enabled,
    initialPreference?.selected_sharing_enabled,
    initialPreference?.live_scope
  ]);

  const loadPeople = async () => {
    if (adminPreview) {
      setRelationships(adminPreview.relationships || []);
      setSupporters((adminPreview.supporters || []).filter(item => ["active", "pending"].includes(item.relationship_status)));
      setLoadingPeople(false);
      return;
    }
    try {
      setLoadingPeople(true);
      const [relationshipRows, supporterResult, smsSupporterResult] = await Promise.all([
        loadOwnedStoryRelationships(foundation?.project?.id),
        supabaseClient.rpc("list_owned_project_supporters", { input_book_project_id: foundation?.project?.id }),
        supabaseClient.rpc("list_owned_supporter_sms_invites", { input_book_project_id: foundation?.project?.id })
      ]);
      if (supporterResult.error || smsSupporterResult.error) throw supporterResult.error || smsSupporterResult.error;
      setRelationships(relationshipRows);
      setSupporters([...(supporterResult.data || []), ...(smsSupporterResult.data || [])].filter(item => ["active", "pending"].includes(item.relationship_status)));
    } catch (error) {
      console.error("story relationships load error", error);
    } finally {
      setLoadingPeople(false);
    }
  };

  useEffect(() => { loadPeople(); }, [foundation?.project?.id]);

  const saveImmediately = async nextFlags => {
    const previousFlags = { familyEnabled, selectedEnabled };
    setFamilyEnabled(nextFlags.familyEnabled);
    setSelectedEnabled(nextFlags.selectedEnabled);

    try {
      setSaving(true);
      await onSavePreference(nextFlags);
    } catch (error) {
      setFamilyEnabled(previousFlags.familyEnabled);
      setSelectedEnabled(previousFlags.selectedEnabled);
    } finally {
      setSaving(false);
    }
  };

  const toggleScope = async type => {
    const turningOff = type === "family" ? familyEnabled : selectedEnabled;
    if (turningOff) {
      if (type === "selected" && supporters.length > 0) {
        const ok = window.confirm(
          "「選んだ人へ共有」を外すと、サポーターのお手伝い設定も終了します。\n\nファミリーとしてつながっている方は、ファミリー共有が有効なら引き続き物語を見られます。共有とお手伝いを終了しますか？"
        );
        if (!ok) return;
      } else if (type === "family" && relationships.some(item => item.invite_type === "family" && item.relationship_status === "accepted")) {
        const ok = window.confirm(
          "ファミリーへの共有を停止します。\nつながりの確認は残りますが、物語は表示されなくなります。よろしいですか？"
        );
        if (!ok) return;
      }
      try {
        setSaving(true);
        const { error } = await supabaseClient.rpc("disable_story_sharing_scope", {
          input_book_project_id: foundation?.project?.id,
          input_scope: type
        });
        if (error) throw error;
        await saveImmediately({
          familyEnabled: type === "family" ? false : familyEnabled,
          selectedEnabled: type === "selected" ? false : selectedEnabled
        });
        await loadPeople();
      } catch (error) {
        console.error("sharing scope disable error", error);
        alert("共有範囲を変更できませんでした。");
      } finally { setSaving(false); }
      return;
    }
    await saveImmediately({
      familyEnabled: type === "family" ? true : familyEnabled,
      selectedEnabled: type === "selected" ? true : selectedEnabled
    });
  };

  const choosePrivate = async () => {
    if (selectedEnabled && supporters.length > 0) {
      const ok = window.confirm("自分だけで残すと、サポーターのお手伝い設定も終了します。共有とお手伝いを終了しますか？");
      if (!ok) return;
    }
    if (familyEnabled && relationships.some(item => item.invite_type === "family" && item.relationship_status === "accepted")) {
      const ok = window.confirm("ファミリーとのつながりの確認は残りますが、物語は表示されなくなります。自分だけで残しますか？");
      if (!ok) return;
    }
    try {
      setSaving(true);
      if (selectedEnabled) await supabaseClient.rpc("disable_story_sharing_scope", { input_book_project_id: foundation?.project?.id, input_scope: "selected" });
      if (familyEnabled) await supabaseClient.rpc("disable_story_sharing_scope", { input_book_project_id: foundation?.project?.id, input_scope: "family" });
      await onSavePreference({ familyEnabled: false, selectedEnabled: false });
      setFamilyEnabled(false);
      setSelectedEnabled(false);
      await loadPeople();
    } catch (error) {
      console.error("private sharing selection error", error);
      alert("共有範囲を変更できませんでした。");
    } finally { setSaving(false); }
  };

  const sendRelationshipInvite = async () => {
    const normalizedFamilyName = inviteFamilyName.trim();
    const normalizedGivenName = inviteGivenName.trim();
    if (!addType || !normalizedFamilyName || !normalizedGivenName || !inviteEmail.trim()) return;
    try {
      setSaving(true);
      const { data: inviteId, error } = await supabaseClient.rpc("create_story_relationship_invite", {
        input_book_project_id: foundation?.project?.id,
        input_email: inviteEmail.trim(),
        input_invite_type: addType,
        input_invitee_name: `${normalizedFamilyName} ${normalizedGivenName}`,
        input_relationship_label: addType === "family" ? relationshipLabel : null
      });
      if (error) throw error;
      const { data: sendResult, error: sendError } = await supabaseClient.functions.invoke("send-sharing-invite", {
        body: { inviteId }
      });
      if (sendError || sendResult?.success === false) throw sendError || new Error(sendResult?.error || "send failed");
      const nextFlags = { familyEnabled: familyEnabled || addType === "family", selectedEnabled: selectedEnabled || addType === "selected" };
      setFamilyEnabled(nextFlags.familyEnabled);
      setSelectedEnabled(nextFlags.selectedEnabled);
      setInviteFamilyName(""); setInviteGivenName(""); setInviteEmail(""); setAddType(null);
      await loadPeople();
      alert("依頼メールを送りました。");
    } catch (error) {
      console.error("relationship invitation error", error);
      alert("依頼を送信できませんでした。");
    } finally { setSaving(false); }
  };

  const removeRelationship = async item => {
    if (!window.confirm(`${item.display_name || item.invitee_email}との共有を終了しますか？`)) return;
    try {
      setSaving(true);
      const { error } = await supabaseClient.rpc("revoke_story_relationship", {
        input_book_project_id: foundation?.project?.id,
        input_relationship_id: item.relationship_id
      });
      if (error) throw error;
      await loadPeople();
    } catch (error) {
      console.error("relationship revoke error", error);
      alert("共有相手を解除できませんでした。");
    } finally { setSaving(false); }
  };

  const resendRelationship = async item => {
    try {
      setSaving(true);
      const { data, error } = await supabaseClient.functions.invoke("send-sharing-invite", { body: { inviteId: item.relationship_id } });
      if (error || data?.success === false) throw error || new Error(data?.error || "send failed");
      alert("依頼メールを再送しました。");
    } catch (error) {
      console.error("relationship invitation resend error", error);
      alert("依頼メールを再送できませんでした。");
    } finally { setSaving(false); }
  };

  const toggleRelationshipPause = async item => {
    const nextPaused = item.relationship_status !== "paused";
    try {
      setSaving(true);
      const { error } = await supabaseClient.rpc("set_story_relationship_paused", {
        input_book_project_id: foundation?.project?.id,
        input_relationship_id: item.relationship_id,
        input_paused: nextPaused
      });
      if (error) throw error;
      await loadPeople();
    } catch (error) {
      console.error("relationship pause error", error);
      alert("共有状態を変更できませんでした。");
    } finally { setSaving(false); }
  };

  const options = [
    {
      value: "family",
      label: "ファミリーへ共有",
      note: "おすすめ",
      selected: familyEnabled,
      onSelect: () => toggleScope("family")
    },
    {
      value: "selected",
      label: "選んだ人へ共有",
      selected: selectedEnabled,
      onSelect: () => toggleScope("selected")
    },
    {
      value: "private",
      label: "自分だけで残す",
      selected: isPrivate,
      onSelect: choosePrivate
    }
  ];

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-9 shrink-0">
        <button type="button" onClick={onBack} className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center">
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">共有とプライバシー</p>
      </div>

      <div className="space-y-8">
        {nenrinSettings || <>
        <section>
          <p className="text-white/38 text-xs tracking-[0.18em] mb-4">物語全体</p>
          <div className="space-y-3">
            {options.map(option => (
              <button
                key={option.value}
                type="button"
                onClick={option.onSelect}
                disabled={saving}
                className={`w-full rounded-2xl border px-5 py-4 text-left transition ${option.selected ? "border-white/35 bg-white/[0.1]" : "border-white/[0.08] bg-white/[0.025]"}`}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-3 text-white/78 text-sm">
                    <span className={`w-5 text-center ${option.selected ? "text-white/82" : "text-white/18"}`} aria-hidden="true">
                      {option.selected ? "✓" : ""}
                    </span>
                    {option.label}
                  </span>
                  {option.note && <span className="text-white/32 text-xs">{option.note}</span>}
                </span>
              </button>
            ))}
          </div>
          <p className="h-5 mt-3 text-center text-white/28 text-xs">
            {saving ? "保存しています..." : "選ぶと自動で保存されます"}
          </p>
        </section>

        {[
          { type: "family", label: "ファミリー", enabled: familyEnabled },
          { type: "selected", label: "選んだ人", enabled: selectedEnabled }
        ].map(section => {
          const relationshipPeople = relationships.filter(item => item.invite_type === section.type);
          const supporterPeople = section.type === "selected"
            ? supporters
                .filter(supporter => !supporter.invitee_email || !relationshipPeople.some(item => String(item.invitee_email).toLowerCase() === String(supporter.invitee_email).toLowerCase()))
                .map(supporter => ({
                  relationship_id: `supporter-${supporter.invite_id}`,
                  invite_type: "selected",
                  invitee_email: supporter.invitee_email,
                  invitee_phone: supporter.invitee_phone,
                  display_name: supporter.display_name || supporter.invitee_email,
                  relationship_status: supporter.relationship_status === "active" ? "accepted" : "pending",
                  is_supporter: true,
                  supporter_only: true
                }))
            : [];
          const people = [...relationshipPeople, ...supporterPeople];
          const shown = people.slice(0, 2);
          return (
            <section key={section.type} className="pt-7 border-t border-white/[0.08]">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <p className="text-white/70 text-sm">{section.label}</p>
                  <p className="text-white/30 text-xs mt-1">{section.enabled ? "共有中" : "共有を停止中"}・{people.length}人</p>
                </div>
                <button type="button" onClick={() => setAddType(section.type)} className="w-9 h-9 rounded-full border border-white/12 flex items-center justify-center" aria-label={`${section.label}を追加`}>
                  <Plus size={17} className="text-white/62" />
                </button>
              </div>
              {loadingPeople ? <p className="text-white/28 text-xs">読み込んでいます...</p> : (
                <div className="space-y-2">
                  {shown.map(item => (
                    <div key={item.relationship_id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-white/68 text-sm truncate">{item.display_name || item.invitee_email}</p>
                        <p className="text-white/34 text-xs mt-1">
                          {item.invite_type === "family" && item.relationship_label
                            ? `${STORY_RELATIONSHIP_LABELS[item.relationship_label] || "その他"}・`
                            : ""}
                          {item.relationship_status === "accepted" ? (section.enabled ? "共有中" : "一時停止") : item.relationship_status === "paused" ? "個別に一時停止" : "依頼中"}{item.is_supporter ? "・サポーター" : ""}
                        </p>
                        <p className="text-white/24 text-[0.68rem] mt-1 truncate">{item.invitee_phone || item.invitee_email}</p>
                      </div>
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        {!item.supporter_only && item.relationship_status === "pending" && <button type="button" onClick={() => resendRelationship(item)} className="text-white/42 text-xs underline underline-offset-4">再送</button>}
                        {!item.supporter_only && ["accepted", "paused"].includes(item.relationship_status) && <button type="button" onClick={() => toggleRelationshipPause(item)} className="text-white/42 text-xs underline underline-offset-4">{item.relationship_status === "paused" ? "再開" : "一時停止"}</button>}
                        {!item.supporter_only && <button type="button" onClick={() => removeRelationship(item)} className="text-white/26 text-xs underline underline-offset-4">解除</button>}
                        {item.supporter_only && <span className="text-white/26 text-[0.65rem]">お手伝い設定で管理</span>}
                      </div>
                    </div>
                  ))}
                  {people.length > 2 && <p className="text-white/30 text-xs px-1">ほか {people.length - 2}人</p>}
                  {people.length === 0 && <p className="text-white/28 text-xs">つながっている方はまだいません。</p>}
                </div>
              )}
            </section>
          );
        })}

        {addType && (
          <section className="glass-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-white/78 text-sm">{addType === "family" ? "ファミリーを追加" : "共有する人を追加"}</p>
              <button type="button" onClick={() => setAddType(null)} className="text-white/35 text-sm">×</button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input value={inviteFamilyName} onChange={event => setInviteFamilyName(event.target.value)} className="quiet-input" placeholder="姓" autoComplete="family-name" />
              <input value={inviteGivenName} onChange={event => setInviteGivenName(event.target.value)} className="quiet-input" placeholder="名" autoComplete="given-name" />
            </div>
            <input type="email" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} className="quiet-input" placeholder="メールアドレス" />
            {addType === "family" && (
              <select value={relationshipLabel} onChange={event => setRelationshipLabel(event.target.value)} className="quiet-select">
                <option value="child">子</option><option value="parent">親</option><option value="spouse">配偶者</option>
                <option value="sibling">きょうだい</option><option value="grandchild">孫</option><option value="other">その他</option>
              </select>
            )}
            <button type="button" onClick={sendRelationshipInvite} disabled={saving || !inviteFamilyName.trim() || !inviteGivenName.trim() || !inviteEmail.trim()} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white text-sm disabled:opacity-35">
              依頼を送る
            </button>
            <p className="text-white/28 text-xs leading-loose">承認後も、氏名・関係・メールアドレスを確認できます。</p>
          </section>
        )}

        </>}

        <section className="pt-7 border-t border-white/[0.08]">
          <SettingsMenuButton
            icon={Lock}
            label="語りごとの非公開設定"
            detail="自分だけにする語りを選びます"
            onClick={onOpenPrivateStories}
          />
        </section>
      </div>
    </div>
  );
}

export function Scene_PrivateStorySettings({ user, projectId = null, questionSet = [], onBack, storyAccess = null, productionContext = false }) {
  const [stories, setStories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [expandedStoryIds, setExpandedStoryIds] = useState(() => new Set());
  const privacySaveLock = useRef(false);
  const privacyViewEpoch = useRef(0);

  useEffect(() => {
    let live = true;
    privacyViewEpoch.current++;
    const load = async () => {
      try {
        setLoading(true);
        setStories([]);
        setExpandedStoryIds(new Set());
        if (storyAccess) {
          const rows = await storyAccess.list();
          if (live) setStories(rows);
          return;
        }
        if (!user?.id || !projectId) return;
        const { data, error } = await supabaseClient
          .from("answers")
          .select("id, sequence_order, transcript_edited, transcript_readable, transcript_clean, access_override, created_at")
          .eq("user_id", user.id)
          .eq("book_project_id", projectId)
          .order("sequence_order", { ascending: true });
        if (error) throw error;
        if (live) setStories(data || []);
      } catch (error) {
        if (live) {
          setStories([]);
          if (!storyAccess) console.error("private story settings load error", error);
          alert("語りの公開設定を読み込めませんでした。");
        }
      } finally {
        if (live) setLoading(false);
      }
    };
    load();
    return () => { live = false; privacyViewEpoch.current++; };
  }, [user?.id, projectId, storyAccess]);

  const togglePrivate = async story => {
    if (privacySaveLock.current) return;
    privacySaveLock.current = true;
    const epoch = privacyViewEpoch.current;
    const nextValue = story.access_override === "private_forever" ? "inherit" : "private_forever";
    try {
      setSavingId(story.id);
      if (storyAccess) {
        // Read the server result back instead of assuming sharing succeeded.
        const rows = await storyAccess.setPrivate(story.id, nextValue === "private_forever");
        if (privacyViewEpoch.current === epoch) setStories(rows);
        return;
      }
      const { data, error } = await supabaseClient
        .from("answers")
        .update({ access_override: nextValue })
        .eq("id", story.id)
        .eq("user_id", user.id)
        .eq("book_project_id", projectId)
        .select("id");
      if (error || data?.length !== 1) throw error || new Error("private story update was not acknowledged");
      if (privacyViewEpoch.current !== epoch) return;
      setStories(prev => prev.map(item => item.id === story.id ? { ...item, access_override: nextValue } : item));
    } catch (error) {
      if (privacyViewEpoch.current !== epoch) return;
      if (storyAccess) setStories([]);
      else console.error("private story setting save error", error);
      alert("非公開設定を保存できませんでした。");
    } finally {
      if (privacyViewEpoch.current === epoch) setSavingId(null);
      privacySaveLock.current = false;
    }
  };

  const visibleStories = stories.filter(story => {
    const question = (questionSet || []).find(item => Number(item.sequence_order) === Number(story.sequence_order));
    return question?.include_in_story_list !== false && question?.flow_type !== "onboarding";
  });
  const privateCount = visibleStories.filter(story => story.access_override === "private_forever").length;

  const toggleExpanded = storyId => {
    setExpandedStoryIds(previous => {
      const next = new Set(previous);
      if (next.has(storyId)) next.delete(storyId);
      else next.add(storyId);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 min-h-0 flex flex-col fade-enter px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4">
      <div className="relative flex items-center justify-center h-10 mb-5 shrink-0">
        <button type="button" onClick={onBack} className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center">
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1rem] text-narrative">{productionContext ? '家族への共有設定' : '語りごとの非公開設定'}</p>
      </div>
      <div className="shrink-0 glass-card px-5 py-4 mb-4 flex items-center justify-between">
        <p className="text-white/58 text-sm">非公開中</p>
        <p className="text-white/86 text-lg text-narrative">{privateCount}件</p>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pb-8">
        <p className="text-white/65 text-sm">非公開の語りも、このBOOKの制作管理者・共同管理者は閲覧・編集できます。お手伝いには表示されません。</p>
        {loading && <p className="text-center text-white/38 text-sm py-10">読み込んでいます...</p>}
        {!loading && visibleStories.length === 0 && <p className="text-center text-white/42 text-sm py-10">設定できる語りはまだありません。</p>}
        {visibleStories.map(story => {
          const question = (questionSet || []).find(item => Number(item.sequence_order) === Number(story.sequence_order));
          const isPrivate = story.access_override === "private_forever";
          const body = story.transcript_edited || story.transcript_readable || story.transcript_clean || "";
          const isExpanded = expandedStoryIds.has(story.id);
          const canExpand = body.length > 90;
          return (
            <div key={story.id} className="glass-card p-5">
              <p className="text-white/42 text-xs leading-relaxed mb-3">{question?.content || "残された語り"}</p>
              <p className={`text-white/72 text-sm leading-loose whitespace-pre-wrap ${canExpand && !isExpanded ? "line-clamp-3" : ""} ${canExpand ? "" : "mb-4"}`}>{body}</p>
              {canExpand && (
                <button
                  type="button"
                  onClick={() => toggleExpanded(story.id)}
                  className="mt-2 mb-4 text-white/34 text-xs underline underline-offset-4"
                >
                  {isExpanded ? "閉じる" : "全文を見る"}
                </button>
              )}
              <button
                type="button"
                onClick={() => togglePrivate(story)}
                disabled={savingId === story.id}
                className="w-full flex items-center justify-between rounded-xl border border-white/[0.08] px-4 py-3"
              >
                <span className="text-white/58 text-sm">この語りを家族に共有しない</span>
                <span className={`relative w-11 h-6 rounded-full transition ${isPrivate ? "bg-amber-100/45" : "bg-white/10"}`}>
                  <span className={`absolute top-1 w-4 h-4 rounded-full bg-white transition ${isPrivate ? "left-6" : "left-1"}`} />
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Scene_SupporterManagement({
  user,
  foundation,
  sharingPreference,
  onSharingPreferenceChange,
  onIssueLink,
  onBack,
  adminPreviewClient = null
}) {
  const supabaseClient = adminPreviewClient || applicationSupabaseClient;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [selectedFamilyCandidateId, setSelectedFamilyCandidateId] = useState(null);
  const [inviteChannel, setInviteChannel] = useState('email');
  const [smsInitialPhone, setSmsInitialPhone] = useState('');
  const [sendingInvite, setSendingInvite] = useState(false);
  const [confirmPrivateChange, setConfirmPrivateChange] = useState(false);
  const sharingFlags = getStorySharingFlags(sharingPreference);
  const isPrivateSharing =
    !sharingFlags.familyEnabled && !sharingFlags.selectedEnabled;

  const loadItems = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabaseClient.rpc("list_owned_project_supporters", {
        input_book_project_id: foundation?.project?.id
      });
      if (error) throw error;
      if (adminPreviewClient) { setItems(data || []); return; }
      const { data: identities, error: identityError } = await supabaseClient.rpc('list_owned_supporter_identities', { input_book_project_id: foundation?.project?.id });
      if (identityError) throw identityError;
      const { data: smsInvites, error: smsError } = await supabaseClient.rpc('list_owned_supporter_sms_invites', { input_book_project_id: foundation?.project?.id });
      if (smsError) throw smsError;
      setItems([...(data || []).map(item => ({ ...item, ...(identities || []).find(identity => identity.supporter_id === item.supporter_id) })), ...(smsInvites || [])]);
    } catch (error) {
      console.error("supporter management load error", error);
      alert("お手伝いする方を読み込めませんでした。");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [foundation?.project?.id]);

  const openInviteForm = (email = "") => {
    setInviteChannel('email'); setSmsInitialPhone('');
    setInviteEmail(typeof email === "string" ? email : "");
    setSelectedFamilyCandidateId(null);
    setConfirmPrivateChange(false);
    setShowInviteForm(true);
  };

  const closeInviteForm = () => {
    setShowInviteForm(false);
    setInviteEmail("");
    setSelectedFamilyCandidateId(null);
    setConfirmPrivateChange(false);
  };

  const sendInvite = async () => {
    const inviteeEmail = inviteEmail.trim().toLowerCase();

    if (!inviteeEmail) {
      alert("メールアドレスを入力してください。");
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteeEmail)) {
      alert("メールアドレスを確認してください。");
      return;
    }

    if (inviteeEmail === String(user?.email || "").trim().toLowerCase()) {
      alert("ご自身以外のメールアドレスを入力してください。");
      return;
    }

    if (isPrivateSharing && !confirmPrivateChange) {
      setConfirmPrivateChange(true);
      return;
    }

    try {
      setSendingInvite(true);
      const result = await createAndSendSupporterInvite({
        user,
        foundation,
        inviteeEmail,
        candidateId: selectedFamilyCandidateId,
        sharingFlags
      });

      if (result.updatedPreference) {
        onSharingPreferenceChange?.(result.updatedPreference);
      }

      await loadItems();

      if (!result.emailDelivered) {
        console.error("supporter invite email send error", result.sendError);
        alert(
          "依頼は保存しましたが、メールを送信できませんでした。入力欄からもう一度お試しください。"
        );
        return;
      }

      closeInviteForm();
      alert("お手伝いの依頼メールを送りました。");
    } catch (error) {
      console.error("supporter invite save error", error);
      alert("お手伝いの依頼を保存できませんでした。");
    } finally {
      setSendingInvite(false);
    }
  };

  const resendInvite = async item => {
    try {
      setBusyId(item.invite_id);
      if (item.invitee_phone) {
        await callSupporterSms(supabaseClient, { action:'send', projectId:foundation?.project?.id, phone:item.invitee_phone });
        await loadItems(); alert('SMSで依頼を再送しました。'); return;
      }
      const { data, error } = await supabaseClient.functions.invoke("send-supporter-invite", {
        body: { inviteId: item.invite_id }
      });
      if (error || data?.success === false) throw error || new Error(data?.error || "send failed");
      await loadItems();
      alert("依頼メールを再送しました。");
    } catch (error) {
      console.error("supporter invitation resend error", error);
      alert("依頼メールを再送できませんでした。");
    } finally {
      setBusyId(null);
    }
  };

  const endSupport = async item => {
    if (!window.confirm("この方のお手伝いを終了しますか？\nこれ以降、共有中の語りも開けなくなります。")) return;
    try {
      setBusyId(item.supporter_id);
      const { error } = await supabaseClient.rpc("end_project_supporter", {
        input_book_project_id: foundation?.project?.id,
        input_supporter_id: item.supporter_id
      });
      if (error) throw error;
      await loadItems();
    } catch (error) {
      console.error("supporter end error", error);
      alert("お手伝いを終了できませんでした。");
    } finally {
      setBusyId(null);
    }
  };

  const cancelInvite = async item => {
    if (!window.confirm("この依頼を取り消しますか？")) return;
    try {
      setBusyId(item.invite_id);
      const { error } = await supabaseClient.rpc("cancel_supporter_invite", {
        input_book_project_id: foundation?.project?.id,
        input_invite_id: item.invite_id
      });
      if (error) throw error;
      await loadItems();
    } catch (error) {
      console.error("supporter invite cancel error", error);
      alert("依頼を取り消せませんでした。");
    } finally {
      setBusyId(null);
    }
  };

  const statusLabel = { pending: "依頼中", active: "お手伝い中", ended: "終了" };

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-8 shrink-0">
        <button type="button" onClick={onBack} className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center">
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">お手伝いする人</p>
      </div>

      <div className="glass-card p-5 mb-6">
        <p className="text-white/56 text-xs leading-[1.9]">
          録音の操作、写真の追加、文章の整理、本づくりをお手伝いできます。共有設定の変更や、非公開の語りの閲覧はできません。
        </p>
      </div>

      {onIssueLink && <button type="button" className="btn-quiet bg-white/10 w-full py-4 rounded-full text-sm text-white mb-6" onClick={onIssueLink}>LINEなどで招待を送る／リンクをコピー</button>}

      <div className="space-y-3 mb-6">
        {loading && <p className="text-center text-white/35 text-sm py-8">読み込んでいます...</p>}
        {!loading && items.length === 0 && <p className="text-center text-white/38 text-sm py-8">お手伝いを依頼した方はまだいません。</p>}
        {items.map(item => (
          <div key={item.invite_id} className="glass-card p-5">
            <div className="flex items-start justify-between gap-4 mb-3">
              <div className="min-w-0">
                <p className="text-white/80 text-sm truncate">{item.display_name || item.invitee_email}</p>
                <p className="text-white/32 text-xs truncate mt-1">{item.invitee_phone || item.invitee_email}</p>
                {item.relationship_status === 'active' && <p className="text-white/45 text-xs mt-1">{relationshipLabel(item.relationship, item.relationship_other)}</p>}
                {item.invitee_phone && ['sending','unknown'].includes(item.delivery_status) && <p className="text-amber-100/70 text-xs mt-2">送信結果を確認中です。重ねて送らず、サポートへご連絡ください。</p>}
                {item.invitee_phone && item.delivery_status === 'failed' && <p className="text-amber-100/70 text-xs mt-2">SMSを送信できませんでした。</p>}
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1 text-[0.68rem] ${item.relationship_status === "active" ? "bg-emerald-100/10 text-emerald-100/65" : "bg-white/[0.06] text-white/42"}`}>
                {statusLabel[item.relationship_status] || item.relationship_status}
              </span>
            </div>
            {item.relationship_status === "pending" && (
              <div className="flex gap-4 pt-3 border-t border-white/[0.07]">
                <button type="button" disabled={busyId === item.invite_id || ['sending','unknown'].includes(item.delivery_status)} onClick={() => resendInvite(item)} className="text-white/55 text-xs underline underline-offset-4">{item.invitee_phone ? 'SMSを再送' : 'メールを再送'}</button>
                <button type="button" disabled={busyId === item.invite_id} onClick={() => cancelInvite(item)} className="text-white/35 text-xs underline underline-offset-4">依頼を取り消す</button>
              </div>
            )}
            {item.relationship_status === "active" && (
              <button type="button" disabled={busyId === item.supporter_id} onClick={() => endSupport(item)} className="mt-3 pt-3 w-full text-left border-t border-white/[0.07] text-white/38 text-xs underline underline-offset-4">お手伝いを終了する</button>
            )}
            {item.relationship_status === "ended" && (
              <button type="button" onClick={() => { openInviteForm(item.invitee_email); if(item.invitee_phone){setInviteChannel('sms');setSmsInitialPhone(item.invitee_phone);} }} className="mt-3 pt-3 w-full text-left border-t border-white/[0.07] text-white/52 text-xs underline underline-offset-4">もう一度依頼する</button>
            )}
          </div>
        ))}
      </div>

      {showInviteForm ? (
        <section className="glass-card p-5 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <p className="text-white/78 text-sm">お手伝いを依頼</p>
            <button
              type="button"
              onClick={closeInviteForm}
              disabled={sendingInvite}
              aria-label="入力を閉じる"
              className="w-8 h-8 rounded-full border border-white/10 text-white/45 disabled:opacity-35"
            >
              ×
            </button>
          </div>

          {confirmPrivateChange && (
            <div className="rounded-xl border border-amber-100/15 bg-amber-100/[0.04] p-4 space-y-2">
              <p className="text-white/74 text-xs leading-loose">
                この方にお手伝いを依頼すると、「自分だけ」の設定から「選んだ人へ共有」に変わります。よろしいですか？
              </p>
              <p className="text-white/38 text-[0.68rem] leading-loose">
                「ずっと自分だけ」にした語りは表示されません。
              </p>
            </div>
          )}

          <div className="flex gap-5" aria-label="依頼の送り方">
            <button type="button" aria-pressed={inviteChannel==='email'} onClick={()=>setInviteChannel('email')} className="text-white/75 text-sm underline">メール</button>
            <button type="button" aria-pressed={inviteChannel==='sms'} onClick={()=>setInviteChannel('sms')} className="text-white/75 text-sm underline">SMS</button>
          </div>
          {inviteChannel === 'sms' ? <SupporterSmsComposer client={supabaseClient} projectId={foundation?.project?.id} initialPhone={smsInitialPhone} selectedSharingEnabled={sharingFlags.selectedEnabled} onSent={async()=>{await loadItems();closeInviteForm();}} /> : <>
          {!adminPreviewClient && <SupporterFamilyCandidates client={supabaseClient} projectId={foundation?.project?.id} disabled={sendingInvite} onSelect={item => {
            setSelectedFamilyCandidateId(item.candidate_id); setInviteEmail(item.invitee_email); setConfirmPrivateChange(false);
          }} />}
          <div>
            <p className="ui-label mb-2">メールアドレス</p>
            <input
              type="email"
              autoFocus
              className="quiet-input"
              value={inviteEmail}
              onChange={event => {
                setInviteEmail(event.target.value);
                setSelectedFamilyCandidateId(null);
                setConfirmPrivateChange(false);
              }}
              onKeyDown={event => {
                if (event.key === "Enter") sendInvite();
              }}
              placeholder="example@email.com"
            />
          </div>

          <button
            type="button"
            onClick={sendInvite}
            disabled={sendingInvite}
            className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white text-sm disabled:opacity-35"
          >
            {sendingInvite
              ? "依頼を送っています..."
              : confirmPrivateChange
                ? "内容を確認して依頼する"
                : "依頼を送る"}
          </button>
          </>}
        </section>
      ) : (
        <button type="button" onClick={() => openInviteForm()} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white text-sm">
          新しくお手伝いを依頼する
        </button>
      )}
    </div>
  );
}

export function Scene_ProfileSettings({ user, onSaved, onBack, adminPreviewClient = null }) {
  const supabaseClient = adminPreviewClient || applicationSupabaseClient;
  const [familyName, setFamilyName] = useState(user?.family_name || "");
  const [givenName, setGivenName] = useState(user?.given_name || "");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const structuredNameRegistered = Boolean(user?.family_name?.trim() && user?.given_name?.trim());
  const registeredName = structuredNameRegistered
    ? `${user.family_name.trim()} ${user.given_name.trim()}`
    : (String(user?.display_name || user?.name || "").trim().replace(/^あなた$/, '') || "未登録");

  useEffect(() => {
    if (editing) return;
    setFamilyName(user?.family_name || "");
    setGivenName(user?.given_name || "");
  }, [user?.family_name, user?.given_name, editing]);

  const cancelEdit = () => {
    setFamilyName(user?.family_name || "");
    setGivenName(user?.given_name || "");
    setEditing(false);
  };

  const save = async () => {
    const normalizedFamily = familyName.trim();
    const normalizedGiven = givenName.trim();
    if (!normalizedFamily || !normalizedGiven) return;
    const nextName = `${normalizedFamily} ${normalizedGiven}`;
    const confirmed = window.confirm(
      `アカウントの登録氏名を変更します。\n\n変更前：${registeredName}\n変更後：${nextName}\n\n物語の主体名は変更されません。よろしいですか？`
    );
    if (!confirmed) return;
    try {
      setSaving(true);
      const { data, error } = await supabaseClient.rpc("update_own_profile_name", {
        input_family_name: normalizedFamily,
        input_given_name: normalizedGiven
      });
      if (error) throw error;
      const saved = Array.isArray(data) ? data[0] : data;
      onSaved?.({ ...user, ...saved, name: saved?.display_name || `${normalizedFamily} ${normalizedGiven}` });
      setEditing(false);
    } catch (error) {
      console.error("profile settings save error", error);
      alert("プロフィールを保存できませんでした。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-10 shrink-0">
        <button type="button" onClick={onBack} className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center">
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">プロフィール</p>
      </div>
      <div className="space-y-6">
        <div>
          <div className="flex items-center justify-between gap-4 mb-2">
            <p className="ui-label">アカウントの登録氏名</p>
            {!editing && (
              <button type="button" onClick={() => setEditing(true)} className="text-white/48 text-xs underline underline-offset-4">
                変更する
              </button>
            )}
          </div>
          {editing ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div><p className="text-white/28 text-xs mb-2">姓</p><input type="text" value={familyName} onChange={event => setFamilyName(event.target.value)} className="quiet-input" autoComplete="family-name" /></div>
                <div><p className="text-white/28 text-xs mb-2">名</p><input type="text" value={givenName} onChange={event => setGivenName(event.target.value)} className="quiet-input" autoComplete="given-name" /></div>
              </div>
              <p className="text-white/28 text-xs leading-loose">お手伝い先にも表示されるアカウントの氏名です。物語の主体名や過去の注文者名は変わりません。</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={cancelEdit} disabled={saving} className="btn-quiet border border-white/10 w-full py-3 rounded-full text-white/55 text-sm disabled:opacity-35">キャンセル</button>
                <button type="button" onClick={save} disabled={saving || !familyName.trim() || !givenName.trim()} className="btn-quiet bg-white/10 w-full py-3 rounded-full text-white text-sm disabled:opacity-35">
                  {saving ? "保存中..." : "変更内容を確認"}
                </button>
              </div>
            </div>
          ) : (
            <div className="quiet-input text-white/72">{registeredName}</div>
          )}
          {!editing && !structuredNameRegistered && (
            <p className="text-amber-100/55 text-xs leading-loose mt-3">姓・名がまだ分かれて登録されていません。必要なときに「変更する」から登録できます。</p>
          )}
        </div>
        <div>
          <p className="ui-label mb-2">メールアドレス</p>
          <div className="quiet-input text-white/42">{user?.email || ""}</div>
        </div>
        <SupporterRelationshipsSettings client={supabaseClient} />
      </div>
    </div>
  );
}

export function Scene_QuestionLibrary({ foundation, questionSet = [], onAdded, onBack, adminPreviewClient = null }) {
  const supabaseClient = adminPreviewClient || applicationSupabaseClient;
  const [mode, setMode] = useState("library");
  const [questionText, setQuestionText] = useState("");
  const [chapter, setChapter] = useState("追加した問い");
  const [position, setPosition] = useState("end");
  const [saving, setSaving] = useState(false);
  const [libraryQuestions, setLibraryQuestions] = useState(questionSet);
  const loadLibraryQuestions = async () => {
    if (adminPreviewClient) return;
    if (!foundation?.project?.id) return;
    const { data, error } = await supabaseClient.from("user_questions").select(`
      id, book_project_id, participant_id, sequence_order, chapter,
      chapter_title_snapshot, chapter_subtitle_snapshot, question_text_snapshot,
      custom_question_text, question_id, is_active, status, answered_at, meta_json,
      questions (id, content, chapter, chapter_id, chapters (id, label, description, display_order))
    `).eq("book_project_id", foundation.project.id).order("sequence_order", { ascending: true });
    if (error) throw error;
    setLibraryQuestions(normalizeUserQuestions(data || []));
  };
  useEffect(() => { loadLibraryQuestions().catch(error => console.error("question library load error", error)); }, [foundation?.project?.id]);
  const visibleQuestions = (libraryQuestions || []).filter(item => item.include_in_story_list !== false);
  const groupedQuestions = visibleQuestions.reduce((groups, item) => {
    const key = item.chapter_label || item.chapter || "これからの問い";
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
    return groups;
  }, {});
  const questionStatus = item => {
    if (item.status === "answered" || item.answered_at) return "回答済み";
    if (String(item.question_id || "").startsWith("CUSTOM_")) return "追加した問い";
    if (item.is_active === false) return "停止中";
    return "これから";
  };

  const addQuestion = async (textValue = questionText, chapterValue = chapter) => {
    if (String(textValue || "").trim().length < 4) return;
    try {
      setSaving(true);
      const { error } = await supabaseClient.rpc("add_custom_story_question", {
        input_book_project_id: foundation?.project?.id,
        input_question_text: String(textValue).trim(),
        input_chapter_title: chapterValue,
        input_position: position
      });
      if (error) throw error;
      await onAdded?.();
      await loadLibraryQuestions();
      setQuestionText("");
      setMode("success");
    } catch (error) {
      console.error("custom question add error", error);
      alert("問いを追加できませんでした。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="relative flex items-center justify-center h-10 mb-8 shrink-0">
        <button type="button" onClick={onBack} className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center">
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
        <p className="text-white/88 text-[1.02rem] text-narrative">問いを選ぶ・追加する</p>
      </div>

      {mode === "success" ? (
        <div className="flex-1 flex flex-col justify-center text-center space-y-7">
          <p className="text-white/88 text-[1.12rem] text-narrative">問いを追加しました</p>
          <p className="text-white/45 text-sm leading-loose">追加した問いは、これから語る問いの中に並びます。</p>
          <button type="button" onClick={() => setMode("library")} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white">別の問いも追加する</button>
        </div>
      ) : (
        <div className="space-y-8">
          <section>
            <p className="text-white/55 text-sm leading-loose mb-6">ここでは、これから届く問いも含めて確認できます。</p>
            <div className="space-y-7">
              {Object.entries(groupedQuestions).map(([chapterName, items]) => (
                <div key={chapterName}>
                  <p className="text-white/35 text-xs tracking-[0.14em] mb-3">{chapterName}</p>
                  <div className="space-y-2">
                    {items.map(item => (
                      <div key={item.user_question_id || item.id} className="rounded-2xl border border-white/[0.08] bg-white/[0.025] p-5">
                        <div className="flex justify-between gap-4 mb-2">
                          <span className="text-white/28 text-[0.65rem]">{questionStatus(item)}</span>
                          <span className="text-white/22 text-[0.65rem]">{item.sequence_order}</span>
                        </div>
                        <p className="text-white/72 text-sm leading-loose">{item.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="pt-7 border-t border-white/[0.08] space-y-4">
            <p className="text-white/38 text-xs tracking-[0.18em]">自分で問いを書く</p>
            <textarea value={questionText} onChange={event => setQuestionText(event.target.value)} placeholder="残しておきたい問いを書いてください" className="quiet-input !bg-white/[0.025] !text-white/80 min-h-[120px] resize-y leading-loose" />
            <input type="text" value={chapter} onChange={event => setChapter(event.target.value)} className="quiet-input" placeholder="章・テーマ" />
          </section>

          <section>
            <p className="text-white/38 text-xs tracking-[0.18em] mb-3">語る順番</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setPosition("next")} className={`rounded-xl border px-4 py-3 text-sm ${position === "next" ? "border-white/35 bg-white/[0.1] text-white/78" : "border-white/[0.08] text-white/42"}`}>次の問いにする</button>
              <button type="button" onClick={() => setPosition("end")} className={`rounded-xl border px-4 py-3 text-sm ${position === "end" ? "border-white/35 bg-white/[0.1] text-white/78" : "border-white/[0.08] text-white/42"}`}>今後に追加する</button>
            </div>
          </section>

          <button type="button" onClick={() => addQuestion()} disabled={saving || questionText.trim().length < 4} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white disabled:opacity-35">
            {saving ? "追加しています..." : "この問いを追加する"}
          </button>
        </div>
      )}
    </div>
  );
}

export function Scene_SupportProjectHome({
  onOpenParticipants,
  project,
  questionSet = [],
  videoAllowed = false,
  bookAllowed = false,
  readOnly = false,
  onOpenQuestions,
  onQuestionList,
  onOpenStories,
  onStartPhotoStory,
  onOpenBookBuilder,
  onOpenVideo,
  onInviteLink,
  onSharing,
  onReadOnlyAction,
  onBack
}) {
  const firstPending = questionSet.findIndex(question => !["answered", "skipped"].includes(question.status));
  const supportedActions = {
    record: Boolean(project?.can_operate_recording),
    photo: Boolean(project?.can_manage_photos),
    questionList: Boolean(onQuestionList && project?.can_operate_recording),
    stories: Boolean(project?.can_edit_book_text || project?.can_build_book),
    book: bookAllowed,
    video: videoAllowed,
  };
  const settingsActions = ['co_manager', 'facilitator'].includes(project?.support_role) ? [
    ...(onInviteLink ? [{ label: '共同管理者・お手伝いする人を招待', icon: Users, onClick: onInviteLink }] : []),
    ...(onSharing ? [{ label: '共有設定', icon: Settings, onClick: onSharing }] : []),
  ] : [];
  const content = <ApprovedHome
      bookProjectId={project?.book_project_id || project?.id || null}
      userName={project?.subject_name || "ご家族"}
      questionSet={questionSet}
      currentIndex={firstPending < 0 ? Math.max(questionSet.length - 1, 0) : firstPending}
      supportedActions={supportedActions}
      settingsActions={onOpenParticipants ? [{label:'参加者と役割',icon:Users,onClick:onOpenParticipants},...settingsActions] : settingsActions}
      onOpenQuestionLibrary={onQuestionList}
      onStartTalking={readOnly ? onReadOnlyAction : onOpenQuestions}
      onOpenStoryPages={onOpenStories}
      onStartPhotoStory={onStartPhotoStory}
      onOpenBookBuilder={readOnly ? onReadOnlyAction : onOpenBookBuilder}
      onStartVideoStory={readOnly ? onReadOnlyAction : onOpenVideo}
    />;
  return readOnly
    ? <SupporterContextFrame name={project?.subject_name} role={project?.support_role} onReturn={onBack} embedded>{content}</SupporterContextFrame>
    : content;
}

function CoManagerStoryEditor({ story, onSave }) {
  const [editing, setEditing] = useState(false);
  const [textValue, setTextValue] = useState(story.transcript_edited || story.transcript_readable || '');
  const [isPrivate, setIsPrivate] = useState(story.access_override === 'private_forever');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!editing) return <button type="button" className="text-sm text-white/65 underline" onClick={() => setEditing(true)}>文章・共有を編集</button>;
  return <div className="space-y-3 border-t border-white/15 pt-4">
    <textarea className="w-full rounded-xl bg-white p-3 text-slate-900" rows="5" value={textValue} onChange={event => setTextValue(event.target.value)} />
    <label className="flex gap-2 text-sm text-white/75"><input type="checkbox" checked={isPrivate} onChange={event => setIsPrivate(event.target.checked)} />この語りを非公開にする</label>
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
    <div className="flex gap-4"><button disabled={busy} className="rounded-full bg-white px-5 py-2 text-slate-900 disabled:opacity-50" onClick={async () => {
      setBusy(true); setError('');
      try { await onSave(story.id, textValue, isPrivate); setEditing(false); }
      catch { setError('保存できませんでした'); }
      finally { setBusy(false); }
    }}>保存する</button><button className="text-sm text-white/65 underline" onClick={() => setEditing(false)}>戻る</button></div>
  </div>;
}

function CoManagerMediaAdd({ storyId, onAttach }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <div className="space-y-2">
    <label className="inline-block cursor-pointer text-sm text-white/70 underline">
      {busy ? '保存しています…' : '動画を追加'}
      <input type="file" accept="video/*" className="sr-only" disabled={busy} onChange={async event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setBusy(true); setError('');
        try { await onAttach(storyId, file); }
        catch (cause) { setError(cause?.message || '保存できませんでした'); }
        finally { setBusy(false); }
      }} />
    </label>
    {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
  </div>;
}

export function Scene_SupportedStoryPages({
  project,
  questionSet = [],
  storyRows = [],
  mediaByAnswerId = {},
  onSaveStory = null,
  onAttachMedia = null,
  onAttachPhoto = null,
  recordPhotos = null,
  readOnly = false,
  mode = "supporter",
  onBack
}) {
  const [photoTarget,setPhotoTarget]=useState(null);
  const isReceived = mode === "received";
  const isAdmin = mode === "admin";
  const questionBySequence = new Map(
    (questionSet || []).map(question => [
      Number(question.sequence_order),
      question
    ])
  );

  const visibleStories = [...(storyRows || [])]
    .filter(story => String(story.transcript_edited || story.transcript_readable || "").trim()
      || ((onSaveStory || readOnly) && (mediaByAnswerId?.[story.id] || []).some(item => item.asset_type === 'audio' && item.url)))
    .sort((a, b) => Number(a.sequence_order || 0) - Number(b.sequence_order || 0));

  return (
    <div className="fixed inset-0 mx-auto min-h-0 max-w-[600px] bg-[#0f172a] flex flex-col fade-enter px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="shrink-0 relative flex items-center justify-center h-11 mb-5">
        <button
          type="button"
          onClick={onBack}
          className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"
          aria-label={isAdmin ? "管理画面へ戻る" : isReceived ? "つながっている物語へ戻る" : "お手伝い中のホームへ戻る"}
        >
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>

        <p className="text-white/84 text-[1.02rem] text-narrative">
          語りを見る
        </p>
      </div>

      <div className="shrink-0 text-center mb-7">
        <p className="text-white/38 text-xs tracking-[0.16em] mb-2">
          {isAdmin ? "管理者プレビュー・閲覧専用" : isReceived ? "共有された物語" : "物語づくりをお手伝い中"}
        </p>
        <p className="text-white/72 text-sm">
          {isAdmin
            ? `${project?.subject_name || "名称未登録"}の物語`
            : `${withHonorific(project?.subject_name || "ご家族")}の物語`}
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pb-8 space-y-5">
        {visibleStories.length === 0 && (
          <div className="glass-card p-7 text-center">
            <p className="text-white/55 text-sm leading-loose">
              共有されている語りは、まだありません。
            </p>
          </div>
        )}

        {visibleStories.map(story => {
          const question = questionBySequence.get(Number(story.sequence_order));
          const photos = (mediaByAnswerId?.[story.id] || [])
            .filter(item => item.asset_type === "photo" && item.url);
          const recordings = (mediaByAnswerId?.[story.id] || [])
            .filter(item => item.asset_type === 'audio' && item.url);
          const videos = (mediaByAnswerId?.[story.id] || [])
            .filter(item => item.asset_type === 'video' && item.url);

          return (
            <article key={story.id} className="glass-card p-5 space-y-4">
              <div className="space-y-2">
                <p className="text-white/35 text-[0.68rem] tracking-[0.14em]">
                  {question?.chapter_label || question?.chapter || "物語"}
                </p>
                <p className="text-white/62 text-sm leading-loose">
                  {question?.content || "残された語り"}
                </p>
              </div>

              {(story.transcript_edited || story.transcript_readable) && <p className="text-white/86 text-[0.98rem] leading-[2.05] whitespace-pre-wrap text-narrative">
                {story.transcript_edited || story.transcript_readable}
              </p>}

              {photos.length > 0 && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  {photos.map(photo => (
                    <img
                      key={photo.id}
                      src={photo.url}
                      alt="語りに添えられた写真"
                      className="w-full aspect-square rounded-xl object-cover border border-white/[0.06]"
                    />
                  ))}
                </div>
              )}
              {(onSaveStory || readOnly) && recordings.map(item => <audio key={item.id} controls src={item.url} className="w-full" />)}
              {(onSaveStory || readOnly) && videos.map(item => <video key={item.id} controls src={item.url} className="w-full rounded-xl" />)}
              {onSaveStory && <CoManagerStoryEditor key={`${story.id}:${story.transcript_edited}:${story.access_override}`} story={story} onSave={onSaveStory} />}
              {onAttachPhoto && <button type="button" className="answer-light-secondary min-h-11"
                disabled={photos.length>=STORY_PHOTO_LIMIT} onClick={()=>setPhotoTarget(story.id)}>写真を添える</button>}
              {onAttachMedia && <CoManagerMediaAdd storyId={story.id} onAttach={onAttachMedia} />}
            </article>
          );
        })}
      <PhotoCorrectionFlow open={Boolean(photoTarget)} recordPhotos={readOnly ? null : recordPhotos} answerGutters awaitCompletion
        onClose={()=>setPhotoTarget(null)} onComplete={file=>onAttachPhoto(photoTarget,file)}/>
      </div>
    </div>
  );
}

function supportedQuestion(row) {
  return {...row, id:row.user_question_id, text:row.content, group:row.onboarding_group, available:true,
    answered:Boolean(row.answer_id || row.status === 'answered'), skipped:row.status === 'skipped'};
}

function supportedQuestions(rows) {
  return rows.filter(q => q.flow_type === 'story' || ['first_story','starting_conversation'].includes(q.onboarding_group))
    .map(supportedQuestion);
}

export function Scene_SupportRecordingAssist({user,project,questionSet=[],storyRows=[],media={},initialId,reviewEntry,onReturnFromReview,onSaved,onBack,onStories,registerExitGuard}) {
  const questions = supportedQuestions(questionSet);
  const [id,setId] = useState(() => initialId || nextBookQuestion(questions)?.id || questions.at(-1)?.id);
  const [ended,setEnded]=useState(() => !initialId && !nextBookQuestion(questions));
  const inReview = reviewEntry?.questionId === id;
  const reviewQuestion = inReview && questionSet.find(row => row.user_question_id === id);
  const listedQuestion = questions.find(q => q.id === id);
  const question = listedQuestion || (reviewQuestion && supportedQuestion(reviewQuestion));
  const [failure,setFailure] = useState('');
  const advance = async (savedBook) => {
    const fresh = savedBook || await onSaved?.();
    const next = nextInChapter(fresh ? supportedQuestions(fresh.questionSet) : questions, question);
    if (next) {setFailure('');setId(next.id);}
    else {setEnded(true);}
  };
  if (!question) return <section><p>次の問いはありません。</p><button onClick={onBack}>制作ホームへ</button></section>;
  if(ended){
    const later=nextBookQuestion(questions.filter(q=>bookChapter(q).code!==bookChapter(question).code),question);
    return <BookChapterEnd client={supabaseClient} projectId={project.book_project_id} current={question}
      questions={questions} canRequest={Boolean(project.can_edit_book_text && ['facilitator','co_manager'].includes(project.support_role))} onHome={onBack} error={failure} onBack={()=>setEnded(false)}
      onOpenExtra={project.can_edit_book_text ? async extraId=>{
        const fresh=await onSaved();
        if(!supportedQuestions(fresh.questionSet).some(q=>q.id===extraId))throw Error('Question unavailable');
        setId(extraId);setEnded(false);
      } : undefined}
      continueLabel={later?'次へ進む':'制作ホームへ'} onContinue={async()=>{
        if(question.onboarding_group==='starting_conversation' && !project.main_started_at){
          try {await completeSupportedStartingConversation(project,questionSet,question);}
          catch {setFailure('次の章を開けませんでした。もう一度お試しください。');return;}
        }
        if(!later){onBack();return;}
        setId(later.id);setEnded(false);
      }}/>;
  }
  const neighbors=adjacentBookQuestions(questions,question,{acrossChapters:true});
  const answer = storyRows.find(row => row.id === (inReview ? reviewEntry.id || question.answer_id : question.answer_id));
  const attachments = (media[answer?.id] || []).filter(asset => asset.url);
  const flowQuestions = listedQuestion ? questions : [...questions, question].sort((a,b) => a.sequence_order - b.sequence_order);
  const workspace = {project_id:project.book_project_id,name:project.subject_name,role:'supporter',questions:flowQuestions,
    answers:answer ? [{id:answer.id,question_id:id,text:answer.transcript_edited || answer.transcript_readable}] : []};
  return <>{failure && <p role="alert">{failure}</p>}<FamilyRecordingFlow key={id} client={supabaseClient}
    workspace={{...workspace,person_id:project.subject_person_id}} recordFamilyId={project.family_id} userId={user.id} question={question} canWriteText={['facilitator','co_manager'].includes(project.support_role)}
    canEditSavedText={['facilitator','co_manager'].includes(project.support_role)} canAttachPhoto={Boolean(project.support_role === 'facilitator' || project.can_manage_photos)}
    onRefresh={onSaved}
    savedFinishLabel={inReview ? bookContentsReturnLabels[reviewEntry.tab] : undefined}
    voiceSaveLabel={inReview ? '保存・戻る' : '保存・次へ'}
    savedMedia={{photos:attachments.filter(a => a.asset_type === 'photo'),audio:attachments.filter(a => a.asset_type === 'audio')}}
    onBack={inReview ? onReturnFromReview : onBack}
    questionNavigation={!inReview ? {
      onPrevious:neighbors.previous && (()=>setId(neighbors.previous.id)),
      onNext:neighbors.next && (()=>setId(neighbors.next.id)),
    } : null}
    onStories={onStories || onBack} onNext={inReview ? onReturnFromReview : advance}
    onSaved={async (_answerId, {advance:afterVoiceSave}) => {
      const fresh = await onSaved?.();
      if (!afterVoiceSave) return false;
      if (inReview) onReturnFromReview();
      else await advance(fresh);
      return true;
    }}
    renderVoice={props => <SupportedVoiceCapture {...props} user={user} project={project} nextQuestion={question}
      questionIndex={flowQuestions.indexOf(question)} total={flowQuestions.length} registerExitGuard={guard=>{
        props.registerExitGuard?.(guard);
        registerExitGuard?.(guard);
      }}/>}
  /></>;
}

async function completeSupportedStartingConversation(project,storyQuestions,savedQuestion) {
    if (savedQuestion?.onboarding_group !== "starting_conversation") return;
    const following = storyQuestions.find(question =>
      question.sequence_order > savedQuestion.sequence_order
    );
    if (following?.onboarding_group === "starting_conversation") return;
    const projectId = project.book_project_id || project.id;
    const { error: stepError } = await supabaseClient.from("book_projects")
      .update({
        onboarding_status: "life_outline_completed",
        onboarding_ritual_step: "chapter_complete",
        life_outline_completed_at: new Date().toISOString(),
        current_onboarding_user_question_id: following?.user_question_id || null
      })
      .eq("id", projectId);
    if (stepError) throw stepError;
    const { error: startError } = await supabaseClient.rpc("start_main_experience", {
      input_project_id: projectId,
      input_subject_intent_confirmed: true
    });
    if (startError) throw startError;
}

function SupportedVoiceCapture({user,project,nextQuestion,questionIndex,total,onBack,onSaved,registerExitGuard,answerRpc,reviewPhotoProps,controlsOnly=false}) {
  const [phase,setPhase]=useState('recording');
  const [recordingData,setRecordingData]=useState(null);
  const [reviewText,setReviewText]=useState('');
  const [essayText,setEssayText]=useState('');
  const [selectedRecordingStyle,setSelectedRecordingStyle]=useState('readable');
  const [errorMessage,setErrorMessage]=useState('');
  const savingRef=useRef(false);
  const committedRecording=useRef(null);
  useBookHeaderGuard(() => {
    if (savingRef.current || phase==='processing') return 'busy';
    return recordingData?.audioBlob ? 'unsaved' : null;
  });
  useEffect(() => {
    if (!controlsOnly || phase === 'recording' || !registerExitGuard) return;
    registerExitGuard(destination => {
      if (phase === 'processing' || savingRef.current) return;
      if (recordingData?.audioBlob && !window.confirm('未保存の録音があります。前の画面へ戻りますか？')) return;
      destination();
    });
    return () => registerExitGuard(null);
  }, [controlsOnly, phase, recordingData, registerExitGuard]);
  const processRecording = async (transcript, duration, audioUrl, audioBlob, details = {}, retryData = null) => {
    const draft = retryData || {
      answerId: crypto.randomUUID(),
      transcript: transcript || "",
      duration,
      audioUrl,
      audioBlob,
      storagePaths: [],
      stopReason: details.stopReason
    };
    const answerId = draft.answerId;
    setRecordingData(draft);
    setSelectedRecordingStyle("readable");
    setErrorMessage("");
    setPhase("processing");

    try {
      if (!audioBlob?.size) throw new Error("録音データがありません");
      const contentType = audioBlob?.type || "audio/mp4";
      const ext = contentType.includes("mp4")
        ? "mp4"
        : contentType.includes("aac")
          ? "aac"
          : "webm";
      const projectId = project.book_project_id || project.id;
      // The existing supporter recording RPC accepts the supporter/answer path.
      const storagePath = `${user.id}/${answerId}/part-01.${ext}`;

      if (!draft.storagePaths.length) {
        const { error: permitError } = await supabaseClient.rpc('reserve_recording_audio_upload', {
          input_project_id: projectId,
          input_question_id: nextQuestion.user_question_id,
          input_answer_id: answerId
        });
        if (permitError) throw permitError;
        const { error: uploadError } = await supabaseClient.storage
        .from("audio")
        .upload(storagePath, audioBlob, {
          contentType,
          upsert: true
        });

      if (uploadError) throw uploadError;
      }
      setRecordingData(prev => ({ ...prev, storagePaths: [storagePath] }));

      let transcriptRaw = String(transcript || "").trim();
      try {
        const transcription = await transcribeAudioOnServer({
        answerId,
        userQuestionId: nextQuestion?.user_question_id,
        audioPaths: [storagePath],
        fallbackTranscript: transcript || "",
        bookProjectId: project.book_project_id,
        questionText: nextQuestion?.content || "",
        previousTranscript: ""
      });
        transcriptRaw = String(
        transcription?.transcript_raw || transcription?.transcript || transcript || ""
      ).trim();
      } catch (transcriptionError) {
        console.warn("supporter transcription failed; keep uploaded audio", transcriptionError);
        setErrorMessage("文字起こしを取得できませんでした。音声はアップロード済みです。このまま保存できます。");
      }

      let readable = transcriptRaw;
      let essay = "";

      try {
        if (!transcriptRaw) throw new Error("No transcript to polish");
        const polished = await polishTranscriptOnServer({
          answerId,
          userQuestionId: nextQuestion?.user_question_id,
          transcriptRaw,
          questionText: nextQuestion?.content || "",
          bookProjectId: project.book_project_id
        });

        readable = String(
          polished?.transcript_readable || polished?.transcript_clean || transcriptRaw
        ).trim();
        essay = String(polished?.transcript_essay || "").trim();
      } catch (polishError) {
        console.warn("supporter recording polish fallback", polishError);
      }

      setRecordingData(prev => ({
        ...prev,
        transcript: transcriptRaw,
        readableCandidate: readable,
        storagePaths: [storagePath]
      }));
      setReviewText(transcriptRaw);
      setEssayText(essay);
      setPhase("review");
      // The voice has not yet been adopted as a formal supporter answer.
      return false;
    } catch (error) {
      console.error("supporter recording processing error", error);
      setErrorMessage("音声を保存できませんでした。通信を確認して、もう一度お試しください。");
      setPhase("error");
      return false;
    }
  };

  const saveRecording = async () => {
    if (savingRef.current || !nextQuestion?.user_question_id || !recordingData?.storagePaths?.length) return;
    savingRef.current = true;

    try {
      setPhase("saving");
      setErrorMessage("");
      const selectedText = selectedRecordingStyle === "essay" ? essayText
        : selectedRecordingStyle === "clean" ? recordingData.transcript : reviewText;

      if (!committedRecording.current || committedRecording.current.recordingId !== recordingData.answerId) {
        const {data:answerId,error} = await answerRpc("append_supporter_recording", {
          input_book_project_id: project.book_project_id,
          input_user_question_id: nextQuestion.user_question_id,
          input_answer_id: recordingData.answerId,
          input_transcript_raw: recordingData.transcript || reviewText,
          input_transcript_readable: selectedText || "",
          input_transcript_essay: essayText,
          // The existing supporter RPC stores the chosen display text as readable.
          input_selected_style: "readable",
          input_storage_paths: recordingData.storagePaths || [],
          input_duration_seconds: Number(recordingData.duration || 0)
        });
        if (error || !answerId) throw error || new Error('保存済みの語りを確認できませんでした。');
        committedRecording.current = {recordingId:recordingData.answerId,answerId};
      }
      await onSaved(committedRecording.current.answerId);
    } catch (error) {
      console.error("supporter recording save error", error);
      setErrorMessage(committedRecording.current && committedRecording.current.recordingId === recordingData.answerId
        ? '語りは保存済みです。画面を移動できなかったため、もう一度お試しください。'
        : '語りを保存できませんでした。もう一度お試しください。');
      setPhase("review");
    } finally {
      savingRef.current = false;
    }
  };

  if (phase === "recording" && nextQuestion) {
    return (
      <Scene_Recording
        question={nextQuestion} controlsOnly={controlsOnly}
        progress={{ currentIndex: questionIndex, total }}
        userName={project?.subject_name || "ご家族"}
        pairedQuestion
        onBack={onBack}
        registerExitGuard={registerExitGuard}
        onComplete={processRecording}
      />
    );
  }

  if (phase === "processing" && nextQuestion) {
    const status=<p role="status" className="py-6">文字起こし中…</p>;
    return controlsOnly ? status : <QuestionAnswerSurface question={nextQuestion} userName={project.subject_name}
      storyProgress={{currentIndex:questionIndex,total}} brightAnswer>{status}</QuestionAnswerSurface>;
  }

  if (phase === "review" && nextQuestion) {
    const reviewedText = selectedRecordingStyle === "essay" ? essayText
      : selectedRecordingStyle === "clean" ? recordingData?.transcript : reviewText;
    const backFromReview = () => {
      if (savingRef.current) return;
      if (recordingData?.audioBlob && !window.confirm('未保存の録音があります。前の画面へ戻りますか？')) return;
      onBack();
    };
    return <Scene3_5_VoiceCheck questionView={!controlsOnly ? {question:nextQuestion,userName:project.subject_name,storyProgress:{currentIndex:questionIndex,total},onBack:backFromReview} : undefined} polishText={text=>polishBookText(supabaseClient,project.book_project_id || project.id,nextQuestion,text,true)} {...reviewPhotoProps}
      data={{ ...recordingData,
        editedText: reviewedText || "",
        transcriptClean: recordingData?.transcript || "",
        transcriptReadable: recordingData?.readableCandidate || reviewText,
        transcriptEssay: essayText,
        selectedStyle: selectedRecordingStyle,
        // Recording is saved through the supported-project RPC; appending uses a separate flow.
        editRecordingMode: "replace",
        transcriptionStatus: recordingData?.transcript || reviewText ? "done" : "error",
        polishStatus: "done"
      }}
      light
      onRetry={() => { setRecordingData(null); setPhase("recording"); }}
      onRetryTranscription={() => {
        if (recordingData?.audioBlob) processRecording(recordingData.transcript, recordingData.duration,
          recordingData.audioUrl, recordingData.audioBlob, {}, recordingData);
      }}
      onSelectStyle={setSelectedRecordingStyle}
      onUpdateText={(style, text) => {
        setSelectedRecordingStyle(style);
        if (style === "essay") setEssayText(text);
        else if (style === "clean") setRecordingData(previous => ({ ...previous, transcript: text }));
        else setReviewText(text);
      }}
      allowEmptyTranscript={Boolean(recordingData?.storagePaths?.length)}
      disableEmptyEssay
      errorMessage={errorMessage}
      onProceed={() => saveRecording(false)}
    />;
  }

  return (
    <div className="h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto">
      <div className="shrink-0">
        <button
          type="button"
          onClick={onBack}
          className="w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"
          aria-label="お手伝い中のホームへ戻る"
        >
          <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
        </button>
      </div>

      <div className="flex-1 flex flex-col justify-center py-8">
        {recordingData?.stopReason === "limit" && phase !== "success" && <p role="status" className="mb-5 text-white/70 text-sm leading-loose text-center">{RECORDING_LIMIT_NOTICE}</p>}
        {(phase === "processing" || phase === "saving") && (
          <div className="text-center space-y-6">
            <div className="mx-auto w-8 h-8 rounded-full border-2 border-white/15 border-t-white/55 animate-spin" />
            <p className="text-white/58 text-sm tracking-wider">
              {phase === "saving" ? "語りを保存しています" : "声を文字にしています"}
            </p>
          </div>
        )}

        {phase === "error" && (
          <div className="glass-card p-7 text-center space-y-6">
            <p className="text-white/62 text-sm leading-loose">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={() => {
                if (recordingData?.audioBlob) processRecording(recordingData.transcript, recordingData.duration, recordingData.audioUrl, recordingData.audioBlob, {}, recordingData);
              }}
              className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
            >
              保存をもう一度試す
            </button>
          </div>
        )}

      </div>
    </div>
  );
}

export function Scene_BookBuilder({
  operatorDraft = null,
  renderRecordPicker = null,
  productionContext = false,
  user,
  bookProjectId = null,
  project = null,
  questionSet = [],
  initialBookStories = null,
  initialBookMediaByAnswerId = null,
  finishedBookHref = null,
  onOpenStories = null,
  readOnly = false,
  mayFinalize: allowFinalize = true,
  mayPay: allowPayment = true,
  mayViewShipping: allowShipping = allowPayment,
  purchaseStatus = "idle",
  purchaseError = "",
  orderCompletedAt = null,
  initialStepIndex = 0,
  checkoutWasCancelled = false,
  onPurchase = null,
  onReopenCheckout = null,
  onBack,
  adminPreviewClient = null
}) {
  const supabaseClient = adminPreviewClient || applicationSupabaseClient;
  const commerceV2Project = Boolean(project?.purchased_edition_v2);
  const purchasedCover = project?.purchased_edition_v2 === "premium" ? "premium" : "standard";
  const [selectedCover, setSelectedCover] = useState(null);
  const shownCover = selectedCover ?? purchasedCover;
  const [comparisonStandardColor, setComparisonStandardColor] = useState(null);
  const [standardReprints, setStandardReprints] = useState([]);
  const [reprintsExpanded, setReprintsExpanded] = useState(true);
  const [unconfirmedReprints, setUnconfirmedReprints] = useState(null);
  const paidStandardReprints = project?.ordered_standard_extra_copy_count;
  const paidPremiumReprints = project?.ordered_premium_copy_count;
  const steps = [[0, "表紙"], [2, "紙面"], [3, "注文"]];
  const operatorWorkspace = Boolean(supabaseClient?.operator || operatorDraft || supabaseClient?.adminReadOnly);
  const mayPay = !operatorWorkspace && allowPayment;
  const mayFinalize = !operatorWorkspace && allowFinalize;
  const mayViewShipping = !operatorWorkspace && allowShipping;
  const coverNames = { standard: "スタンダード冊子", premium: "プレミアム冊子" };
  const standardPreviewColor = purchasedCover === "premium" && comparisonStandardColor
    ? comparisonStandardColor : null;
  const recordPhotosEnabled=commerceV2Project && !supabaseClient?.adminReadOnly && (import.meta.env.VITE_FAMILY_SHARING_ENABLED==='true'
    || import.meta.env.VITE_PUBLIC_TEST_MODE==='true');
  const [recordPhotoAnswer,setRecordPhotoAnswer]=useState(null);
  const recordPhotoStore=useMemo(()=>recordPhotosEnabled && project?.subject_person_id && project?.family_id && user?.id
    ? createFamilyRecordShelfStore(supabaseClient,user.id,project.family_id,project.subject_person_id,true,supabaseClient.studioRecords) : null,
  [recordPhotosEnabled,supabaseClient,user?.id,project?.family_id,project?.subject_person_id]);

  // A purchased V2 story uses the same BOOK screens regardless
  // of whether its creator bought it for themselves or received it as a gift.
  const [stepIndex, setStepIndex] = useState(() => Math.max(
    0,
    Math.min(Number(initialStepIndex || 0), 3)
  ));
  const [coverPhoto, setCoverPhoto] = useState(operatorDraft?.cover ?? null);
  const [coverAttempt, retryCover] = useState(0);
  const [coverFailed, setCoverFailed] = useState(false);
  const pendingCover = supabaseClient?.operator && !coverPhoto?.url ? coverPhoto?.storagePath : null;
  const loadedCoverUrl = useRef(null);
  useEffect(() => () => {
    if (loadedCoverUrl.current) URL.revokeObjectURL(loadedCoverUrl.current);
  }, []);
  useEffect(() => {
    setCoverFailed(false);
    if (!pendingCover) return;
    const controller = new AbortController();
    loadOperatorCover(supabaseClient.storage.from("photos"), pendingCover, controller.signal)
      .then(url => {
        if (controller.signal.aborted) return URL.revokeObjectURL(url);
        if (loadedCoverUrl.current) URL.revokeObjectURL(loadedCoverUrl.current);
        loadedCoverUrl.current = url;
        setCoverPhoto(current => current?.storagePath === pendingCover && !current.url ? {...current, url} : current);
      })
      .catch(() => { if (!controller.signal.aborted) setCoverFailed(true); });
    return () => controller.abort();
  }, [pendingCover, coverAttempt, supabaseClient]);
  const [landscape, setLandscape] = useState(standardLandscapeChoices[0]);
  const [previewLandscape, setPreviewLandscape] = useState(false);
  const [landscapeOpen, setLandscapeOpen] = useState(false);
  const [landscapeSaving, setLandscapeSaving] = useState(false);
  const showSamplePhoto = !coverPhoto || previewLandscape;
  const bindingVideoDialog = useRef(null);
  const [bindingVideoOpen, setBindingVideoOpen] = useState(false);
  const legacyPremiumPhotoPath = useRef(null);
  const [clothCoverColor, setClothCoverColor] = useState(CLOTH_COVER_COLORS[0].value);
  const [printCoverColor, setPrintCoverColor] = useState(operatorDraft?.color ?? PRINT_COVER_COLORS[0].value);
  const [coverStyle, setCoverStyle] = useState("print");
  const [premiumTitleOverride, setPremiumTitleOverride] = useState(null);
  const [premiumSubtitleOverride, setPremiumSubtitleOverride] = useState(null);
  const [premiumFooterOverride, setPremiumFooterOverride] = useState(null);
  const [legacyStandardExtraCount, setLegacyStandardExtraCount] = useState(
    commerceV2Project ? 0 : Number(project?.ordered_standard_extra_copy_count || 0)
  );
  const standardExtraCopyCount = commerceV2Project ? standardReprintCount(standardReprints) : legacyStandardExtraCount;
  const [premiumCopyCount, setPremiumCopyCount] = useState(
    commerceV2Project ? 0 : Number(project?.ordered_premium_copy_count || 0)
  );
  const [includeGiftPackage, setIncludeGiftPackage] = useState(
    !commerceV2Project && Boolean(project?.gift_package_purchased)
  );
  const [orderQuoteResult, setOrderQuoteResult] = useState(null);
  const [orderDiscountDraft, setOrderDiscountDraft] = useState("");
  const [orderDiscountCode, setOrderDiscountCode] = useState("");
  const [orderDiscountExpanded, setOrderDiscountExpanded] = useState(false);
  const [coverMonth] = useState(() => defaultCoverFooterMonth(project?.production_started_at));
  const subjectName = project?.subject_name?.trim() || "";
  const [bookTitle, setBookTitle] = useState(operatorDraft?.title ?? DEFAULT_PRINT_COVER_TITLE);
  const [bookSubtitle, setBookSubtitle] = useState(operatorDraft?.subtitle ?? subjectName);
  const [bookFooterText, setBookFooterText] = useState(operatorDraft?.footerText ?? coverMonth);
  const operatorCoverInitial = useRef(null);
  const [includeWebBookQr, setIncludeWebBookQr] = useState(true);
  const [webBookQrChoice, setWebBookQrChoice] = useState(null);
  const savedPaperLayout = useRef(null);
  const [coverPhotoCorrectionOpen, setCoverPhotoCorrectionOpen] = useState(false);
  const [shippingAddress, setShippingAddress] = useState(() => normalizeBookShippingAddress());
  const [showCheckoutCancelled, setShowCheckoutCancelled] = useState(checkoutWasCancelled);
  const [orderCompleted, setOrderCompleted] = useState(false);
  const [completionReleaseKey, setCompletionReleaseKey] = useState(0);
  const [pendingCheckoutKey, setPendingCheckoutKey] = useState(null);
  const [productionJob, setProductionJob] = useState(null);
  const [coverSettingsReady, setCoverSettingsReady] = useState(false);
  const [coverSettingsSaveError, setCoverSettingsSaveError] = useState("");
  const [coverPhotoSaving, setCoverPhotoSaving] = useState(false);
  const [coverSuggestions, setCoverSuggestions] = useState([]);
  const [coverSuggestionPickerOpen, setCoverSuggestionPickerOpen] = useState(false);
  const [coverSuggestionStatus, setCoverSuggestionStatus] = useState("idle");
  const [coverSuggestionMessage, setCoverSuggestionMessage] = useState("");
  const coverSuggestionRequestedRef = useRef(false);

  const stepPanelRef = useRef(null);
  useEffect(() => {
    if (stepPanelRef.current) stepPanelRef.current.scrollTop = 0;
    return scheduleScrollReset();
  }, [stepIndex]);

  const [bookStories, setBookStories] = useState([]);
  const [bookContributions, setBookContributions] = useState([]);
  const [bookMediaByAnswerId, setBookMediaByAnswerId] = useState({});
  const [loadedPhotoPreviews, setLoadedPhotoPreviews] = useState(() => new Map());
  const photoPreviewRequests = useRef(new Map());
  useEffect(() => {
    photoPreviewRequests.current = new Map();
    setLoadedPhotoPreviews(new Map());
  }, [bookProjectId, supabaseClient]);
  const loadPreviewStories = useCallback(storyIds => {
    const requests = photoPreviewRequests.current;
    for (const storyId of storyIds) {
      for (const item of bookMediaByAnswerId[storyId] || []) {
        if (item.asset_type !== "photo" || !item.url || !item.storage_path || requests.has(item.url)
          || item.meta_json?.book_layout?.placement === "excluded") continue;
        const pending = loadBookPhotoPreview(supabaseClient, bookProjectId, item.storage_path).then(preview => {
          if (photoPreviewRequests.current === requests) {
            setLoadedPhotoPreviews(current => new Map(current).set(item.url, preview));
          }
        }).catch(() => requests.delete(item.url));
        requests.set(item.url, pending);
      }
    }
  }, [bookMediaByAnswerId, bookProjectId, supabaseClient]);
  const [paperPhotoSizes, setPaperPhotoSizes] = useState({});
  const [paperPhotoChoices, setPaperPhotoChoices] = useState(() => operatorDraft?.layout?.choices ?? {});
  const [paperEdit, setPaperEdit] = useState(null);
  const [paperPhotoPanel, setPaperPhotoPanel] = useState("adjust");
  const [paperPhotoFocus, setPaperPhotoFocus] = useState(null);
  const [paperPhotoNotice, setPaperPhotoNotice] = useState("");
  const paperDiscardDialog = useRef(null);
  const paperDeviceInput = useRef(null);
  const paperCameraInput = useRef(null);
  const [paperStoryEdits, setPaperStoryEdits] = useState(() => operatorDraft?.layout?.storyEdits ?? {});
  const [reading, setReading] = useState(false);
  const [textError, setTextError] = useState("");
  const [paperStoryDraft, setPaperStoryDraft] = useState(null);

  const loadPaperAudio = useCallback(async (path, signal) => {
    const { data, error } = await supabaseClient.storage.from("audio").createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) throw error || new Error("録音を読み込めませんでした。");
    const response = await fetch(data.signedUrl, { signal, cache: "no-store" });
    if (!response.ok) throw new Error("録音を読み込めませんでした。");
    return response.blob();
  }, [supabaseClient]);
  const [paperEditError, setPaperEditError] = useState("");
  const [paperPickingRecords, setPaperPickingRecords] = useState(false);
  const [paperAdding, setPaperAdding] = useState(false);
  const draftValues = photos => JSON.stringify(photos.map(p=>[p.id,p.printSize || "standard",
    p.bookCaption ?? p.caption ?? "",normalizePaperPhotoAdjustment(p.adjustment)]));
  const paperPhotoChanged = Boolean(paperEdit && (paperEdit.variant !== paperEdit.savedVariant ||
    (paperEdit.photos !== paperEdit.savedPhotos && draftValues(paperEdit.photos)!==draftValues(paperEdit.savedPhotos))));
  const paperEditing = Boolean(paperPhotoChanged || paperStoryDraft || paperAdding || paperPickingRecords);
  const [paperEditView, setPaperEditView] = useState("paper");
  const paperLocalUrls = useRef([]);
  const stagedPaperPhotos = useRef(new Map());
  useEffect(() => () => paperLocalUrls.current.forEach(url => URL.revokeObjectURL(url)), []);
  const paperSettings = currentPaper({ choices: paperPhotoChoices, photoSizes: paperPhotoSizes, storyEdits: paperStoryEdits });
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [includedStoryIds, setIncludedStoryIds] = useState([]);
  const [bookWork, setBookWork] = useState(null);
  const [loadedWorkProjectId, setLoadedWorkProjectId] = useState(null);
  const [workLoadAttempt, setWorkLoadAttempt] = useState(0);
  const completedBook = Boolean(bookWork?.confirmed_at || orderCompleted || orderCompletedAt);

  const addRecordPhoto=async entries=>{
    if (readOnly) return;
    if (!recordPhotoAnswer || !entries.length) return;
    for (const selected of entries) {
      const {error}=await supabaseClient.rpc('add_book_record_photo',{
        input_answer:recordPhotoAnswer,input_asset:selected.id,
      });
      if(error) {
        setWorkLoadAttempt(value=>value+1);
        throw new Error(error.code==='42501' ? 'この写真を添えられません。閲覧できる写真を選び直してください。'
          : error.message || '写真を添えられませんでした。');
      }
    }
    setRecordPhotoAnswer(null);
    setWorkLoadAttempt(value=>value+1);
  };
  const removeRecordPhoto=async referenceId=>{
    if (readOnly) return;
    const {error}=await supabaseClient.rpc('remove_book_record_photo',{input_reference:referenceId});
    if(error) setWorkError('記録から選んだ写真を外せませんでした。');
    else setWorkLoadAttempt(value=>value+1);
  };
  const prepareRecordPhotos=async revision=>{
    if(!recordPhotosEnabled || !includedStoryIds.some(id=>
      (bookMediaByAnswerId[id]||[]).some(media=>media.recordReference))) return;
    const {data,error}=await supabaseClient.functions.invoke('book-record-photo',{
      body:{action:'prepare',projectId:bookProjectId,revision},
    });
    if(error || !data?.success) throw Error(await getFunctionInvokeErrorMessage(error,
      '記録から添えた写真を固定できませんでした。紙面をご確認ください。'));
  };

  const shouldLoadOrderQuote = !readOnly && (mayPay || (commerceV2Project && supabaseClient?.operator === "studio")) &&
    (onPurchase || commerceV2Project) && bookProjectId && !completedBook;
  const orderQuoteKey = shouldLoadOrderQuote ? JSON.stringify([
    bookProjectId, commerceV2Project, standardExtraCopyCount, premiumCopyCount,
    includeGiftPackage, orderDiscountCode, completionReleaseKey
  ]) : null;
  const currentOrderQuote = orderQuoteKey && orderQuoteResult?.key === orderQuoteKey ? orderQuoteResult : null;
  const orderQuote = currentOrderQuote?.value || null;
  const orderQuoteError = currentOrderQuote?.error || "";
  const orderQuoteStatus = orderQuoteError ? "error" : orderQuote ? "ready" : orderQuoteKey ? "loading" : "idle";
  const standardReprintUnitAmount = 5000;
  const premiumReprintUnitAmount = commerceV2Project ? 35000 : 30000;
  const standardReprintAmount = orderQuote?.standard_reprint_catalog_amount;
  const premiumReprintAmount = orderQuote?.premium_catalog_amount;
  const displayedOrderAmount = orderQuote?.amount_total;
  const quoteAmountLabel = amount => amount == null
    ? !shouldLoadOrderQuote || orderQuoteError ? "金額未確認" : "金額を確認中…"
    : formatYen(amount);
  const showOrderReceipt = orderCompleted || Boolean(orderCompletedAt);
  useEffect(() => {
    if (finishedBookHref && bookWork?.confirmed_at && !showOrderReceipt) {
      window.location.replace(finishedBookHref);
    }
  }, [finishedBookHref,bookWork?.confirmed_at,showOrderReceipt]);
  const viewerOnly = completedBook || (Boolean(bookProjectId) && !bookWork);
  const stepLabel = stepIndex === 1 ? "収録・共有の設定" : steps.find(([index]) => index === stepIndex)?.[1];
  const [workSaving, setWorkSaving] = useState(false);
  const [workError, setWorkError] = useState("");
  const [v2AdditionalCounts, setV2AdditionalCounts] = useState({ standard: 0, premium: 0 });
  const [v2AdditionalQuote, setV2AdditionalQuote] = useState(null);
  const [v2AdditionalError, setV2AdditionalError] = useState("");
  const [v2AdditionalBusy, setV2AdditionalBusy] = useState(false);
  const [v2AdditionalOpen, setV2AdditionalOpen] = useState(false);
  const [draftPdfStatus, setDraftPdfStatus] = useState("idle");
  const [paperPreviewOpen, setPaperPreviewOpen] = useState(false);
  const [paperPreviewStoryId, setPaperPreviewStoryId] = useState(null);
  const [draftPdfError, setDraftPdfError] = useState("");
  const workSaveLock = useRef(false);
  useBookHeaderGuard(() => workSaveLock.current || paperEditing || workSaving || coverPhotoSaving || v2AdditionalBusy ? 'busy' : null);
  const cancellationReleaseStarted = useRef(false);
  useEffect(() => {
    if (readOnly || !mayPay || !checkoutWasCancelled || !commerceV2Project || !bookProjectId || !user?.id
      || cancellationReleaseStarted.current) return;
    cancellationReleaseStarted.current = true;
    let mounted = true;
    supabaseClient.functions.invoke("create-commerce-v2-additional-checkout", {
      body: { action: "completion_release", projectId: bookProjectId }
    }).then(async ({ data, error }) => {
      if (!mounted) return;
      if (error || !data?.success) throw error || new Error(data?.error || "決済状態を確認できませんでした");
      setShowCheckoutCancelled(false);
      setPendingCheckoutKey(null);
      setCompletionReleaseKey(value => value + 1);
      setStepIndex(0);
    }).catch(async error => {
      if (mounted) setCoverSettingsSaveError(await getFunctionInvokeErrorMessage(error,
        error?.message || "決済の中止を確認できませんでした"));
    });
    return () => { mounted = false; };
  }, [readOnly, mayPay, checkoutWasCancelled, commerceV2Project, bookProjectId, user?.id, supabaseClient]);
  useEffect(() => {
    if ((!commerceV2Project && import.meta.env.VITE_BOOK_PRODUCTION_V2_ENABLED !== "true") || !bookProjectId
      || !["paid", "zero_paid", "gifted"].includes(project?.access_status) && !orderCompleted && !orderCompletedAt) return undefined;
    let cancelled = false;
    const refresh = async () => {
      const { data, error } = await supabaseClient.functions.invoke("book-production-status", {
        body: { projectId: bookProjectId }
      });
      if (!cancelled && !error && data?.success) setProductionJob(data.job);
    };
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [commerceV2Project, bookProjectId, project?.access_status, orderCompleted, orderCompletedAt]);
  const saveSelection = async ids => {
    if (readOnly || completedBook) throw new Error("完成したBOOKの収録内容は変更できません");
    if (bookWork?.id && ids.length === (bookWork.answer_ids || []).length
      && ids.every((id, index) => id === bookWork.answer_ids[index])) return bookWork;
    const {data,error}=await supabaseClient.rpc("save_book_selection",{
      input_project_id:bookProjectId,input_answer_ids:ids,input_expected_revision:bookWork?.revision ?? 0
    });
    if(error)throw error;
    setBookWork(data);setIncludedStoryIds(data.answer_ids);return data;
  };
  useEffect(() => {
    if (readOnly || !commerceV2Project || !bookWork?.confirmed_at || !v2AdditionalOpen
      || v2AdditionalCounts.standard + v2AdditionalCounts.premium === 0) {
      setV2AdditionalQuote(null);
      return undefined;
    }
    let cancelled = false;
    setV2AdditionalQuote(null);
    setV2AdditionalError("");
    supabaseClient.functions.invoke("create-commerce-v2-additional-checkout", {
      body: { action: "quote", projectId: bookProjectId,
        standardExtraCount: v2AdditionalCounts.standard,
        premiumExtraCount: v2AdditionalCounts.premium }
    }).then(async ({ data, error }) => {
      if (cancelled) return;
      if (error || !data?.success) {
        setV2AdditionalError(await getFunctionInvokeErrorMessage(error, data?.error || "見積を取得できませんでした"));
        return;
      }
      setV2AdditionalQuote(data.quote);
    });
    return () => { cancelled = true; };
  }, [commerceV2Project, bookWork?.confirmed_at, bookProjectId,
    v2AdditionalOpen, v2AdditionalCounts.standard, v2AdditionalCounts.premium]);

  const checkoutCommerceV2Additional = async () => {
    if (readOnly || !mayPay || !v2AdditionalQuote || !shippingAddressComplete || v2AdditionalBusy) return;
    const checkoutWindow = prepareCheckoutWindow();
    setV2AdditionalBusy(true);
    setV2AdditionalError("");
    try {
      const { data, error } = await supabaseClient.functions.invoke("create-commerce-v2-additional-checkout", {
        body: { action: "checkout", projectId: bookProjectId,
          standardExtraCount: v2AdditionalCounts.standard,
          premiumExtraCount: v2AdditionalCounts.premium,
          expectedQuote: v2AdditionalQuote,
          shippingAddress, requestKey: crypto.randomUUID() }
      });
      if (error || !data?.success) throw error || new Error(data?.error || "決済を開始できませんでした");
      if (data.retryRequired) throw new Error(data.message || "もう一度お試しください");
      if (checkoutWindow) checkoutWindow.location.replace(data.url);
      else window.location.assign(data.url);
    } catch (error) {
      closeCheckoutWindow(checkoutWindow);
      setV2AdditionalError(await getFunctionInvokeErrorMessage(error, error?.message || "決済を開始できませんでした"));
    } finally {
      setV2AdditionalBusy(false);
    }
  };
  const toggleWorkStory = async answer => {
    if(readOnly || completedBook || answer.answer_personal_only || workSaveLock.current)return;
    workSaveLock.current=true;setWorkSaving(true);setWorkError("");
    try {
      await saveSelection(includedStoryIds.includes(answer.id)
        ? includedStoryIds.filter(id=>id!==answer.id):[...includedStoryIds,answer.id]);
    }catch(error){setWorkError(error.message || "収録選択を保存できませんでした。再読み込みしてください。");}
    finally {workSaveLock.current=false;setWorkSaving(false);}
  };

  const moveWorkStory = async (answerId, neighborId) => {
    if (readOnly || bookWork?.confirmed_at || workSaveLock.current) return;
    const from = includedStoryIds.indexOf(answerId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= includedStoryIds.length) return;
    const next = [...includedStoryIds];
    [next[from], next[to]] = [next[to], next[from]];
    workSaveLock.current = true;
    setWorkSaving(true);
    setWorkError("");
    try {
      await saveSelection(next);
    } catch (error) {
      setWorkError(error.message || "順番を保存できませんでした。再読み込みしてください。");
    } finally {
      workSaveLock.current = false;
      setWorkSaving(false);
    }
  };

  useEffect(() => {
    if (!orderCompletedAt) return;
    setOrderCompleted(true);
    setStepIndex(2);
  }, [orderCompletedAt]);

  const coverColor = printCoverColor;
  const colors = PRINT_COVER_COLORS;
  const premiumTitle = premiumTitleOverride ?? bookTitle;
  const premiumSubtitle = premiumSubtitleOverride ?? bookSubtitle;
  const premiumFooterText = premiumFooterOverride ?? bookFooterText;
  const showingPremium = shownCover === "premium";
  const setDisplayedCoverTitle = value => {
    if (showingPremium) setPremiumTitleOverride(value);
    else {
      setPremiumTitleOverride(current => current ?? bookTitle);
      setBookTitle(value);
    }
  };
  const setDisplayedCoverSubtitle = value => {
    if (showingPremium) setPremiumSubtitleOverride(value);
    else {
      setPremiumSubtitleOverride(current => current ?? bookSubtitle);
      setBookSubtitle(value);
    }
  };
  const setDisplayedCoverFooter = value => {
    if (showingPremium) setPremiumFooterOverride(value);
    else {
      setPremiumFooterOverride(current => current ?? bookFooterText);
      setBookFooterText(value);
    }
  };
  const displayedStandardColor = standardPreviewColor ?? printCoverColor;
  const displayedCoverPreview = showingPremium
    ? { title: premiumTitle, subtitle: premiumSubtitle, footerText: premiumFooterText,
      coverColor: PREMIUM_CLOTH_COLOR, coverStyle: "cloth", bindingType: "hardcover" }
    : { title: bookTitle, subtitle: bookSubtitle, footerText: bookFooterText,
      coverPhoto: showSamplePhoto ? landscape : coverPhoto,
      coverColor: displayedStandardColor, bindingType: "softcover" };
  const bulkReprintInquiryHref = `mailto:sugawara@saltlight.co.jp?subject=${encodeURIComponent(
    "たて糸♾️よこ糸ブック 31冊以上の増刷について"
  )}&body=${encodeURIComponent([
    "たて糸♾️よこ糸ブックの増刷について問い合わせます。",
    "",
    `氏名：${user?.display_name || user?.name || "未登録"}`,
    `登録メールアドレス：${user?.email || "未登録"}`,
    `アカウントID：${user?.id || "未登録"}`,
    "",
    "希望冊数・ご相談内容："
  ].join("\n"))}`;

  const persistCoverSettings = async (overrides = {}) => {
    if (!bookProjectId || readOnly || completedBook) return;
    const nextPhoto = Object.prototype.hasOwnProperty.call(overrides, "coverPhoto")
      ? overrides.coverPhoto
      : coverPhoto;
    const payload = {
      book_project_id: bookProjectId,
      title: Object.prototype.hasOwnProperty.call(overrides, "title") ? overrides.title : bookTitle,
      subtitle: Object.prototype.hasOwnProperty.call(overrides, "subtitle") ? overrides.subtitle : bookSubtitle,
      footer_text: Object.prototype.hasOwnProperty.call(overrides, "footerText") ? overrides.footerText : bookFooterText,
      include_web_book_qr: Object.prototype.hasOwnProperty.call(overrides, "includeWebBookQr") ? overrides.includeWebBookQr : includeWebBookQr,
      cover_style: Object.prototype.hasOwnProperty.call(overrides, "coverStyle") ? overrides.coverStyle : coverStyle,
      cloth_color: Object.prototype.hasOwnProperty.call(overrides, "clothColor") ? overrides.clothColor : clothCoverColor,
      print_color: Object.prototype.hasOwnProperty.call(overrides, "printColor") ? overrides.printColor : printCoverColor,
      premium_hardcover_selected: (commerceV2Project ? Number(project?.ordered_premium_copy_count || 0) : 0)
        + (overrides.premiumCopyCount ?? premiumCopyCount) > 0,
      standard_extra_copy_count: unconfirmedReprints?.standard ??
        ((commerceV2Project ? Number(paidStandardReprints || 0) : 0)
          + (overrides.standardExtraCopyCount ?? standardExtraCopyCount)),
      ...(commerceV2Project ? { standard_reprints_by_color: standardExtraCopyCount
        ? Object.fromEntries(standardReprints.filter(row => row.count > 0).map(row => [row.color, row.count]))
        : null } : {}),
      premium_copy_count: unconfirmedReprints?.premium ??
        ((commerceV2Project ? Number(paidPremiumReprints || 0) : 0)
          + (overrides.premiumCopyCount ?? premiumCopyCount)),
      include_gift_package: commerceV2Project ? false : (overrides.includeGiftPackage ?? includeGiftPackage),
      premium_title: Object.prototype.hasOwnProperty.call(overrides, "premiumTitle") ? overrides.premiumTitle : premiumTitleOverride,
      premium_subtitle: Object.prototype.hasOwnProperty.call(overrides, "premiumSubtitle") ? overrides.premiumSubtitle : premiumSubtitleOverride,
      premium_footer_text: Object.prototype.hasOwnProperty.call(overrides, "premiumFooterText") ? overrides.premiumFooterText : premiumFooterOverride,
      premium_cover_style: "cloth",
      premium_cloth_color: PREMIUM_CLOTH_COLOR,
      premium_print_color: null,
      premium_cover_photo_mode: "none",
      cover_photo_path: nextPhoto?.storagePath || null,
      cover_photo_transform: normalizeCoverPhotoTransform(nextPhoto?.transform),
      ...(operatorWorkspace ? {} : {
        shipping_address: normalizeBookShippingAddress(overrides.shippingAddress ?? shippingAddress)
      }),
      suggestions: Object.prototype.hasOwnProperty.call(overrides, "suggestions")
        ? overrides.suggestions
        : coverSuggestions,
      ...(overrides.paperLayout || webBookQrChoice !== null ? { paper_layout: {
        ...savedPaperLayout.current,
        ...overrides.paperLayout,
        ...(webBookQrChoice !== null ? { webBookQrChoice } : {}),
        ...(overrides.paperLayout ? {
          storyHeadings: Object.fromEntries((previewEdition?.stories || []).map(story => [story.id, {
            question: story.question, themeCode: story.themeCode, themeLabel: story.themeLabel, themeOrder: story.themeOrder
          }]))
        } : {})
      } } : {}),
      updated_at: new Date().toISOString()
    };

    if(bookWork?.snapshot?.cover) {
      // Reprints/shipping may change; the completed cover may not.
      for(const key of ["title","subtitle","footer_text","include_web_book_qr","cover_style","cloth_color","print_color","cover_photo_path","cover_photo_transform"]) {
        payload[key]=bookWork.snapshot.cover[key];
      }
    }
    const values = overrides.paperOnly
      ? { book_project_id: payload.book_project_id, title: payload.title, paper_layout: payload.paper_layout, updated_at: payload.updated_at }
      : payload;
    const { data: savedCover, error } = await supabaseClient
      .from("book_cover_settings")
      .upsert(values, { onConflict: "book_project_id" })
      .select("*").single();
    if (error) throw error;
    if (payload.paper_layout) savedPaperLayout.current = payload.paper_layout;
    return savedCover;
  };

  const generateCoverSuggestions = async () => {
    if (coverSuggestionStatus === "loading" || !bookProjectId || readOnly) return;
    setCoverSuggestionMessage("");
    setCoverSuggestionStatus("loading");
    try {
      const { data, error } = await supabaseClient.functions.invoke("suggest-book-cover", { body: { bookProjectId, wholeStory: true } });
      if (error) throw error;
      const suggestions = Array.isArray(data?.suggestions) ? data.suggestions.slice(0, 10) : [];
      if (!suggestions.length) {
        setCoverSuggestionStatus("fallback");
        setCoverSuggestionMessage("語りに合わせた候補を用意できなかったため、標準の候補を表示しています。");
        return;
      }
      setCoverSuggestions(suggestions);
      setCoverSuggestionStatus("ready");
    } catch (error) {
      console.warn("cover suggestion fallback", error);
      setCoverSuggestionStatus("fallback");
      setCoverSuggestionMessage("語りに合わせた候補を用意できなかったため、標準の候補を表示しています。");
    }
  };

  useEffect(() => {
    let cancelled = false;
    const loadCoverSettings = async () => {
      if (!bookProjectId) {
        setCoverSettingsReady(true);
        return;
      }

      try {
        const { data: liveCover, error } = await supabaseClient
          .from("book_cover_settings")
          .select("title, subtitle, footer_text, include_web_book_qr, cover_style, cloth_color, print_color, cover_photo_path, cover_photo_transform, suggestions, standard_extra_copy_count, standard_reprints_by_color, premium_copy_count, include_gift_package, premium_title, premium_subtitle, premium_footer_text, premium_cover_photo_path, shipping_address, paper_layout")
          .eq("book_project_id", bookProjectId)
          .maybeSingle();
        if (error) throw error;
        if (cancelled) return;

        const {data:coverWork,error:coverWorkError}=await supabaseClient.rpc("get_book_work",{input_project_id:bookProjectId});
        if(coverWorkError)throw coverWorkError;
        const fixedCover=coverWork?.publication?.snapshot_metadata?.cover || coverWork?.snapshot?.cover;
        const data=fixedCover ? {...liveCover,...fixedCover} : liveCover;
        savedPaperLayout.current = liveCover?.paper_layout ?? null;
        setPaperPhotoChoices(liveCover?.paper_layout?.choices || {});
        setPaperStoryEdits(liveCover?.paper_layout?.storyEdits || {});
        const hasFinalCover = Boolean(fixedCover || coverWork?.confirmed_at || orderCompletedAt);
        const savedQrChoice = liveCover?.paper_layout?.webBookQrChoice;
        const qrChoice = typeof savedQrChoice === "boolean" ? savedQrChoice : null;
        setWebBookQrChoice(qrChoice);
        setIncludeWebBookQr(hasFinalCover ? (data?.include_web_book_qr ?? false) : (qrChoice ?? true));
        const canFill = !hasFinalCover && !readOnly && !operatorDraft;
        const needsDefaultTitle = (title, subtitle, footer) => {
          if (!title?.trim()) return true;
          if (subtitle?.trim() || footer?.trim()) return false;
          return title === "わたしの物語" ||
            (subjectName && title.replace(/\s+/g, "") === `${subjectName.replace(/\s+/g, "")}の物語`);
        };
        // Existing cover copy, including deliberately blank fields, keeps priority.
        const useStandardDefaults = canFill && needsDefaultTitle(data?.title, data?.subtitle, data?.footer_text);
        const usePremiumDefaults = canFill && data?.premium_title != null &&
          needsDefaultTitle(data.premium_title, data.premium_subtitle, data.premium_footer_text);
        if (data || canFill) {
          setBookTitle(useStandardDefaults ? DEFAULT_PRINT_COVER_TITLE : data?.title ?? DEFAULT_PRINT_COVER_TITLE);
          setBookSubtitle(useStandardDefaults && !data?.subtitle?.trim() ? subjectName : data?.subtitle ?? "");
          setBookFooterText(useStandardDefaults && !data?.footer_text?.trim() ? coverMonth : data?.footer_text ?? "");
          setPremiumTitleOverride(usePremiumDefaults ? DEFAULT_PRINT_COVER_TITLE : data?.premium_title ?? null);
          setPremiumSubtitleOverride(usePremiumDefaults && !data?.premium_subtitle?.trim()
            ? subjectName : data?.premium_subtitle ?? null);
          setPremiumFooterOverride(usePremiumDefaults && !data?.premium_footer_text?.trim()
            ? coverMonth : data?.premium_footer_text ?? null);
        }
        if (data) {
          setCoverStyle("print");
          setClothCoverColor(data.cloth_color || CLOTH_COVER_COLORS[0].value);
          setPrintCoverColor(data.print_color || PRINT_COVER_COLORS[0].value);
          const storedStandard = Number(data.standard_extra_copy_count || 0);
          const storedPremium = Number(data.premium_copy_count || 0);
          const unknownStandard = commerceV2Project && data.standard_reprints_by_color == null &&
            storedStandard > Number(paidStandardReprints || 0);
          const unknownPremium = commerceV2Project && paidPremiumReprints == null && storedPremium > 0;
          setUnconfirmedReprints(unknownStandard || unknownPremium ? {
            standard: unknownStandard ? storedStandard : null,
            premium: unknownPremium ? storedPremium : null
          } : null);
          setStandardReprints(commerceV2Project ? standardReprintsFromSettings(data.standard_reprints_by_color, 0) : []);
          setLegacyStandardExtraCount(Number(data.standard_extra_copy_count || paidStandardReprints || 0));
          setPremiumCopyCount(commerceV2Project
            ? (unknownPremium ? 0 : Math.max(0, storedPremium - Number(paidPremiumReprints || 0)))
            : Number(data.premium_copy_count || paidPremiumReprints || 0));
          setIncludeGiftPackage(!commerceV2Project && Boolean(data.include_gift_package || project?.gift_package_purchased));
          legacyPremiumPhotoPath.current = data.premium_cover_photo_path ?? null;
          if (!operatorWorkspace) setShippingAddress(normalizeBookShippingAddress(data.shipping_address));
          if (Array.isArray(data.suggestions) && data.suggestions.length) {
            setCoverSuggestions(data.suggestions.slice(0, 10));
            const isWholeStory = data.suggestions.some(item => item.direction);
            coverSuggestionRequestedRef.current = isWholeStory;
            if (isWholeStory) setCoverSuggestionStatus("ready");
          }

          if (data.cover_photo_path && supabaseClient?.operator) {
            if (!cancelled) setCoverPhoto({
              name: "cover-photo", storagePath: data.cover_photo_path,
              transform: normalizeCoverPhotoTransform(data.cover_photo_transform)
            });
          } else if (data.cover_photo_path) {
            const { data: signed, error: signedError } = await supabaseClient.storage
              .from("photos")
              .createSignedUrl(data.cover_photo_path, 60 * 60 * 24);
            if (signedError) throw signedError;
            if (!cancelled && signed?.signedUrl) {
              setCoverPhoto({
                url: signed.signedUrl,
                name: "cover-photo",
                storagePath: data.cover_photo_path,
                transform: normalizeCoverPhotoTransform(data.cover_photo_transform)
              });
            }
          }

        }
      } catch (error) {
        console.error("book cover settings load error", error);
      } finally {
        if (!cancelled) setCoverSettingsReady(true);
      }
    };

    setCoverSettingsReady(false);
    coverSuggestionRequestedRef.current = false;
    loadCoverSettings();
    return () => { cancelled = true; };
  }, [bookProjectId, project?.premium_hardcover_status, project?.premium_hardcover_purchased_at]);

  // Loading the customer's cover applies display defaults. Do not persist those on entry.
  useEffect(() => {
    if (!coverSettingsReady || readOnly || !bookProjectId) {
      operatorCoverInitial.current = null;
      return undefined;
    }
    const key = JSON.stringify({bookProjectId,bookTitle,bookSubtitle,bookFooterText,includeWebBookQr,webBookQrChoice,
      coverStyle,clothCoverColor,printCoverColor,standardReprints,standardExtraCopyCount,premiumCopyCount,includeGiftPackage,unconfirmedReprints,
      premiumTitleOverride,premiumSubtitleOverride,premiumFooterOverride,
      photoPath: coverPhoto?.storagePath, photoTransform: coverPhoto?.transform, shippingAddress });
    if (operatorCoverInitial.current === null) operatorCoverInitial.current = key;
    if (operatorCoverInitial.current === key) return undefined;
    const timer = window.setTimeout(async () => {
      try {
        setCoverSettingsSaveError("");
        await persistCoverSettings();
        operatorCoverInitial.current = key;
      } catch (error) {
        console.error("book cover settings save error", error);
        setCoverSettingsSaveError("入力内容を保存できませんでした。");
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    coverSettingsReady,
    readOnly,
    bookProjectId,
    bookTitle,
    bookSubtitle,
    bookFooterText,
    includeWebBookQr,
    webBookQrChoice,
    coverStyle,
    clothCoverColor,
    printCoverColor,
    standardExtraCopyCount,
    standardReprints,
    premiumCopyCount,
    includeGiftPackage,
    unconfirmedReprints,
    premiumTitleOverride,
    premiumSubtitleOverride,
    premiumFooterOverride,
    coverPhoto?.storagePath,
    coverPhoto?.transform,
    shippingAddress
  ]);

  useEffect(() => {
    if (!orderQuoteKey) return undefined;
    let cancelled = false;
    const loadQuote = async () => {
      try {
        const quote = commerceV2Project
          ? await (async () => {
            const { data, error } = await supabaseClient.functions.invoke("create-commerce-v2-additional-checkout", {
              body: { action: "completion_quote", projectId: bookProjectId,
                standardExtraCount: standardExtraCopyCount, premiumExtraCount: premiumCopyCount }
            });
            if (error || !data?.success) throw error || new Error(data?.error || "見積を取得できませんでした");
            return {
              ...data.quote,
              base_already_purchased: true,
              configuration_total: data.quote.amount_total,
              standard_reprint_catalog_amount: standardExtraCopyCount *
                (data.quote.lines.find(line => line.product_code === "standard_extra_v2")?.unit_amount_jpy || 0),
              premium_catalog_amount: premiumCopyCount *
                (data.quote.lines.find(line => line.product_code === "premium_extra_v2")?.unit_amount_jpy || 0)
            };
          })()
          : await loadBookOrderQuote({
            projectId: bookProjectId,
            discountCode: orderDiscountCode,
            standardExtraCopyCount,
            premiumCopyCount,
            includeGiftPackage
          });
        if (!cancelled) setOrderQuoteResult({key:orderQuoteKey,value:quote});
      } catch (error) {
        if (!cancelled) setOrderQuoteResult({key:orderQuoteKey,error:error?.message || "金額を確認できませんでした。"});
      }
    };
    loadQuote();
    return () => { cancelled = true; };
  }, [supabaseClient, orderQuoteKey, bookProjectId, commerceV2Project, orderDiscountCode,
    standardExtraCopyCount, premiumCopyCount, includeGiftPackage]);

  const baseBookPurchased = commerceV2Project ||
    (orderQuote?.base_already_purchased ?? hasFullProjectAccess(project));

  const retryCoverSettingsSave = async () => {
    try {
      setCoverSettingsSaveError("");
      await persistCoverSettings();
    } catch (error) {
      console.error("book cover settings retry error", error);
      setCoverSettingsSaveError("入力内容を保存できませんでした。");
    }
  };

  const getQuestionForAnswer = (answer) => {
    if(bookWork?.snapshot) return bookWork.snapshot.questions.find(q=>q.id===answer.user_question_id)||null;
    return questionForStory(answer, questionSet || []);
  };

  const getStoryBody = selectedBookText;
  useEffect(() => {
    let cancelled=false;
    let recordUrls=[];
    setLoadedWorkProjectId(null);setBookWork(null);setBookStories([]);setBookContributions([]);setIncludedStoryIds([]);setBookMediaByAnswerId({});
    setPaperPhotoSizes({});
    const load=async()=>{
      if(!bookProjectId && initialBookStories) {
        setPaperPhotoSizes(operatorDraft?.layout?.photoSizes ?? {});
        setBookStories(initialBookStories);setIncludedStoryIds(operatorDraft?.ids || initialBookStories.map(row=>row.id));
        setBookMediaByAnswerId(initialBookMediaByAnswerId||{});return;
      }
      if(!user?.id||!bookProjectId)return;
      setStoriesLoading(true);setWorkError("");
      try {
        const result=await loadBookWork(supabaseClient,bookProjectId,recordPhotosEnabled);
        recordUrls=result.recordUrls;
        if(cancelled) {recordUrls.forEach(url=>URL.revokeObjectURL(url));return;}
        const {work,answers,mediaByAnswerId}=result;
        const frozen = work.confirmed_at ? await Promise.all((work.snapshot?.contributions || []).map(async item => ({
          id: item.id, responderName: item.responder_name, relationship: item.relationship,
          sourceUserQuestionId: item.source_question_id, question: item.question, body: item.body,
          photos: work.snapshot?.cover?.paper_layout?.version === PHOTO_FIRST_PAPER_LAYOUT
            ? (await Promise.all((item.photo_paths || []).slice(0, 10).map(async path => {
              const { data } = await supabaseClient.storage.from("memory-contributions").createSignedUrl(path, 3600);
              return data?.signedUrl ? { url: data.signedUrl } : null;
            }))).filter(Boolean) : []
        }))) : null;
        let included = frozen;
        if (!included) {
          const { data: contributionData, error: contributionError } = await supabaseClient.functions.invoke("story-request", {
            body: { action: "list_included", bookProjectId }
          });
          if (contributionError || !contributionData?.success) throw contributionError || Error("大切な人の語りを読み込めませんでした。");
          included = contributionData.contributions || [];
        }
        const sizes = work.confirmed_at ? {} : await measureBookPhotos(mediaByAnswerId);
        if(cancelled)return;
        setPaperPhotoSizes({...savedPaperLayout.current?.photoSizes,...sizes});
        setBookWork(work);setBookStories(answers);setBookContributions(included);setIncludedStoryIds(work.answer_ids);setBookMediaByAnswerId(mediaByAnswerId);
        setLoadedWorkProjectId(bookProjectId);
        if(work.snapshot?.cover) {
          setBookTitle(work.snapshot.cover.title||"");setBookSubtitle(work.snapshot.cover.subtitle||"");
          setBookFooterText(work.snapshot.cover.footer_text||"");
        }
      }catch(error){if(!cancelled)setWorkError(error.message||"作品を読み込めませんでした。");}
      finally{if(!cancelled)setStoriesLoading(false);}
    };
    load();return()=>{cancelled=true;recordUrls.forEach(url=>URL.revokeObjectURL(url));};
  },[supabaseClient,user?.id,bookProjectId,initialBookStories,initialBookMediaByAnswerId,workLoadAttempt,recordPhotosEnabled]);

  const handleCoverPhotoSelect = async draft => {
    if (readOnly) return;
    if (!draft?.url) return;
    const previousPhoto = coverPhoto;
    let nextPhoto = {
      ...draft,
      transform: normalizeCoverPhotoTransform(draft.transform),
      storagePath: draft.storagePath || null
    };
    let uploadedPath = null;

    try {
      setCoverPhotoSaving(true);
      if (draft.file && bookProjectId) {
        const contentType = draft.file.type || "image/jpeg";
        const rawExtension = String(draft.file.name || "").split(".").pop()?.toLowerCase();
        const extension = rawExtension && /^[a-z0-9]{2,5}$/.test(rawExtension)
          ? rawExtension
          : (contentType.includes("png") ? "png" : "jpg");
        const storagePath = `book-covers/${bookProjectId}/cover-${Date.now()}.${extension}`;
        const { error: uploadError } = await supabaseClient.storage
          .from("photos")
          .upload(storagePath, draft.file, { contentType, upsert: false });
        if (uploadError) throw uploadError;
        uploadedPath = storagePath;
        nextPhoto = { ...nextPhoto, storagePath, file: null };
      }

      await persistCoverSettings({ coverPhoto: nextPhoto, coverStyle: "print" });
      setCoverPhoto(nextPhoto);
      setPreviewLandscape(false);
      setCoverStyle("print");
      setCoverPhotoCorrectionOpen(false);
      setLandscapeOpen(false);

      if (previousPhoto?.storagePath
        && previousPhoto.storagePath !== nextPhoto.storagePath
        && previousPhoto.storagePath !== legacyPremiumPhotoPath.current) {
        const { error: removeError } = await supabaseClient.storage
          .from("photos")
          .remove([previousPhoto.storagePath]);
        if (removeError) console.warn("old cover photo cleanup error", removeError);
      }
      if (previousPhoto?.url?.startsWith("blob:") && previousPhoto.url !== nextPhoto.url) {
        try { URL.revokeObjectURL(previousPhoto.url); } catch (_error) {}
      }
    } catch (error) {
      console.error("cover photo save error", error);
      if (uploadedPath) {
        const { error: cleanupError } = await supabaseClient.storage.from("photos").remove([uploadedPath]);
        if (cleanupError) console.warn("failed cover photo cleanup error", cleanupError);
      }
      alert("表紙の写真を保存できませんでした。もう一度お試しください。");
    } finally {
      setCoverPhotoSaving(false);
    }
  };

  const applyLandscape = async () => {
    if (readOnly || landscapeSaving || coverPhotoSaving) return;
    setLandscapeSaving(true);
    try {
      const response = await fetch(landscape.url);
      if (!response.ok) throw new Error("Landscape unavailable");
      const file = new File([await response.blob()], "landscape.jpg", { type: "image/jpeg" });
      await handleCoverPhotoSelect({ file, url: landscape.url, name: landscape.label });
    } catch {
      setCoverSettingsSaveError("風景を読み込めませんでした。もう一度お試しください。");
    } finally {
      setLandscapeSaving(false);
    }
  };

  const clearCoverPhoto = async () => {
    if (readOnly) return;
    const previousPhoto = coverPhoto;
    try {
      setCoverPhotoSaving(true);
      await persistCoverSettings({ coverPhoto: null });
      setCoverPhoto(null);
      setCoverPhotoCorrectionOpen(false);
      if (previousPhoto?.storagePath && previousPhoto.storagePath !== legacyPremiumPhotoPath.current) {
        const { error } = await supabaseClient.storage.from("photos").remove([previousPhoto.storagePath]);
        if (error) console.warn("cover photo cleanup error", error);
      }
      if (previousPhoto?.url?.startsWith("blob:")) {
        try { URL.revokeObjectURL(previousPhoto.url); } catch (_error) {}
      }
    } catch (error) {
      console.error("cover photo remove error", error);
      alert("表紙の写真を外せませんでした。もう一度お試しください。");
    } finally {
      setCoverPhotoSaving(false);
    }
  };

  const updateShippingAddress = (key, value) => {
    setShippingAddress(current => ({ ...current, [key]: value }));
  };

  const shippingAddressComplete = [
    shippingAddress.recipient_name,
    shippingAddress.postal_code,
    shippingAddress.prefecture,
    shippingAddress.city,
    shippingAddress.line1
  ].every(value => String(value || "").trim());

  const reprintCount = standardExtraCopyCount + premiumCopyCount;
  const canSubmitOrder = !readOnly && !viewerOnly && !operatorWorkspace && mayPay && mayFinalize;
  const checkoutKey = bookProjectId && user?.id ? `${bookProjectId}:${user.id}` : null;
  const canCancelCheckout = canSubmitOrder && commerceV2Project && checkoutKey !== null && pendingCheckoutKey === checkoutKey;

  useEffect(() => {
    if (stepIndex !== 3 || !canSubmitOrder || !commerceV2Project || !checkoutKey || workSaving) return;
    let active = true;
    let request = 0;
    const refreshPendingCheckout = async () => {
      const sequence = ++request;
      try {
        const { data, error } = await supabaseClient.from("commerce_orders")
          .select("id")
          .eq("book_project_id", bookProjectId)
          .eq("purchaser_user_id", user.id)
          .eq("status", "checkout_pending")
          .contains("metadata", { order_kind: "initial_completion" })
          .not("stripe_checkout_session_id", "is", null)
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        if (active && sequence === request) setPendingCheckoutKey(data ? checkoutKey : null);
      } catch (error) {
        if (active && sequence === request) console.error("completion checkout status error", error);
      }
    };
    refreshPendingCheckout();
    window.addEventListener("focus", refreshPendingCheckout);
    return () => {
      active = false;
      window.removeEventListener("focus", refreshPendingCheckout);
    };
  }, [stepIndex, canSubmitOrder, commerceV2Project, checkoutKey, bookProjectId, user?.id, workSaving, supabaseClient]);

  const orderActionDisabled = !orderQuote || !shippingAddressComplete || Boolean(unconfirmedReprints) || workSaving || Boolean(workError) ||
    !bookWork || purchaseStatus === "starting" || purchaseStatus === "checking";

  const submitBookOrder = async () => {
    if (readOnly || operatorWorkspace || unconfirmedReprints || !mayPay || !shippingAddressComplete || !orderQuote || (!onPurchase && !commerceV2Project)
      || (commerceV2Project && !mayFinalize) || workSaving || workError || !bookWork) return;
    if (commerceV2Project) {
      if (!previewEdition || bookWork.confirmed_at || !window.confirm(
        Number(orderQuote.amount_total) > 0
          ? `紙面・装丁・お届け先を確認しましたか？次に${formatYen(orderQuote.amount_total)}のお支払い画面が開きます。`
          : "紙面・装丁・お届け先を確認しましたか？追加決済なしで注文を受け付けます。"
      )) return;
      setWorkSaving(true);
      setShowCheckoutCancelled(false);
      const checkoutWindow = Number(orderQuote.amount_total) > 0 ? prepareCheckoutWindow() : null;
      try {
        const cover = await persistCoverSettings({ paperLayout: paperSettings });
        // A retry must carry the same design as the prepared payment. The
        // cover row's save timestamp is bookkeeping, not part of that design.
        const { updated_at: _savedAt, ...designSnapshot } = cover;
        const selection=await saveSelection(includedStoryIds);
        await prepareRecordPhotos(selection.revision);
        const { data, error } = await supabaseClient.functions.invoke("create-commerce-v2-additional-checkout", {
          body: { action: "completion_checkout", projectId: bookProjectId,
            standardExtraCount: standardExtraCopyCount, premiumExtraCount: premiumCopyCount,
            expectedQuote: Object.fromEntries(Object.entries(orderQuote).filter(([key]) =>
              !["base_already_purchased", "configuration_total", "standard_reprint_catalog_amount", "premium_catalog_amount"].includes(key))),
            shippingAddress: normalizeBookShippingAddress(shippingAddress), designSnapshot,
            requestKey: crypto.randomUUID() }
        });
        if (error || !data?.success) throw error || new Error(data?.error || "完成手続きを開始できませんでした");
        if (data.completed) {
          setOrderCompleted(true);
          setStepIndex(2);
        } else if (data.url) {
          setPendingCheckoutKey(checkoutKey);
          if (checkoutWindow) checkoutWindow.location.replace(data.url);
          else window.location.assign(data.url);
        } else {
          throw new Error("決済画面を開けませんでした");
        }
      } catch (error) {
        closeCheckoutWindow(checkoutWindow);
        setCoverSettingsSaveError(await getFunctionInvokeErrorMessage(error,
          error?.message || "完成手続きを開始できませんでした"));
      } finally {
        setWorkSaving(false);
      }
      return;
    }
    const productionV2 = import.meta.env.VITE_BOOK_PRODUCTION_V2_ENABLED === "true";
    if(!bookWork.confirmed_at && !window.confirm(productionV2
      ? "現在の紙面を確認済みですか？決済を開始すると、この時点の内容を注文用に保存します。注文が成立した後、その内容で紙の本とWebブックを制作します。"
      : "選択した語りを、この紙ブックとWebブックの共通の収録内容として確定します。確定後は作品の内容を変更できません。ご本人が紙面を確認済みですか？"))return;
    setWorkSaving(true);
    setShowCheckoutCancelled(false);
    const noPaymentRequired = Number(orderQuote.amount_total || 0) === 0;
    const checkoutWindow = noPaymentRequired ? null : prepareCheckoutWindow();
    try {
      setCoverSettingsSaveError("");
      await persistCoverSettings({ paperLayout: paperSettings });
      if(!bookWork.confirmed_at) {
        const selection = await saveSelection(includedStoryIds);
        if (!productionV2) {
          const { data: confirmed, error } = await supabaseClient.rpc("confirm_book_work", {
            input_project_id: bookProjectId,
            input_expected_revision: selection.revision,
            input_subject_confirmed: true
          });
          if (error) throw error;
          setBookWork(confirmed);
        }
      }
      if (!productionV2) {
        const { data: publication, error: publishError } = await supabaseClient.functions.invoke("publish-voice-edition", {
          body: { action: "prepare", bookProjectId }
        });
        if (publishError || !publication?.success) throw publishError || Error(publication?.error || "Webブックを固定できませんでした");
      }
      const started = await onPurchase({
        orderType: "self",
        discountCode: orderDiscountCode,
        standardExtraCopyCount,
        premiumCopyCount,
        includeGiftPackage,
        shippingAddress,
        subjectConfirmed: true,
        bookProductionVersion: productionV2 ? 2 : 1,
        returnContext: "book_builder",
        checkoutWindow
      });
      if (noPaymentRequired && started) {
        setOrderCompleted(true);
      } else if (!started) {
        closeCheckoutWindow(checkoutWindow);
      }
    } catch (error) {
      closeCheckoutWindow(checkoutWindow);
      console.error("book order settings save error", error);
      setCoverSettingsSaveError(error.message || "注文内容を保存できませんでした。もう一度お試しください。");
    } finally {
      setWorkSaving(false);
    }
  };

  const releaseCompletionCheckout = async () => {
    if (!canCancelCheckout || workSaving) return;
    setWorkSaving(true);
    try {
      const { data, error } = await supabaseClient.functions.invoke("create-commerce-v2-additional-checkout", {
        body: { action: "completion_release", projectId: bookProjectId }
      });
      if (error || !data?.success) throw error || new Error(data?.error || "決済状態を確認できませんでした");
      setShowCheckoutCancelled(false);
      setPendingCheckoutKey(null);
      setCompletionReleaseKey(value => value + 1);
      setStepIndex(0);
    } catch (error) {
      setCoverSettingsSaveError(await getFunctionInvokeErrorMessage(error,
        error?.message || "決済の中止を確認できませんでした"));
    } finally {
      setWorkSaving(false);
    }
  };

  const includedStories = useMemo(() => [...bookStories]
    .filter(answer => includedStoryIds.includes(answer.id))
    .sort((a, b) => includedStoryIds.indexOf(a.id) - includedStoryIds.indexOf(b.id)),
  [bookStories, includedStoryIds]);

  const { title: displayedCoverTitle, subtitle: displayedCoverSubtitle,
    footerText: displayedCoverFooter } = displayedCoverPreview;
  const previewEdition = useMemo(() => includedStories.some(answer => (answer.meta_json?.book_story_edit ?? paperStoryEdits[answer.id])?.body?.trim() || getStoryBody(answer).trim()
      || (bookMediaByAnswerId[answer.id] || []).some(media => media.asset_type === 'photo'
        && media.url && media.meta_json?.book_layout?.placement !== 'excluded'))
    ? editionFromBookWork({
        title: displayedCoverTitle,
        subtitle: displayedCoverSubtitle,
        subjectName: project?.subject_name || project?.person_name || "",
        footerText: displayedCoverFooter,
        includeWebBookQr,
        answers: includedStories,
        contributions: bookContributions,
        questionForAnswer: getQuestionForAnswer,
        mediaByAnswerId: bookMediaByAnswerId,
        paper: bookWork?.confirmed_at
          ? bookWork.snapshot?.cover?.paper_layout || { version: LEGACY_PAPER_LAYOUT }
          : paperSettings
      })
    : null,
  [includedStories, bookContributions, displayedCoverTitle, displayedCoverSubtitle, displayedCoverFooter, includeWebBookQr,
    project?.subject_name, project?.person_name, bookMediaByAnswerId, bookWork?.confirmed_at, bookWork?.snapshot, questionSet, paperPhotoSizes, paperPhotoChoices, paperStoryEdits]);
  const previewPages = useMemo(() => previewEdition ? buildBookPages(previewEdition) : [], [previewEdition]);
  const paperStories = new Map((previewEdition?.stories ?? []).map((story, index) =>
    [story.id, { story, position: index + 1 }]));
  const storyGroups = [];
  const arrangedStories = [...bookStories].sort((a, b) => {
    const paperOrder = (paperStories.get(a.id)?.position ?? Infinity) - (paperStories.get(b.id)?.position ?? Infinity);
    if (paperOrder) return paperOrder;
    const ai = includedStoryIds.indexOf(a.id);
    const bi = includedStoryIds.indexOf(b.id);
    if (ai >= 0 && bi >= 0) return ai - bi;
    if (ai >= 0) return -1;
    if (bi >= 0) return 1;
    return Number(a.sequence_order || 0) - Number(b.sequence_order || 0);
  });
  for (const answer of arrangedStories) {
    const question = getQuestionForAnswer(answer) || {};
    const theme = paperStories.get(answer.id)?.story || resolveBookTheme(question, answer);
    const label = theme.themeLabel || question.theme_label || answer.meta_json?.theme_label || "その他の語り";
    const identity = theme.themeCode || label;
    const previous = storyGroups.at(-1);
    if (previous?.identity === identity) previous.stories.push(answer);
    else storyGroups.push({ key: answer.id, identity, label, stories: [answer] });
  }
  const choicesForPaperEdit = (edit, photos = edit.photos) => {
    const choice = paperPhotoChoices[edit.storyId] || {};
    const ids = photos.map(photo => photo.id);
    return {
      ...choice,
      variant: edit.variant,
      photoIds: ids,
      order: ids,
      hiddenIds: [...new Set([...(choice.hiddenIds || []), ...edit.sourceIds])].filter(id => !ids.includes(id)),
      printSizes: Object.fromEntries(photos.filter(photo => photo.printSize).map(photo => [photo.id, photo.printSize])),
      adjustments: Object.fromEntries(photos.filter(photo => photo.adjustment).map(photo => [photo.id, photo.adjustment])),
      captions: Object.fromEntries(photos
        .map(photo => [photo.id, photo.bookCaption?.trim() ?? choice.captions?.[photo.id]])
        .filter(([, caption]) => typeof caption === "string"))
    };
  };
  // Reflow the proof only on returning to the page, never during Japanese composition.
  const proofDraft = reading ? null : paperStoryDraft;
  const editedEdition = useMemo(() => {
    if ((!paperEdit && !proofDraft) || !previewEdition) return previewEdition;
    return {
      ...previewEdition,
      stories: previewEdition.stories.map(story => {
        if (story.id === proofDraft?.id) story = { ...story,
          question: proofDraft.question.trim() || story.question, body: proofDraft.body.trim() || story.body };
        if (story.id !== paperEdit?.storyId) return story;
        return { ...story, checkPrintSizes:true, photos: paperEdit.photos, photoLayout: choicesForPaperEdit(paperEdit) };
      })
    };
  }, [paperEdit, previewEdition, paperPhotoChoices, proofDraft]);
  const shownPaperPages = useMemo(() => editedEdition === previewEdition ? previewPages
    : buildBookPages(editedEdition), [editedEdition, previewEdition, previewPages]);
  const photoQualityByStory = useMemo(() => {
    const byStory = new Map();
    for (const page of shownPaperPages) {
      if (!page.photoPage) continue;
      const byPhoto = byStory.get(page.storyId) ?? new Map();
      for (const figure of page.photoPage.figures) {
        const quality = paperPhotoQuality(figure);
        byPhoto.set(figure.photo.id, quality && {...quality, resizable:figure.resizable});
      }
      byStory.set(page.storyId, byPhoto);
    }
    return byStory;
  }, [shownPaperPages]);
  const editStory = editedEdition?.stories.find(story => story.id === paperEdit?.storyId);
  const paperPhotoStories = previewEdition?.stories || [];

  const finishingFrame = useRef(null);
  const paperSettingsRef = useRef(null);
  useEffect(() => {
    if (stepIndex !== 2) return;
    if (paperSettingsRef.current) paperSettingsRef.current.scrollTop = 0;
    if (stepPanelRef.current) stepPanelRef.current.scrollTop = 0;
  }, [stepIndex, paperEditView, reading, Boolean(paperEdit)]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const frame = finishingFrame.current;
    if (!frame || !viewport || !paperEditing) return;
    const fit = () => {
      if (viewport.scale !== 1 || window.innerWidth >= 1040) {
        frame.style.height = frame.style.top = "";
        return;
      }
      const header = frame.closest(".family-supporter-frame, .app-container--supported-story")
        ?.querySelector(".family-supporter-context");
      const top = Math.max(viewport.offsetTop, header?.getBoundingClientRect().bottom || 0);
      frame.style.height = (viewport.height + viewport.offsetTop - top) + "px";
      frame.style.top = top + "px";
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      frame.style.height = frame.style.top = "";
    };
  }, [paperEditing]);
  const [spread,setSpread] = useState({});
  const [visibleStory, setVisibleStory] = useState(null);
  const [jump, setJump] = useState(0);
  const voicePlayer = useRef(null);

  const [voiceId, setVoiceId] = useState(null);
  const [continuousVoice, setContinuousVoice] = useState(false);
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [indexCollapsed, setIndexCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileIndex, setMobileIndex] = useState(() => window.matchMedia("(max-width: 1039px)").matches);
  useEffect(() => {
    const screen = window.matchMedia("(max-width: 1039px)");
    const update = () => {setMobileIndex(screen.matches); setDrawerOpen(false);};
    screen.addEventListener("change", update);
    return () => screen.removeEventListener("change", update);
  }, []);
  const indexVisible = mobileIndex ? drawerOpen : !indexCollapsed;
  const voiceQueue = useMemo(() => paperVoiceQueue(paperPhotoStories, bookMediaByAnswerId),
    [paperPhotoStories, bookMediaByAnswerId]);
  const voiceIndex = voiceQueue.findIndex(item => item.id === voiceId);
  const closeVoice = () => {
    setVoicePlaying(false);
    setVoiceId(null);
    setContinuousVoice(false);
  };
  useEffect(() => {
    if (stepIndex !== 2 || voiceIndex < 0) closeVoice();
  }, [stepIndex, voiceIndex]);
  useEffect(() => {
    if (!paperStoryDraft && !paperPhotoChanged) return;
    const warn = event => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [Boolean(paperStoryDraft), paperPhotoChanged]);
  const readingStory = paperPhotoStories.find(s => s.id === (paperStoryDraft?.id || paperEdit?.storyId || visibleStory || voiceId)) || paperPhotoStories[0];
  const showStory = id => {
    if (paperEditing) return;
    setPaperPhotoFocus(id);
    setVisibleStory(id);
    setJump(n => n+1);
    setPaperEditView("paper");
  };
  const chooseVoice = (id, continuous) => {
    setContinuousVoice(continuous);
    setVoiceId(id);
    if (!paperEditing && !paperEdit && !workSaving) showStory(id);
  };
  const resolveVoice = async path => {
    const { data, error } = await supabaseClient.storage.from("audio").createSignedUrl(path, 3600);
    if (error || !data?.signedUrl) throw error || new Error("音声を読み込めませんでした。");
    return data.signedUrl;
  };
  const paperPhotoGroups = paperPhotoStories.reduce((groups, story) => {
    const theme = story.themeLabel || "その他の語り";
    if (!groups.has(theme)) groups.set(theme, []);
    groups.get(theme).push(story);
    return groups;
  }, new Map());
  const paperPhotoPage = paperEdit && shownPaperPages.find(page => page.storyId === paperEdit.storyId
    && page.photoPage?.figures.some(({photo}) => photo.id === paperEdit.selectedId))?.pageNumber;
  const canEditPaperPhotos = !viewerOnly && !readOnly && !completedBook && coverSettingsReady && Boolean(bookProjectId || operatorDraft?.savePaper);
  const paperPhotoUrl = photo => loadedPhotoPreviews.get(photo.url) || photo.paperPreviewUrl || photo.url;
  const editVariants = (() => {
    if (!editStory) return {};
    const references = editedEdition.contributions.filter(item => item.sourceUserQuestionId
      && item.sourceUserQuestionId === editStory.sourceUserQuestionId).length;
    const profile = bookPrintProfile(editedEdition);
    const bottom = references ? Math.max(profile.bodyBottomMm, 27 + references * 4.25) : profile.bodyBottomMm;
    return planBookStoryPhotos(editStory, { ...profile, photoDefaults: true, alignedOpening: true }, bottom);
  })();
  const startPaperPhotoEditor = story => {
    if (workSaving || paperAdding || (paperStoryDraft && paperStoryDraft.id !== story.id)) return;
    setReading(false);
    setPaperEditError("");
    setVisibleStory(story.id);
    setPaperPhotoFocus(story.id);
    if (paperEdit?.storyId === story.id) { setPaperEditView("editor"); return; }
    if (paperPhotoChanged) return;
    const photos = story.photos ?? [];
    const variant = selectedBookPhotoLayout(story, planBookStoryPhotos(story, { ...bookPrintProfile(previewEdition), photoDefaults: true, alignedOpening: true }), true, true);
    setPaperEdit({ storyId: story.id, photos, savedPhotos: photos, sourceIds: photos.map(photo => photo.id),
      variant, savedVariant: variant, selectedId: photos[0]?.id });
    setPaperPhotoFocus(story.id);
    setPaperPhotoPanel("adjust");
    setPaperPhotoNotice("");
    setPaperEditView("editor");
  };
  const resetPaperPhotos = () => {
    paperDiscardDialog.current?.close();
    setPaperPickingRecords(false);
    setPaperEdit(current => ({...current, resetCount:(current.resetCount||0)+1, photos:current.savedPhotos, variant:current.savedVariant,
      selectedId:current.savedPhotos[0]?.id}));
    setPaperPhotoPanel("adjust");
    setPaperEditError("");
    setPaperPhotoNotice("変更を破棄しました。");
    setPaperEditView("editor");
  };
  const canEditPaperStory = !supabaseClient.operator || supabaseClient.operator === "studio";
  const showText = story => {
    if (!story || workSaving || paperAdding || (paperEditing && story.id !== readingStory.id)) return;
    setVisibleStory(story.id);
    setPaperPhotoFocus(story.id);
    setReading(true);
    setPaperEditView("paper");
  };
  const wideEditor = stepIndex === 2 && canEditPaperPhotos && Boolean(readingStory);
  const photoMode = Boolean(paperEdit && paperEditView === "editor" && !reading);
  const [pendingMove,setPendingMove]=useState(null);
  const moveDialog=useRef(null);
  const switchPaperMode = (mode, story = readingStory) => {
    if(!story || workSaving || paperAdding || paperPickingRecords) return;
    if(paperStoryDraft || paperPhotoChanged){
      if(story.id===readingStory.id && mode===(reading?"text":photoMode?"photos":"proof")) return;
      setPendingMove({mode,id:story.id,kind:paperPhotoChanged?"写真":"文章"});
      return;
    }
    if(paperPhotoPanel==="add" && !paperAdding) setPaperPhotoPanel("adjust");
    if (!story || workSaving || paperAdding || (paperEditing && story.id !== readingStory.id)) return;
    if (mode === "photos") return startPaperPhotoEditor(story);
    if (!paperPhotoChanged) setPaperEdit(null);
    if (mode === "text") return showText(story);
    setReading(false);
    setPaperEditView("paper");
    setPaperPhotoFocus(story.id);
    setVisibleStory(story.id);
    setJump(n=>n+1);
  };
  useEffect(()=>{
    if(!pendingMove) return;
    if(!pendingMove.ready){
      if(!moveDialog.current.open) moveDialog.current.showModal();
      return;
    }
    if(workSaving || paperPhotoChanged || paperStoryDraft) return;
    moveDialog.current.close();
    setPendingMove(null);
    switchPaperMode(pendingMove.mode, paperPhotoStories.find(story=>story.id===pendingMove.id));
  },[pendingMove,workSaving,paperPhotoChanged,paperStoryDraft]);
  const cancelMove=()=>{moveDialog.current.close(); setPendingMove(null)};
  const finishMove=async save=>{
    if(workSaving || workSaveLock.current) return;
    if(save){
      const ok=await (paperPhotoChanged ? savePaperEdit() : savePaperStory());
      if(!ok){setPendingMove(prev=>prev && {...prev,failed:true});return;}
    }else if(paperPhotoChanged) resetPaperPhotos();
    else {setPaperStoryDraft(null);setTextError("")}
    setPendingMove(prev=>prev && {...prev,ready:true});
  };
  const changeText = patch => {
    if (!canEditPaperPhotos || !canEditPaperStory || workSaving) return;
    const {id, question, body} = readingStory;
    const baseline = bookStories.find(answer=>answer.id === id)?.meta_json?.book_story_edit ?? paperStoryEdits[id] ?? null;
    setTextError("");
    setPaperPhotoFocus(id);
    setPaperStoryDraft(previous => {
      const initial = {id, question, body, includeAudio: baseline?.includeAudio !== false, baseline};
      const next = {...(previous || initial), ...patch};
      return next.body === body && next.question === question && next.includeAudio === initial.includeAudio ? null : {...next,dirty:true};
    });
  };
  const savePaperStory = async () => {
    if (!paperStoryDraft || readOnly || viewerOnly || completedBook || workSaveLock.current) return;
    const { id, question, body, includeAudio } = paperStoryDraft;
    const edit = { question: question.trim(), body: body.trim(), includeAudio };
    if (!edit.question || !edit.body || edit.question.length > 200 || edit.body.length > 20000) return;
    workSaveLock.current = true;
    setWorkSaving(true);
    setTextError("");
    try {
      if (operatorDraft?.savePaper) {
        const storyEdits = { ...paperStoryEdits, [id]:edit };
        await operatorDraft.savePaper({ ...paperSettings, storyEdits });
        setPaperStoryEdits(storyEdits);
      } else if (supabaseClient.operator === "studio") {
        // The pre-handoff draft is stored in the private studio workspace.
        const { data: cover, error } = await supabaseClient.from("book_cover_settings")
          .select("paper_layout").eq("book_project_id", bookProjectId).maybeSingle();
        if (error) throw error;
        const layout = cover?.paper_layout || {};
        const saved = layout.storyEdits?.[id];
        const previous = paperStoryDraft.baseline;
        if (saved?.question !== previous?.question || saved?.body !== previous?.body || saved?.includeAudio !== previous?.includeAudio) {
          throw new Error("この語りが別の画面で更新されました。BOOKを開き直してください。");
        }
        const storyEdits = { ...layout.storyEdits, [id]: edit };
        const paperLayout = { ...layout, storyEdits };
        const { error: saveError } = await supabaseClient.from("book_cover_settings").upsert({
          book_project_id: bookProjectId, title: bookTitle, paper_layout: paperLayout,
          updated_at: new Date().toISOString()
        }, { onConflict: "book_project_id" }).select("paper_layout").single();
        if (saveError) throw saveError;
        savedPaperLayout.current = paperLayout;
        setPaperStoryEdits(storyEdits);
      } else {
        const { data, error } = await supabaseClient.rpc("save_book_paper_story", {
          p: bookProjectId, target: id, change: edit, expected: paperStoryDraft.baseline
        });
        if (error) throw error;
        setBookStories(current => current.map(answer => answer.id === id
          ? { ...answer, meta_json: { ...answer.meta_json, book_story_edit: data } } : answer));
      }
      setPaperStoryDraft(null);
      if (reading) setPaperEditView("paper");
      return true;
    } catch (error) {
      setTextError(error.message || "語りを保存できませんでした。");
    } finally {
      workSaveLock.current = false;
      setWorkSaving(false);
    }
  };
  const addPaperFiles = async (files, records = []) => {
    if (!paperEdit || workSaveLock.current || paperAdding || !files.length) return;
    if (paperEdit.photos.length + files.length > STORY_PHOTO_LIMIT) {
      setPaperEditError(storyPhotoLimitMessage);
      return;
    }
    setPaperAdding(true);
    setPaperEditError("");
    const photos = [];
    try {
      for (const [index,file] of files.entries()) {
        if (!file.type.startsWith("image/") || file.size > 25_000_000 || !file.size) throw Error("25MB以下の画像を選んでください。");
        const bitmap = await createImageBitmap(file);
        const { width, height } = bitmap;
        let paperPreviewUrl;
        try { paperPreviewUrl = await inlineBookPhotoPreview(file, bitmap); }
        finally { bitmap.close(); }
        const url = URL.createObjectURL(file);
        paperLocalUrls.current.push(url);
        photos.push({ id: crypto.randomUUID(), url, paperPreviewUrl, width, height, file, record: records[index], caption: records[index]?.caption || "" });
      }
      setPaperEdit(current => current?.storyId === paperEdit.storyId
        ? { ...current, variant: current.variant==="stacked" ? "stacked" : undefined,
          photos: [...current.photos, ...photos].map(p=>current.photos.length+photos.length>1 && !p.printSize && !current.savedPhotos.some(old=>old.id===p.id && current.savedPhotos.length>1)
            ? {...p,printSize:"auto"} : p), selectedId: photos[0].id } : current);
      setPaperPhotoPanel("adjust");
      return photos[0].id;
    } catch (error) {
      setPaperEditError(error.message || "写真を開けませんでした。");
    } finally {
      setPaperAdding(false);
    }
  };
  const savePaperEdit = async () => {
    if (!paperPhotoChanged || workSaveLock.current || workSaving || paperAdding || !canEditPaperPhotos) return;
    const storyId = paperEdit.storyId;
    const answer = includedStories.find(item => item.id === storyId);
    workSaveLock.current = true;
    setWorkSaving(true);
    setPaperEditError("");
    try {
      const pending = paperEdit.photos.filter(photo => photo.file);
      const retained = paperEdit.photos.filter(photo => !photo.file);
      if (!operatorDraft?.savePaper && pending.length && paperEdit.sourceIds.some(id => !retained.some(photo => photo.id === id))) {
        // Persist the chosen removals before adding replacements. The originals
        // are retained and the server counts only photos still in the BOOK.
        const choices = { ...paperPhotoChoices, [storyId]: choicesForPaperEdit(paperEdit, retained) };
        await persistCoverSettings({ paperOnly:true, paperLayout:{ ...paperSettings, choices } });
        setPaperPhotoChoices(choices);
      }
      const photos = [];
      const uploadedMedia = [];
      let selectedId = paperEdit.selectedId;
      for (const photo of paperEdit.photos) {
        if (!photo.file) { photos.push(photo); continue; }
        let saved = stagedPaperPhotos.current.get(photo.id);
        if (!saved) {
          if (operatorDraft?.savePaper) {
            saved = await operatorDraft.uploadPaperPhoto(storyId, photo.file);
          } else if (photo.record && !supabaseClient.operator) {
            const { data, error } = await supabaseClient.rpc("add_book_record_photo", { input_answer: storyId, input_asset: photo.record.id });
            if (error || !data) throw error || Error("記録の写真を保存できませんでした。");
            saved = { id: data, asset_type:"photo", url:photo.url, paperPreviewUrl:photo.paperPreviewUrl, recordReference:true, recordAssetId:photo.record.id, caption:photo.caption };
          } else if (supabaseClient.attachMedia) {
            const result = await supabaseClient.attachMedia(storyId, photo.file);
            const { path, id: attachedId } = attachedPaperPhoto(result, storyId);
            if (!path) throw Error("追加した写真を確認できませんでした。");
            const { data, error } = await supabaseClient.storage.from("photos").createSignedUrl(path, 3600);
            if (error || !data?.signedUrl) throw error || Error("写真を開けませんでした。");
            let mediaId = attachedId;
            if (!mediaId && !result.doc) {
              const lookup = await supabaseClient.from("media_assets").select("id").eq("answer_id",storyId).eq("storage_path",path).single();
              if (lookup.error || !lookup.data?.id) throw lookup.error || Error("追加した写真を確認できませんでした。");
              mediaId = lookup.data.id;
            }
            saved = { id:mediaId || path, storage_path:path, asset_type:"photo", url:data.signedUrl, caption:photo.caption };
          } else {
            const canvas = document.createElement("canvas");
            const bitmap = await createImageBitmap(photo.file);
            canvas.width = bitmap.width; canvas.height = bitmap.height;
            const context = canvas.getContext("2d");
            context.fillStyle = "#fff"; context.fillRect(0,0,canvas.width,canvas.height); context.drawImage(bitmap,0,0);
            bitmap.close();
            const jpeg = await canvasToBlob(canvas);
            const adapter = new BookAnswerPhotoDraft({client:supabaseClient,userId:user.id,projectId:bookProjectId,questionId:answer?.user_question_id});
            const { path } = await adapter.attachToAnswer(jpeg,storyId,photos.length);
            const lookup = await supabaseClient.from("media_assets").select("id").eq("answer_id",storyId).eq("storage_path",path).single();
            const signed = await supabaseClient.storage.from("photos").createSignedUrl(path,3600);
            if (lookup.error || signed.error || !signed.data?.signedUrl) throw lookup.error || signed.error || Error("追加した写真を確認できませんでした。");
            saved = { id:lookup.data.id, storage_path:path, asset_type:"photo", url:signed.data.signedUrl };
          }
          stagedPaperPhotos.current.set(photo.id, saved);
        }
        uploadedMedia.push(saved);
        if (selectedId === photo.id) selectedId = saved.id;
        photos.push({ ...photo, url: saved.url, id:saved.id, storage_path:saved.storage_path, file:undefined });
      }
      if (new Set(photos.map(p => p.id)).size !== photos.length) throw Error("写真を区別できないため、保存を中止しました。");
      const variant = selectedBookPhotoLayout(editStory, editVariants, true, true);
      const choices = { ...paperPhotoChoices, [storyId]: choicesForPaperEdit({ ...paperEdit, variant }, photos) };
      const sizes = { ...paperPhotoSizes };
      for (const photo of photos) {
        const uploaded = uploadedMedia.find(item => item.id === photo.id)?.addition?.photo;
        const dimensions = bookPhotoDimensions(uploaded?.width ?? photo.width, uploaded?.height ?? photo.height);
        if (dimensions) sizes[photo.id] = dimensions;
      }
      const layout = { ...paperSettings, choices, photoSizes:sizes };
      if (operatorDraft?.savePaper) {
        await operatorDraft.savePaper(layout, uploadedMedia.map(item => item.addition));
      } else {
        await persistCoverSettings({ paperOnly:true, paperLayout: layout });
      }
      setBookMediaByAnswerId(current => ({ ...current, [storyId]: [...(current[storyId] || []), ...uploadedMedia] }));
      setPaperPhotoSizes(sizes);
      setPaperPhotoChoices(choices);
      for (const photo of paperEdit.photos) stagedPaperPhotos.current.delete(photo.id);
      setPaperEdit({ ...paperEdit, photos, savedPhotos: photos, variant, savedVariant: variant,
        sourceIds: photos.map(photo => photo.id), selectedId });
      setPaperPhotoNotice("写真の編集を確定しました。");
      return true;
    } catch (error) {
      setPaperEditError(error.message || "写真の編集を保存できませんでした。");
    } finally {
      workSaveLock.current = false;
      setWorkSaving(false);
    }
  };
  const previewPrintHtml = useMemo(() => {
    if (!editedEdition || (!paperPreviewOpen && stepIndex !== 2)) return "";
    const urls = new Map(loadedPhotoPreviews);
    for (const item of [...Object.values(bookMediaByAnswerId).flat(), ...(paperEdit?.photos || [])]) {
      if (item.url?.startsWith("blob:") && item.paperPreviewUrl) urls.set(item.url, item.paperPreviewUrl);
    }
    return renderBookPrintHtml(editedEdition, {allowPreviewImages:true}).replace(
      /src="((?:https:\/\/|blob:)[^"]+)"/g,
      (attribute, url) => {
        const preview = urls.get(url.replaceAll("&amp;", "&"));
        return preview ? `src="${preview}"` : attribute;
      }
    );
  }, [editedEdition, paperPreviewOpen, stepIndex, bookMediaByAnswerId, paperEdit, loadedPhotoPreviews]);

  const canDownloadDraftPdf = Boolean(bookProjectId) && !readOnly && import.meta.env.VITE_BOOK_PDF_ENABLED === "true"
    && (!supabaseClient.operator || supabaseClient.canDownloadDraftBookPdf);
  const openPaperPreview = () => { setPaperPreviewStoryId(null); setPaperPreviewOpen(true); };

  const downloadDraftPdf = async () => {
    if (!canDownloadDraftPdf || !previewEdition || !bookProjectId || paperEditing || draftPdfStatus === "loading") return;
    setDraftPdfStatus("loading");
    setDraftPdfError("");
    try {
      const { data, error } = await supabaseClient.functions.invoke("book-pdf", {
        body: { projectId: bookProjectId, edition: previewEdition }
      });
      if (error) throw new Error(await getFunctionInvokeErrorMessage(error, "PDFを作成できませんでした。"));
      const savePdf = supabaseClient.saveDraftBookPdf ?? saveDraftBookPdf;
      savePdf(data);
    } catch (error) {
      setDraftPdfError(error.message || "PDFを作成できませんでした。");
    } finally {
      setDraftPdfStatus("idle");
    }
  };

  const renderPaperViewer = inline => (<BookPaperViewer
        inline={inline}
        open={inline || paperPreviewOpen}
        printHtml={previewPrintHtml}
        pages={shownPaperPages}
        proof={inline && !photoMode && !reading && !adminPreviewClient && !operatorDraft && !viewerOnly
          && !readOnly && project?.interviewReleased && project.id===bookProjectId
          ? {client:supabaseClient,pid:bookProjectId,stories:paperPhotoStories}:null}
        jump={inline ? jump : 0}
        onSpread={inline && !reading ? setSpread : undefined}
        onVisibleStory={inline && !reading && !paperEditing && !photoMode ? setVisibleStory : undefined}
        initialStoryId={inline ? paperPhotoFocus : paperPreviewStoryId}
        initialPageNumber={inline ? paperPhotoPage : null}
        startAtPhoto={inline && Boolean(paperEdit)}
        toolbarAction={inline && <button type="button" className="book-finishing__text-action"
          disabled={paperEditing || workSaving} onClick={() => setStepIndex(1)}>目次</button>}
        onClose={() => setPaperPreviewOpen(false)}
        onDownload={canDownloadDraftPdf ? downloadDraftPdf : null}
        onPreviewStories={loadPreviewStories}
        editingStory={paperStoryDraft?.id}
        editingPhotos={paperEdit?.storyId}
        downloading={draftPdfStatus === "loading"}
        downloadError={draftPdfError}
      />);
  const firstStandardReprint = {color: newStandardReprintColor(printCoverColor), count: 0};
  const addStandardReprint = () => {
    setStandardReprints(current => {
      const rows = current.length ? current : [firstStandardReprint];
      const available = STANDARD_REPRINT_COLORS.find(color => !rows.some(row => row.color === color.value));
      return available ? [...rows, {color: available.value, count: 0}] : rows;
    });
  };
  const updateStandardReprint = (index, changes) => {
    setStandardReprints(current => (current.length ? current : [firstStandardReprint]).map(
      (row, rowIndex) => rowIndex === index ? {...row, ...changes} : row
    ));
  };

  // A pending work request is not a read-only BOOK. Wait before rendering
  // steps or the cover so neither flashes in its provisional state.
  if (bookProjectId && (loadedWorkProjectId !== bookProjectId || !coverSettingsReady)) {
    if (workError && !bookWork) return <BookLoading message="BOOKを読み込めませんでした。"
      onRetry={() => { setWorkError(""); setWorkLoadAttempt(attempt => attempt + 1); }} onBack={onBack}/>;
    return <BookLoading/>;
  }
  if (finishedBookHref && bookWork?.confirmed_at && !showOrderReceipt) return <BookLoading/>;

  if (!readOnly && productionJob?.webBookPublished) {
    return <div className="fixed inset-0 max-w-[760px] mx-auto bg-[#0f172a] px-6 py-12 text-white">
      <button type="button" onClick={onBack} className="text-sm text-white/70">← 物語ホームへ</button>
      <div className="mt-24 text-center">
        <h1 className="text-xl text-narrative">Webブックが公開されました</h1>
        <p className="mt-5 text-sm leading-loose text-white/65">完成したBOOKは本棚からご覧いただけます。</p>
        <a href={finishedBookHref || '/app?tab=books'} className="btn-quiet mt-8 inline-block rounded-full bg-white/10 px-8 py-4">本棚で見る</a>
      </div>
    </div>;
  }

  return (
    <div ref={finishingFrame} className={`book-finishing book-user-light fixed inset-0 flex flex-col overflow-hidden ${stepIndex === 0 ? "book-finishing--compact-cover" : stepIndex === 2 ? "book-finishing--paper-check" : ""}`}>
      {!readOnly && !viewerOnly && (
        <CoverPhotoCorrectionFlow
          open={coverPhotoCorrectionOpen}
          photo={coverPhoto}
          recordPhotos={recordPhotoStore}
          renderRecordPicker={renderRecordPicker}
          onClose={() => setCoverPhotoCorrectionOpen(false)}
          onComplete={handleCoverPhotoSelect}
          onRemove={clearCoverPhoto}
          busy={coverPhotoSaving}
        />
      )}
      <header className="book-finishing__header">
        <div className="book-finishing__stage-heading book-finishing__width">
          <button type="button" disabled={paperEditing} onClick={onBack} aria-label="BOOKホームへ" title="BOOKホームへ" className="book-finishing__back">
            <ChevronLeft size={19} aria-hidden="true" />
          </button>
          {wideEditor ? <div className="wide-switch" role="group" aria-label="紙面の表示">
            <button type="button" className="story-index-toggle" aria-expanded={indexVisible}
              aria-label={indexVisible ? "語り一覧をたたむ" : "語り一覧を開く"}
              onClick={()=>mobileIndex ? setDrawerOpen(true) : setIndexCollapsed(value=>!value)}>
              <ListIcon size={18}/>{indexVisible ? "一覧をたたむ" : "語り一覧"}
            </button>
            <div className="wide-tabs">
              {[["proof","紙面",!reading && !photoMode,false,BookOpen],
                ["text","編集",reading,paperStoryDraft,Pencil],
                ["photos","写真",photoMode,paperPhotoChanged,ImageIcon]].map(([mode,label,active,dirty,Icon])=>
                <button key={mode} type="button" aria-label={mode==="proof" ? "紙面確認" : label} aria-pressed={active} disabled={workSaving || paperAdding}
                  onClick={()=>switchPaperMode(mode)}><Icon size={17} aria-hidden="true" style={{display:"inline-block",verticalAlign:"-0.18em",marginRight:4}}/>{label}{dirty && <span className="edit-dot" aria-hidden="true"/>}</button>)}
            </div>
          </div> : <h1>BOOKを仕上げる</h1>}
          <nav className="book-finishing__steps" aria-label="BOOKを仕上げる工程">
            {steps.map(([index, label], position) => (
              <button key={index} type="button" data-admin-read-action disabled={paperEditing}
                onClick={() => setStepIndex(index)} aria-current={(stepIndex === 1 ? 2 : stepIndex) === index ? "step" : undefined}>
                <span aria-hidden="true">{position + 1}</span>{label}
              </button>
            ))}
          </nav>
          <div className="book-finishing__heading-actions">
            {(viewerOnly || readOnly) && <span className="book-finishing__read-only">閲覧専用</span>}
            {!readOnly && operatorDraft?.save && <button type="button" className="book-finishing__control"
              disabled={paperEditing || workSaving} onClick={()=>operatorDraft.save({title:bookTitle,subtitle:bookSubtitle,footerText:bookFooterText,color:printCoverColor,cover:coverPhoto,ids:includedStoryIds,choices:paperPhotoChoices})}>下書き保存</button>}
            {stepIndex !== 2 && previewEdition && <button type="button" onClick={openPaperPreview} className="book-finishing__proof"
              aria-label="現在の紙面プレビューを開く" title="紙面プレビュー">
              <BookOpen size={17} aria-hidden="true" />
              <span>紙面プレビュー</span>
            </button>}
          </div>
        </div>
      </header>

      {paperPreviewOpen && previewEdition && renderPaperViewer(false)}
      <dialog ref={bindingVideoDialog} className="book-finishing__binding-video"
        aria-labelledby="book-binding-video-title" onClose={() => setBindingVideoOpen(false)}>
        <div className="book-finishing__binding-video-header">
          <h2 id="book-binding-video-title">冊子の実物を見る</h2>
          <button type="button" className="book-finishing__control" data-admin-read-action
            onClick={() => bindingVideoDialog.current.close()}>閉じる</button>
        </div>
        {bindingVideoOpen && <video playsInline controls autoPlay preload="none"
          aria-label="スタンダード冊子とプレミアム冊子の実物を比較"
          poster="/assets/product-plan-comparison-fallback.jpg"
          src="/assets/product-plan-comparison.mp4" />}
      </dialog>

      <div ref={stepPanelRef} className="book-finishing__scroll flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain">
        <section className="book-finishing__width book-finishing__content" aria-label={stepLabel}>
        {stepIndex === 0 && (
          <div className="book-finishing__cover-step">
            <div className="book-finishing__cover-layout">
              <div className="book-finishing__cover-actions">
                <div className="book-finishing__cover-switch" role="group" aria-label="冊子を見比べる">
                  {["standard", "premium"].map(edition => <button type="button" key={edition} data-admin-read-action
                    className="book-finishing__control" aria-pressed={shownCover === edition}
                    aria-label={`${coverNames[edition]}${purchasedCover === edition ? " 申込み済み" : ""}`}
                    onClick={() => setSelectedCover(edition)}>
                    <span>{coverNames[edition].slice(0, -2)}<span className="book-finishing__edition-suffix">冊子</span></span>
                    {purchasedCover === edition && <small>申込み済み</small>}
                  </button>)}
                </div>
                <div className="book-finishing__cover-notes">
                  <button type="button" className="book-finishing__control book-finishing__binding-video-trigger" data-admin-read-action
                    aria-haspopup="dialog" onClick={() => {
                      bindingVideoDialog.current.showModal();
                      setBindingVideoOpen(true);
                    }}>
                    <Play size={16} aria-hidden="true" />動画で実物を見る
                  </button>
                  <p className="book-finishing__cover-hint" aria-hidden={shownCover === purchasedCover}
                    style={{ visibility: shownCover === purchasedCover ? "hidden" : "visible" }}>注文で増刷できます</p>
                </div>
              </div>
              <div className="book-finishing__cover-stage">
                <div className="book-finishing__cover-copy" aria-live="polite">
                  <strong>{editionCoverCopy[shownCover][0]}</strong>
                  <span>{editionCoverCopy[shownCover][1]}</span>
                </div>
                <div className="book-finishing__cover" aria-label={`${coverNames[shownCover]}の完成イメージ`}>
                  <BookCoverPreview {...displayedCoverPreview} sharedWebCover={!showingPremium} priority />
                  {pendingCover && !showingPremium && !previewLandscape && <div role="status" style={{position:"relative", zIndex:1, textAlign:"center"}}>
                    {coverFailed ? <button type="button" data-admin-read-action className="book-finishing__control"
                      onClick={() => retryCover(n => n + 1)}>表紙写真を再読み込み</button> : "表紙写真を読み込み中…"}
                  </div>}
                </div>
              </div>
              {!viewerOnly && <div className="glass-card book-finishing__cover-settings">
                <div className="book-finishing__cover-settings-heading">
                  <h2 className="book-finishing__heading">表紙の文字</h2>
                  {!readOnly && <button type="button" className="book-finishing__control" aria-haspopup="dialog"
                    onClick={() => {
                      setCoverSuggestionPickerOpen(true);
                      if (!coverSuggestionRequestedRef.current) {
                        coverSuggestionRequestedRef.current = true;
                        generateCoverSuggestions();
                      }
                    }}>おすすめから選ぶ</button>}
                </div>
                <fieldset disabled={readOnly} className="book-finishing__title-fields">
                  <label>タイトル
                    <textarea rows={2} value={displayedCoverTitle} className="quiet-input"
                      onChange={event => setDisplayedCoverTitle(event.target.value.replace(/\n/g, " "))} />
                  </label>
                  <label>サブタイトル
                    <textarea rows={2} value={displayedCoverSubtitle} className="quiet-input"
                      placeholder="任意" onChange={event => setDisplayedCoverSubtitle(event.target.value.replace(/\n/g, " "))} />
                  </label>
                  <label>表紙下部の一行
                    <textarea rows={2} value={displayedCoverFooter} className="quiet-input"
                      placeholder="任意" maxLength={30} onChange={event => setDisplayedCoverFooter(event.target.value.replace(/\n/g, " "))} />
                  </label>
                </fieldset>
                {!showingPremium && <div className="book-finishing__cover-colors">
                  <p>表紙の色 <span>{standardReprintColor(displayedStandardColor).label}</span></p>
                  <div className="book-finishing__compare-colors" role="group" aria-label="スタンダード冊子の表紙色">
                    {colors.map(color => <button type="button" key={color.value} className="book-finishing__control"
                      aria-label={color.label} aria-pressed={displayedStandardColor === color.value}
                      disabled={readOnly && purchasedCover === "standard"} onClick={() => {
                        if (readOnly) setComparisonStandardColor(color.value);
                        else setPrintCoverColor(color.value);
                      }}>
                      <span style={{backgroundColor: standardReprintColor(color.value).swatch ?? color.value}} aria-hidden="true" />{color.shortLabel}
                    </button>)}
                  </div>
                  <p className="book-finishing__cover-hint">増刷時に、複数の色も追加できます。</p>
                  {!readOnly && <div className="book-finishing__cover-photo-tools">
                    <button type="button" className="book-finishing__control"
                      onClick={() => setCoverPhotoCorrectionOpen(true)}>
                      {coverPhoto ? "表紙写真を変更" : "写真をアップロード"}
                    </button>
                    <button type="button" className="book-finishing__control" aria-expanded={landscapeOpen}
                      aria-controls="book-cover-landscapes" onClick={() => {
                        setLandscapeOpen(!landscapeOpen);
                        if (landscapeOpen) setPreviewLandscape(false);
                      }}>風景から選ぶ</button>
                    {landscapeOpen && <div id="book-cover-landscapes" className="book-finishing__landscape-panel">
                        <div role="group" aria-label="表紙に使う風景" className="book-finishing__landscapes">
                          {standardLandscapeChoices.map(choice => <button type="button" key={choice.url}
                            className="book-finishing__control" aria-pressed={showSamplePhoto && landscape === choice}
                            onClick={() => { setLandscape(choice); setPreviewLandscape(true); }}>
                            <img src={choice.url} alt="" />{choice.label}
                          </button>)}
                        </div>
                        <button type="button" className="book-finishing__control mt-2" disabled={landscapeSaving || coverPhotoSaving}
                          onClick={applyLandscape}>この風景を表紙に使う</button>
                        <button type="button" className="book-finishing__control mt-2" disabled={landscapeSaving || coverPhotoSaving}
                          onClick={() => { setPreviewLandscape(false); setLandscapeOpen(false); }}>閉じる</button>
                      </div>}
                  </div>}
                </div>}
                {coverSettingsSaveError && !readOnly && <div className="mt-3 flex items-center justify-between gap-3">
                  <p role="alert" className="text-sm text-rose-100/60">{coverSettingsSaveError}</p>
                  <button type="button" className="book-finishing__control" onClick={retryCoverSettingsSave}>もう一度保存</button>
                </div>}
              </div>}
            </div>
            {!readOnly && !viewerOnly && coverSuggestionPickerOpen && (
              <CoverSuggestionPicker
                suggestions={coverSuggestions.length ? coverSuggestions : ALL_DEFAULT_COVER_SUGGESTIONS}
                preview={displayedCoverPreview}
                footerOptions={[coverMonth, "大切な家族へ", "家族に残す一冊"]}
                onGenerate={generateCoverSuggestions}
                status={coverSuggestionStatus}
                message={coverSuggestionMessage}
                onClose={() => setCoverSuggestionPickerOpen(false)}
                onSelect={suggestion => {
                  setDisplayedCoverTitle(suggestion.title);
                  setDisplayedCoverSubtitle(suggestion.subtitle);
                  setCoverSuggestionPickerOpen(false);
                }}
                onSelectFooter={line => {
                  setDisplayedCoverFooter(line);
                  setCoverSuggestionPickerOpen(false);
                }}
              />
            )}
          </div>
        )}

        {stepIndex === 1 && (
          <div className="book-finishing__stories space-y-4">
            <div className="glass-card book-finishing__story-summary">
              <h2 className="book-finishing__heading">収録・共有の設定</h2>
              <button type="button" className="book-finishing__control" onClick={() => setStepIndex(2)}>紙面に戻る</button>

              <p className="text-white/40 text-xs tracking-widest">
                {includedStoryIds.length} / {bookStories.length} 件の語りを収録
              </p>
            </div>

            {storiesLoading ? (
              <div className="glass-card p-6 text-center">
                <p className="text-white/35 text-sm tracking-widest animate-pulse">
                  読み込んでいます...
                </p>
              </div>
            ) : bookStories.length === 0 ? (
              <div className="glass-card p-6 text-center">
                <p className="text-white/40 text-sm">
                  まだ語りがありません
                </p>
              </div>
            ) : (
              storyGroups.map((group, groupIndex) => (
                <details className="book-finishing__theme" key={group.key} open={groupIndex === 0}>
                  <summary>
                    <strong>{group.label}</strong>
                    <span>{group.stories.filter(answer => includedStoryIds.includes(answer.id)).length}件収録</span>
                  </summary>
                  <div className="book-finishing__theme-stories">
                    {group.stories.map((answer, index) => {

                      const included = includedStoryIds.includes(answer.id);
                      const position = paperStories.get(answer.id)?.position;
                      const before = group.stories[index - 1]?.id;
                      const after = group.stories[index + 1]?.id;
                      const question = getQuestionForAnswer(answer);
                      const body = getStoryBody(answer);
                      const media = bookMediaByAnswerId[answer.id] || [];
                      const printablePhotos = media.filter(item => item.asset_type === "photo" && item.url
                        && item.meta_json?.book_layout?.placement !== "excluded");

                      return (
                        <div
                          key={answer.id}
                          className={`glass-card p-4 transition ${
                            included ? "" : "opacity-45 grayscale"
                          }`}
                        >
                          <div className="book-finishing__story-preview">
                            <div>
                              <h3>{question?.content || answer.ai_mirror || answer.snippet || `語り ${index + 1}`}</h3>
                              {body.trim() && <p className="book-finishing__story-excerpt line-clamp-3">{body}</p>}
                              <div className="book-finishing__story-details">
                                {printablePhotos.length > 0 && <span>写真 {printablePhotos.length}枚</span>}
                                {!included && <span>本には入りません</span>}
                              </div>
                            </div>
                            {printablePhotos.length > 0 && <ul className="book-finishing__story-photos" aria-label="収録する写真">
                              {printablePhotos.slice(0, STORY_PHOTO_LIMIT).map((item, photoIndex) =>
                                <li key={item.id || item.url}>
                                  <img src={item.url} alt={item.caption || `収録する写真 ${photoIndex + 1}`} loading="lazy" />
                                </li>
                              )}
                            </ul>}
                          </div>
                          {!viewerOnly && onOpenStories && (
                            <button type="button" onClick={() => onOpenStories(answer.id,question)} className="mt-3 text-xs text-white/65 underline underline-offset-4">
                              語り・添付素材を編集
                            </button>
                          )}
                          {!viewerOnly && recordPhotoStore && !answer.answer_personal_only && answer.access_override!=='private_forever'
                            && (bookMediaByAnswerId[answer.id]||[]).filter(item=>item.asset_type==='photo').length<STORY_PHOTO_LIMIT &&
                            <button type="button" disabled={readOnly} onClick={()=>setRecordPhotoAnswer(answer.id)}
                              className="ml-4 mt-3 text-xs text-white/65 underline underline-offset-4">記録から写真を添える</button>}
                          {!viewerOnly && (bookMediaByAnswerId[answer.id]||[]).filter(item=>item.recordReference).map((item,index)=>
                            <div className="mt-3 flex items-center gap-2" key={item.id}>
                              {item.url && <img src={item.url} alt="" className="h-9 w-9 rounded object-cover"/>}
                              <span className="text-xs">{item.url ? (item.caption || `記録の写真 ${index+1}`) : '閲覧できない記録の写真'}</span>
                              <button className="text-xs underline" type="button" disabled={readOnly} onClick={()=>removeRecordPhoto(item.id)}>BOOKから外す</button>
                            </div>)}
                          {included && <button type="button" onClick={() => { setPaperPreviewStoryId(answer.id); setPaperPreviewOpen(true); }}
                            className="ml-4 mt-3 text-xs text-white/65 underline underline-offset-4">この語りの紙面を見る</button>}

                          {!viewerOnly && <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.035] px-4 py-3">
                            <p className={`text-sm ${included ? "text-white/65" : "text-white/35"}`}>
                              収録する
                            </p>

                            <button
                              type="button"
                              aria-pressed={included}
                              disabled={readOnly || workSaving || completedBook || answer.answer_personal_only || (!productionContext && answer.access_override === "private_forever")}
                              onClick={() => toggleWorkStory(answer)}
                              className={`relative w-14 h-8 rounded-full transition ${
                                included
                                  ? "bg-emerald-700/85"
                                  : "bg-white/12"
                              }`}
                            >
                              <span
                                className={`absolute top-1 w-6 h-6 rounded-full bg-white shadow transition-all ${
                                  included ? "left-7" : "left-1"
                                }`}
                              />
                            </button>
                          </div>}
                          {!viewerOnly && included && (
                            <div className="mt-2 flex items-center justify-between px-1 text-xs text-white/45">
                              <span>{position ? `本の中の順番 ${position}` : "本文・写真を追加すると紙面に入ります"}</span>
                              <div className="flex gap-2">
                                <button type="button" onClick={() => moveWorkStory(answer.id, before)}
                                  disabled={readOnly || workSaving || !includedStoryIds.includes(before)}
                                  className="rounded-full border border-white/15 px-3 py-1.5 disabled:opacity-30"
                                  aria-label={`語り ${position ?? index + 1} を前へ`}>前へ</button>
                                <button type="button" onClick={() => moveWorkStory(answer.id, after)}
                                  disabled={readOnly || workSaving || !includedStoryIds.includes(after)}
                                  className="rounded-full border border-white/15 px-3 py-1.5 disabled:opacity-30"
                                  aria-label={`語り ${position ?? index + 1} を後へ`}>後へ</button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </details>
              ))
            )}
          </div>
        )}

        {recordPhotoAnswer && recordPhotoStore && <FamilyRecordPicker store={recordPhotoStore} personId={project.subject_person_id}
          kind="photo" max={Math.max(0, STORY_PHOTO_LIMIT - (bookMediaByAnswerId[recordPhotoAnswer] || []).filter(item=>item.asset_type==='photo').length)}
          onlyRelated excludedIds={new Set((bookMediaByAnswerId[recordPhotoAnswer]||[]).map(item=>item.recordAssetId).filter(Boolean))}
          onAdd={addRecordPhoto} onClose={()=>setRecordPhotoAnswer(null)}/>}

        {stepIndex === 2 && (
          <>
                <dialog ref={moveDialog} className="draft-move" aria-labelledby="draft-move-title"
                  onCancel={e=>{e.preventDefault();if(!workSaving)cancelMove()}}>
                  <h2 id="draft-move-title">{pendingMove?.kind}の変更を保存しますか？</h2>
                  <p>{pendingMove?.id!==readingStory?.id ? "別の語り" : ({proof:"紙面",photos:"写真",text:"編集"})[pendingMove?.mode]}に移動します。</p>
                  {pendingMove?.failed && <p role="alert">{textError || paperEditError || "保存できません。見出しと本文を確認してください。"}</p>}
                  <button type="button" disabled={workSaving} onClick={()=>finishMove(true)} className="book-finishing__primary">{workSaving?"保存中…":"保存して移動"}</button>
                  <button type="button" disabled={workSaving} onClick={cancelMove}>編集を続ける</button>
                  <button type="button" disabled={workSaving} onClick={()=>finishMove(false)}>破棄して移動</button>
                </dialog>
          {wideEditor && indexVisible && <PaperStoryIndex spread={reading ? {} : spread} mobile={mobileIndex} groups={paperPhotoGroups}
            total={paperPhotoStories.length} current={readingStory.id} playing={voicePlaying ? voiceId : null}
            locked={paperAdding || paperPickingRecords || workSaving}
            draftTitle={paperStoryDraft?.question} photoDraft={paperEdit} photoUrl={paperPhotoUrl}
            onClose={()=>setDrawerOpen(false)} onSelect={story=>{
              switchPaperMode(reading ? "text" : photoMode ? "photos" : "proof", story);
              setDrawerOpen(false);
              if (stepPanelRef.current) stepPanelRef.current.scrollTop = 0;
            }}/>}
          <div className="book-finishing__paper-layout" data-wide={wideEditor ? reading ? "text" : photoMode ? "photos" : "proof" : undefined} data-edit-view={wideEditor ? paperEditView : undefined}>
            <div className="book-finishing__paper-panel">
              {readingStory && canEditPaperPhotos && <div hidden={!reading}>
                <BookPaperStoryEditor key={readingStory.id} story={readingStory} draft={paperStoryDraft}
                  editable={canEditPaperStory} busy={workSaving || paperAdding}
                  media={(bookMediaByAnswerId[readingStory.id] || []).filter(item=>item.asset_type==="audio" && item.storage_path)}
                  loadAudio={loadPaperAudio} hasPlayer={!reading || voiceIndex>=0 || voiceQueue.some(item=>item.id===readingStory.id)}
                  onChange={changeText} error={textError} onSave={savePaperStory}
                />
              </div>}
              <div hidden={Boolean(wideEditor && reading)}>
              {previewEdition ? renderPaperViewer(true) : <p className="text-sm text-white/45">
                収録する語りを選ぶと、ここで紙面を確認できます。
                <button type="button" className="book-finishing__control ml-2" onClick={() => setStepIndex(1)}>語りを選ぶ</button>
              </p>}
              </div>
            </div>
            {!viewerOnly && (
              <aside className="book-finishing__paper-settings" ref={paperSettingsRef}>
                <div hidden={!photoMode}>
                {paperEdit && editStory && <BookPaperPhotoEditor key={paperEdit.storyId+":"+(paperEdit.resetCount||0)}
                  qualityByPhoto={photoQualityByStory.get(editStory.id)}
                  story={editStory} photos={paperEdit.photos} previewUrl={photo => loadedPhotoPreviews.get(photo.url) || photo.paperPreviewUrl || photo.url} variant={selectedBookPhotoLayout(editStory, editVariants, true, true)}
                  variants={Object.keys(editVariants)} busy={workSaving || paperAdding} error={paperEditError}
                  selectedId={paperEdit.selectedId}
                  onPhotoSelect={selectedId => setPaperEdit(current => ({ ...current, selectedId }))}
                  draftActions={<div className="book-finishing__photo-draft-actions">
                    {paperPhotoChanged ? <div className="wide-save photo-save">
                      <button type="button" disabled={workSaving || paperAdding} onClick={()=>paperDiscardDialog.current.showModal()}>変更を破棄</button>

                      <button type="button" className="book-finishing__primary" disabled={workSaving || paperAdding} onClick={savePaperEdit}>{workSaving ? "保存中…" : "保存する"}</button>
                    </div> : <p role="status">{paperPhotoNotice}</p>}
                  </div>}
                  inlineAdjustment activePanel={paperPhotoPanel} onPanelChange={panel=>{setPaperEditError("");setPaperPhotoPanel(panel)}} externalActions
                  onChange={(photos, variant) => {setPaperPhotoNotice("");setPaperEdit(current => ({
                    ...current, photos:photos.length===1 && photos[0].printSize==="auto" ? [{...photos[0],printSize:undefined}] : photos, variant: photos.length === current.photos.length ? variant : undefined
                  }))}}
                  addPanel={<div className="photo-source-options">
                    {(recordPhotoStore || renderRecordPicker) && <button type="button" className="book-finishing__control" onClick={() => setPaperPickingRecords(true)}><BookOpen size={20}/>記録から選ぶ<ChevronRight size={17}/></button>}
                    <button type="button" className="book-finishing__control" onClick={() => paperDeviceInput.current.click()}><ImageIcon size={20}/>端末から選ぶ<ChevronRight size={17}/></button>
                    <button type="button" className="book-finishing__control book-finishing__photo-camera" onClick={() => paperCameraInput.current.click()}><Camera size={20}/>カメラで撮影<ChevronRight size={17}/></button>
                    {[{ ref: paperDeviceInput, multiple: true }, { ref: paperCameraInput, capture: "environment" }].map(({ref, multiple, capture}) =>
                      <input key={capture || "device"} ref={ref} hidden type="file" accept="image/*" multiple={multiple} capture={capture}
                        onChange={event => {
                          const files = [...event.target.files];
                          event.target.value = "";
                          addPaperFiles(files);
                        }} />)}
                  </div>}
                />}
                <dialog ref={paperDiscardDialog} className="book-finishing__binding-video" aria-labelledby="paper-discard-title">
                  <h2 id="paper-discard-title">写真の変更を破棄しますか？</h2>
                  <p>この語りの写真を、最後に保存した状態に戻します。</p>
                  <div className="flex flex-wrap justify-end gap-2 mt-4">
                    <button type="button" className="book-finishing__control" autoFocus onClick={() => paperDiscardDialog.current.close()}>編集を続ける</button>
                    <button type="button" className="book-finishing__control photo-confirm-discard" onClick={resetPaperPhotos}>変更を破棄する</button>
                  </div>
                </dialog>
                {paperEdit && paperPickingRecords && !recordPhotoStore && renderRecordPicker?.({
                  max: STORY_PHOTO_LIMIT - paperEdit.photos.length,
                  onFiles: files => addPaperFiles(files), onClose: () => setPaperPickingRecords(false)
                })}
                {paperEdit && paperPickingRecords && recordPhotoStore && <FamilyRecordPicker store={recordPhotoStore} personId={project.subject_person_id}
                  kind="photo" max={STORY_PHOTO_LIMIT - paperEdit.photos.length} onlyRelated
                  excludedIds={new Set([...(bookMediaByAnswerId[paperEdit.storyId] || []).map(item => item.recordAssetId),
                    ...paperEdit.photos.map(photo => photo.record?.id)].filter(Boolean))}
                  onClose={() => setPaperPickingRecords(false)}
                  onAdd={async entries => {
                    const blobs = await Promise.all(entries.map(entry => recordPhotoStore.loadMedia(entry)));
                    const id = await addPaperFiles(blobs, entries);
                    if (id) setPaperPickingRecords(false);
                  }}/>}
                </div>
                {!paperEditing && (!wideEditor || (!photoMode && !reading)) && <><label className="glass-card book-finishing__paper-qr">
                  <input type="checkbox" disabled={readOnly} checked={includeWebBookQr}
                    onChange={event => {
                      setIncludeWebBookQr(event.target.checked);
                      setWebBookQrChoice(event.target.checked);
                    }} />
                  <span>
                    <span className="block text-sm font-semibold">紙の本にWebブックのQRを載せる</span>
                    <span className="block text-xs leading-relaxed text-white/45">
                      QRを読み取るとWebブックを開けます。
                    </span>
                  </span>
                </label>
                {!mayFinalize && previewEdition && (
                  <p className="text-xs leading-relaxed text-white/45">
                    BOOKの完成確定は制作管理者か共同管理者にご依頼ください。
                  </p>
                )}
                </>}
              </aside>
            )}

            {commerceV2Project && !readOnly && bookWork?.confirmed_at && (
              <div className="glass-card p-5 space-y-4">
                {bookWork?.confirmed_at ? (
                  <>
                    <p className="text-sm text-white/80">{productionJob?.opsStatus && ![
                      "approved", "print_ready", "ordered", "printing", "shipped", "delivered"
                    ].includes(productionJob.opsStatus)
                      ? "仕上がりを確認しています"
                      : productionJob?.opsStatus
                        ? "BOOK・Webブックが完成しました。印刷・発送の進行状況は運営がご案内します。"
                      : productionJob?.state === "ready_review"
                      ? `紙のBOOKとWebブックの制作データができました。全${productionJob.pageCount}ページです。`
                      : productionJob?.state === "error"
                        ? "制作データを確認しています。再注文は不要です。"
                        : "作品は確定済みです。紙のBOOKとWebブックを制作しています。"}</p>
                    {productionJob?.state === "ready_review" && productionJob.pdfUrl && (
                      <a href={productionJob.pdfUrl} target="_blank" rel="noreferrer"
                        className="block text-center text-sm text-white/80 underline underline-offset-4">
                        校正用PDFを開く
                      </a>
                    )}
                    {mayPay && <button type="button" onClick={() => setV2AdditionalOpen(value => !value)}
                      className="btn-quiet w-full rounded-full bg-white/10 py-3 text-sm text-white">
                      {v2AdditionalOpen ? "追加冊子の注文を閉じる" : "完成した作品の追加冊子を注文する"}
                    </button>}
                  </>
                ) : null}
                {mayPay && v2AdditionalOpen && bookWork?.confirmed_at && (
                  <div className="space-y-4 border-t border-white/10 pt-4">
                    <p className="text-sm text-white/80">追加冊子（税込・複数冊割引なし）</p>
                    {[
                      ["standard", "スタンダード冊子", 5000],
                      ["premium", "プレミアム冊子", 35000]
                    ].map(([key, label, price]) => (
                      <label key={key} className="flex items-center justify-between gap-3 text-sm text-white/70">
                        <span>{label}　{formatYen(price)}／冊</span>
                        <input type="number" min="0" max="30" step="1" inputMode="numeric"
                          value={v2AdditionalCounts[key]}
                          onChange={event => setV2AdditionalCounts(current => ({
                            ...current, [key]: Math.max(0, Math.min(30, Number(event.target.value) || 0))
                          }))}
                          className="quiet-input w-20 text-center" aria-label={`${label}の冊数`} />
                      </label>
                    ))}
                    <p className="text-xs text-white/50">お届け先</p>
                    {[
                      ["recipient_name", "お名前"], ["postal_code", "郵便番号"],
                      ["prefecture", "都道府県"], ["city", "市区町村"],
                      ["line1", "番地・建物名"], ["line2", "部屋番号（任意）"]
                    ].map(([key, label]) => (
                      <input key={key} type="text" value={shippingAddress[key] || ""}
                        onChange={event => updateShippingAddress(key, event.target.value)}
                        placeholder={label} aria-label={label} className="quiet-input w-full" />
                    ))}
                    {v2AdditionalQuote && <p className="text-right text-white/85">今回のお支払い　{formatYen(v2AdditionalQuote.amount_total)}</p>}
                    {v2AdditionalError && <p role="alert" className="text-sm text-rose-200">{v2AdditionalError}</p>}
                    <button type="button" onClick={checkoutCommerceV2Additional}
                      disabled={!v2AdditionalQuote || !shippingAddressComplete || v2AdditionalBusy}
                      className="btn-quiet w-full rounded-full bg-white/10 py-3 text-sm text-white disabled:opacity-40">
                      {v2AdditionalBusy ? "決済を準備しています…" : "金額を確認して決済へ"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
          </>
        )}

        {stepIndex === 3 && (
          orderCompleted || orderCompletedAt ? (
            <div className="glass-card p-7 text-center">
              <p className="text-white/82 text-[1.05rem] text-narrative">注文を受け付けました</p>
              <p className="mt-3 text-sm leading-relaxed">運営が仕上がりを確認し、承認後に家族アプリの本棚でWeb BOOKを読めるようになります。</p>
              <p className="mt-2 text-sm leading-relaxed">冊子は制作内容の確定後、通常1か月程度でお届けします。</p>
              {finishedBookHref && <a href={finishedBookHref} className="book-finishing__control mt-4">家族アプリの本棚へ</a>}
              {import.meta.env.VITE_BOOK_PRODUCTION_V2_ENABLED === "true" && (
                <div className="mt-6 text-sm leading-loose text-white/65">
                  {productionJob?.state === "ready_review" ? <>
                    <p>紙の本とWebブックの制作データができました。全{productionJob.pageCount}ページです。</p>
                    {productionJob.pdfUrl && <a href={productionJob.pdfUrl} target="_blank" rel="noreferrer"
                      className="mt-3 inline-block underline underline-offset-4">校正用PDFを開く</a>}
                  </> : productionJob?.state === "error" ? (
                    <p>制作データを確認しています。再注文は不要です。</p>
                  ) : <p>注文内容から紙の本とWebブックを制作しています。</p>}
                </div>
              )}
            </div>
          ) : (
            <div className="book-finishing__order">
              <div className="book-finishing__order-inputs">
                {operatorWorkspace && <p className="text-sm">注文画面のプレビューです。入力・注文はできません。</p>}
                {unconfirmedReprints && <div className="glass-card space-y-2 p-4 text-sm">
                  <p>旧設定に確認が必要な増刷冊数があります。今回の金額には含めていません。</p>
                  {canSubmitOrder && <button type="button" className="book-finishing__control"
                    onClick={() => setUnconfirmedReprints(null)}>旧設定を使わずに増刷を選ぶ</button>}
                </div>}
                <details open={reprintsExpanded} className="glass-card book-finishing__order-reprints">
                  <summary onClick={event => { event.preventDefault(); setReprintsExpanded(expanded => !expanded); }}>
                    <span>冊子の増刷</span>
                    <span>{reprintCount > 0 ? `追加 ${reprintCount}冊` : "増刷なし"}</span>
                  </summary>
                  <fieldset disabled={readOnly || viewerOnly || Boolean(unconfirmedReprints) || !mayPay}
                    className="book-finishing__extras">
                    <div className="book-finishing__reprint-panel divide-y divide-white/[0.07]">
                      {!commerceV2Project && <button
                        type="button"
                        onClick={() => {
                          if (project?.gift_package_purchased) return;
                          setIncludeGiftPackage(current => !current);
                        }}
                        className="flex w-full items-start justify-between gap-4 py-5 text-left"
                        aria-pressed={includeGiftPackage}
                      >
                        <span>
                          <span className="block text-[0.82rem] text-white/76">ギフトパッケージ</span>
                          <span className="mt-1 block text-[0.62rem] leading-relaxed text-white/32">
                            コンセプトブック・使い方・メッセージカード・包装
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-3">
                          <span className="text-[0.7rem] text-white/78">3,000円</span>
                          <span className={`flex h-6 w-6 items-center justify-center rounded-full border text-[0.72rem] ${
                            includeGiftPackage ? "border-emerald-200/25 bg-emerald-300/15 text-emerald-100" : "border-white/18 text-transparent"
                          }`}>✓</span>
                        </span>
                      </button>}

                      <div className="book-finishing__reprint-section">
                        {(commerceV2Project && standardReprints.length ? standardReprints : [firstStandardReprint])
                          .map((row, index) => (
                            <div className={index === 0 ? "book-finishing__reprint" : "book-finishing__reprint-more"} key={index}>
                              {index === 0 && <>
                                <div className="book-finishing__reprint-image">
                                  <BookCoverPreview title={bookTitle} subtitle={bookSubtitle} footerText={bookFooterText}
                                    coverPhoto={coverPhoto} coverColor={commerceV2Project ? row.color : printCoverColor} bindingType="softcover" />
                                </div>
                                <div>
                                  <h3>スタンダード冊子</h3>
                                  <p className="text-xs text-white/45">{commerceV2Project ? `1冊${formatYen(standardReprintUnitAmount)}（税込）` : "増刷1〜2冊目は1冊5,000円、3冊目以降は1冊4,000円（税込）"}</p>
                                </div>
                              </>}
                              {commerceV2Project ? (
                                <div className="book-finishing__reprint-fields">
                                  <select aria-label={`スタンダード冊子の色 ${index + 1}`} value={row.color}
                                    onChange={event => updateStandardReprint(index, {color: event.target.value})}>
                                    {row.color === LEGACY_STANDARD_IVORY.value && <option value={LEGACY_STANDARD_IVORY.value}>
                                      {LEGACY_STANDARD_IVORY.label}
                                    </option>}
                                    {STANDARD_REPRINT_COLORS.map(color => <option key={color.value} value={color.value}
                                      disabled={standardReprints.some((item, i) => i !== index && item.color === color.value)}>{color.label}</option>)}
                                  </select>
                                  <select aria-label={`${standardReprintColor(row.color).label}の増刷冊数`} value={row.count}
                                    onChange={event => updateStandardReprint(index, {count: Number(event.target.value)})}>
                                    {Array.from({length: 31 - standardExtraCopyCount + row.count}, (_, count) =>
                                      <option key={count} value={count}>{count}冊</option>)}
                                  </select>
                                  {standardReprints.length > 1 && <button type="button" className="book-finishing__reprint-link"
                                    aria-label={`${standardReprintColor(row.color).label}を外す`}
                                    onClick={() => setStandardReprints(rows => rows.filter((_, i) => i !== index))}>外す</button>}
                                </div>
                              ) : (
                                <select value={standardExtraCopyCount} aria-label="スタンダード冊子の増刷冊数"
                                  onChange={event => setLegacyStandardExtraCount(Number(event.target.value))}>
                                  {Array.from({length: 31}, (_, count) => (
                                    <option key={count} value={count} disabled={count < Number(orderQuote?.standard_extra_copy_count_already_purchased || 0)}>
                                      {count === 0 ? "増刷なし" : `${count}冊増刷`}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          ))}
                        {commerceV2Project && STANDARD_REPRINT_COLORS.some(color => !standardReprints.some(row => row.color === color.value)) &&
                          <button type="button" className="book-finishing__reprint-link book-finishing__reprint-add"
                            onClick={addStandardReprint}><span aria-hidden="true">＋ </span>他の色を追加</button>}
                        {(!commerceV2Project || standardExtraCopyCount > 0) && <div className="book-finishing__reprint-subtotal">
                          {!commerceV2Project && <span>合計 {1 + standardExtraCopyCount}冊（基本の1冊を含む）</span>}
                          {standardExtraCopyCount > 0 && <span>{quoteAmountLabel(standardReprintAmount)}</span>}
                        </div>}
                      </div>

                      <div className="book-finishing__reprint-section">
                        <div className="book-finishing__reprint">
                          <div className="book-finishing__reprint-image">
                            <BookCoverPreview title={premiumTitle} subtitle={premiumSubtitle} footerText={premiumFooterText}
                              coverColor={PREMIUM_CLOTH_COLOR} coverStyle="cloth" bindingType="hardcover" />
                          </div>
                          <div>
                            <h3>プレミアム冊子</h3>
                            <p className="text-xs text-white/45">ハードカバー上製本・<span className="whitespace-nowrap">1冊 {formatYen(premiumReprintUnitAmount)}</span></p>
                          </div>
                          <select
                            value={premiumCopyCount}
                            onChange={event => setPremiumCopyCount(Number(event.target.value))}
                            aria-label="プレミアム冊子の冊数"
                          >
                            {Array.from({ length: 31 }, (_, count) => count).map(count => (
                              <option key={count} value={count} disabled={count < Number(orderQuote?.premium_copy_count_already_purchased || 0)}>
                                {count}冊
                              </option>
                            ))}
                          </select>
                        </div>
                        {premiumCopyCount > 0 && <div className="book-finishing__reprint-subtotal">
                          <span>{quoteAmountLabel(premiumReprintAmount)}</span>
                        </div>}
                      </div>

                    </div>

                    <p className="book-finishing__reprint-inquiry text-xs leading-relaxed text-white/45">
                      31冊以上をご希望の場合は、お気軽にご連絡ください。
                      <a
                        href={operatorWorkspace ? undefined : bulkReprintInquiryHref}
                        className="ml-2 text-white/55 underline decoration-white/25 underline-offset-4"
                      >
                        メール
                      </a>
                    </p>

                    {premiumCopyCount > 0 && <button type="button" className="book-finishing__control"
                      onClick={() => { setSelectedCover("premium"); setStepIndex(0); }}>プレミアム冊子の表紙を確認する</button>}
                  </fieldset>
                </details>
                {showCheckoutCancelled && (
                  <div className="rounded-2xl border border-amber-200/15 bg-amber-300/[0.04] px-4 py-3">
                    <p className="text-[0.68rem] leading-relaxed text-amber-50/62">
                      決済は確定していません。内容を確認して、いつでも再開できます。
                    </p>
                  </div>
                )}
                {(operatorWorkspace || mayViewShipping) && <fieldset
                  disabled={readOnly || viewerOnly || !mayPay || !mayFinalize} className="glass-card book-finishing__shipping">
                  <h2 className="book-finishing__heading">お届け先</h2>
                  <BookShippingFields previewOnly={operatorWorkspace} address={shippingAddress}
                    setAddress={setShippingAddress} />
                </fieldset>}
              </div>
              <div className="book-finishing__order-review space-y-4">
                <h2 className="book-finishing__heading">注文内容</h2>
                <div className="glass-card book-finishing__order-card divide-y divide-white/[0.07] px-4">
                  <div className="flex items-start justify-between gap-4 py-4">
                    <div><p className="text-[0.78rem] text-white/72">基本パッケージ{project?.production_method_v2 === "interview_staff" ? "（おまかせ）" : ""}</p><p className="mt-1 text-[0.6rem] text-white/30">{commerceV2Project && project?.purchased_edition_v2 === "premium"
                      ? "プレミアム冊子1冊を含む" : "スタンダード冊子1冊を含む"}</p></div>
                    <p className="text-[0.7rem] text-white/78">{baseBookPurchased ? "お支払い済み" : "49,800円"}</p>
                  </div>
                  {commerceV2Project && (paidStandardReprints > 0 || paidPremiumReprints > 0) && (
                    <div className="flex items-start justify-between gap-4 py-4 text-sm">
                      <div>
                        {paidStandardReprints > 0 && <p>購入済みのスタンダード冊子 {paidStandardReprints}冊</p>}
                        {paidPremiumReprints > 0 && <p>購入済みのプレミアム冊子 {paidPremiumReprints}冊</p>}
                      </div>
                      <span className="shrink-0">お支払い済み</span>
                    </div>
                  )}
                  {standardExtraCopyCount > 0 && <div className="py-4 text-sm">
                    <div className="flex items-center justify-between gap-3"><span>スタンダード冊子の増刷 {standardExtraCopyCount}冊</span>
                      <span>{quoteAmountLabel(standardReprintAmount)}</span></div>
                    {commerceV2Project && <ul className="book-finishing__color-summary">
                      {standardReprints.filter(row => row.count > 0).map(row =>
                        <li key={row.color}><span style={{backgroundColor:standardReprintColor(row.color).swatch ?? row.color}} aria-hidden="true"/>
                          {standardReprintColor(row.color).label} {row.count}冊</li>)}
                    </ul>}
                  </div>}
                  {premiumCopyCount > 0 && <div className="flex items-start justify-between gap-4 py-4"><div><p className="text-[0.72rem] text-white/58">たて糸♾️よこ糸ブック-プレミアム冊子 {premiumCopyCount}冊</p><p className="mt-1 text-[0.58rem] text-white/28">布張りハードカバー</p></div><span className="text-[0.7rem] text-white/78">{quoteAmountLabel(premiumReprintAmount)}</span></div>}
                  {!commerceV2Project && includeGiftPackage && <div className="flex items-center justify-between py-4 text-[0.72rem] text-white/58"><span>ギフトパッケージ</span><span className="text-white/78">3,000円</span></div>}
                  {!baseBookPurchased && mayPay && (
                    <div className="px-1">
                      {!orderDiscountExpanded ? (
                        <button
                          type="button"
                          onClick={() => setOrderDiscountExpanded(true)}
                          className="text-[0.62rem] text-white/25 underline decoration-white/10 underline-offset-4 transition hover:text-white/42"
                        >
                          割引コードをお持ちの方
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={orderDiscountDraft}
                              onChange={event => setOrderDiscountDraft(event.target.value)}
                              placeholder="割引コード"
                              className="min-w-0 flex-1 border-b border-white/10 bg-transparent px-1 py-2 text-[0.72rem] text-white/62 outline-none placeholder:text-white/20 focus:border-white/22"
                            />
                            <button
                              type="button"
                              onClick={() => setOrderDiscountCode(orderDiscountDraft.trim())}
                              className="shrink-0 rounded-full border border-white/10 px-4 text-[0.65rem] text-white/42"
                            >
                              適用
                            </button>
                          </div>
                          {orderDiscountCode && (
                            <button
                              type="button"
                              onClick={() => {
                                setOrderDiscountDraft("");
                                setOrderDiscountCode("");
                              }}
                              className="text-[0.62rem] text-white/30 underline decoration-white/10 underline-offset-4"
                            >
                              割引コードを外す
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="book-finishing__order-payment pt-3 pb-3">
                    {orderQuoteStatus === "loading" && <p role="status" className="text-sm">金額を確認しています…</p>}
                    {orderQuoteStatus === "error" && <p role="alert" className="text-sm">{orderQuoteError}</p>}
                    {displayedOrderAmount != null && (
                      <>
                        {Number(orderQuote?.discount_amount || 0) > 0 && <div className="mb-2 flex items-center justify-between text-sm"><span>割引</span><span>−{formatYen(orderQuote.discount_amount)}</span></div>}
                        <div className="book-finishing__order-total" role="status">
                          {displayedOrderAmount > 0 && <span>今回のお支払い合計</span>}
                          <strong>{displayedOrderAmount === 0 ? "追加決済なし" : `${formatYen(displayedOrderAmount)}（税込）`}</strong>
                        </div>
                      </>
                    )}
                    <p className="mt-2 text-xs leading-relaxed text-white/45">冊子は制作内容の確定後、通常1か月程度でお届けします。</p>
                    {canCancelCheckout && <button type="button" onClick={releaseCompletionCheckout}
                      disabled={workSaving} className="mt-4 w-full text-sm text-white/55 underline underline-offset-4 disabled:opacity-40">
                      決済を中止して編集に戻る
                    </button>}
                    {canSubmitOrder && orderQuote && !shippingAddressComplete && <p className="mt-3 text-xs text-white/45">お届け先を入力してください</p>}
                    {coverSettingsSaveError && !readOnly && (
                      <div className="mt-4 flex items-center justify-between gap-3">
                        <p role="alert" className="text-sm text-rose-100/68">{coverSettingsSaveError}</p>
                        <button type="button" onClick={retryCoverSettingsSave} className="book-finishing__control">もう一度保存</button>
                      </div>
                    )}
                    {!operatorWorkspace && !canSubmitOrder && <p className="mt-2 text-xs">ご注文は制作管理者または共同管理者が行えます。</p>}
                    {purchaseStatus === "error" && purchaseError && <p className="mt-4 text-[0.7rem] leading-relaxed text-rose-100/65">{purchaseError}</p>}
                  </div>
                </div>
              </div>
            </div>
          )
        )}

        {workError && <p role="alert" className="text-rose-200">{workError}</p>}
        </section>
      </div>
      <footer className="book-finishing__footer" data-editing={paperEditing} data-wide={wideEditor}>
        {wideEditor && voiceIndex < 0 && <div className="wide-start">
          {voiceQueue.some(item=>item.id===readingStory.id) ?
            <button type="button" className="book-finishing__primary" onClick={()=>chooseVoice(readingStory.id,continuousVoice)}>▶ 聴く</button>
            : <span>この語りには音声がありません</span>}
          {voiceQueue.length>0 && <label><input type="checkbox" checked={continuousVoice} onChange={e=>setContinuousVoice(e.target.checked)}/> 連続再生</label>}
        </div>}
        {stepIndex === 2 && canEditPaperPhotos && voiceIndex >= 0 &&
          <PaperVoice key={bookProjectId} player={voicePlayer} queue={voiceQueue} index={voiceIndex}
            continuous={continuousVoice} setContinuous={setContinuousVoice}
            onReturn={!paperEditing && readingStory?.id !== voiceId ? ()=>switchPaperMode(reading ? "text" : photoMode ? "photos" : "proof",paperPhotoStories.find(s=>s.id===voiceId)) : null}
            editing={paperEditing}
            pinned={(paperEdit?.storyId || paperStoryDraft?.id) !== voiceId}
            choose={chooseVoice} close={closeVoice} resolve={resolveVoice} setPlaying={setVoicePlaying}/>}
        {wideEditor && reading && paperStoryDraft &&
          <div className="wide-save">
            <button type="button" disabled={workSaving || paperAdding} onClick={()=>{
              if(window.confirm("この語りの文章を保存前に戻しますか？")) {setPaperStoryDraft(null);setTextError("");}
            }}>変更を破棄</button>
            <button type="button" className="book-finishing__primary" disabled={workSaving || paperAdding ||
              (reading && (!paperStoryDraft.question.trim() || !paperStoryDraft.body.trim()))}
              onClick={savePaperStory}>{workSaving ? "保存中…" : "保存する"}</button>
          </div>}
        <div className="book-finishing__width book-finishing__footer-actions">
          <button
            type="button"
            disabled={paperEditing}
            onClick={stepIndex === 0 ? onBack : () => setStepIndex(stepIndex === 3 || stepIndex === 1 ? 2 : 0)}
            className="book-finishing__control"
          >
            戻る
          </button>

          {stepIndex < 3 ? (
            <button type="button" disabled={paperEditing} onClick={() => setStepIndex(stepIndex === 2 ? 3 : 2)} className="book-finishing__primary">次へ</button>
          ) : !completedBook && (
            <div className="book-finishing__order-footer">
              {displayedOrderAmount > 0 && canSubmitOrder &&
                <p className="text-xs text-right">次にお支払い画面が開きます</p>}
              {(canSubmitOrder || operatorWorkspace) && <button type="button" className="book-finishing__primary"
                disabled={!canSubmitOrder || orderActionDisabled}
                onClick={!canSubmitOrder ? undefined : purchaseStatus === "checkout_opened" && onReopenCheckout ? onReopenCheckout : submitBookOrder}>
                {canCancelCheckout || purchaseStatus === "checkout_opened" ? "決済画面を開き直す"
                  : workSaving || purchaseStatus === "starting" || purchaseStatus === "checking" ? "注文を準備しています…"
                  : "たて糸♾️よこ糸BOOKを注文する"}
              </button>}
            </div>
          )}
        </div>
      </footer>

    </div>
  );
}

function Scene0_Door({ onNext, onHome }) {
  return (
    <div className="scene-door answer-light-page flex-1 flex flex-col fade-enter px-4">
      {onHome && <div className="w-full pt-3">
        <button type="button" onClick={onHome} className="min-h-[44px] text-white/62 text-[1rem]">
          ← ホームへ
        </button>
      </div>}
      <div className="flex-1 flex flex-col items-center justify-center text-center">
      <div className="space-y-6 mb-16 text-narrative">
        <p className="text-[1.1rem] text-white/90">
          この時間は、少し落ち着いて<br/>過ごせるときに開いてみてください
        </p>
      </div>

      <button
        onClick={onNext}
        className="btn-quiet w-full max-w-[280px] py-4 rounded-full text-sm"
      >
        この時間を始める
      </button>
      </div>
    </div>
  );
}

export function RecordingQuestionPrompt({ question, compactHint, replacement, audio, guidanceOverride, asHeading = false }) {
  const PromptTag = asHeading ? "h2" : "p";
  const approved = Boolean(curriculumQuestion(question));
  const guidance = guidanceOverride ?? questionGuidance(question, { bookend: Boolean(bookendKindForQuestion(question)) });
  const collapseGuidance = compactHint && !approved;

  return (
    <div className={`space-y-3 reading-question${replacement ? " reading-question--mic" : ""}`}>
      <div className="recording-question-card px-5 py-6 text-center">
        <PromptTag className="text-[1.1rem] text-narrative text-white/90 whitespace-pre-wrap">
          <QuestionCopy text={question.content} />
        </PromptTag>
      </div>

      {guidance.length>0 && collapseGuidance && <details className="book-review-hint"><summary>語るヒント</summary>{guidance.map(text=><QuestionGuidanceLine key={text} text={text}/>)}</details>}
      {guidance.length > 0 && !collapseGuidance && (
        <aside className="recording-question-hint" aria-label="語りのヒント">
          <p className={approved ? "recording-question-hint-label is-curriculum-hint" : "recording-question-hint-label"}>{approved || guidanceOverride ? '語りのヒント' : '💡 ヒント'}</p>
          {guidance.map((text) => <QuestionGuidanceLine key={text} text={text} />)}
        </aside>
      )}
      {audio?.length > 0 && <BookAnswerAudio key={question.user_question_id} audio={audio}/>}
      {replacement}
    </div>
  );
}

function RecordingQuestionHeader({ question, userName, storyProgress, sectionLabel, isFormalOnboarding, onBack, progressOverride, questionNavigation }) {
  return (
    <>
      <h1 className="sr-only">{withHonorific(userName)}の物語</h1>
      <QuestionFlowTopBar
        onBack={onBack} questionNavigation={questionNavigation}
        theme={sectionLabel} position={question.chapterPosition}
        progress={progressOverride || (isFormalOnboarding && question.progress_label
          ? String(question.progress_label).replace(/\s*\/\s*/g, "/")
          : `${Math.max(1, (storyProgress?.currentIndex ?? 0) + 1)} / ${Math.max(1, storyProgress?.total ?? 30)}`)}
      />
    </>
  );
}

function RecordingStartButton({ onClick, label = "録音を始める" }) {
  return (
    <button type="button" onClick={onClick} className="recording-start-bar" aria-label={label}>
      <Mic size={22} strokeWidth={1.7} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

function recordingSectionLabel(question) {
  if (!isFormalOnboardingQuestion(question)) {
    const theme = curriculumTheme(question.theme_code) || STORY_THEMES.find(item => item.code === question.theme_code || item.order === Number(question.theme_order));
    return theme?.label || currentBookThemeLabel(question.theme_code, question.theme_label || question.chapter_label || "物語");
  }
  if (question.onboarding_group === "trial_experience") return "体験の一頁";
  if (question.onboarding_group === "starting_motivation") return "門出の声";
  if (question.onboarding_group === "starting_conversation") return curriculumTheme(question.theme_code)?.label || "はじめの会話";
  if (question.onboarding_group === "voice_intro") return "物語の入口";
  return "人生の輪郭";
}

const questionScrollPositions = new WeakMap();

export function QuestionAnswerSurface({ question, userName, storyProgress, onBack, brightAnswer,
  skyOverride, photos, children, footer, sectionLabel, compactHint, replacement, audio, questionNavigation, reviewingAnswer = false }) {
  const contentRef = useRef(null);
  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = questionScrollPositions.get(question) || 0;
  }, [question]);

  return <StorySkySurface contentRef={contentRef}
    onContentScroll={event => questionScrollPositions.set(question, event.currentTarget.scrollTop)}
    className={`answer-flow-column question-flow-content question-flow-content--entry question-flow-content--paired h-full flex flex-col overflow-y-auto pb-4${reviewingAnswer ? " question-flow-content--answer-review" : ""}`}
    skyOverride={skyOverride} surfaceClassName={brightAnswer ? 'answer-light-recorder' : ''}
    background={QUESTION_BACKGROUND}>
    <RecordingQuestionHeader question={question} userName={userName} storyProgress={storyProgress}
      sectionLabel={sectionLabel || recordingSectionLabel(question)} isFormalOnboarding={isFormalOnboardingQuestion(question)}
      onBack={onBack} questionNavigation={questionNavigation} />
    <RecordingQuestionPrompt question={question} compactHint={compactHint} replacement={replacement} audio={audio} />
    <div className="question-paired-actions">
      {photos}
      {children}
    </div>
    {footer}
  </StorySkySurface>;
}

function RecordingReferencePhotos({ urls }) {
  if (!urls.length) return null;
  return <div className="answer-photo-strip" aria-label="語りながら見る写真">
    {urls.map((url, index) => <img key={index} src={url} alt={`参考の写真 ${index + 1}`} />)}
  </div>;
}

function getSavedBody(answer) {
  return answer?.transcript_edited || answer?.transcript_readable || answer?.transcript_clean || answer?.transcript_raw || answer?.snippet || '';
}

function PendingBookAnswerPhoto({ file, saving, failed, onRetry }) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <section className="book-answer-content">
    <p role="status">この端末に未送信の写真があります。</p>
    {preview && <AnswerPhotoStrip photos={[{ url: preview }]}
      onOpen={() => window.open(preview, '_blank', 'noopener,noreferrer')} label="未送信の切り抜き写真" />}
    <button type="button" className="voice-review-secondary min-h-11" onClick={onRetry} disabled={saving}>
      {saving ? '写真を送信しています…' : '写真を再試行する'}
    </button>
    {failed && <p role="alert">写真を送信できませんでした。写真はこの端末に残っています。通信を確認して再試行してください。</p>}
  </section>;
}

export function Scene1_MyPage({
  progress,
  storyProgress = progress,
  question,
  lightMode = false,
  userName,
  skyOverride,
  onBack,
  onNext,
  onWrite,
  onPhoto,
  photoDisabled = false,
  photos = [],
  photoSaveState = 'idle',
  pendingPhoto = null,
  photoRetryError = false,
  onPhotoRetry,
  onPhotoRemove,
  onSavedPhotoRemove,
  onSavedMediaRetry,
  onPhotoFinish,
  photoFinishing = false,
  beforePhotoFinish,
  editingSaved = false,
  savedAnswer = null,
  savedFinishLabel,
  writtenReview = false,
  sectionLabel,
  onAppendVoice,
  onRestartVoice,
  savedRestartLabel,
  savedVoiceLabel = "語る・足す",
  savedVoiceIcon,
  savedVoiceOptions,
  savedExtraActions,
  savedPrivacyControl,
  expandSavedBody,
  draftBodyEditor,
  recordingControls,
  onSavedAnswerNext,
  questionNavigation,
  onSkip,
  onEndToday
}) {
  const isOnboardingQuestion = isFormalOnboardingQuestion(question);
  const bookFlow = useContext(BookQuestionFlow);
  const brightAnswer = lightMode || question?.onboarding_group !== 'trial_experience';
  const footer = !savedAnswer && !isTokenMode() && (
    <div className="question-flow-end-actions mt-5 flex shrink-0 items-center justify-center gap-3 pb-2">
      {!bookFlow && !questionNavigation && onSkip && (!isOnboardingQuestion || question?.onboarding_group === "starting_motivation") && (
        <button onClick={onSkip}
          className="min-h-[48px] min-w-[120px] px-4 flex items-center justify-center text-white/42 text-[1rem] underline underline-offset-4">
          スキップ
        </button>
      )}
      {onEndToday && <button onClick={onEndToday}
        className="min-h-[48px] min-w-[120px] px-4 flex items-center justify-center text-white/42 text-[1rem] underline underline-offset-4">
        今日はここまで
      </button>}
    </div>
  );

  const body=savedAnswer && getSavedBody(savedAnswer.answer);
  const [voiceOptions,setVoiceOptions]=useState(false);
  const [privacySavingId,setPrivacySavingId]=useState(null);
  const answerId=savedAnswer?.answer?.id;
  const privacyControl=savedPrivacyControl?.(saving => {
    setPrivacySavingId(previous => saving ? answerId : previous===answerId ? null : previous);
  });
  const voiceChoices=savedVoiceOptions || (voiceOptions && onRestartVoice && onAppendVoice &&
    <VoiceAnswerOptions restartLabel={savedRestartLabel} onAppend={()=>{setVoiceOptions(false);onAppendVoice();}}
      onRestart={()=>{setVoiceOptions(false);onRestartVoice();}}/>);
  useEffect(()=>{setVoiceOptions(false);},[question.user_question_id]);
  return (
    <QuestionAnswerSurface question={question} userName={userName} storyProgress={storyProgress}
      audio={savedAnswer && !savedAnswer.unavailable && !savedAnswer.loading ? savedAnswer.audio : undefined}
      questionNavigation={questionNavigation && { ...questionNavigation, disabled:questionNavigation.disabled || Boolean(answerId && privacySavingId===answerId) }}
      reviewingAnswer={Boolean(savedAnswer && !savedAnswer.unavailable)}
      compactHint={savedAnswer && (savedAnswer.loading || body.length>100 || savedAnswer.audio.length>0 || savedAnswer.photos.length>0)} onBack={onBack} brightAnswer={brightAnswer} skyOverride={skyOverride} footer={footer} sectionLabel={sectionLabel}
      photos={brightAnswer && !savedAnswer && <AnswerPhotoStrip photos={photos}
        onOpen={photo => window.open(photo.url, '_blank', 'noopener,noreferrer')} onRemove={onPhotoRemove} />}>
      {pendingPhoto && <PendingBookAnswerPhoto file={pendingPhoto.file}
        saving={photoSaveState === 'saving'} failed={photoRetryError} onRetry={onPhotoRetry} />}
      {savedAnswer?.loading && !savedAnswer.unavailable
        ? <p className="question-guidance-line" role="status">語りと添付を読み込んでいます…</p>
        : savedAnswer ? <div className="recording-control-dock recording-control-dock--start recording-control-dock--choice">
        {savedAnswer.error && <div className="answer-photo-recovery" role="alert">
          <p>一部の添付を読み込めませんでした。</p>
          {onSavedMediaRetry && <button type="button" onClick={onSavedMediaRetry}>添付をもう一度読み込む</button>}
        </div>}
        {savedAnswer.unavailable && <p role="status">回答済みです。このアカウントで表示できる語りはありません。</p>}
        {!savedAnswer.unavailable && <BookAnswerContent key={question.user_question_id} editing={editingSaved} showFullBody={expandSavedBody} bodyEditor={draftBodyEditor} onPhotoRemove={onSavedPhotoRemove} body={body} photos={savedAnswer.photos}/>}
        {!editingSaved && (recordingControls || <>
          {!savedAnswer.unavailable && (onAppendVoice || onWrite || onPhoto) && <AnswerEntryChoices
            compact={writtenReview} voiceLabel={writtenReview ? '語る' : savedVoiceLabel} voiceIcon={savedVoiceIcon}
            onVoice={onRestartVoice && onAppendVoice ? ()=>setVoiceOptions(value=>!value) : onAppendVoice}
            onWrite={onWrite} hasBody={Boolean(body.trim())}
            beforePhoto={voiceChoices}
            onPhoto={onPhoto} photoDisabled={photoDisabled || savedAnswer.photos.length>=3}/>}
          {writtenReview && !savedAnswer.unavailable && voiceChoices}
          {savedExtraActions}
          {!writtenReview && privacyControl}
          {(!questionNavigation?.onNext || savedFinishLabel || writtenReview) && <button type="button"
            className="answer-review__finish" disabled={Boolean(answerId && privacySavingId===answerId)}
            onClick={onSavedAnswerNext}>{savedFinishLabel ?? (writtenReview ? '保存して次へ' : '次の問いへ')}</button>}
          {writtenReview && privacyControl}
        </>)}
      </div> : brightAnswer ? <div className="recording-control-dock recording-control-dock--start recording-control-dock--choice">
        <AnswerEntryChoices onVoice={onNext} onWrite={onWrite} onPhoto={onPhoto} photoDisabled={photoDisabled} />
        {!pendingPhoto && <AnswerSaveStatus state={photoSaveState} hasContent={photos.length > 0 || photoSaveState === 'failed'} onRetry={onPhotoRetry} />}
        {photos.length > 0 && beforePhotoFinish}
        {photos.length > 0 && onPhotoFinish && <button type="button" className="answer-review__finish" onClick={onPhotoFinish}
          disabled={photoSaveState !== 'saved' || photoFinishing}>この問いを終える</button>}
      </div> : <div className="recording-control-dock recording-control-dock--start recording-control-dock--choice mt-5">
        <RecordingStartButton onClick={onNext} label="話して答える" />
        {onWrite && <button type="button" onClick={onWrite}
          className="recording-start-bar recording-start-bar--write" aria-label="書いて答える">
          <Pencil size={22} strokeWidth={1.7} aria-hidden="true" />
          <span>書いて答える</span>
        </button>}
      </div>}

    </QuestionAnswerSurface>
  );
}

function VoiceWave({ level = 0 }) {
  const bars = [0.24, 0.38, 0.56, 0.78, 0.62, 0.44, 0.3, 0.5, 0.72, 0.54, 0.34, 0.26];

  const noiseFloor = 0.08;
  const activeLevel = level > noiseFloor
    ? Math.min(1, (level - noiseFloor) * 2.2)
    : 0;

  return (
    <div className="voice-wave" aria-hidden="true">
      {bars.map((base, index) => {
        const height = Math.max(
          8,
          Math.min(52, 8 + base * 10 + activeLevel * base * 46)
        );

        return (
          <div
            key={index}
            className="voice-wave-bar"
            style={{
              height: `${height}px`,
              opacity: 0.5
            }}
          />
        );
      })}
    </div>
  );
}

function QuietRecordingCircle({ seconds = 0, isPaused = false }) {
  const cycleSeconds = 180;
  const progress = ((Number(seconds || 0) % cycleSeconds) / cycleSeconds) * 100;

  return (
    <div
      className="relative w-24 h-24 mx-auto"
      role="status"
      aria-label={isPaused ? "一時停止中" : "録音中"}
    >
      <div
        className={`absolute inset-0 rounded-full quiet-recording-progress ${isPaused ? "opacity-35" : ""}`}
        style={{
          background: `conic-gradient(rgba(184,95,58,0.52) ${progress}%, rgba(255,255,255,0.075) ${progress}% 100%)`
        }}
      />

      <div className="absolute inset-[3px] rounded-full bg-[#0f172a]" />

      <div className="absolute inset-[15px] rounded-full border border-white/[0.045] bg-white/[0.012]" />

      {isPaused && (
        <span className="absolute inset-0 flex items-center justify-center text-white/62 text-[0.68rem] tracking-[0.08em]">
          一時停止中
        </span>
      )}
    </div>
  );
}

export function QuestionMicCheck({onComplete,...surface}) {
  return <Scene_DailyMicCheck onComplete={onComplete} renderInline={(actions,replacement)=>
    <QuestionAnswerSurface {...surface} brightAnswer replacement={replacement}>{actions}</QuestionAnswerSurface>}/>;
}

function MicWavePanel({level}) {
  return <div className="mic-wave-panel">
    <div className="daily-mic-wave"><VoiceWave level={level}/></div>
    <p>声を出してみてください。<br/>波形が動いたらマイクは正常です。</p>
  </div>;
}

export function Scene_DailyMicCheck({ onComplete, renderInline }) {
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [micStatus, setMicStatus] = useState("idle");

  const streamRef = useRef(null);
  const audioContextRef = useRef(null);
  const waveTimerRef = useRef(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      stopCheck();
    };
  }, []);

  const stopCheck = () => {
    if (waveTimerRef.current) {
      clearInterval(waveTimerRef.current);
      waveTimerRef.current = null;
    }

    if (audioContextRef.current) {
      try { audioContextRef.current.close(); } catch (e) {}
      audioContextRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
  };

  const startCheck = async () => {
    const requestId = ++requestIdRef.current;
    setVoiceLevel(0);
    setMicStatus("checking");
    stopCheck();
 
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone API unavailable');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }

      streamRef.current = stream;
      setMicStatus("ready");

      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;

      const ctx = new AudioContext();
      audioContextRef.current = ctx;
      ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();

      analyser.fftSize = 256;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      waveTimerRef.current = setInterval(() => {
        analyser.getByteTimeDomainData(dataArray);

        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const value = (dataArray[i] - 128) / 128;
          sum += value * value;
        }

        const rms = Math.sqrt(sum / dataArray.length);
        const level = Math.min(1, rms * 5);

        setVoiceLevel(level > 0.08 ? level : 0);
      }, 120);
    } catch (e) {
      console.error(e);
      if (mountedRef.current && requestId === requestIdRef.current) {
        stopCheck();
        setMicStatus("error");
      }
    }
  };

  const proceed = (verified) => {
    requestIdRef.current += 1;
    stopCheck();
    onComplete({ verified });
  };

  if (micStatus === 'error') {
    const guide=<MicAccessGuide onRetry={startCheck} onContinue={() => proceed(false)} />;
    return renderInline ? renderInline(guide,null) : guide;
  }

  if (renderInline) {
    const ready = micStatus === 'ready';
    return renderInline(<div className="question-inline-mic">
      <button type="button" className="recording-start-bar"
        disabled={micStatus === 'checking'} onClick={ready ? () => proceed(true) : startCheck}>
        <Mic size={22} aria-hidden="true" />
        {ready ? '録音に進む' : micStatus === 'checking' ? 'マイクを確認しています…' : 'マイクのチェック'}
      </button>
      {ready ? <>

        <button type="button" className="question-mic-secondary" onClick={startCheck}>もう一度確認する</button>
      </> : <>
        <p>確認が出たら「許可」を押してください。ここでは録音・保存されません。</p>
        <button type="button" className="question-mic-secondary" onClick={() => proceed(false)}>マイクチェックをスキップ</button>
        <button type="button" className="question-mic-secondary" onClick={() => {
          requestIdRef.current += 1;
          stopCheck();
          setMicStatus('error');
        }}>「許可」が出ないとき</button>
      </>}
    </div>,ready ? <MicWavePanel level={voiceLevel}/> : null);
  }

  return <div className="daily-mic-check fade-enter">
    <p className="daily-mic-kicker">録音の準備</p>
    {micStatus === 'ready' ? <>
      <h1>マイクを<br />確認できました</h1>
      <MicWavePanel level={voiceLevel}/>
      <button type="button" className="daily-mic-primary" onClick={() => proceed(true)}>問いに進む</button>
      <button type="button" className="daily-mic-secondary" onClick={startCheck}>もう一度確認する</button>
    </> : <>
      <h1>声が届くか<br />確かめます</h1>
      <div className="daily-mic-symbol" aria-hidden="true"><Mic /></div>
      <p className="daily-mic-copy">次に小さな確認が出たら<br /><strong>「許可」</strong>を押してください。</p>
      <p className="daily-mic-note">ここでは録音・保存されません</p>
      <button type="button" className="daily-mic-primary" onClick={startCheck} disabled={micStatus === 'checking'}>
        {micStatus === 'checking' ? 'マイクを確認しています…' : 'マイクのチェック'}
      </button>
      <button type="button" className="daily-mic-secondary" onClick={() => proceed(false)}>マイクチェックをスキップ</button>
      <button type="button" className="daily-mic-quiet" onClick={() => {
        requestIdRef.current += 1;
        stopCheck();
        setMicStatus('error');
      }}>「許可」が出ないとき</button>
    </>}
  </div>;
}

export function Scene_Recording({
  question,
  lightMode = false,
  progress,
  storyProgress = progress,
  userName,
  autoStart = false,
  maxDurationSeconds = RECORDING_LIMIT_SECONDS,
  preRecordNotice = '',
  seasonalMode = false,
  pairedQuestion = false,
  controlsOnly = false,
  referencePhotos = [],
  onBack,
  registerExitGuard,
  onJourneyEvent = () => {},
  onRecordingStatus = () => {},
  onComplete
}) {
  const bookFlow = useContext(BookQuestionFlow);
  const [step, setStep] = useState(autoStart ? "checking_mic" : 0);
  const [time, setTime] = useState(0);
  const [countdown, setCountdown] = useState(3);
  const [isPaused, setIsPaused] = useState(false);
  const hasStartedRecordingRef = useRef(false);
  const autoStartRequestedRef = useRef(false);
  const timeRef = useRef(0);
  const clockRef = useRef(createRecordingClock());
  const stopRequestedRef = useRef(false);
  const stopReasonRef = useRef("manual");
  const completionSentRef = useRef(false);
  const pendingExitRef = useRef(null);
  const unsafeRecordingRef = useRef(false);
  useBookHeaderGuard(() => {
    if (step==='checking_mic' || step==='countdown' || (unsafeRecordingRef.current && stopRequestedRef.current)) return 'busy';
    return unsafeRecordingRef.current ? 'unsaved' : null;
  });
  const exitGuardRef = useRef(null);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [micTrackAvailable, setMicTrackAvailable] = useState(true);
  const [waveTick, setWaveTick] = useState(0);


  const mediaRef = useRef(null);
  const suppressCompleteRef = useRef(false);
  const chunksRef = useRef([]);
  const speechRef = useRef(null);
  const mimeTypeRef = useRef("");
  const streamRef = useRef(null);
  const recordingTimerRef = useRef(null);

  useEffect(() => {
    const warn = event => {
      if (!unsafeRecordingRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  useEffect(() => {
    if (!registerExitGuard) return undefined;
    const guard = destination => exitGuardRef.current?.(destination);
    registerExitGuard(guard);
    return () => registerExitGuard(null);
  }, [registerExitGuard]);

  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const waveTimerRef = useRef(null);

  const transcriptRef = useRef("");
  const interimRef = useRef("");

  const isFormalOnboarding = isFormalOnboardingQuestion(question);

  const sectionLabel = recordingSectionLabel(question);

  const isIOSLikeBrowser = () => {
    const ua = navigator.userAgent || "";

    return (
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    );
  };

  const debugRunIdRef = useRef(
    `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  );

  const getStreamDebug = (stream = streamRef.current) => ({
    exists: !!stream,
    active: stream?.active || false,
    tracks: stream?.getTracks?.().map(track => ({
      kind: track.kind,
      enabled: track.enabled,
      muted: track.muted,
      readyState: track.readyState,
      label: track.label
    })) || []
  });

  const getChunksDebug = () => ({
    count: chunksRef.current.length,
    totalSize: chunksRef.current.reduce((sum, chunk) => sum + (chunk?.size || 0), 0),
    items: chunksRef.current.map((chunk, index) => ({
      index,
      size: chunk?.size || 0,
      type: chunk?.type || ""
    }))
  });

  const logRecordingDebug = (label, extra = {}) => {
    console.log(`[recording-debug] ${label}`, {
      runId: debugRunIdRef.current,
      step,
      time: timeRef.current,
      mediaState: mediaRef.current?.state || null,
      mimeType: mimeTypeRef.current || "",
      stream: getStreamDebug(),
      chunks: getChunksDebug(),
      ...extra
    });
  };

useEffect(() => {
  if (recordingTimerRef.current) {
    clearInterval(recordingTimerRef.current);
    recordingTimerRef.current = null;
  }

  if (step === 1 && !isPaused) {
    const tick = () => {
      const track = streamRef.current?.getAudioTracks?.()[0]
        || streamRef.current?.getTracks?.().find(candidate => candidate.kind === "audio");
      setMicTrackAvailable(Boolean(track && track.readyState === "live" && track.enabled !== false && !track.muted));
      const seconds = clockRef.current.seconds();
      timeRef.current = seconds;
      setTime(seconds);
      if (seconds >= maxDurationSeconds) stop("limit");
    };
    recordingTimerRef.current = setInterval(tick, 250);
    tick();

    document.body.classList.add("is-recording");
  } else {
    document.body.classList.remove("is-recording");
  }

  return () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }

    document.body.classList.remove("is-recording");
  };
}, [step, isPaused, maxDurationSeconds]);

useEffect(() => {
    console.log("[recording-debug] mounted", {
    runId: debugRunIdRef.current
    });

  return () => {
    console.log("[recording-debug] unmount cleanup", {
      runId: debugRunIdRef.current,
      mediaState: mediaRef.current?.state || null,
      stream: getStreamDebug(),
      chunks: getChunksDebug(),
      suppressComplete: suppressCompleteRef.current
    });

    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }

    if (speechRef.current) {
      try { speechRef.current.stop(); } catch (e) {}
      speechRef.current = null;
    }

    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      suppressCompleteRef.current = true;
      try { mediaRef.current.stop(); } catch (e) {}
    }

    stopWaveMonitor();

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        try { track.stop(); } catch (e) {}
      });
      streamRef.current = null;
    }

    document.body.classList.remove("is-recording");
  };
}, []);


useEffect(() => {
  if (step !== "countdown") return;

  setCountdown(3);
  hasStartedRecordingRef.current = false;

  const timer = setInterval(() => {
    setCountdown(current => {
      const next = current - 1;

      if (next === (seasonalMode ? 0 : 1) && !hasStartedRecordingRef.current) {
        hasStartedRecordingRef.current = true;
        startActualRecording();
      }

      if (next <= 0) {
        clearInterval(timer);
        setStep(1);
        return 1;
      }

      return next;
    });
  }, 1000);

  return () => clearInterval(timer);
}, [step, isPaused, seasonalMode]);

  const startWaveMonitor = async (stream) => {
    if (isIOSLikeBrowser()) {
      console.log("[recording-debug] wave monitor skipped on iOS", {
        runId: debugRunIdRef.current,
        stream: getStreamDebug(stream)
      });

      return;
    }

    try {
      stopWaveMonitor();

      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;

      const ctx = new AudioContext();

      if (ctx.state === "suspended") {
        try {
          await ctx.resume();
        } catch (e) {
          console.warn("audio context resume failed", e);
        }
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();

      analyser.fftSize = 256;
      source.connect(analyser);

      audioContextRef.current = ctx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      waveTimerRef.current = setInterval(() => {
        analyser.getByteTimeDomainData(dataArray);

        let sum = 0;

        for (let i = 0; i < dataArray.length; i++) {
          const value = (dataArray[i] - 128) / 128;
          sum += value * value;
        }

        const rms = Math.sqrt(sum / dataArray.length);
        const level = Math.min(1, rms * 5);

        setVoiceLevel(level > 0.08 ? level : 0);
        setWaveTick(t => t + 1);
      }, 120);
    } catch (e) {
      console.warn("wave monitor failed", e);
    }
  };



  const stopWaveMonitor = () => {
    if (waveTimerRef.current) {
      clearInterval(waveTimerRef.current);
      waveTimerRef.current = null;
    }

    if (audioContextRef.current) {
      try { audioContextRef.current.close(); } catch (e) {}
      audioContextRef.current = null;
    }

    analyserRef.current = null;
    setVoiceLevel(0);
  };

  const getSupportedMimeType = () => {
    const types = [
      "audio/mp4",
      "audio/aac",
      "audio/webm;codecs=opus",
      "audio/webm"
    ];

    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";

    return types.find(type => MediaRecorder.isTypeSupported(type)) || "";
  };

const start = async () => {
  setStep("checking_mic");

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true
    });

    streamRef.current = stream;

    console.log("[recording-debug] recorder-first: wave monitor not started before recorder", {
      runId: debugRunIdRef.current,
      stream: getStreamDebug(stream)
    });

    setCountdown(3);
    hasStartedRecordingRef.current = false;
    setStep("countdown");

  } catch (e) {
    console.error(e);
    setStep("mic_error");
    onJourneyEvent(e?.name === 'NotAllowedError' ? 'mic_denied' : 'mic_unavailable');
    onRecordingStatus('recording_failed', e?.name === 'NotAllowedError' ? 'mic_permission'
      : e?.name === 'NotFoundError' ? 'mic_missing' : 'mic_unavailable');
  }
};

useEffect(() => {
  if (!autoStart || autoStartRequestedRef.current) return;

  autoStartRequestedRef.current = true;
  start();
}, [autoStart]);


const startActualRecording = async (preparedStream = null) => {
  logRecordingDebug("startActualRecording called", {
    preparedStreamExists: !!preparedStream,
    hasAnalyser: !!analyserRef.current
  });

  suppressCompleteRef.current = false;
  stopRequestedRef.current = false;
  completionSentRef.current = false;
  stopReasonRef.current = "manual";

  setTime(0);
  timeRef.current = 0;
  setIsPaused(false);
  setVoiceLevel(0);

    transcriptRef.current = "";
    interimRef.current = "";
    chunksRef.current = [];

    try {
    let stream = streamRef.current;

    if (!stream || !stream.getAudioTracks().some(track => track.readyState === 'live')) {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });

      streamRef.current = stream;
    }

      const mimeType = getSupportedMimeType();

      mimeTypeRef.current = mimeType;

      console.log("[recording-debug] before MediaRecorder create", {
        runId: debugRunIdRef.current,
        selectedMimeType: mimeType,
        stream: getStreamDebug(stream),
        mediaRecorderSupported: !!window.MediaRecorder
      });

      mediaRef.current = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );

      console.log("[recording-debug] MediaRecorder created", {
        runId: debugRunIdRef.current,
        recorderState: mediaRef.current?.state || null,
        recorderMimeType: mediaRef.current?.mimeType || null
      });

      mediaRef.current.ondataavailable = e => {
        console.log("[recording-debug] dataavailable", {
          runId: debugRunIdRef.current,
          size: e.data?.size || 0,
          type: e.data?.type || "",
          recorderState: mediaRef.current?.state || null,
          chunksBefore: chunksRef.current.length
        });

        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRef.current.onerror = e => {
        onJourneyEvent('recording_failed');
        onRecordingStatus('recording_failed','recorder_error');
        unsafeRecordingRef.current = false;
        pendingExitRef.current = null;
        clockRef.current.pause();
        setStep('mic_error');
        console.error("[recording-debug] MediaRecorder error", {
          runId: debugRunIdRef.current,
          error: e
        });
      };

mediaRef.current.onstop = () => {
  if (completionSentRef.current) return;
  completionSentRef.current = true;
  clockRef.current.pause();
  timeRef.current = clockRef.current.seconds();
  console.log("[recording-debug] MediaRecorder onstop", {
    runId: debugRunIdRef.current,
    suppressComplete: suppressCompleteRef.current,
    mediaState: mediaRef.current?.state || null,
    finalMimeType: mimeTypeRef.current || mediaRef.current?.mimeType || "",
    chunks: getChunksDebug(),
    stream: getStreamDebug(),
    duration: timeRef.current
  });

  if (suppressCompleteRef.current) {
    stopWaveMonitor();

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }

    mediaRef.current = null;
    return;
  }

  const finalMimeType =
    chunksRef.current.find(chunk => chunk.type)?.type ||
    mediaRef.current?.mimeType ||
    mimeTypeRef.current ||
    "audio/mp4";

        const blob = new Blob(chunksRef.current, {
          type: finalMimeType
        });

        console.log("[recording-debug] blob created", {
          runId: debugRunIdRef.current,
          blobType: blob.type,
          blobSize: blob.size,
          chunks: getChunksDebug(),
          duration: timeRef.current
        });

        if (!blob.size) {
          unsafeRecordingRef.current = false;
          pendingExitRef.current = null;
          console.warn("[recording-debug] empty blob detected", {
            runId: debugRunIdRef.current,
            duration: timeRef.current,
            chunks: getChunksDebug(),
            stream: getStreamDebug()
          });

          stopWaveMonitor();

          if (streamRef.current) {
            streamRef.current.getTracks().forEach(t => t.stop());
            streamRef.current = null;
          }

          mediaRef.current = null;

          onRecordingStatus('recording_failed','empty_recording');
          setStep('mic_error');
          return;
        }

        const url = URL.createObjectURL(blob);

        const finalTranscript = [transcriptRef.current, interimRef.current].filter(Boolean).join(" ").trim();

        onJourneyEvent('recording_end');
        onRecordingStatus('recording_end','recording');
        Promise.resolve().then(() => onComplete(
          finalTranscript,
          timeRef.current,
          url,
          blob,
          { stopReason: stopReasonRef.current }
        )).then(saved => {
          if (saved === false) return;
          unsafeRecordingRef.current = false;
          const destination = pendingExitRef.current;
          pendingExitRef.current = null;
          destination?.();
        }).catch(error => console.error('recording completion failed', error));

        stopWaveMonitor();

        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop());
          streamRef.current = null;
        }

        mediaRef.current = null;

      };

// iOS can emit an empty final blob when a timeslice is flushed just before
// stop. Let its recorder deliver the complete clip in the stop event.
if (isIOSLikeBrowser()) mediaRef.current.start();
else mediaRef.current.start(1000);
unsafeRecordingRef.current = true;
onJourneyEvent('recording_start');
clockRef.current.start();

console.log("[recording-debug] MediaRecorder started with timeslice", {
  runId: debugRunIdRef.current,
  recorderState: mediaRef.current.state,
  recorderMimeType: mediaRef.current.mimeType,
  timesliceMs: isIOSLikeBrowser() ? null : 1000
});

console.log("[recording-debug] recorder-only: wave monitor not used while recording", {
  runId: debugRunIdRef.current,
  stream: getStreamDebug(stream),
  isIOSLikeBrowser: isIOSLikeBrowser()
});

      // On iOS, starting SpeechRecognition can mute MediaRecorder's mic
      // track. Capture with one mic session and transcribe the saved clip.
      const SpeechRec = isIOSLikeBrowser() ? null : (window.SpeechRecognition || window.webkitSpeechRecognition);

      if (SpeechRec) {
        speechRef.current = new SpeechRec();
        speechRef.current.lang = "ja-JP";
        speechRef.current.continuous = true;
        speechRef.current.interimResults = true;

        speechRef.current.onresult = e => {
          let finalText = "";
          let interimText = "";

          for (let i = e.resultIndex; i < e.results.length; i++) {
            if (e.results[i].isFinal) {
              finalText += e.results[i][0].transcript;
            } else {
              interimText += e.results[i][0].transcript;
            }
          }

          if (finalText) {
            transcriptRef.current = `${transcriptRef.current} ${finalText}`.trim();
          }

          interimRef.current = interimText;
        };

        try {
          speechRef.current.start();
        } catch (e) {
          console.warn("speech recognition start failed", e);
        }
      }
    } catch (e) {
      console.error(e);
      stopWaveMonitor();
      onJourneyEvent(e?.name === 'NotAllowedError' ? 'mic_denied' : 'recording_failed');
      onRecordingStatus('recording_failed', e?.name === 'NotAllowedError' ? 'mic_permission'
        : e?.name === 'NotFoundError' ? 'mic_missing' : 'recorder_start');
      setStep('mic_error');
    }
  };

const pauseRecording = () => {
  if (stopRequestedRef.current) return;
  clockRef.current.pause();
  setIsPaused(true);

  if (recordingTimerRef.current) {
    clearInterval(recordingTimerRef.current);
    recordingTimerRef.current = null;
  }

    if (mediaRef.current && mediaRef.current.state === "recording") {
      try {
        mediaRef.current.pause();
      } catch (e) {
        console.warn("media recorder pause failed", e);
      }
    }

    if (speechRef.current) {
      try { speechRef.current.stop(); } catch (e) {}
    }

  };

  const resumeRecording = async () => {
    if (stopRequestedRef.current) return;
    clockRef.current.resume();
    setIsPaused(false);

    if (mediaRef.current && mediaRef.current.state === "paused") {
      try {
        mediaRef.current.resume();
      } catch (e) {
        console.warn("media recorder resume failed", e);
      }
    }

    if (speechRef.current) {
      try {
        speechRef.current.start();
      } catch (e) {
        console.warn("speech recognition resume failed", e);
      }
    }
  };

const stop = (reason = "manual") => {
  if (stopRequestedRef.current) return;
  stopRequestedRef.current = true;
  stopReasonRef.current = reason === "limit" ? "limit" : reason === "exit" ? "exit" : "manual";
  logRecordingDebug("stop clicked", {
    speechExists: !!speechRef.current,
    suppressComplete: suppressCompleteRef.current
  });

  setIsPaused(false);

  if (recordingTimerRef.current) {
    clearInterval(recordingTimerRef.current);
    recordingTimerRef.current = null;
  }

  setStep(2);

  if (speechRef.current) {
    try { speechRef.current.stop(); } catch (e) {}
  }

  const finishRecording = () => {
    logRecordingDebug("stop timeout fired");

    if (mediaRef.current && mediaRef.current.state !== "inactive") {
      console.log("[recording-debug] calling mediaRecorder.stop", {
        runId: debugRunIdRef.current,
        mediaState: mediaRef.current.state
      });

      if (!isIOSLikeBrowser()) {
        try {
          mediaRef.current.requestData?.();
        } catch (e) {
          console.warn("media recorder requestData failed", e);
        }
      }

      mediaRef.current.stop();

    } else {
      console.warn("[recording-debug] mediaRecorder not stoppable, fallback null audio", {
        runId: debugRunIdRef.current,
        mediaExists: !!mediaRef.current,
        mediaState: mediaRef.current?.state || null,
        chunks: getChunksDebug(),
        stream: getStreamDebug()
      });

      stopWaveMonitor();

      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }

      mediaRef.current = null;

      alert("録音をうまく終了できませんでした。もう一度、録音をお試しください。");
      setStep(0);
      stopRequestedRef.current = false;

    }
  };
  // Only allow a settling delay when the fallback speech recognizer can run.
  if (isIOSLikeBrowser() || stopReasonRef.current === "limit" || reason === 'exit') finishRecording();
  else setTimeout(finishRecording, 1200);
};

const requestSafeExit = destination => {
  if (stopRequestedRef.current) return;
  if (!unsafeRecordingRef.current) { destination?.(); return; }
  if (!window.confirm('録音を止めて保存してから移動しますか？')) return;
  pendingExitRef.current = destination;
  stop('exit');
};
exitGuardRef.current = requestSafeExit;

const brightAnswer = seasonalMode || lightMode || question?.onboarding_group !== 'trial_experience';
const preparing = brightAnswer && (step === 'checking_mic' || step === 'countdown');
const readyToRecord = step === 0;
const controls = <>
      {step === "checking_mic" && !brightAnswer && (
        <div className="recording-countdown-slot text-center">
          <p className="text-white/70 text-[1.05rem] text-narrative">
            マイクを確認しています
          </p>
        </div>
      )}

      {step === "mic_error" && (
        <MicAccessGuide onRetry={start} onContinue={onBack} continueLabel="問いに戻る"
          message="録音を始められませんでした。マイクの設定を確認するか、問いに戻って文章で答えられます。" />
      )}

      {step === "countdown" && question?.onboarding_group === 'trial_experience' && !seasonalMode && !lightMode && (
        <div className="recording-countdown-slot text-center">
          <p className="text-white/82 text-[4.2rem] leading-none font-light">
            {countdown}
          </p>
         </div>
      )}

{(readyToRecord || preparing || step === 1) && (
  <div className="recording-control-dock recording-control-dock--live mt-4">
          {time >= RECORDING_WARNING_SECONDS && (
            <p role="status" className="mb-4 text-amber-100/85 text-[1rem] leading-relaxed">
              まもなく録音を区切ります。続きも語れます。
            </p>
          )}
          <div className="recording-status-row" aria-live="polite" style={readyToRecord ? {visibility:"hidden"} : undefined}>
            <span className={`recording-live-dot${preparing || isPaused ? " is-paused" : micTrackAvailable ? "" : " is-mic-unavailable"}`} aria-hidden="true" />
            <span className="recording-state-label">{step === "checking_mic" ? "マイクを確認しています" : step === "countdown" ? `${countdown}　まもなく録音します` : isPaused ? "一時停止中" : "録音中"}</span>
          </div>

          <div className="recording-action-row">
          <button
            type="button"
            disabled={readyToRecord || preparing}
            onClick={isPaused ? resumeRecording : pauseRecording}
            className="recording-action-button recording-action-button--pause"
            aria-label={isPaused ? "録音を再開" : "録音を一時停止"}
          >
            {isPaused ? (
              <Play size={21} strokeWidth={1.5} fill="currentColor" aria-hidden="true" />
            ) : (
              <Pause size={21} strokeWidth={1.5} fill="currentColor" aria-hidden="true" />
            )}
            <span>{isPaused ? "再開" : "一時停止"}</span>
          </button>

          <button
            type="button"
            disabled={preparing}
            onClick={readyToRecord ? start : stop}
            className="recording-action-button recording-action-button--stop"
          >
            {readyToRecord ? <Mic size={20} aria-hidden="true"/> : <Square size={20} strokeWidth={1.45} aria-hidden="true"/>}
            <span>{readyToRecord ? "録音を始める" : "録音を終える"}</span>
          </button>
          </div>
  </div>
      )}

{step === 2 && (
  <div className="py-6">
    <p role="status" className="text-white/38 text-[1rem] tracking-widest">
      文字起こし中…
    </p>
  </div>
)}
  </>;

  const safeBack = onBack ? () => requestSafeExit(onBack) : null;
  if (controlsOnly) return <div className="answer-light-recorder">
    {controls}
    {step === 0 && preRecordNotice}
    {!bookFlow && step === 0 && onBack && <button type="button" className="recording-back-link" onClick={safeBack}>戻る</button>}
  </div>;
  if (pairedQuestion) {
    return <QuestionAnswerSurface question={question} userName={userName} storyProgress={storyProgress}
      onBack={safeBack} brightAnswer={brightAnswer} photos={<RecordingReferencePhotos urls={referencePhotos} />}>
      {controls}
      {step === 0 && preRecordNotice && <p className="mx-5 mt-4 text-sm leading-relaxed">{preRecordNotice}</p>}
    </QuestionAnswerSurface>;
  }
return (
<StorySkySurface className="answer-flow-column question-flow-content h-full flex flex-col text-center overflow-y-auto pb-4"
  surfaceClassName={brightAnswer ? 'answer-light-recorder' : ''}
  background={QUESTION_BACKGROUND}>
  <RecordingQuestionHeader question={question} userName={userName} storyProgress={storyProgress} sectionLabel={sectionLabel} isFormalOnboarding={isFormalOnboarding} progressOverride={seasonalMode ? '1 / 1' : null} onBack={safeBack} />

  <RecordingQuestionPrompt question={question} />
  {step === 0 && preRecordNotice && <p className="mx-5 mt-4 text-sm leading-relaxed text-current">{preRecordNotice}</p>}

  {referencePhotos.length > 0 && <div className="sm-recording-photos" aria-label="語りながら見る写真">
    {referencePhotos.map((url, index) => <img key={url} src={url} alt={`参考の写真 ${index + 1}`} />)}
  </div>}

  {controls}
    </StorySkySurface>
  );
}

export function Scene3_5_VoiceCheck({
  data,
  questionView,
  existingAudio = [],
  photos = [],
  carryText = '',
  onAddPhoto,
  canCommitMedia = true,
  photoSaveState = 'idle',
  onPhotoRetry,
  light = false,
  isLifeOutline = false,
  isLastLifeOutline = false,
  allowEmptyTranscript = false,
  polishText,
  allowPolish = true,
  disableEmptyEssay = false,
  errorMessage = "",
  onAddMore,
  onRetry,
  onRetryTranscription,
  onDeferTranscription,
  onLeaveRecordingReview,
  onSelectStyle,
  onUpdateText,
  onPolishWhole,
  onUseWholeCandidate,
  onDiscardWholeCandidate,
  beforeProceed,
  saveLabel,
  onProceed
}) {
  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [draftTranscript, setDraftTranscript] = useState("");
  const [polishScopeOpen,setPolishScopeOpen]=useState(false);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [styleCandidate,setStyleCandidate]=useState(null);
  const voiceOnly = data.editRecordingMode === 'voice_only';
  const audioPreviewRef = useRef(null);

  const isShortAnswer = isRecordingTooShort(data.duration);
  const hasAlreadyAddedMore = (data.addMoreCount || 0) > 0;
  const shouldSuggestAddMore = isShortAnswer && !hasAlreadyAddedMore;

  const audioPartCount = (data.audioSegments || []).length;

  const hasReachedAudioPartLimit =
    audioPartCount >= MAX_AUDIO_PARTS_PER_QUESTION;

  const canAddMore =
    !data.editRecordingMode &&
    !hasReachedAudioPartLimit;

  const hasReachedAddMoreLimit = hasReachedAudioPartLimit;

  const displayText =
    data.editedText ||
    data.transcriptReadable ||
    data.transcriptClean ||
    data.transcript ||
    "";

  const hasTranscriptionError = data.transcriptionStatus === "error";
  const hasUploadError = hasTranscriptionError && data.transcriptionFailureStage === "upload";
  const hasPolishError = data.polishStatus === "error";
  const isProcessing = data.transcriptionStatus === "processing";
  const isPolishing = data.polishStatus === "processing";
  const canUseStyles = !voiceOnly && !data.wholeTextCandidate && !hasTranscriptionError && !hasPolishError && !isProcessing && !isPolishing && !!displayText;

  const toggleAudioPreview = async () => {
    const audio = audioPreviewRef.current;
    if (!audio) return;

    if (!audio.paused) {
      audio.pause();
      setIsAudioPlaying(false);
      return;
    }

    try {
      await audio.play();
      setIsAudioPlaying(true);
    } catch (error) {
      console.warn("audio preview play failed", error);
      setIsAudioPlaying(false);
    }
  };

  useEffect(() => {
    const audio = audioPreviewRef.current;

    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, []);

  const [polishBusy,setPolishBusy]=useState(false);
  const [editError,setEditError]=useState('');
  const draftKey=data.audioUrl && 'book:voice-edit:'+data.audioUrl;
  const startTranscriptEdit = () => {
    let value=displayText;
    try {
      const stored=JSON.parse(sessionStorage.getItem(draftKey));
      if(stored?.base===displayText)value=stored.value;
    } catch {}
    setDraftTranscript(value);
    setIsEditingTranscript(true);
  };
  const changeDraft = value => {
    setDraftTranscript(value);
    if(draftKey)try{sessionStorage.setItem(draftKey,JSON.stringify({base:displayText,value}));}
    catch{setEditError('端末に下書きを保存できませんでした。');}
  };
  const cancelTranscriptEdit = () => {
    if(draftKey)sessionStorage.removeItem(draftKey);
    setIsEditingTranscript(false);
  };
  const applyTranscriptEdit = () => {
    if(!draftTranscript.trim() || !window.confirm('編集した内容に置き換えますか？'))return;
    onUpdateText?.(data.selectedStyle || 'readable',draftTranscript.trim());
    cancelTranscriptEdit();
  };
  const requestPolish = async () => {
    if(onPolishWhole)return onPolishWhole();
    setEditError('');setPolishBusy(true);
    try {
      const text=await polishText(displayText);
      setStyleCandidate({original:displayText,text});
    } catch {setEditError('文章を整えられませんでした。もう一度お試しください。');}
    finally{setPolishBusy(false);}
  };

  if (questionView) {
    const processing=isProcessing || isPolishing;
    const working=processing || polishBusy || data.wholeTextPolishStatus==='processing';
    const base=data.editRecordingMode==='append' ? data.editBaseText || '' : '';
    const reviewBody=carryText ? [carryText,displayText].filter(Boolean).join('\n\n') : displayText || base;
    const prefix=base ? base+'\n\n' : '';
    const parts=data.audioSegments?.length ? data.audioSegments : [data];
    const audio=[...existingAudio,...parts.filter(part=>part.audioUrl || part.url).map(part=>({
      url:part.audioUrl || part.url,meta_json:{duration_seconds:part.duration}
    }))];
    const comparison=data.wholeTextCandidate || styleCandidate;
    const canWriteTranscript = !voiceOnly && Boolean(onUpdateText);
    const showAddMore = canAddMore && Boolean(onAddMore);
    const showPolish = allowPolish && !isLifeOutline && !voiceOnly && Boolean(polishText || onPolishWhole);
    const polishAddition=async ()=>{
      setPolishBusy(true);setPolishScopeOpen(false);setEditError('');
      try {
        setStyleCandidate({original:displayText,text:prefix+await polishText(displayText.slice(prefix.length))});
      } catch {setEditError('文章を整えられませんでした。もう一度お試しください。');}
      finally {setPolishBusy(false);}
    };
    return <Scene1_MyPage {...questionView} lightMode expandSavedBody
      onBack={working ? undefined : comparison ? (data.wholeTextCandidate ? onDiscardWholeCandidate : ()=>setStyleCandidate(null))
        : isEditingTranscript ? cancelTranscriptEdit : questionView.onBack}
      savedAnswer={{answer:{transcript_edited:reviewBody},photos,audio}}
      draftBodyEditor={isEditingTranscript && <AnswerBodyEditor value={draftTranscript}
        onChange={changeDraft} label="語りの本文" className="book-recording-text-edit"/>}
      recordingControls={<div className="book-answer-append-actions w-full space-y-2">
        {working && <p role="status">{isProcessing ? '文字起こし中…' : '文章を整えています…'}</p>}
        {(errorMessage || editError || data.wholeTextPolishError) && <p role="alert">{errorMessage || editError || data.wholeTextPolishError}</p>}
        {data.recordingStopReason==='limit' && <p role="status">{RECORDING_LIMIT_NOTICE}</p>}
        {voiceOnly && <p>この録音はWebブックに残します。今の文章は変更しません。</p>}
        {hasPolishError && !hasTranscriptionError && <p role="status">文章を整えられませんでした。文字起こしの本文は保存できます。</p>}
        {!canCommitMedia && <AnswerSaveStatus state={photoSaveState} onRetry={onPhotoRetry}/>}
        {hasTranscriptionError && <p role="alert">{hasUploadError
          ? data.transcriptionFailurePoint === 'recording_attempt' || data.transcriptionFailurePoint === 'reserve'
            ? '録音はできましたが、この問いに声を保存する準備ができませんでした。録り直す前に、同じ録音で保存をお試しください。'
            : '録音はできましたが、送信できませんでした。通信が戻ったら、同じ録音を送れます。'
          : onDeferTranscription
            ? '録音は届いています。声を残して先に進み、あとから文字起こしできます。'
            : '文字起こしできませんでした。録音を聴いて文章を入力することもできます。'}</p>}
        {data.deferError && <p role="alert">{data.deferError}</p>}
        {hasTranscriptionError && !hasUploadError && onDeferTranscription &&
          <button type="button" className="answer-review__finish" disabled={working || !canCommitMedia} onClick={onDeferTranscription}>
            {data.deferredReturn ? '声を残したまま戻る' : '声だけ残して次へ'}
          </button>}
        {hasUploadError && onLeaveRecordingReview && (data.localRecordingDraftId || data.deferredReturn) &&
          <button type="button" className="question-mic-secondary" onClick={onLeaveRecordingReview}>録音の控えを残してBOOKホームへ</button>}
        {hasTranscriptionError && onRetryTranscription && <button type="button" className="question-mic-secondary" disabled={working} onClick={onRetryTranscription}>
          {hasUploadError ? '音声の保存をもう一度試す' : '文字起こしをもう一度試す'}
        </button>}
        {comparison ? <AnswerTextCandidate light candidate={comparison}
          onUse={data.wholeTextCandidate ? onUseWholeCandidate : ()=>{onUpdateText?.('readable',styleCandidate.text);setStyleCandidate(null);}}
          onDiscard={data.wholeTextCandidate ? onDiscardWholeCandidate : ()=>setStyleCandidate(null)}/>
        : isEditingTranscript ? <>
          <div className="answer-entry-choices">
            <button type="button" onClick={cancelTranscriptEdit}>キャンセル</button>
            <button type="button" disabled={!draftTranscript.trim()} onClick={applyTranscriptEdit}>反映する</button>
          </div>
        </> : !working && <>
          {(onAddPhoto || canWriteTranscript || showPolish) && <div className="answer-entry-choices book-answer-review-tools">
            {onAddPhoto && <button type="button" onClick={onAddPhoto}>
              <Camera aria-hidden="true"/><span>写真</span>
            </button>}
            {canWriteTranscript && <button type="button" onClick={startTranscriptEdit}>
              <Pencil aria-hidden="true"/><span>編集</span>
            </button>}
            {showPolish &&
              <AnswerPolishButton stackIcon disabled={!canUseStyles} onClick={()=>prefix && polishText && displayText.startsWith(prefix) &&
                displayText.length>prefix.length ? setPolishScopeOpen(open=>!open) : requestPolish()}/>}
          </div>}
          {polishScopeOpen && <div className="answer-entry-choices" role="group" aria-label="整える範囲を選ぶ">
            <button type="button" onClick={polishAddition}>足した内容だけ整える</button>
            <button type="button" onClick={()=>{setPolishScopeOpen(false);requestPolish();}}>文章全体を一緒に整える</button>
          </div>}
          <div className="answer-entry-choices book-voice-review-primary">
            {showAddMore && <button type="button" onClick={onAddMore}>
              <Mic aria-hidden="true"/><span>少し話し足す</span>
            </button>}
            <button type="button" className={showAddMore ? 'answer-review__finish' : 'answer-review__finish col-span-full'}
              disabled={!canCommitMedia || hasUploadError || (!displayText && !allowEmptyTranscript)} onClick={onProceed}>
              {isLifeOutline ? isLastLifeOutline ? '人生の輪郭をまとめる' : '次の問いへ' : voiceOnly ? 'この声を残す' : saveLabel || '保存する'}
            </button>
          </div>
          {onRetry && <button type="button" className="book-voice-review-retry" onClick={()=>{
            if(window.confirm('録音し直すと、今回の録音と文章が置き換わります。')){cancelTranscriptEdit();onRetry();}
          }}>録音し直す</button>}
          {beforeProceed}
        </>}
      </div>}/>
  }

  const showAddMoreSuggestion =
    shouldSuggestAddMore &&
    !isProcessing &&
    canAddMore;

  const showSubtleAddMore =
    !showAddMoreSuggestion &&
    !isProcessing &&
    canAddMore;

return (
  <div className={`h-full flex flex-col fade-enter pt-2 pb-8 overflow-hidden ${light ? 'answer-flow-column answer-light answer-voice-review' : 'px-4'}`}>

    <div className="text-center mb-4">
      <p className="text-white/86 text-[1.02rem] text-narrative">
        {isLifeOutline ? "声が届きました" : voiceOnly ? "残す声を確認します" : "語りを確認します"}
      </p>
    </div>

      <div className="flex-1 overflow-y-auto pb-6">
        <AnswerPhotoStrip photos={photos} onOpen={photo => window.open(photo.url, '_blank', 'noopener,noreferrer')} />
        {!canCommitMedia && <AnswerSaveStatus state={photoSaveState} onRetry={onPhotoRetry} />}
        {onAddPhoto && <button type="button" onClick={onAddPhoto}
          className="voice-review-secondary min-h-11 mb-3"><Camera size={18} aria-hidden="true"/>写真を添える</button>}
        {carryText && <div className="answer-review__summary mb-4"><p>{carryText}</p></div>}
        {voiceOnly && <p className="mb-5 text-white/65 text-[1rem] leading-loose">この録音はWebブックに残します。今の文章は変更しません。</p>}
        {data.wholeTextCandidate && <AnswerTextCandidate light={light} candidate={data.wholeTextCandidate}
          onUse={onUseWholeCandidate} onDiscard={onDiscardWholeCandidate}/>}
        {data.wholeTextPolishError && <p role="status" className="mb-5 text-amber-200">{data.wholeTextPolishError}</p>}
        {data.recordingStopReason === "limit" && <p role="status" className="mb-5 text-white/70 text-[1rem] leading-loose text-center">{RECORDING_LIMIT_NOTICE}</p>}
        {hasTranscriptionError && (
          <div className="glass-card p-5 mb-6">
            <p className="text-white/75 text-[1rem] leading-loose mb-3">
              {data.transcriptionFailureStage === "upload" ? "音声を保存できませんでした。" : "文字起こしを完了できませんでした。"}
            </p>

            <p className="text-white/48 text-[1rem] leading-loose mb-5">
              {data.transcriptionFailureStage === "upload"
                ? "音声のサーバー保存は完了していません。この画面を閉じずに、もう一度お試しください。"
                : "音声のアップロードは完了しています。文字起こしをもう一度試せます。"}
            </p>

            <button
              type="button"
              onClick={onRetryTranscription}
              className="btn-quiet bg-white/10 w-full py-3 rounded-full text-white"
            >
              {data.transcriptionFailureStage === "upload" ? "音声の保存をもう一度試す" : "文字起こしをもう一度試す"}
            </button>
          </div>
        )}

        {hasPolishError && !hasTranscriptionError && (
          <p role="status" className="mb-5 text-white/65 text-[1rem] leading-loose">
            文章を整えられませんでした。文字起こしの本文は保存できます。
          </p>
        )}

        <div className="voice-transcript-card glass-card p-5 mb-6">

        {/* 音声確認は文字起こしの補助操作として、控えめに表示する。 */}
        {data.audioUrl && (
          <audio
            ref={audioPreviewRef}
            src={data.audioUrl}
            className="hidden"
            onEnded={() => setIsAudioPlaying(false)}
          />
        )}

        {(isProcessing || isPolishing) && (
          <div className={`${displayText ? "mb-4" : ""} flex items-center gap-3 text-white/45 text-[1rem] leading-loose`}>
            <div className="w-3 h-3 rounded-full border-2 border-white/20 border-t-white/70 animate-spin shrink-0"></div>
            <p>{isProcessing ? "文字起こし中です" : "文章を整えています"}</p>
          </div>
        )}

         {!isProcessing && displayText ? (
          <>
            {!isEditingTranscript && (
<div>
  <p className="text-white/78 text-[1rem] leading-[2.05] whitespace-pre-wrap text-narrative">
    {displayText}
  </p>

  <div className={`mt-3 flex items-center ${
    data.audioUrl ? "justify-between" : "justify-end"
  }`}>
    {data.audioUrl && (
      <button
        type="button"
        onClick={toggleAudioPreview}
        className={`${light ? "voice-review-inline" : "w-10"} h-10 shrink-0 flex items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
          isAudioPlaying
            ? "border-amber-300/[0.35] bg-amber-400/10"
            : "border-white/[0.16] bg-white/[0.045] hover:border-white/[0.28] hover:bg-white/[0.07]"
        }`}
        aria-label={isAudioPlaying ? "録音の再生を止める" : "録音を再生する"}
        title={isAudioPlaying ? "停止" : "録音を再生"}
      >
        <span
          className={`text-[1rem] ${
            isAudioPlaying ? "text-amber-200/80" : "text-white/65"
          }`}
          aria-hidden="true"
        >
          {isAudioPlaying ? "Ⅱ" : "▶"}
        </span>
        {light && (isAudioPlaying ? "停止" : "再生")}
      </button>
    )}

    {!voiceOnly && <button
      type="button"
      onClick={startTranscriptEdit}
      disabled={polishBusy || !!styleCandidate || isPolishing || Boolean(data.wholeTextCandidate)}
      className={`${light ? "voice-review-inline" : "w-10"} h-10 shrink-0 flex items-center justify-center rounded-full border border-white/[0.16] bg-white/[0.045] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ${
        isPolishing || data.wholeTextCandidate ? "opacity-30" : "opacity-80"
      }`}
      aria-label="本文を修正する"
    >
      <Pencil size={15} className="text-white/65" strokeWidth={1.7} />{light && "本文を編集"}
    </button>}
  </div>
</div>
            )}

            {isEditingTranscript && (
              <div>
                <textarea
                  value={draftTranscript}
                  aria-label="語りの本文" onChange={e => changeDraft(e.target.value)}
                  className="w-full min-h-[220px] bg-transparent text-white/82 text-[1rem] leading-[2.05] outline-none resize-none text-narrative"
                  autoFocus
                />

                <div className="mt-5 flex gap-3">
                  <button
                    type="button"
                    onClick={cancelTranscriptEdit}
                    className="flex-1 py-3 rounded-full border border-white/10 text-white/45 text-[1rem]"
                  >
                    キャンセル
                  </button>

                  <button
                    type="button"
                    onClick={applyTranscriptEdit}
                    disabled={!draftTranscript.trim()} className="flex-1 voice-edit-apply py-3 rounded-full text-[1rem]"
                  >
                    反映する
                  </button>
                </div>
              </div>
            )}
          </>
        ) : !isProcessing ? (
          <div className="space-y-3">
            <p className="text-white/45 text-[1rem] leading-loose">文字起こしを取得できませんでした。</p>
            {data.audioUrl && <button type="button" onClick={toggleAudioPreview}
              className="min-h-10 text-white/70 underline underline-offset-4"
              aria-label={isAudioPlaying ? "録音の再生を止める" : "録音を再生する"}>
              {isAudioPlaying ? "再生を止める" : "録音を再生する"}
            </button>}
          </div>
        ) : null}

        </div>

        {hasReachedAddMoreLimit && !data.editRecordingMode && (
          <div className="glass-card p-5 mb-6">
            <p className="text-white/70 text-[1rem] leading-loose mb-3">
              語り足しの上限に達しました
            </p>

            <p className="text-white/48 text-[1rem] leading-loose">
              ここからは本文の編集で整えられます。
            </p>
          </div>
        )}


      </div>

      {editError && <p role="alert">{editError}</p>}
      {!isEditingTranscript && <div className="pt-5 border-t border-white/10 space-y-4">

       {errorMessage && <p role="alert" className="text-rose-200/75 text-sm leading-loose text-center">{errorMessage}</p>}

       {showAddMoreSuggestion && (
         <button
           onClick={onAddMore}
           className={light ? "voice-review-secondary w-full" : "btn-quiet bg-white/10 w-full py-4 rounded-full text-white"}
         >
           少し話し足す
         </button>
       )}

       {showSubtleAddMore && (
         <button
           onClick={onAddMore}
           className="w-full py-3 text-white/45 text-[1rem] underline underline-offset-4"
         >
           少し話し足す
         </button>
       )}

        {beforeProceed}
        {styleCandidate && <AnswerTextCandidate light candidate={styleCandidate}
          onUse={()=>{onUpdateText?.('readable',styleCandidate.text);setStyleCandidate(null);}}
          onDiscard={()=>setStyleCandidate(null)}/>}
        <div className="book-voice-save-actions">
        {allowPolish && !isLifeOutline && !voiceOnly && (polishText || onPolishWhole) && <AnswerPolishButton
          disabled={!canUseStyles || polishBusy || !!styleCandidate || data.wholeTextPolishStatus==='processing'}
          label={data.editRecordingMode==='append' ? '文章をまとめて整える' : '整える'} onClick={requestPolish}/>}
        <button
          onClick={onProceed}
          disabled={polishBusy || !!styleCandidate || isEditingTranscript || !canCommitMedia || hasUploadError || isProcessing || isPolishing || (!displayText && !allowEmptyTranscript)
            || Boolean(data.wholeTextCandidate) || data.wholeTextPolishStatus === 'processing'}
          className={`btn-quiet w-full py-4 rounded-full text-white ${
            !canCommitMedia || hasUploadError || isProcessing || isPolishing || (!displayText && !allowEmptyTranscript)
              || data.wholeTextCandidate || data.wholeTextPolishStatus === 'processing' ? "opacity-40" : ""
          }`}
        >
          {isLifeOutline
            ? isLastLifeOutline
              ? "人生の輪郭をまとめる"
              : "次の問いへ"
            : voiceOnly ? "この声を残す" : saveLabel || (data.editRecordingMode==="append" ? "追記して保存" : "この内容で保存")}
        </button></div>

        <button
          onClick={()=>{if(window.confirm("録音し直すと、この文章・音声は上書きされます。")){cancelTranscriptEdit();onRetry();}}}
          disabled={isProcessing || isPolishing}
          className={`w-full py-3 text-white/45 text-[1rem] underline underline-offset-4 ${
            isProcessing || isPolishing ? "opacity-40" : ""
          }`}
        >
          録音をし直す
        </button>
      </div>}
    </div>
  );
}


function Scene_BetaSurveyPrompt({ survey, onOpenSurvey, onContinue }) {
  const sequenceOrder = Number(survey?.sequenceOrder || 0);

  const message =
    sequenceOrder === 5
      ? {
          main: (
            <>
              まずは初めての問いに語ってみていただき、ありがとうございます。<br />
              完璧な答えは要りません。<br />
              なかなか思い出せない間も楽しみながら進めてみてください。
            </>
          ),
          time: "所要時間30秒〜1分"
        }
      : sequenceOrder === 11
        ? {
            main: (
              <>
                ここまで語っていただき、ありがとうございます。<br />
                少しずつ、あなたの物語が形になり始めています。
              </>
            ),
            time: "所要時間1分程度"
          }
        : {
            main: (
              <>
                ここまで語っていただき、本当にありがとうございました。<br />
                最後のアンケートです。<br />
                今回の体験について、率直な感想をお聞かせください。
              </>
            ),
            time: "所要時間2〜3分"
          };

  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-6 text-center">
      <div className="space-y-6 mb-12 text-narrative">
        <p className="text-white/90 text-[1.08rem] leading-loose">
          {message.main}
        </p>

        <p className="text-white/62 text-[0.96rem] leading-loose">
          tateito yokoito をより良い体験にするために、<br />
          短いアンケートへのご協力をお願いします。<br />
          （{message.time}）
        </p>

        <p className="text-white/42 text-sm leading-loose">
          {survey?.title || "アンケート"}
        </p>
      </div>

      <div className="flex flex-col gap-4 w-full max-w-[280px]">
        <button
          type="button"
          onClick={onOpenSurvey}
          className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
        >
          アンケートに答える
        </button>

        <button
          type="button"
          onClick={onContinue}
          className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
        >
          あとで答える
        </button>
      </div>
    </div>
  );
}

function BookPageAddedVisual() {
  return (
    <div className="my-10 flex items-center justify-center gap-5" aria-hidden="true">
      <div className="relative w-12 h-16 rounded-sm border border-white/22 bg-white/[0.035] shadow-lg">
        <div className="absolute inset-x-3 top-4 h-px bg-white/18" />
        <div className="absolute inset-x-3 top-7 h-px bg-white/12" />
        <div className="absolute inset-x-3 top-10 h-px bg-white/10" />
      </div>

      <div className="text-white/28 text-xl">
        →
      </div>

      <div className="relative w-14 h-[4.25rem]">
        <div className="absolute left-0 top-1 w-12 h-16 rounded-sm border border-white/24 bg-white/[0.045] shadow-xl" />
        <div className="absolute left-2 top-0 w-12 h-16 rounded-sm border border-white/18 bg-white/[0.032]" />
        <div className="absolute right-0 top-2 h-14 w-2 rounded-r-sm bg-white/[0.12]" />
        <div className="absolute right-1 top-3 h-12 w-px bg-white/16" />
        <div className="absolute right-3 top-4 h-10 w-px bg-white/10" />
      </div>
    </div>
  );
}

export function Scene6_Completion({ onTalkMore, onHome, onEndToday }) {
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter text-center">
      <p className="text-white/90 text-[1.05rem] mb-2">
        あなたの物語に、<br/>ひとつのページが加わりました
      </p>

      <BookPageAddedVisual />

      <div className="flex flex-col gap-4 w-full max-w-[280px]">
        <button
          onClick={onTalkMore}
          className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
        >
          次の問いに進む
        </button>

        <button
          onClick={onHome}
          className="w-full py-3 text-white/45 text-sm underline underline-offset-4"
        >
          ホームへ
        </button>

        <button
          onClick={onEndToday}
          className="w-full py-3 text-white/40 text-sm underline underline-offset-4"
        >
          今日はここまで
        </button>

      </div>
    </div>
  );
}

function Scene_TokenCompletion({ onLogin }) {
  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter text-center px-6">
      <div className="space-y-7 mb-12 text-narrative">
        <p className="text-white/90 text-[1.08rem]">
          語りを保存しました
        </p>

        <p className="text-white/60 text-[0.96rem] leading-loose">
          今日の問いへの語りは、<br />
          ちゃんと残っています。
        </p>

        <p className="text-white/42 text-sm leading-loose">
          続けて語る場合や、これまでの語りを見る場合は、<br />
          本人確認をお願いします。
        </p>
      </div>

      <div className="flex flex-col gap-4 w-full max-w-[280px]">
        <button
          type="button"
          onClick={onLogin}
          className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
        >
          本人確認して続ける
        </button>

        <p className="text-white/35 text-xs leading-loose">
          この画面は、そのまま閉じて大丈夫です。
        </p>
      </div>
    </div>
  );
}

export function Scene_EndToday({
  notificationPref,
  hasSavedAnswer,
  onOpenStoryPages,
  onResume
}) {
  const nextDeliveryText = getNextDeliveryText(notificationPref);

  return (
    <div className="h-full flex flex-col items-center justify-center fade-enter px-6 py-8">
      <div className="mb-10 w-full max-w-[360px]">
        <h1 className="text-center text-[1.25rem] font-medium leading-relaxed text-white/95">
          <span className="inline-block">今日はここまでに</span><span className="inline-block">しましょう</span>
        </h1>

        <div className="mt-8 space-y-5 text-left text-base leading-[1.8] tracking-normal">
          <p className="text-white/90">
            {hasSavedAnswer ? (
              "今日の語りは保存されています。"
            ) : (
              <>
                <span className="block">今の問いは残っています。</span>
                <span className="block"><span className="inline-block">回答もスキップも</span><span className="inline-block">していません。</span></span>
              </>
            )}
          </p>

          <p className="text-white/85">
            {hasSavedAnswer
              ? nextDeliveryText
              : <><span className="inline-block">次回は同じ問いから</span><span className="inline-block">再開できます。</span></>}
          </p>

          <p className="text-white/80">
            <span className="inline-block">この画面は閉じて</span><span className="inline-block">大丈夫です。</span>
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-4 w-full max-w-[280px]">
        <button
          onClick={onOpenStoryPages}
          className="btn-quiet bg-white/10 w-full py-4 rounded-full text-base text-white"
        >
          これまでの語りを見る
        </button>

        {!hasSavedAnswer && (
          <button
            onClick={onResume}
            className="w-full py-3 text-base text-white/80 underline underline-offset-4"
          >
            問いに戻る
          </button>
        )}
      </div>
    </div>
  );
}

function CropPreview({ scanPreview, setScanPreview, updateScanPreview }) {
  const imageRef = useRef(null);
  const dragRef = useRef(null);

  const rect = scanPreview.cropRect || {
    left: 0,
    top: 0,
    right: 1,
    bottom: 1
  };

  const perspectiveEnabled = !!scanPreview.perspectiveEnabled;

  const perspectivePoints = scanPreview.perspectivePoints || {
    topLeft: { x: rect.left, y: rect.top },
    topRight: { x: rect.right, y: rect.top },
    bottomRight: { x: rect.right, y: rect.bottom },
    bottomLeft: { x: rect.left, y: rect.bottom }
  };

const [coachSeen, setCoachSeen] = useState(() => ({
  crop: localStorage.getItem("tateyoko_scan_crop_coach_seen") === "1",
  perspective: localStorage.getItem("tateyoko_scan_perspective_coach_seen") === "1"
}));

const activeCoachKey = perspectiveEnabled ? "perspective" : "crop";
const showCoachMark = !coachSeen[activeCoachKey];

const dismissCoachMark = () => {
  const storageKey = perspectiveEnabled
    ? "tateyoko_scan_perspective_coach_seen"
    : "tateyoko_scan_crop_coach_seen";

  localStorage.setItem(storageKey, "1");

  setCoachSeen(prev => ({
    ...prev,
    [activeCoachKey]: true
  }));
};

useEffect(() => {
  if (!showCoachMark) return;

  const timer = setTimeout(() => {
    const storageKey = activeCoachKey === "perspective"
      ? "tateyoko_scan_perspective_coach_seen"
      : "tateyoko_scan_crop_coach_seen";

    localStorage.setItem(storageKey, "1");

    setCoachSeen(prev => ({
      ...prev,
      [activeCoachKey]: true
    }));
  }, 5000);

  return () => clearTimeout(timer);
}, [showCoachMark, activeCoachKey]);

  const clampCropRect = (nextRect) => {
    const minSize = 0.05;

    let left = Math.max(0, Math.min(0.95, Number(nextRect.left) || 0));
    let top = Math.max(0, Math.min(0.95, Number(nextRect.top) || 0));
    let right = Math.max(0.05, Math.min(1, Number(nextRect.right) || 1));
    let bottom = Math.max(0.05, Math.min(1, Number(nextRect.bottom) || 1));

    if (right - left < minSize) {
      if (dragRef.current?.handle?.includes("left")) left = right - minSize;
      else right = left + minSize;
    }

    if (bottom - top < minSize) {
      if (dragRef.current?.handle?.includes("top")) top = bottom - minSize;
      else bottom = top + minSize;
    }

    return {
      left: Math.max(0, Math.min(0.95, left)),
      top: Math.max(0, Math.min(0.95, top)),
      right: Math.max(0.05, Math.min(1, right)),
      bottom: Math.max(0.05, Math.min(1, bottom))
    };
  };

  const updateLocalCropRect = (nextRect) => {
    const safeRect = clampCropRect(nextRect);

    setScanPreview(prev =>
      prev ? { ...prev, cropRect: safeRect } : prev
    );

    return safeRect;
  };

  const updateLocalPerspectivePoint = (handle, point) => {
    const safePoint = {
      x: Math.max(0, Math.min(1, point.x)),
      y: Math.max(0, Math.min(1, point.y))
    };

    const nextPoints = {
      ...perspectivePoints,
      [handle]: safePoint
    };

    setScanPreview(prev =>
      prev ? { ...prev, perspectivePoints: nextPoints } : prev
    );

    return nextPoints;
  };

const getPointInImage = (event, options = {}) => {
  const box = imageRef.current?.getBoundingClientRect();
  if (!box) return null;

  const offsetY = options.offsetY || 0;

  return {
    x: Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)),
    y: Math.max(0, Math.min(1, (event.clientY - offsetY - box.top) / box.height))
  };
};

const getRectHandlePoint = (handle) => ({
  x: handle.includes("left")
    ? rect.left
    : handle.includes("right")
      ? rect.right
      : (rect.left + rect.right) / 2,
  y: handle.includes("top")
    ? rect.top
    : handle.includes("bottom")
      ? rect.bottom
      : (rect.top + rect.bottom) / 2
});


const startDrag = (handle, event) => {
  event.preventDefault();
  event.stopPropagation();

  dismissCoachMark();

const touchPoint = getPointInImage(event);
const handlePoint = perspectiveEnabled
  ? perspectivePoints[handle]
  : getRectHandlePoint(handle);

  dragRef.current = {
    handle,
    mode: perspectiveEnabled ? "perspective" : "rect",
    lastRect: rect,
    lastPoints: perspectivePoints,
grabOffset:
  touchPoint && handlePoint
    ? {
        x: handlePoint.x - touchPoint.x,
        y: handlePoint.y - touchPoint.y
      }
    : { x: 0, y: 0 }

  };

  event.currentTarget.setPointerCapture?.(event.pointerId);
};

  const moveDrag = (event) => {
    if (!dragRef.current) return;

    event.preventDefault();

    const point = getPointInImage(event);
    if (!point) return;

    const handle = dragRef.current.handle;

if (dragRef.current.mode === "perspective") {
  const grabOffset = dragRef.current.grabOffset || { x: 0, y: 0 };

  dragRef.current.lastPoints = updateLocalPerspectivePoint(handle, {
    x: point.x + grabOffset.x,
    y: point.y + grabOffset.y
  });

  return;
}

const grabOffset = dragRef.current.grabOffset || { x: 0, y: 0 };
const adjustedPoint = {
  x: point.x + grabOffset.x,
  y: point.y + grabOffset.y
};

const nextRect = { ...(dragRef.current.lastRect || rect) };

if (handle.includes("left")) nextRect.left = adjustedPoint.x;
if (handle.includes("right")) nextRect.right = adjustedPoint.x;
if (handle.includes("top")) nextRect.top = adjustedPoint.y;
if (handle.includes("bottom")) nextRect.bottom = adjustedPoint.y;

dragRef.current.lastRect = updateLocalCropRect(nextRect);

  };

  const endDrag = () => {
    if (!dragRef.current) return;

    const currentDrag = dragRef.current;
    dragRef.current = null;

    if (currentDrag.mode === "perspective") {
      updateScanPreview({ perspectivePoints: currentDrag.lastPoints });
      return;
    }

    updateScanPreview({ cropRect: currentDrag.lastRect });
  };

  const cropStyle = {
    left: `${rect.left * 100}%`,
    top: `${rect.top * 100}%`,
    width: `${(rect.right - rect.left) * 100}%`,
    height: `${(rect.bottom - rect.top) * 100}%`
  };

const handles = [
  {
    key: "top-left",
    className: "top-0 left-0 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize"
  },
  {
    key: "top-right",
    className: "top-0 right-0 translate-x-1/2 -translate-y-1/2 cursor-nesw-resize"
  },
  {
    key: "bottom-left",
    className: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-nesw-resize"
  },
  {
    key: "bottom-right",
    className: "bottom-0 right-0 translate-x-1/2 translate-y-1/2 cursor-nwse-resize"
  },
  {
    key: "top",
    className: "top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 cursor-ns-resize"
  },
  {
    key: "bottom",
    className: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 cursor-ns-resize"
  },
  {
    key: "left",
    className: "top-1/2 left-0 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize"
  },
  {
    key: "right",
    className: "top-1/2 right-0 translate-x-1/2 -translate-y-1/2 cursor-ew-resize"
  }
];

  const perspectiveHandles = ["topLeft", "topRight", "bottomRight", "bottomLeft"];

return (
  <div
    className="photo-correction-stage rounded-2xl overflow-visible border border-white/10 bg-black/25 mb-4 shrink min-h-0"
    onContextMenu={(event) => event.preventDefault()}
    style={{
      userSelect: "none",
      WebkitUserSelect: "none",
      WebkitTouchCallout: "none"
    }}
  >
    <div className="relative mx-auto w-full max-h-[62dvh] flex items-center justify-center touch-none overflow-visible px-4 py-4">
        <div className="relative inline-block">
<img
  ref={imageRef}
  src={scanPreview.cropPreviewUrl || scanPreview.originalUrl || scanPreview.url}
  alt="スキャン写真のプレビュー"
  className="block max-w-full max-h-[58dvh] object-contain select-none"
  draggable="false"
  onContextMenu={(event) => event.preventDefault()}
/>

          {!perspectiveEnabled && (
            <div className="absolute inset-0 pointer-events-none">
              <div className="absolute bg-black/55" style={{ left: 0, top: 0, right: 0, height: `${rect.top * 100}%` }} />
              <div className="absolute bg-black/55" style={{ left: 0, top: `${rect.bottom * 100}%`, right: 0, bottom: 0 }} />
              <div className="absolute bg-black/55" style={{ left: 0, top: `${rect.top * 100}%`, width: `${rect.left * 100}%`, height: `${(rect.bottom - rect.top) * 100}%` }} />
              <div className="absolute bg-black/55" style={{ left: `${rect.right * 100}%`, top: `${rect.top * 100}%`, right: 0, height: `${(rect.bottom - rect.top) * 100}%` }} />
            </div>
          )}

          <div
            className={`absolute touch-none ${
              perspectiveEnabled
                ? "inset-0"
                : "border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            }`}
            style={perspectiveEnabled ? undefined : cropStyle}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {!perspectiveEnabled && (
              <>
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/55" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/55" />
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white/55" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white/55" />
              </>
            )}


            {perspectiveEnabled ? (
              <>
                <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <polygon
                    points={`
                      ${perspectivePoints.topLeft.x * 100},${perspectivePoints.topLeft.y * 100}
                      ${perspectivePoints.topRight.x * 100},${perspectivePoints.topRight.y * 100}
                      ${perspectivePoints.bottomRight.x * 100},${perspectivePoints.bottomRight.y * 100}
                      ${perspectivePoints.bottomLeft.x * 100},${perspectivePoints.bottomLeft.y * 100}
                    `}
                    fill="rgba(255,255,255,0.04)"
                    stroke="rgba(255,255,255,0.9)"
                    strokeWidth="0.6"
                  />
                </svg>

                {perspectiveHandles.map(key => {
                  const point = perspectivePoints[key];

                  return (
  
                <button
                  key={key}
                  type="button"
                  aria-label={`台形補正 ${key}`}
                  disabled={scanPreview.processing}
                  onPointerDown={(event) => startDrag(key, event)}
                  className="absolute w-28 h-28 rounded-full bg-white/15 border border-white/60 touch-none -translate-x-1/2 -translate-y-1/2 shadow-lg flex items-center justify-center"
                  style={{
                    left: `${point.x * 100}%`,
                    top: `${point.y * 100}%`
                  }}
                >
                  <span className="w-3 h-3 rounded-full bg-white border border-slate-950 shadow" />
                </button>
                  );
                })}
              </>
            ) : (
handles.map(handle => (
  <button
    key={handle.key}
    type="button"
    aria-label={`切り抜き ${handle.key}`}
    disabled={scanPreview.processing}
    onPointerDown={(event) => startDrag(handle.key, event)}
    onContextMenu={(event) => event.preventDefault()}
    className={`absolute w-12 h-12 rounded-full bg-white/12 border border-white/55 touch-none shadow-lg flex items-center justify-center ${handle.className}`}
  >
    <span className="w-3 h-3 rounded-full bg-white border border-slate-950 shadow" />
  </button>
))

            )}
          </div>

          {showCoachMark && (
            <div className="absolute left-1/2 bottom-5 z-20 -translate-x-1/2 rounded-full bg-black/60 border border-white/10 px-4 py-2 pointer-events-none">
              <p className="text-white/70 text-xs whitespace-nowrap">
                {perspectiveEnabled
                  ? "四隅を写真の角に合わせると、傾きを補正できます"
                  : "白い角を動かして、残したい範囲に合わせます"}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}


export function PhotoCorrectionFlow({
  open,
  title = "写真を添える",
  initialFile = null,
  initialFiles = null,
  selectionLimit = 1,
  onPickRecords = null,
  recordPhotos = null,
  bookPlacement = null,
  answerGutters = false,
  onUseOriginal = null,
  onClose,
  onComplete,
  onSkipFailedPhoto,
  awaitCompletion = false,
  prepareDeviceDraft = false,
  portalTarget = null
}) {
  const libraryInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const originalInputRef = useRef(null);
  const [pickingRecords, setPickingRecords] = useState(false);
  const [savingOriginal, setSavingOriginal] = useState(false);
  const [originalError, setOriginalError] = useState('');
  const originalFileRef = useRef(null);
  const initializedFileRef = useRef(null);
  const remainingFiles = useRef([]);
  const [batchProgress, setBatchProgress] = useState(null);
  const [selectionError, setSelectionError] = useState('');
  const confirmationLock = useRef(false);
  const [scanPreview, setScanPreview] = useState(null);
  const [bookFit, setBookFit] = useState("contain");
  const [bookPositionX, setBookPositionX] = useState(50);
  const [bookPositionY, setBookPositionY] = useState(50);

  const isDesktopBrowser =
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  const releasePreviewUrls = (preview) => {
    if (preview?.url) {
      try { URL.revokeObjectURL(preview.url); } catch (e) {}
    }

    if (preview?.originalUrl) {
      try { URL.revokeObjectURL(preview.originalUrl); } catch (e) {}
    }

    if (preview?.cropPreviewUrl) {
      try { URL.revokeObjectURL(preview.cropPreviewUrl); } catch (e) {}
    }
  };

  const closeFlow = () => {
    releasePreviewUrls(scanPreview);
    setScanPreview(null);
    remainingFiles.current = [];
    setBatchProgress(null);
    setSelectionError('');
    onClose?.();
  };

  useEffect(() => {
    if (!open) {
      setPickingRecords(false);
      initializedFileRef.current = null;
      remainingFiles.current = [];
      setBatchProgress(null);
      setSelectionError('');
      originalFileRef.current = null;
      setOriginalError('');
      setScanPreview(prev => {
        releasePreviewUrls(prev);
        return null;
      });
      return;
    }

    setBookFit("contain");
    setBookPositionX(50);
    setBookPositionY(50);

    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !portalTarget) return;
    const cancel = event => {
      event.preventDefault();
      if (!scanPreview?.processing) closeFlow();
    };
    portalTarget.addEventListener('cancel', cancel);
    return () => portalTarget.removeEventListener('cancel', cancel);
  }, [open, portalTarget, scanPreview, onClose]);

  const handleSourceSelect = async (files, inputRef) => {
    const originalFile = Array.from(files || []).find(file =>
      file && file.type && file.type.startsWith("image/")
    );

    if (!originalFile) {
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    try {
      const brightness = 8;
      const contrast = 1.1;
      const rotationDegrees = 0;
      const cropMode = "original";

      const cropPreviewFile = await processScannedPhotoFile(originalFile, {
        brightness: 0,
        contrast: 1,
        maxWidth: 2200,
        cropMode,
        rotationDegrees
      });

      const cropPreviewUrl = URL.createObjectURL(cropPreviewFile);
      const originalUrl = URL.createObjectURL(originalFile);

      setScanPreview(prev => {
        releasePreviewUrls(prev);

        return {
          originalFile,
          file: null,
          url: null,
          originalUrl,
          cropPreviewUrl,
          brightness,
          contrast,
          cropMode: "original",
          cropRect: {
            left: 0,
            top: 0,
            right: 1,
            bottom: 1
          },
          perspectiveEnabled: false,
          perspectivePoints: {
            topLeft: { x: 0, y: 0 },
            topRight: { x: 1, y: 0 },
            bottomRight: { x: 1, y: 1 },
            bottomLeft: { x: 0, y: 1 }
          },
          rotationDegrees,
          step: "crop",
          processing: false
        };
      });
      return true;
    } catch (e) {
      console.error(e);
      alert(e.message || "写真の読み込みに失敗しました。");
      return false;
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const loadNextPhoto = async () => {
    while (remainingFiles.current.length) {
      const next = remainingFiles.current.shift();
      if (await handleSourceSelect([next], { current: null })) return true;
      setBatchProgress(progress => progress && { ...progress, current: progress.current + 1 });
    }
    return false;
  };

  const chooseLibraryPhotos = async files => {
    const images = Array.from(files || []).filter(file => file.type.startsWith('image/'));
    if (!images.length) return;
    if (images.length > selectionLimit) {
      setSelectionError(`選べる写真はあと${selectionLimit}枚です。`);
      return;
    }
    setSelectionError('');
    remainingFiles.current = images;
    setBatchProgress(images.length > 1 ? { current: 1, total: images.length } : null);
    if (!await loadNextPhoto()) setBatchProgress(null);
  };

  useEffect(() => {
    const selection = initialFiles || initialFile;
    if (!open || !selection || initializedFileRef.current === selection) return;
    initializedFileRef.current = selection;
    void chooseLibraryPhotos(initialFiles || [initialFile]);
  }, [open, initialFile, initialFiles]);

  const updateScanPreview = async (nextValues = {}) => {
    const current = scanPreview;
    if (!current?.originalFile) return;

    const nextBrightness =
      nextValues.brightness !== undefined
        ? nextValues.brightness
        : current.brightness;

    const nextContrast =
      nextValues.contrast !== undefined
        ? nextValues.contrast
        : current.contrast;

    const nextCropMode =
      nextValues.cropMode !== undefined
        ? nextValues.cropMode
        : current.cropMode || "original";

    const nextRotationDegrees =
      nextValues.rotationDegrees !== undefined
        ? nextValues.rotationDegrees
        : current.rotationDegrees || 0;

    const nextCropRect = {
      left: current.cropRect?.left ?? 0,
      top: current.cropRect?.top ?? 0,
      right: current.cropRect?.right ?? 1,
      bottom: current.cropRect?.bottom ?? 1,
      ...(nextValues.cropRect || {})
    };

    const nextPerspectivePoints =
      nextValues.perspectivePoints !== undefined
        ? nextValues.perspectivePoints
        : current.perspectivePoints || null;

    const shouldBuildProcessedFile =
      nextValues.buildProcessedFile === true || current.step === "adjust";

    setScanPreview(prev =>
      prev
        ? {
            ...prev,
            brightness: nextBrightness,
            contrast: nextContrast,
            cropMode: nextCropMode,
            cropRect: nextCropRect,
            rotationDegrees: nextRotationDegrees,
            processing: true,
            perspectivePoints: nextPerspectivePoints
          }
        : prev
    );

    try {
      let cropPreviewUrl = current.cropPreviewUrl || null;

      if (!cropPreviewUrl || nextValues.rotationDegrees !== undefined) {
        const cropPreviewFile = await processScannedPhotoFile(current.originalFile, {
          brightness: 0,
          contrast: 1,
          maxWidth: 2200,
          cropMode: "original",
          rotationDegrees: nextRotationDegrees
        });

        cropPreviewUrl = URL.createObjectURL(cropPreviewFile);
      }

      let processedFile = current.file || null;
      let previewUrl = current.url || null;

      if (shouldBuildProcessedFile) {
        processedFile = await processScannedPhotoFile(current.originalFile, {
          brightness: nextBrightness,
          contrast: nextContrast,
          maxWidth: 2200,
          cropMode: nextCropMode,
          cropRect: current.perspectiveEnabled ? null : nextCropRect,
          prepareDeviceDraft,
          perspectivePoints: current.perspectiveEnabled ? nextPerspectivePoints : null,
          rotationDegrees: nextRotationDegrees
        });

        previewUrl = URL.createObjectURL(processedFile);
      }

      setScanPreview(prev => {
        if (cropPreviewUrl !== prev?.cropPreviewUrl && prev?.cropPreviewUrl) {
          try { URL.revokeObjectURL(prev.cropPreviewUrl); } catch (e) {}
        }

        if (shouldBuildProcessedFile && prev?.url && prev.url !== previewUrl) {
          try { URL.revokeObjectURL(prev.url); } catch (e) {}
        }

        return prev
          ? {
              ...prev,
              file: processedFile,
              url: previewUrl,
              cropPreviewUrl,
              brightness: nextBrightness,
              contrast: nextContrast,
              cropMode: nextCropMode,
              cropRect: nextCropRect,
              perspectivePoints: nextPerspectivePoints,
              rotationDegrees: nextRotationDegrees,
              processing: false,
              step: nextValues.nextStep || prev.step
            }
          : prev;
      });
    } catch (e) {
      console.error(e);
      alert(e.message || "補正に失敗しました。");

      setScanPreview(prev =>
        prev
          ? {
              ...prev,
              processing: false
            }
          : prev
      );
    }
  };

  const rotateScanPreview = async () => {
    if (!scanPreview) return;

    await updateScanPreview({
      rotationDegrees: ((scanPreview.rotationDegrees || 0) + 90) % 360,
      cropRect: {
        left: 0,
        top: 0,
        right: 1,
        bottom: 1
      },
      perspectivePoints: {
        topLeft: { x: 0, y: 0 },
        topRight: { x: 1, y: 0 },
        bottomRight: { x: 1, y: 1 },
        bottomLeft: { x: 0, y: 1 }
      }
    });
  };

  const completeCropStep = async () => {
    if (!scanPreview) return;

    await updateScanPreview({
      cropRect: scanPreview.cropRect,
      perspectivePoints: scanPreview.perspectivePoints || null,
      rotationDegrees: scanPreview.rotationDegrees || 0,
      buildProcessedFile: true,
      nextStep: "adjust"
    });
  };

  const confirmPhoto = async () => {
    if (!scanPreview?.file || confirmationLock.current) return;

    const file = scanPreview.file;
    if (awaitCompletion) {
      confirmationLock.current = true;
      setScanPreview(prev => prev ? {...prev, processing: true} : prev);
      try {
        await onComplete?.(file, bookPlacement ? {
          placement: bookPlacement, fit: bookFit,
          positionX: bookPositionX, positionY: bookPositionY
        } : undefined);
      } catch (error) {
        const deviceSaveFailed = error instanceof BookPhotoDeviceSaveError;
        const saveError = deviceSaveFailed || error?.message === storyPhotoLimitMessage
          ? error.message : "写真の保存を確認できませんでした。";
        setScanPreview(prev => prev ? {...prev, processing: false, saveError, deviceSaveFailed} : prev);
        confirmationLock.current = false;
        return;
      }
      setScanPreview(previous => {
        releasePreviewUrls(previous);
        return null;
      });
      if (remainingFiles.current.length) {
        setBatchProgress(progress => progress && { ...progress, current: progress.current + 1 });
        if (await loadNextPhoto()) {
          confirmationLock.current = false;
          return;
        }
      }
      confirmationLock.current = false;
      closeFlow();
      return;
    }
    releasePreviewUrls(scanPreview);
    setScanPreview(null);
    onClose?.();
    onComplete?.(file, bookPlacement ? {
      placement: bookPlacement, fit: bookFit,
      positionX: bookPositionX, positionY: bookPositionY
    } : undefined);
  };

  async function saveOriginal(file) {
    if (!file || savingOriginal) return;
    originalFileRef.current = file;
    setSavingOriginal(true);
    setOriginalError('');
    try {
      await onUseOriginal(file);
      onClose?.();
    } catch (error) {
      setOriginalError(error?.message || '写真を保存できませんでした。');
    } finally {
      setSavingOriginal(false);
    }
  }

  if (!open) return null;

  return createPortal((
    <>
      {pickingRecords && recordPhotos && <BookRecordPhotoPicker store={recordPhotos} max={selectionLimit}
        onFiles={chooseLibraryPhotos} onClose={() => setPickingRecords(false)}/>}
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        multiple={selectionLimit > 1}
        onChange={event => {
          const files = Array.from(event.currentTarget.files || []);
          event.currentTarget.value = '';
          void chooseLibraryPhotos(files);
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(event) => handleSourceSelect(event.target.files, cameraInputRef)}
      />

      {onUseOriginal && <input ref={originalInputRef} type="file" accept="image/*" className="hidden" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        void saveOriginal(file);
      }}/>}

      {!scanPreview ? (
        <div className={`fixed inset-0 z-[10000] bg-black/45 flex items-end pb-[calc(1rem+env(safe-area-inset-bottom))] photo-correction-family-tone ${answerGutters && !bookPlacement ? 'answer-flow-gutters' : 'px-4'}`}>
          <div className="photo-correction-sheet w-full rounded-3xl border border-white/10 bg-slate-950 p-5 shadow-2xl fade-enter">
            <p className="text-white/72 text-center text-narrative mb-5">
              {title}
            </p>

            <div className="space-y-3">
              {onUseOriginal && <button type="button" disabled={savingOriginal}
                onClick={() => { setOriginalError(''); originalInputRef.current?.click(); }}
                className="photo-correction-choice btn-quiet bg-white/10 w-full py-4 rounded-full text-white">
                {savingOriginal ? '保存しています…' : 'そのまま添える'}
              </button>}
              {originalError && <div role="alert"><p>{originalError}</p>
                <button type="button" disabled={savingOriginal} className="min-h-11 underline"
                  onClick={() => void saveOriginal(originalFileRef.current)}>写真を再試行する</button>
              </div>}
              <button
                type="button"
                disabled={savingOriginal}
                onClick={() => libraryInputRef.current?.click()}
                className="photo-correction-choice btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
              >
                {onPickRecords || recordPhotos || selectionLimit > 1 ? '端末から写真を選ぶ' : '画像を選んで補正する'}
              </button>
              {(onPickRecords || recordPhotos) && <button type="button" disabled={savingOriginal} onClick={onPickRecords || (() => setPickingRecords(true))}
                className="photo-correction-choice btn-quiet bg-white/10 w-full py-4 rounded-full text-white">
                記録から選ぶ
              </button>}
              {selectionError && <p role="alert">{selectionError}</p>}

              {!isDesktopBrowser && (
                <button
                  type="button"
                  disabled={savingOriginal}
                  onClick={() => cameraInputRef.current?.click()}
                  className="photo-correction-choice btn-quiet bg-white/10 w-full py-4 rounded-full text-white"
                >
                  その場で撮る
                </button>
              )}

              <button
                type="button"
                onClick={closeFlow}
                disabled={savingOriginal}
                className="w-full py-3 text-white/42 text-sm underline underline-offset-4"
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className={`fixed inset-0 z-[10000] w-[100dvw] h-[100dvh] max-w-none bg-slate-950 pt-0 pb-[calc(1rem+env(safe-area-inset-bottom))] flex flex-col fade-enter overscroll-none photo-correction-family-tone ${answerGutters && !bookPlacement ? 'answer-flow-gutters' : 'px-4'} ${bookPlacement && scanPreview.step === "adjust" ? "overflow-y-auto" : "overflow-hidden"}`}>
          {batchProgress && <p className="text-center py-2 shrink-0" role="status">
            写真 {batchProgress.current} / {batchProgress.total}枚
          </p>}
          {scanPreview.step === "crop" ? (
            <>
              <CropPreview
                scanPreview={scanPreview}
                setScanPreview={setScanPreview}
                updateScanPreview={updateScanPreview}
              />

              {scanPreview.processing && (
                <p className="text-white/35 text-xs text-center animate-pulse mb-4">
                  補正しています...
                </p>
              )}

              <div className="mt-5 flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={closeFlow}
                  disabled={scanPreview.processing}
                  className="flex-1 py-3 rounded-full border border-white/10 text-white/55 text-sm"
                >
                  戻る
                </button>

                <button
                  type="button"
                  onClick={rotateScanPreview}
                  disabled={scanPreview.processing}
                  aria-label="右に回転"
                  title="右に回転"
                  className="w-12 h-12 rounded-full border border-white/10 text-white/70 flex items-center justify-center"
                >
                  <RotateCw size={20} strokeWidth={1.8} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setScanPreview(prev =>
                      prev
                        ? {
                            ...prev,
                            perspectiveEnabled: !prev.perspectiveEnabled
                          }
                        : prev
                    );
                  }}
                  disabled={scanPreview.processing}
                  aria-label="台形補正"
                  aria-pressed={!!scanPreview.perspectiveEnabled}
                  className={`h-12 px-4 rounded-full border flex items-center justify-center gap-2 shrink-0 ${
                    scanPreview.perspectiveEnabled
                      ? "bg-white/15 border-white/30 text-white"
                      : "border-white/10 text-white/55"
                  }`}
                >
                  <ScanLine size={18} strokeWidth={1.8} />
                  <span className="text-xs tracking-widest">台形補正</span>
                </button>
              </div>

              <button
                type="button"
                onClick={completeCropStep}
                disabled={scanPreview.processing}
                className={`photo-correction-primary mt-4 btn-quiet bg-white/10 w-full py-3 rounded-full text-white text-sm ${
                  scanPreview.processing ? "opacity-40" : ""
                }`}
              >
                切り抜きを完了
              </button>
            </>
          ) : (
            <>
              {bookPlacement ? <div className="mb-3 shrink-0 text-center">
                <p className="mb-2 text-sm text-white/70">本に載る範囲</p>
                <div className={`mx-auto bg-white ${bookPlacement === "after_full" ? "aspect-[134/200] max-w-40" : "aspect-[134/100] max-w-xs"}`}>
                  <img src={scanPreview.url} alt="本の写真枠の仕上がり" className="h-full w-full" style={{objectFit: bookFit, objectPosition: `${bookPositionX}% ${bookPositionY}%`}} />
                </div>
                <div className="mt-3 flex gap-2">{[["contain", "写真全体を見せる"], ["cover", "枠いっぱいに切り抜く"]].map(([value, label]) =>
                  <button key={value} type="button" aria-pressed={bookFit === value} onClick={() => setBookFit(value)}
                    className={`flex-1 rounded-xl border px-2 py-2 text-xs ${bookFit === value ? "border-white bg-white/15" : "border-white/20"}`}>{label}</button>)}</div>
                {bookFit === "cover" && <div className="mt-3 space-y-2 text-left text-xs">
                  <label className="block">左右の位置<input type="range" min="0" max="100" value={bookPositionX} onChange={event => setBookPositionX(Number(event.target.value))} className="mt-1 block w-full" /></label>
                  <label className="block">上下の位置<input type="range" min="0" max="100" value={bookPositionY} onChange={event => setBookPositionY(Number(event.target.value))} className="mt-1 block w-full" /></label>
                </div>}
              </div> : <div className="rounded-2xl overflow-hidden border border-white/10 bg-black/25 mb-4 shrink min-h-0 flex items-center justify-center">
                <img src={scanPreview.url} alt="補正後のプレビュー" className="w-full max-h-[38dvh] object-contain" />
              </div>}

              <div className="glass-card p-5 space-y-5 shrink-0">
                <div>
                  <div className="flex justify-between mb-2">
                    <p className="text-white/45 text-xs tracking-widest">明るさ</p>
                    <p className="text-white/35 text-xs">{scanPreview.brightness}</p>
                  </div>

                  <input
                    type="range"
                    min="-24"
                    max="32"
                    step="4"
                    value={scanPreview.brightness}
                    disabled={scanPreview.processing}
                    onChange={(event) => {
                      const brightness = Number(event.target.value);
                      setScanPreview(prev => prev ? { ...prev, brightness } : prev);
                    }}
                    onPointerUp={(event) => {
                      updateScanPreview({ brightness: Number(event.currentTarget.value) });
                    }}
                    className="w-full"
                  />

                  <div className="mt-2 flex justify-between text-[10px] text-white/25">
                    <span>暗め</span>
                    <span>標準</span>
                    <span>明るめ</span>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between mb-2">
                    <p className="text-white/45 text-xs tracking-widest">コントラスト</p>
                    <p className="text-white/35 text-xs">{scanPreview.contrast.toFixed(1)}</p>
                  </div>

                  <input
                    type="range"
                    min="0.9"
                    max="1.3"
                    step="0.05"
                    value={scanPreview.contrast}
                    disabled={scanPreview.processing}
                    onChange={(event) => {
                      const contrast = Number(event.target.value);
                      setScanPreview(prev => prev ? { ...prev, contrast } : prev);
                    }}
                    onPointerUp={(event) => {
                      updateScanPreview({ contrast: Number(event.currentTarget.value) });
                    }}
                    className="w-full"
                  />

                  <div className="mt-2 flex justify-between text-[10px] text-white/25">
                    <span>淡め</span>
                    <span>標準</span>
                    <span>濃いめ</span>
                  </div>
                </div>

                {scanPreview.processing && (
                  <p className="text-white/35 text-xs text-center animate-pulse">
                    {confirmationLock.current ? '保存しています…' : '補正しています…'}
                  </p>
                )}
              </div>

              <div className="mt-5 flex gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setScanPreview(prev => prev ? { ...prev, step: "crop" } : prev)}
                  disabled={scanPreview.processing}
                  className="flex-1 py-3 rounded-full border border-white/10 text-white/55 text-sm"
                >
                  切り抜きに戻る
                </button>

                <button
                  type="button"
                  onClick={confirmPhoto}
                  disabled={scanPreview.processing}
                  className={`photo-correction-primary flex-1 btn-quiet bg-white/10 py-3 rounded-full text-white text-sm ${
                    scanPreview.processing ? "opacity-40" : ""
                  }`}
                >
                  {scanPreview.saveError ? "写真を再試行する" : bookPlacement ? "この仕上がりで本に載せる" : "この写真を使う"}
                </button>
              </div>
              {scanPreview.saveError && <div role="alert" className="text-center mt-3">
                <p>{scanPreview.saveError}</p>
                {scanPreview.deviceSaveFailed && <a className="block underline min-h-11" href={scanPreview.url}
                  download="切り抜いた写真.jpg">切り抜いた写真をダウンロード</a>}
                <button type="button" disabled={scanPreview.processing} className="min-h-11 underline"
                  onClick={() => {
                    if (scanPreview.deviceSaveFailed && !window.confirm('下書きは端末に保存されていません。写真の編集画面を閉じますか？')) return;
                    onSkipFailedPhoto?.();
                    closeFlow();
                  }}>
                  {onSkipFailedPhoto ? "この写真を後にして語りに戻る" : "閉じる"}
                </button>
              </div>}
            </>
          )}
        </div>
      )}
    </>
  ), portalTarget || document.body);
}


export function Scene_StoryPages({
  user,
  foundation,
  initialAnswerId = null,
  pendingNarrations = [],
  pendingNarrationBusy = false,
  questionSet: suppliedQuestionSet = [],
  onOpenLifeOutline,
  onTalkMore,
  onEditRecord,
  onOpenBookend,
  onBack,
  storyAccess = null,
  recordPhotos: suppliedRecordPhotos = null,
  adminPreview = null,
  renderRecordInfo,
  renderAudio,
  adminPreviewClient = null
}) {
  const supabaseClient = adminPreviewClient || applicationSupabaseClient;
  const ownRecordPhotos = useBookRecordPhotos(supabaseClient,user?.id,foundation?.project?.family_id,foundation?.project?.subject_person_id);
  const recordPhotos = !adminPreview && (suppliedRecordPhotos || ownRecordPhotos);
  const [photoRecordTarget,setPhotoRecordTarget] = useState(null);
  const [accessQuestions, setAccessQuestions] = useState([]);
  const questionSet = storyAccess ? accessQuestions : suppliedQuestionSet;
  const storyEpoch = useRef(0);
  const storyWriteLock = useRef(false);

  const getStoryBody = (answer) => {
    const selectedStyle = answer?.selected_style || "";

    if (answer.transcript_edited) {
      return answer.transcript_edited;
    }

    if (selectedStyle === "clean" || selectedStyle === "transcript_clean") {
      return (
        answer.transcript_clean ||
        answer.transcript_raw ||
        answer.snippet ||
        "（本文を読み込めませんでした）"
      );
    }

    if (selectedStyle === "essay" || selectedStyle === "transcript_essay") {
      return (
        answer.transcript_essay ||
        answer.transcript_readable ||
        answer.transcript_clean ||
        answer.transcript_raw ||
        answer.snippet ||
        "（本文を読み込めませんでした）"
      );
    }

    return (
      answer.transcript_readable ||
      answer.transcript_clean ||
      answer.transcript_raw ||
      answer.snippet ||
      "（本文を読み込めませんでした）"
    );
  };

  const getQuestionForAnswer = (answer) => {
    return questionForStory(answer, questionSet);
  };

  const getQuestionTextForAnswer = (answer) => {
    const question = getQuestionForAnswer(answer);
    return question?.content || "";
  };

  const buildChapterSections = answerRows => buildStorySections(questionSet, answerRows, {
    trialCarryDecision: foundation?.project?.trial_carry_decision,
  });

  const [answers, setAnswers] = useState([]);
  const [mediaByAnswerId, setMediaByAnswerId] = useState({});
  const [hasLifeOutline, setHasLifeOutline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deletingPhotoPath, setDeletingPhotoPath] = useState(null);
  const [uploadingPhotoAnswerId, setUploadingPhotoAnswerId] = useState(null);
  const [selectedChapterIndex, setSelectedChapterIndex] = useState(0);
  const [editingAnswer, setEditingAnswer] = useState(null);
  const [voiceActionAnswer, setVoiceActionAnswer] = useState(null);
  const [editingPhoto, setEditingPhoto] = useState(null);
  const [preparingPhotoPath, setPreparingPhotoPath] = useState(null);
  const [replacingPhotoPath, setReplacingPhotoPath] = useState(null);
  const [videoStories, setVideoStories] = useState([]);
  const [approvedThemeMemories, setApprovedThemeMemories] = useState([]);
  const [videoFlowOpen, setVideoFlowOpen] = useState(false);

  const [editSelectedStyle, setEditSelectedStyle] = useState("readable");
  const [editDraftText, setEditDraftText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  useBookHeaderGuard(() => {
    if (storyWriteLock.current || savingEdit || photoLayoutSaving || uploadingPhotoAnswerId || replacingPhotoPath) return 'busy';
    return editingAnswer || editingLayoutPhoto ? 'unsaved' : null;
  });

  useEffect(() => {
    if (!editingAnswer) return;

  const previousBodyOverflow = document.body.style.overflow;
  const previousHtmlOverflow = document.documentElement.style.overflow;

  document.body.style.overflow = "hidden";
  document.documentElement.style.overflow = "hidden";

  return () => {
    document.body.style.overflow = previousBodyOverflow;
    document.documentElement.style.overflow = previousHtmlOverflow;
  };
}, [editingAnswer]);

const loadAnswers = async (options = {}) => {
  const { showLoading = true } = options;
  const epoch = ++storyEpoch.current;
    if (adminPreview) {
      setAnswers(adminPreview.storyRows || []);
      setMediaByAnswerId(adminPreview.mediaByAnswerId || {});
      setVideoStories(adminPreview.videoStories || []);
      setApprovedThemeMemories(adminPreview.approvedThemeMemories || []);
      setHasLifeOutline(Boolean(adminPreview.lifeOutline));
      setLoading(false); return;
    }
    if (!user?.id) {
      setAnswers([]);
      setMediaByAnswerId({});
      setVideoStories([]);
      setLoading(false);
      return;
    }

    try {
     if (showLoading) setLoading(true);

      if (storyAccess) {
        // A refresh may fail after access was revoked. Do not keep old contents.
        if (showLoading) { setAnswers([]); setMediaByAnswerId({}); }
        const loaded = await storyAccess.list();
        if (storyEpoch.current !== epoch) return;
        setAccessQuestions(loaded.questionSet);
        setAnswers(loaded.answers);
        setMediaByAnswerId(loaded.mediaByAnswerId);
        setVideoStories(loaded.videoStories || []);
        setApprovedThemeMemories(loaded.approvedThemeMemories || []);
        setHasLifeOutline(Boolean(loaded.hasLifeOutline));
        return;
      }

      const answerQuery = supabaseClient
        .from("answers")
        .select(`
          id,
          book_project_id,
          user_question_id,
          meta_json,
          sequence_order,
          transcript_raw,
          transcript_clean,
          transcript_readable,
          transcript_essay,
          transcript_edited,
          text_revision,
          selected_style,
          ai_mirror,
          snippet,
          created_at
        `)
        .eq("user_id", user.id)
        .order("sequence_order", { ascending: true });

      if (foundation?.project?.id) {
        answerQuery.or(`book_project_id.eq.${foundation.project.id},book_project_id.is.null`);
      }
      const { data, error } = await answerQuery;

      if (error) throw error;

      const answerRows = data || [];
      setAnswers(answerRows);

      if (foundation?.project?.id) {
        const { data: videoRows, error: videoError } = await supabaseClient
          .from("video_stories")
          .select("id, book_project_id, slot_order, prompt_kind, prompt_text, title, source_answer_id, video_storage_path, audio_storage_path, poster_storage_path, duration_seconds, mime_type, file_size_bytes, status, transcript_text, metadata, created_at")
          .eq("book_project_id", foundation.project.id)
          .order("slot_order", { ascending: true });

        if (videoError) throw videoError;
        setVideoStories(videoRows || []);

        try {
          const { data: memoryListData, error: memoryListError } = await supabaseClient.functions.invoke(
            "theme-memory-request-response",
            { body: { action: "list_owner", bookProjectId: foundation.project.id } }
          );
          if (memoryListError || !memoryListData?.success) throw memoryListError || new Error(memoryListData?.error);
          const approvedRequests = (memoryListData.requests || []).filter(item => item.status === "approved");
          const memoryDetails = await Promise.all(approvedRequests.map(async item => {
            const { data: detailData, error: detailError } = await supabaseClient.functions.invoke(
              "theme-memory-request-response",
              { body: { action: "owner_preview", requestId: item.id } }
            );
            if (detailError || !detailData?.success) return null;
            return detailData;
          }));
          setApprovedThemeMemories(memoryDetails.filter(Boolean));
        } catch (memoryError) {
          console.warn("approved theme memories load error", memoryError);
          setApprovedThemeMemories([]);
        }
      } else {
        setVideoStories([]);
        setApprovedThemeMemories([]);
      }

      if (foundation?.project?.id) {
        const { data: introductionRow, error: introductionError } =
          await supabaseClient
            .from("project_introductions")
            .select("id")
            .eq("book_project_id", foundation.project.id)
            .eq("introduction_type", "life_outline")
            .maybeSingle();

        if (introductionError) {
          console.warn("life outline presence load error", introductionError);
        }

        setHasLifeOutline(!!introductionRow?.id);
      } else {
        setHasLifeOutline(false);
      }

      const answerIds = answerRows.map(a => a.id);

      if (answerIds.length > 0) {
        const { data: mediaRows, error: mediaError } = await supabaseClient
          .from("media_assets")
          .select("id, answer_id, asset_type, storage_path, meta_json, created_at")
          .in("answer_id", answerIds)
          .order("created_at", { ascending: true });

        if (mediaError) console.error("media load error", mediaError);

        const grouped = {};

        for (const media of mediaRows || []) {
          if (!grouped[media.answer_id]) grouped[media.answer_id] = [];

          let url = null;

          if (media.asset_type === "photo") {
            const { data: signed } = await supabaseClient.storage
              .from("photos")
              .createSignedUrl(media.storage_path, 60 * 60);
            url = signed?.signedUrl || null;
          }

          if (media.asset_type === "audio") {
            const { data: signed } = await supabaseClient.storage
              .from("audio")
              .createSignedUrl(media.storage_path, 60 * 60);
            url = signed?.signedUrl || null;
          }

          grouped[media.answer_id].push({ ...media, url });
        }

        setMediaByAnswerId(grouped);
      } else {
        setMediaByAnswerId({});
      }
    } catch (e) {
      if (storyAccess) {
        if (storyEpoch.current !== epoch) return;
        setAnswers([]); setMediaByAnswerId({}); setAccessQuestions([]);
        setVideoStories([]); setApprovedThemeMemories([]); setHasLifeOutline(false);
        closeAnswerEditor();
      }
      console.error("story pages load error", e);
      alert("これまでの語りの読み込みに失敗しました。");
    } finally {
      if (showLoading && (!storyAccess || storyEpoch.current === epoch)) setLoading(false);
    }
  };

  useEffect(() => {
    loadAnswers();
    return () => { storyEpoch.current++; };
  }, [user?.id, storyAccess, adminPreview]);


const pickAnswerTextByStyle = (answer, style) => {
  if (!answer) return "";

  if (style === "clean") {
    return answer.transcript_clean || answer.transcript_readable || answer.transcript_raw || answer.snippet || "";
  }

  if (style === "essay") {
    return answer.transcript_essay || answer.transcript_readable || answer.transcript_clean || answer.transcript_raw || answer.snippet || "";
  }

  return answer.transcript_readable || answer.transcript_clean || answer.transcript_raw || answer.snippet || "";
};

const openAnswerEditor = (answer) => {
  if (!storyAccess && !adminPreview) {
    setEditingAnswer(answer);
    return;
  }
  const style =
    answer?.selected_style === "clean" || answer?.selected_style === "essay"
      ? answer.selected_style
      : "readable";

  setEditingAnswer(answer);
  setEditSelectedStyle(style);
  setEditDraftText(answer?.transcript_edited || pickAnswerTextByStyle(answer, style));
};

const closeAnswerEditor = () => {
  setEditingAnswer(null);
  setEditDraftText("");
  setEditSelectedStyle("readable");
};

const changeEditStyle = (style) => {
  setEditSelectedStyle(style);
  setEditDraftText(pickAnswerTextByStyle(editingAnswer, style));
};

const saveAnswerEdit = async () => {
  if (!editingAnswer?.id || !user?.id) return;
  if (storyWriteLock.current) return;
  storyWriteLock.current = true;

  try {
    setSavingEdit(true);

    if (storyAccess) {
      await storyAccess.saveEdit(editingAnswer, editSelectedStyle, editDraftText);
      await loadAnswers({ showLoading: false });
      closeAnswerEditor();
      return;
    }

    const { error } = await supabaseClient
      .from("answers")
      .update({
        selected_style: editSelectedStyle,
        transcript_edited: editDraftText
      })
      .eq("id", editingAnswer.id)
      .eq("user_id", user.id);

    if (error) throw error;

    await loadAnswers({ showLoading: false });
    closeAnswerEditor();
  } catch (e) {
    console.error("answer edit save error", e);
    alert("本文の保存に失敗しました。");
  } finally {
    storyWriteLock.current = false;
    setSavingEdit(false);
  }
};

const getAudioPathsForAnswer = (answerId) => {
  return (mediaByAnswerId[answerId] || [])
    .filter(item => item.asset_type === "audio" && item.storage_path)
    .map(item => item.storage_path);
};

const startEditRecordFromModal = async (mode) => {
  if (!editingAnswer || !onEditRecord) return;

  const answer = editingAnswer;
  const audioPaths = getAudioPathsForAnswer(answer.id);

  const started = await onEditRecord(answer, mode, audioPaths);

  if (started === false) return;

  closeAnswerEditor();
};

  const deletePhoto = async (photo) => {
    if (!photo?.storage_path) return;

    if (!storyAccess && photo.answer_id) {
      const { data: linked, error: linkedError } = await supabaseClient.rpc(
        'is_person_story_linked_answer', { input_answer_id: photo.answer_id });
      if (linkedError) { alert('語りの状態を確認できませんでした。'); return; }
      if (linked) { alert('年輪と共有中の写真は、現在削除できません。'); return; }
    }

    const ok = window.confirm("この写真を語りから削除しますか？ 本の紙面からも削除されます。");
    if (!ok) return;

    try {
      setDeletingPhotoPath(photo.storage_path);

      if (storyAccess) {
        await storyAccess.removePhoto(photo);
        await loadAnswers({ showLoading: false });
        return;
      }

      const { error: storageError } = await supabaseClient.storage
        .from("photos")
        .remove([photo.storage_path]);

      if (storageError) {
        console.error("photo storage delete error", storageError);
        throw new Error("写真ファイルの削除に失敗しました");
      }

      if (photo.id) {
        const { error: dbError } = await supabaseClient
          .from("media_assets")
          .delete()
          .eq("id", photo.id)
          .eq("user_id", user.id);

        if (dbError) {
          console.error("photo media row delete error", dbError);
          throw new Error("写真情報の削除に失敗しました");
        }
      }

      await loadAnswers({ showLoading: false });
    } catch (e) {
      console.error(e);
      alert(e.message || "写真の削除に失敗しました。");
    } finally {
      setDeletingPhotoPath(null);
    }
  };

const openExistingPhotoEditor = async (photo, answerId) => {
  if (!photo?.url || !photo?.storage_path) return;

  try {
    setPreparingPhotoPath(photo.storage_path);

    const response = await fetch(photo.url);
    if (!response.ok) throw new Error("写真を読み込めませんでした");

    const blob = await response.blob();
    const contentType = blob.type || photo.meta_json?.content_type || "image/jpeg";
    const fallbackName = photo.storage_path.split("/").pop() || "photo.jpg";
    const sourceFile = new File(
      [blob],
      photo.meta_json?.file_name || fallbackName,
      { type: contentType }
    );

    setEditingPhoto({ photo, answerId, sourceFile });
  } catch (e) {
    console.error("existing photo load error", e);
    alert(e.message || "写真の読み込みに失敗しました。");
  } finally {
    setPreparingPhotoPath(null);
  }
};

const replaceStoryPhoto = async (file, target) => {
  const photo = target?.photo;

  if (!file?.type?.startsWith("image/") || !photo?.id || !user?.id) return;
  if (!storyAccess && target?.answerId) {
    const { data: linked, error: linkedError } = await supabaseClient.rpc(
      'is_person_story_linked_answer', { input_answer_id: target.answerId });
    if (linkedError) { alert('語りの状態を確認できませんでした。'); return; }
    if (linked) { alert('年輪と共有中の写真は、現在差し替えできません。'); return; }
  }

  const contentType = file.type || "image/jpeg";
  const ext = contentType.includes("png")
    ? "png"
    : contentType.includes("webp")
      ? "webp"
      : "jpg";
  const pathWithoutExtension = photo.storage_path.replace(/\.[^/.]+$/, "");
  const nextPath = `${pathWithoutExtension}-edit-${Date.now()}.${ext}`;

  try {
    setReplacingPhotoPath(photo.storage_path);

    if (storyAccess) {
      await storyAccess.addPhoto(file, target.answerId, photo.id);
      await loadAnswers({ showLoading: false });
      return;
    }

    const { error: uploadError } = await supabaseClient.storage
      .from("photos")
      .upload(nextPath, file, {
        contentType,
        upsert: false
      });

    if (uploadError) throw new Error("補正した写真の保存に失敗しました");

    const { error: updateError } = await supabaseClient
      .from("media_assets")
      .update({
        storage_path: nextPath,
        meta_json: {
          ...(photo.meta_json || {}),
          file_name: file.name || photo.meta_json?.file_name || null,
          content_type: contentType,
          corrected_at: new Date().toISOString()
        }
      })
      .eq("id", photo.id)
      .eq("user_id", user.id);

    if (updateError) {
      await supabaseClient.storage.from("photos").remove([nextPath]);
      throw new Error("補正した写真の情報を保存できませんでした");
    }

    const { error: removeError } = await supabaseClient.storage
      .from("photos")
      .remove([photo.storage_path]);

    if (removeError) {
      console.warn("old photo cleanup error", removeError);
    }

    await loadAnswers({ showLoading: false });
  } catch (e) {
    console.error("story photo replace error", e);
    if (storyAccess) throw e;
    alert(e.message || "写真の差し替えに失敗しました。");
  } finally {
    setReplacingPhotoPath(null);
  }
};

const handleStoryPhotoSelect = async (file, answerId) => {
    const selectedFiles = file?.type?.startsWith("image/") ? [file] : [];

    if (!answerId || selectedFiles.length === 0 || !user?.id) {
      return;
    }

    try {
      setUploadingPhotoAnswerId(answerId);

      if (storyAccess) {
        await storyAccess.addPhoto(file, answerId);
        await loadAnswers({ showLoading: false });
        return;
      }

      const targetAnswer = answers.find(a => a.id === answerId);
      const existingMedia = mediaByAnswerId[answerId] || [];
      const existingPhotoCount = existingMedia.filter(m => m.asset_type === "photo").length;
      if (existingPhotoCount + selectedFiles.length > STORY_PHOTO_LIMIT)
        throw new Error(storyPhotoLimitMessage);

      const photoRows = [];

      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];

        const contentType = file.type || "image/jpeg";

        const ext = contentType.includes("png")
            ? "png"
            : contentType.includes("webp")
              ? "webp"
              : "jpg";

        const photoPath = `${recordingStorageRoot(user.id, foundation.project.id, answerId)}/photo-${crypto.randomUUID()}.${ext}`;

        const { error: uploadError } = await supabaseClient.storage
          .from("photos")
          .upload(photoPath, file, {
            contentType,
            upsert: false
          });

        if (uploadError) {
          console.error("story photo upload error", uploadError);
          throw new Error("写真の保存に失敗しました");
        }

        photoRows.push({
          answer_id: answerId,
          user_id: user.id,
          family_id: foundation?.family?.id || null,
          book_project_id: targetAnswer?.book_project_id || foundation?.project?.id || null,
          person_id: foundation?.person?.id || null,
          asset_type: "photo",
          storage_path: photoPath,
          meta_json: {
            part: existingPhotoCount + i + 1,
            total_parts: existingPhotoCount + selectedFiles.length,
            file_name: file.name || null,
            content_type: contentType
          }
        });
      }

      if (photoRows.length > 0) {
        const { error: assetError } = await supabaseClient
          .from("media_assets")
          .upsert(photoRows, { onConflict: "answer_id, asset_type, storage_path" });

        if (assetError) {
          console.error("story photo media asset error", assetError);
          throw new Error("写真情報の保存に失敗しました");
        }
      }

      await loadAnswers({ showLoading: false });
    } catch (e) {
      console.error(e);
      throw e;
    } finally {
      setUploadingPhotoAnswerId(null);
    }
  };


useEffect(() => {
  const sections = buildChapterSections(answers);

  if (sections.length === 0) return;

  const currentSection = sections[selectedChapterIndex];

  if (currentSection?.answers?.length > 0) return;

  const firstAnsweredIndex = sections.findIndex(section =>
    section.answers.length > 0
  );

  if (firstAnsweredIndex >= 0) {
    setSelectedChapterIndex(firstAnsweredIndex);
  }
}, [answers, questionSet, selectedChapterIndex]);

  const chapterSections = buildChapterSections(answers);
  useEffect(() => {
    if (!initialAnswerId || !answers.length) return;
    const sectionIndex = chapterSections.findIndex(section => section.answers?.some(answer => answer.id === initialAnswerId));
    if (sectionIndex < 0) return;
    setSelectedChapterIndex(sectionIndex);
    const timer = window.setTimeout(() => {
      document.querySelector(`[data-story-answer-id="${initialAnswerId}"]`)?.scrollIntoView({block:"center",behavior:"smooth"});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [initialAnswerId, answers, questionSet]);
  const bookendMedia = kind => ({
    voice: chapterSections.find(section => section.bookendKind === kind)?.answers?.length || 0,
    video: videoStories.find(story => bookendKindForVideo(story) === kind) || null
  });
  const extraBookendTab = kind => {
    if (!onOpenBookend || chapterSections.some(section => section.bookendKind === kind)) return null;
    const saved = bookendMedia(kind);
    const shown = foundation?.project?.theme_experience_state?.[`bookend_${kind}_shown`];
    return shown || saved.video ? { kind, savedVideo: Boolean(saved.video) } : null;
  };
  const storyTabs = [
    extraBookendTab("intro"),
    ...chapterSections.map((section, sectionIndex) => ({ section, sectionIndex })),
    extraBookendTab("outro")
  ].filter(Boolean);
  const safeChapterIndex = Math.min(
    selectedChapterIndex,
    Math.max(chapterSections.length - 1, 0)
  );
  const selectedChapter = chapterSections[safeChapterIndex] || null;
  const visibleAnswers = selectedChapter?.answers || [];
  const selectedChapterIsChildhood = Boolean(
    selectedChapter && (
      selectedChapter.chapterTitle?.includes("幼") ||
      visibleAnswers.some(answer => Number(getQuestionForAnswer(answer)?.theme_order) === 1)
    )
  );
  const visibleThemeMemories = selectedChapterIsChildhood ? approvedThemeMemories : [];

return (
  <div data-story-pages-scroll className={`h-full min-h-0 flex flex-col [&>*]:shrink-0 fade-enter px-4 pt-0 pb-4 overflow-y-auto ${adminPreview ? '' : 'answer-light-page'}`}>
    {photoRecordTarget && recordPhotos && <BookRecordPhotoPicker store={recordPhotos}
      onClose={() => setPhotoRecordTarget(null)} onFiles={async files => {
        for (const file of files) await handleStoryPhotoSelect(file, photoRecordTarget);
      }}/>}
    <VideoStoryFlow
      open={videoFlowOpen}
      user={user}
      foundation={foundation}
      answers={answers}
      questionSet={questionSet}
      stories={videoStories}
      supabaseClient={supabaseClient}
      onReload={() => loadAnswers({ showLoading: false })}
      onClose={() => setVideoFlowOpen(false)}
    />
    <PhotoCorrectionFlow
      open={!!editingPhoto}
      awaitCompletion={Boolean(storyAccess)}
      title="写真を切り抜き・補正"
      initialFile={editingPhoto?.sourceFile || null}
      onClose={() => setEditingPhoto(null)}
      onComplete={async (file) => {
        const target = editingPhoto;
        if (storyAccess) {
          await replaceStoryPhoto(file, target);
          setEditingPhoto(null);
          return;
        }
        setEditingPhoto(null);
        replaceStoryPhoto(file, target);
      }}
    />

{(uploadingPhotoAnswerId || preparingPhotoPath || replacingPhotoPath) && (
  <div className="fixed left-4 right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 rounded-2xl border border-white/10 bg-slate-950/92 px-5 py-4 shadow-2xl flex items-center gap-3">
    <div className="w-4 h-4 rounded-full border-2 border-white/20 border-t-white/75 animate-spin shrink-0" />

    <p className="text-white/70 text-[1rem] tracking-widest">
      {preparingPhotoPath
        ? "写真を読み込んでいます..."
        : replacingPhotoPath
          ? "補正した写真を保存しています..."
          : "写真を保存しています..."}
    </p>
  </div>
)}
{editingAnswer && !storyAccess && !adminPreview && (
  <WrittenAnswerEditor
    userId={user?.id}
    projectId={foundation?.project?.id}
    question={getQuestionForAnswer(editingAnswer)}
    themeLabel={getQuestionForAnswer(editingAnswer) ? recordingSectionLabel(getQuestionForAnswer(editingAnswer)) : ''}
    answer={editingAnswer}
    client={supabaseClient}
    onClose={closeAnswerEditor}
    onSaved={async () => {
      await loadAnswers({ showLoading: false });
      closeAnswerEditor();
    }}
  />
)}
{editingAnswer && (storyAccess || adminPreview) && createPortal((
  <div className="fixed inset-0 z-[9999] w-[100dvw] h-[100dvh] bg-slate-950 px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex flex-col fade-enter overflow-hidden">
    <div className="shrink-0 text-center mb-4">
      <p className="text-white/82 text-[1rem] text-narrative">
        文章を整える
      </p>
    </div>

    <div className="flex gap-2 mb-4 shrink-0">
      {[
        { key: "clean", label: "そのまま" },
        { key: "readable", label: "語り調" },
        { key: "essay", label: "作品調" }
      ].map(style => (
        <button
          key={style.key}
          type="button"
          onClick={() => changeEditStyle(style.key)}
          className={`flex-1 py-2 rounded-full text-[1rem] border ${
            editSelectedStyle === style.key
              ? "bg-white/15 border-white/25 text-white"
              : "border-white/10 text-white/45"
          }`}
        >
          {style.label}
        </button>
      ))}
    </div>

    <div className="flex-1 min-h-0 glass-card p-5 overflow-hidden">
      <textarea
        value={editDraftText}
        onChange={(e) => setEditDraftText(e.target.value)}
        className="w-full h-full bg-transparent text-white/82 text-[1rem] leading-[2.05] outline-none resize-none text-narrative"
      />
    </div>

    <div className="mt-4 grid grid-cols-2 gap-3 shrink-0">
      <button
        type="button"
        onClick={() => startEditRecordFromModal("replace")}
        disabled={savingEdit}
        className="py-3 rounded-full border border-white/10 text-white/45 text-[1rem]"
      >
        語り直す
      </button>

      <button
        type="button"
        onClick={() => startEditRecordFromModal("append")}
        disabled={savingEdit || getAudioPathsForAnswer(editingAnswer.id).length >= MAX_AUDIO_PARTS_PER_QUESTION}
        className={`py-3 rounded-full border border-white/10 text-[1rem] ${
          getAudioPathsForAnswer(editingAnswer.id).length >= MAX_AUDIO_PARTS_PER_QUESTION
            ? "text-white/20 opacity-50"
            : "text-white/45"
        }`}
      >
        語り足す
      </button>
    </div>

    {getAudioPathsForAnswer(editingAnswer.id).length >= MAX_AUDIO_PARTS_PER_QUESTION && (
      <p className="mt-2 text-center text-white/28 text-[1rem] leading-loose">
        語り足しの上限に達しました<br />
        ここからは本文の編集で整えられます。
      </p>
    )}

    <div className="mt-5 flex gap-3 shrink-0">
      <button
        type="button"
        onClick={closeAnswerEditor}
        disabled={savingEdit}
        className="flex-1 py-3 rounded-full border border-white/10 text-white/55 text-[1rem]"
      >
        戻る
      </button>

      <button
        type="button"
        onClick={saveAnswerEdit}
        disabled={savingEdit}
        className={`flex-1 btn-quiet bg-white/10 py-3 rounded-full text-white text-[1rem] ${
          savingEdit ? "opacity-40" : ""
        }`}
      >
        {savingEdit ? "保存中..." : "保存する"}
      </button>
    </div>
  </div>
), document.body)}
{voiceActionAnswer && createPortal((
  <div role="dialog" aria-modal="true" className="fixed inset-0 z-[9999] flex items-end justify-center bg-slate-950/90 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
    <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#172337] p-5 text-white">
      <h2 className="text-xl mb-5">声をどう残しますか？</h2>
      <div className="space-y-3">
        {[
          ['replace','語り直す','現在の文章を新しい語りから作り直します。旧版と旧音声は履歴に残ります。'],
          ['append','語り足す','今の文章は変えず、新しい語りを段落として加えます。'],
          ['voice_only','声だけ残す','文章は変えず、Webブックで再生できる声を残します。'],
        ].map(([mode,label,description]) => <button key={mode} type="button"
          disabled={mode === 'append' && getAudioPathsForAnswer(voiceActionAnswer.id).length >= MAX_AUDIO_PARTS_PER_QUESTION}
          onClick={async () => {
            const answer = voiceActionAnswer;
            const started = await onEditRecord?.(answer,mode,getAudioPathsForAnswer(answer.id));
            if (started !== false) setVoiceActionAnswer(null);
          }} className="w-full rounded-xl border border-white/20 bg-white/[0.06] p-4 text-left disabled:opacity-40">
          <span className="block text-lg">{label}</span>
          <span className="block mt-1 text-sm text-white/55 leading-relaxed">{description}</span>
        </button>)}
      </div>
      <button type="button" onClick={() => setVoiceActionAnswer(null)} className="w-full min-h-12 mt-4 text-white/60">戻る</button>
    </div>
  </div>), document.body)}



<div className="relative flex items-center justify-center mb-3 h-10">
  <button
    type="button"
    onClick={onBack}
    className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"
    aria-label="戻る"
  >
    <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
  </button>

  <p className="text-white/85 text-[0.95rem] text-narrative">
    これまでの語り
  </p>
</div>

{storyTabs.length > 0 && (
  <div className="mb-3">
    <div className="flex gap-2 overflow-x-auto pb-1">
      {storyTabs.map(tab => {
        if (tab.kind) {
          return (
            <button
              key={`bookend:${tab.kind}`}
              type="button"
              onClick={() => tab.savedVideo ? setVideoFlowOpen(true) : onOpenBookend(tab.kind)}
              className="h-9 shrink-0 rounded-full border border-white/[0.12] bg-white/[0.07] px-4 text-[1rem] text-white/55"
              aria-label={`${BOOKEND_PROMPTS[tab.kind].label}を${tab.savedVideo ? "ビデオで見る" : "あとから語る"}`}
            >
              {tab.savedVideo ? "" : "＋ "}{BOOKEND_PROMPTS[tab.kind].label}
            </button>
          );
        }
        const { section, sectionIndex: index } = tab;
        const hasAnswers = section.answers.length > 0;
        const isSelected = index === safeChapterIndex;
        const chapterNumber = chapterSections.slice(0, index + 1).filter(item => !item.isTrial && !item.bookendKind).length;

        return (
          <button
            key={section.key}
            type="button"
            disabled={!hasAnswers}
            onClick={() => {
              if (!hasAnswers) return;
              setSelectedChapterIndex(index);
            }}
            className={`${section.isTrial || section.bookendKind ? "px-4" : "w-9"} h-9 rounded-full shrink-0 border text-[1rem] transition ${
              isSelected
                ? "bg-white text-slate-900 border-white"
                : hasAnswers
                  ? "bg-white/[0.07] text-white/55 border-white/[0.12]"
                  : "bg-transparent text-white/18 border-white/[0.06] opacity-45"
            }`}
            aria-pressed={isSelected}
            aria-label={section.bookendKind ? section.chapterTitle : section.isTrial ? `無料体験の語り ${section.answers.length}件` : `章 ${chapterNumber}${hasAnswers ? "" : " 未回答"}`}
          >
            {section.bookendKind ? section.chapterTitle : section.isTrial ? `無料体験の語り（${section.answers.length}）` : chapterNumber}
          </button>
        );
      })}
    </div>

    {selectedChapter && (
      <p className="text-center text-white/48 text-[1rem] text-narrative">
        {selectedChapter.chapterTitle}
      </p>
    )}
  </div>
)}


      <div className="space-y-5 pb-6" data-story-pages-content>
        {pendingNarrations.length > 0 && <section className="book-card space-y-3 p-4" aria-label="文字起こし待ちの声">
          <h2 className="text-base font-semibold">文字起こし待ちの声</h2>
          {pendingNarrations.map(item => <div key={item.id} className="space-y-1">
            <p>{item.title || '保存した声'}</p>
            <button type="button" className="question-mic-secondary" disabled={pendingNarrationBusy} onClick={item.resume}>
              文字起こしを再開する
            </button>
          </div>)}
        </section>}
        {loading ? (
          <div className="h-full flex items-center justify-center">
            <p className="text-white/35 text-[1rem] tracking-widest animate-pulse">読み込んでいます...</p>
          </div>
        ) : visibleAnswers.length === 0 && visibleThemeMemories.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center">
          <p className="text-white/35 text-[1rem] leading-loose">
            まだ語られていません
          </p>
          </div>
        ) : (
          <>
          {visibleAnswers.map((answer) => {
            const body = getStoryBody(answer);
            const questionText = getQuestionTextForAnswer(answer);

            const media = mediaByAnswerId[answer.id] || [];
            const photos = media.filter(m => m.asset_type === "photo" && m.url);
            const audios = media.filter(m => m.asset_type === "audio" && (m.url || (renderAudio && m.storage_path)));
            const photoOnly = photos.length > 0 && ![
              answer.transcript_edited, answer.transcript_readable, answer.transcript_clean,
              answer.transcript_essay, answer.transcript_raw, answer.snippet,
            ].some(text => String(text || '').trim());

            return (
              <article key={answer.id} data-story-answer-id={answer.id} className="glass-card p-5 text-left">
                {isTrialStoryQuestion(getQuestionForAnswer(answer)) && (
                  <p className="mb-3 text-[1rem] text-white/60">無料３問</p>
                )}
                {questionText && (
                  <div className="border-l-2 border-amber-400/60 pl-4 mb-5">
                    <p className="text-white/58 text-[1rem] leading-loose text-narrative">
                      {questionText}
                    </p>
                  </div>
                )}

<div className="mb-5 space-y-3">
  {photos.length > 0 && (
    <div className="space-y-3">
      {photos.map((photo, photoIndex) => {
          return (
        <div
          key={photo.storage_path || photoIndex}
          className="relative w-full rounded-2xl overflow-hidden border border-white/10 bg-white/5"
        >
          <img src={photo.url} alt={`写真 ${photoIndex + 1}`}
            className="block w-full max-h-[32rem] object-contain bg-black/20" />
          {photo.meta_json?.book_layout?.placement === "excluded" && (
            <span className="absolute left-3 top-3 rounded-full bg-slate-950/85 px-3 py-1 text-xs text-white">BOOKには収録しません</span>
          )}

          <button
            type="button"
            onClick={() => deletePhoto(photo)}
            disabled={deletingPhotoPath === photo.storage_path || replacingPhotoPath === photo.storage_path}
            className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/55 text-white/85 text-[1rem]"
            aria-label="写真を語りから削除"
          >
            {deletingPhotoPath === photo.storage_path ? "…" : "×"}
          </button>

          <button
            type="button"
            onClick={() => openExistingPhotoEditor(photo, answer.id)}
            disabled={preparingPhotoPath === photo.storage_path || replacingPhotoPath === photo.storage_path}
            className="absolute z-10 left-3 bottom-3 rounded-full border border-white/30 bg-slate-950/95 px-3 py-2 text-white text-[1rem] flex items-center gap-2 shadow-xl backdrop-blur"
          >
            <Pencil size={13} strokeWidth={1.8} />
            {preparingPhotoPath === photo.storage_path ? "読み込み中" : "切り抜き・補正"}
          </button>
        </div>
          );
      })}
    </div>
  )}
  <label className="w-full rounded-2xl border border-dashed border-white/10 bg-white/[0.03] h-14 flex items-center justify-center cursor-pointer focus-within:ring-2">
    <span className="text-white/42 text-[1rem] tracking-widest">
      {uploadingPhotoAnswerId === answer.id ? "写真を保存しています…" : "＋ 写真を添える"}
    </span>
    <input type="file" accept="image/*" className="sr-only" aria-label="写真を添える"
      disabled={Boolean(uploadingPhotoAnswerId) || photos.length >= STORY_PHOTO_LIMIT}
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) handleStoryPhotoSelect(file, answer.id)
          .catch(error => alert(error.message || "写真を保存できませんでした。"));
      }} />
  </label>
  {recordPhotos && <button type="button" className="answer-light-secondary min-h-11"
    disabled={Boolean(uploadingPhotoAnswerId) || photos.length >= STORY_PHOTO_LIMIT}
    onClick={() => setPhotoRecordTarget(answer.id)}>記録から選ぶ</button>}


</div>

                {!photoOnly && <p className="text-white/75 text-[0.98rem] leading-[2.15] whitespace-pre-wrap text-narrative">{body}</p>}

        <button
          type="button"
  onClick={() => openAnswerEditor(answer)}
  className="mt-5 text-white/35 text-[1rem] underline underline-offset-4"
>
  文章を編集する
</button>
{!storyAccess && !adminPreview && <button type="button"
  onClick={() => setVoiceActionAnswer(answer)}
  className="mt-5 ml-5 text-white/45 text-[1rem] underline underline-offset-4">
  語る・声を残す
</button>}

              {renderRecordInfo?.(answer, audios)}
              {audios.length > 0 && (
                <div className="mt-5 space-y-4">
                  {audios.map((audio, audioIndex) => {
                    const recordedAt = formatRecordedAt(audio.created_at);
                    const audioLabel = audios.length > 1 ? `音声 ${audioIndex + 1}` : "音声";

                    return (
                      <div key={audio.storage_path || audioIndex}>
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <p className="text-white/28 text-[1rem]">
                            {audioLabel}
                          </p>

                          {recordedAt && (
                            <p className="text-white/22 text-[1rem] tracking-widest">
                              {recordedAt}
                            </p>
                          )}
                        </div>

                        {renderAudio ? renderAudio(audio) : <audio src={audio.url} controls className="w-full" />}
                      </div>
                    );
                  })}
                </div>
              )}

              </article>
            );
          })}
          {visibleThemeMemories.map(memory => {
            const response = memory.response || {};
            const mediaUrls = memory.mediaUrls || {};
            const contributions = [
              ...(response.answers || []),
              ...(
                response.extra_response?.mode !== "none" &&
                (response.extra_response?.text || response.extra_response?.audioPath)
                  ? [response.extra_response]
                  : []
              )
            ];
            return (
              <article key={memory.request.id} className="glass-card p-5 text-left">
                <div className="mb-5 flex items-center gap-3 border-b border-white/[0.07] pb-4">
                  <Users size={18} className="text-amber-100/52" strokeWidth={1.6} />
                  <div>
                    <p className="text-[1rem] tracking-[0.16em] text-amber-100/42">家族から聞いた記憶</p>
                    <p className="mt-1 text-[1rem] text-white/58">{withHonorific(memory.request.recipientName)}から</p>
                  </div>
                </div>
                <div className="space-y-6">
                  {contributions.map((item, index) => (
                    <div key={`${item.questionId || "extra"}-${index}`}>
                      {item.prompt && <p className="border-l-2 border-amber-400/45 pl-4 text-[1rem] leading-[1.8] text-white/48">{item.prompt}</p>}
                      {item.text && <p className="mt-3 whitespace-pre-wrap text-narrative text-[0.96rem] leading-[2.1] text-white/74">{item.text}</p>}
                      {item.audioPath && mediaUrls[item.audioPath] && <audio controls src={mediaUrls[item.audioPath]} className="mt-4 w-full" />}
                    </div>
                  ))}
                </div>
                {(response.photo_paths || []).length > 0 && (
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    {response.photo_paths.map(path => mediaUrls[path] && (
                      <img key={path} src={mediaUrls[path]} alt="家族から届いた写真" className="aspect-square w-full rounded-2xl object-cover" />
                    ))}
                  </div>
                )}
              </article>
            );
          })}
          </>
        )}
      </div>

      <div className="mb-5 flex flex-wrap gap-2 border-t border-white/10 pt-5" aria-label="その他の語り">
        <button
          type="button"
          onClick={() => setVideoFlowOpen(true)}
          className="min-h-10 rounded-full border border-white/[0.12] bg-white/[0.07] px-4 text-[0.95rem] text-white/65"
        >
          ビデオ（{videoStories.length}/2）
        </button>
        {hasLifeOutline && onOpenLifeOutline && (
          <button
            type="button"
            onClick={onOpenLifeOutline}
            className="min-h-10 rounded-full border border-white/[0.12] bg-white/[0.07] px-4 text-[0.95rem] text-white/65"
          >
            人生の輪郭
          </button>
        )}
      </div>

      <div className="pt-5 border-t border-white/10 space-y-4">
        <button onClick={onTalkMore} className="btn-quiet bg-white/10 w-full py-4 rounded-full text-white">
          もう1ページ進める
        </button>
        <button onClick={onBack} className="w-full py-3 text-white/40 text-[1rem] underline underline-offset-4">
          戻る
        </button>
      </div>
    </div>
  );
}
export function Scene_NotificationSetup({
  user,
  bookProjectId,
  keepOnboardingDraft = false,
  storyName,
  recipientMode = "subject",
  initialPreference,
  notificationAccess,
  onPreferenceSaved,
  onBack,
  onComplete,
  completeLabel = "次へ",
  showCompleteButton = false,
  adminReadOnly = false,
  adminPreviewClient = null,
  bookDelivery = false,
  deliveryClient,
  onBeforeLineOauth
}) {
  const supabaseClient = deliveryClient || adminPreviewClient || applicationSupabaseClient;
  const weekdayOptions = [
    "日曜日",
    "月曜日",
    "火曜日",
    "水曜日",
    "木曜日",
    "金曜日",
    "土曜日"
  ];
  const hourOptions = Array.from({ length: 24 }, (_, index) => index);
  const minuteOptions = [0, 15, 30, 45];
  // TEST delivery is inactive, but its saved editing choices still exist.
  // This presentation-only normalization never enables a delivery schedule.
  const initialSchedules = getNotificationSchedules(notificationAccess ? {...initialPreference,is_active:true} : initialPreference);
  const [schedules, setSchedules] = useState(() => {
    const restored = keepOnboardingDraft ? readOnboardingNotificationDraft(bookProjectId) : null;
    const startingSchedules = restored || initialSchedules;
    return startingSchedules.length > 0
      ? startingSchedules.map((schedule, index) => ({ ...schedule, localId: schedule.id || `schedule-${index}` }))
      : [{ localId: "schedule-initial", weekday: 0, hour: 20, minute: 0, sort_order: 1, is_active: true }]
  });
  const [saveState, setSaveState] = useState("idle");
  const [removedSchedule, setRemovedSchedule] = useState(null);
  const [scheduleReadyForLine, setScheduleReadyForLine] = useState(() =>
    initialPreference?.is_active !== false &&
    initialPreference?.schedules?.some(schedule => schedule.enabled !== false && schedule.is_active !== false) === true
  );
  const [deliveryPreference, setDeliveryPreference] = useState(initialPreference || {});
  const [channelSavePending, setChannelSavePending] = useState(false);
  const saveQueueRef = useRef(Promise.resolve());
  const latestSaveRef = useRef(Promise.resolve());
  const saveRequestIdRef = useRef(0);
  const initialSaveStartedRef = useRef(false);
  const savedTimerRef = useRef(null);
  const undoTimerRef = useRef(null);
  const preferenceRef = useRef(initialPreference || {});

  const publishPreference = (patch, nextSchedules = bookDelivery ? preferenceRef.current.schedules || [] : schedules) => {
    const nextPreference = {
      ...preferenceRef.current,
      ...patch,
      schedules: nextSchedules
    };
    preferenceRef.current = nextPreference;
    setDeliveryPreference(nextPreference);
    onPreferenceSaved?.(nextPreference);
    return nextPreference;
  };

  const hasDuplicateSchedule = nextSchedules => {
    const keys = nextSchedules.map(schedule => (
      `${Number(schedule.weekday)}:${Number(schedule.hour)}:${Number(schedule.minute || 0)}`
    ));
    return new Set(keys).size !== keys.length;
  };

  const persistSchedules = nextSchedules => {
    if (adminReadOnly) return Promise.resolve([]);
    if (keepOnboardingDraft) writeOnboardingNotificationDraft(bookProjectId, nextSchedules);
    const requestId = saveRequestIdRef.current + 1;
    saveRequestIdRef.current = requestId;
    setSaveState("saving");
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);

    const payload = nextSchedules.map(schedule => ({
      weekday: Number(schedule.weekday),
      hour: Number(schedule.hour),
      minute: Number(schedule.minute || 0)
    }));

    const request = saveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        if (notificationAccess) {
          const saved = await notificationAccess.saveSchedules(payload);
          const savedSchedules = saved.schedules.map((schedule,index)=>({...schedule,sort_order:index+1,is_active:true}));
          publishPreference(saved, savedSchedules);
          if (keepOnboardingDraft && saveRequestIdRef.current === requestId) {
            clearOnboardingNotificationDraft(bookProjectId);
          }
          return savedSchedules;
        }
        const rpcName = bookProjectId
          ? "save_project_notification_schedules"
          : "save_own_notification_schedules";
        const rpcArguments = bookProjectId
          ? { input_book_project_id: bookProjectId, input_schedules: payload }
          : { input_schedules: payload };
        const { data, error } = await supabaseClient.rpc(rpcName, rpcArguments);
        if (error) throw error;

        const savedSchedules = (data || payload).map((schedule, index) => ({
          ...schedule,
          weekday: Number(schedule.weekday),
          hour: Number(schedule.hour),
          minute: Number(schedule.minute || 0),
          sort_order: Number(schedule.sort_order || index + 1),
          is_active: schedule.is_active !== false
        }));
        setScheduleReadyForLine(true);
        const first = savedSchedules[0];
        publishPreference({
          user_id: user?.id,
          weekday: first.weekday,
          hour: first.hour,
          minute: first.minute,
          timezone: "Asia/Tokyo",
          is_active: true,
        }, savedSchedules);
        if (keepOnboardingDraft && saveRequestIdRef.current === requestId) {
          clearOnboardingNotificationDraft(bookProjectId);
        }
        await logActivity(supabaseClient, {
          actorUserId: user?.id,
          subjectUserId: user?.id,
          action: "delivery_settings_changed",
          entityType: bookProjectId ? "book_project" : "account",
          entityId: bookProjectId || user?.id || null,
          bookProjectId: bookProjectId || null,
          metadata: { schedule_count: savedSchedules.length }
        });
        return savedSchedules;
      });

    saveQueueRef.current = request;
    latestSaveRef.current = request;
    request
      .then(() => {
        if (saveRequestIdRef.current !== requestId) return;
        setSaveState("saved");
        savedTimerRef.current = window.setTimeout(() => setSaveState("idle"), 2200);
      })
      .catch(error => {
        console.error("notification schedules save error", error);
        if (saveRequestIdRef.current === requestId) setSaveState("error");
      });
    return request;
  };

  useEffect(() => {
    if (initialSaveStartedRef.current) return;
    initialSaveStartedRef.current = true;
    if (!bookDelivery) persistSchedules(schedules);
    return () => {
      if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const applySchedules = nextSchedules => {
    if (hasDuplicateSchedule(nextSchedules)) {
      alert("同じ曜日・同じ時刻は重ねて登録できません。");
      return;
    }
    const ordered = nextSchedules.map((schedule, index) => ({ ...schedule, sort_order: index + 1 }));
    setSchedules(ordered);
    persistSchedules(ordered);
  };

  const updateSchedule = (index, patch) => {
    applySchedules(schedules.map((schedule, scheduleIndex) => (
      scheduleIndex === index ? { ...schedule, ...patch } : schedule
    )));
  };

  const addSchedule = () => {
    if (schedules.length >= 3) return;
    const last = schedules[schedules.length - 1];
    const weekday = Number(last.weekday);
    const minute = Number(last.minute || 0);
    let hour = (Number(last.hour) + 1) % 24;
    for (let offset = 1; offset <= 24; offset += 1) {
      const candidate = (Number(last.hour) + offset) % 24;
      const duplicated = schedules.some(schedule => (
        Number(schedule.weekday) === weekday &&
        Number(schedule.hour) === candidate &&
        Number(schedule.minute || 0) === minute
      ));
      if (!duplicated) { hour = candidate; break; }
    }
    applySchedules([...schedules, {
      localId: `schedule-${Date.now()}`,
      weekday,
      hour,
      minute,
      is_active: true
    }]);
  };

  const removeSchedule = index => {
    if (index === 0 || schedules.length <= 1) return;
    const removed = { schedule: schedules[index], index };
    applySchedules(schedules.filter((_, scheduleIndex) => scheduleIndex !== index));
    setRemovedSchedule(removed);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = window.setTimeout(() => setRemovedSchedule(null), 5000);
  };

  const undoRemove = () => {
    if (!removedSchedule) return;
    const next = [...schedules];
    next.splice(Math.min(removedSchedule.index, next.length), 0, removedSchedule.schedule);
    setRemovedSchedule(null);
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    applySchedules(next);
  };

  const saveContactChannel = async (channel, enabled) => {
    setChannelSavePending(true);
    const request = saveQueueRef.current.catch(() => undefined).then(async () => {
      if (notificationAccess) return notificationAccess.saveSms(enabled);
      const { data, error } = await supabaseClient.rpc("save_own_question_delivery_channels", {
        [channel === "email" ? "receive_email" : "receive_sms"]: enabled,
      });
      if (error) throw error;
      return data;
    });
    saveQueueRef.current = request;
    latestSaveRef.current = request.catch(() => undefined);
    try {
      publishPreference(await request, preferenceRef.current.schedules || schedules);
    } finally {
      setChannelSavePending(false);
    }
  };

  const finishAndContinue = async () => {
    try {
      await latestSaveRef.current;
      await onComplete?.();
    } catch (_error) {
      alert("配信日時を保存できませんでした。もう一度お試しください。");
    }
  };

  const returnAfterSave = async () => {
    try {
      await latestSaveRef.current;
      await onBack?.();
    } catch (_error) {
      alert("配信日時を保存できませんでした。もう一度お試しください。");
    }
  };

  return (
    <div className={`notification-setup h-full flex flex-col fade-enter px-4 py-8 overflow-y-auto${bookDelivery ? " notification-setup--book" : ""}`}>
      {onBack ? (
        <div className="relative flex items-center justify-center h-10 mb-8 shrink-0">
          <button
            type="button"
            onClick={returnAfterSave}
            className="absolute left-0 w-10 h-10 rounded-full border border-white/10 bg-white/[0.04] flex items-center justify-center"
            aria-label="戻る"
          >
            <ChevronLeft size={20} className="text-white/55" strokeWidth={1.8} />
          </button>
          <p className="text-white/88 text-[1.02rem] text-narrative">問いの届け方</p>
        </div>
      ) : null}

      <div className="notification-setup__content flex-1 flex flex-col justify-start">
        <div className="notification-setup__intro text-center mb-6">
          <p className="text-white/90 text-[1.1rem] text-narrative mb-2">
            {recipientMode === "facilitator" && storyName
              ? `${withHonorific(storyName)}の問いを、あなたに届けます`
              : "選んだ時間に、問いを届けます。"}
          </p>
          <p className="text-white/48 text-[.95rem] leading-relaxed">
            {recipientMode === "facilitator"
              ? "親御さんへの登録や配信はありません"
              : <>一人で静かに向き合える時間が<br />オススメです。</>}
          </p>
        </div>

        <div className="notification-setup__schedule space-y-3">
          <div className="book-delivery-schedule-title"><p className="notification-setup__schedule-title text-white/68 text-[1rem] text-narrative">受け取り時間</p>
            {bookDelivery && <span>変更を自動保存します</span>}</div>
          {schedules.map((schedule, index) => (
            <div key={schedule.localId || schedule.id || index} className="glass-card px-4 py-4 flex items-center gap-2">
              <select
                value={schedule.weekday}
                onChange={event => updateSchedule(index, { weekday: Number(event.target.value) })}
                aria-label={`${index + 1}件目の曜日`}
                className="bg-transparent text-white/88 text-[0.98rem] outline-none flex-1 min-w-0"
              >
                {weekdayOptions.map((label, weekdayIndex) => (
                  <option key={label} value={weekdayIndex} className="bg-slate-900">
                    {label}
                  </option>
                ))}
              </select>
              <div className="flex items-center gap-1 text-white/88 text-[0.98rem] shrink-0">
                <select value={schedule.hour} onChange={event => updateSchedule(index, { hour: Number(event.target.value) })} aria-label={`${index + 1}件目の時`} className="bg-transparent text-right outline-none">
                  {hourOptions.map(value => <option key={value} value={value} className="bg-slate-900">{String(value).padStart(2, "0")}</option>)}
                </select>
                <span className="text-white/30">:</span>
                <select value={schedule.minute} onChange={event => updateSchedule(index, { minute: Number(event.target.value) })} aria-label={`${index + 1}件目の分`} className="bg-transparent text-right outline-none">
                  {minuteOptions.map(value => <option key={value} value={value} className="bg-slate-900">{String(value).padStart(2, "0")}</option>)}
                </select>
              </div>
              {index > 0 ? (
                <button type="button" onClick={() => removeSchedule(index)} className="w-8 h-8 flex items-center justify-center text-white/30 text-lg" aria-label={`${index + 1}件目を削除`}>×</button>
              ) : <span className="w-8" aria-hidden="true" />}
            </div>
          ))}

          {schedules.length < 3 && (
            <button type="button" onClick={addSchedule} className="w-full py-3 flex items-center justify-center gap-2 text-white/48 text-[1rem]">
              <Plus size={16} strokeWidth={1.7} />
              受け取り時間を追加
            </button>
          )}
        </div>

        <div className="notification-setup__schedule-note mt-4 space-y-1 text-center text-[1rem] leading-relaxed text-white/30">
          <p>時間はあとで変更できます。</p>
        </div>

        <div className="notification-setup__channels mt-8 pt-7 border-t border-white/[0.08]">
          <p className="mb-4 text-white/68 text-[1rem] text-narrative">受け取り方法</p>

          <NotificationContactChannels client={supabaseClient} accountId={user?.id}
            preference={deliveryPreference} safeDelivery={Boolean(notificationAccess)}
            readyForLine={scheduleReadyForLine} onBeforeLineOauth={onBeforeLineOauth} readOnly={adminReadOnly}
            onSave={saveContactChannel}
            onChanged={patch => publishPreference(patch, preferenceRef.current.schedules || schedules)} />
        </div>

        <div className="notification-setup__status mt-4 text-center">
          {saveState === "saving" && <p className="mt-3 text-white/28 text-[1rem]">保存しています...</p>}
          {saveState === "saved" && <p className="mt-3 text-white/42 text-[1rem]">✓ 保存しました</p>}
          {saveState === "error" && <button type="button" onClick={() => persistSchedules(schedules)} className="mt-3 text-rose-200/70 text-[1rem] underline underline-offset-4">保存できませんでした。もう一度</button>}
          {removedSchedule && <button type="button" onClick={undoRemove} className="mt-3 ml-4 text-white/48 text-[1rem] underline underline-offset-4">削除を元に戻す</button>}
        </div>
      </div>

      {onComplete && (!onBack || showCompleteButton) && (
        <button type="button" onClick={finishAndContinue} disabled={saveState === "saving" || channelSavePending} className="notification-setup__complete notification-setup__submit btn-quiet bg-white/10 w-full py-4 rounded-full text-white disabled:opacity-40">
          {completeLabel}
        </button>
      )}
    </div>
  );
}



export default App;
