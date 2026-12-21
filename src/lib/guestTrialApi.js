import { BOOK_CURRICULUM_VERSION, BOOK_FREE_QUESTIONS } from './bookCurriculum.js';
import { CHILDHOOD_TRIAL_QUESTIONS } from './childhoodTrial.js';

const ids = new Set([...CHILDHOOD_TRIAL_QUESTIONS,...BOOK_FREE_QUESTIONS].map(question => question.id));
const personIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tenDays = 10 * 24 * 60 * 60 * 1000;

export function guestTrialEndpoint(supabaseUrl) {
  const url = new URL(String(supabaseUrl || '').replace(/\/$/, ''));
  if (url.protocol !== 'https:') throw new Error('体験の接続先を確認できません');
  return `${url.origin}/functions/v1/guest-trial`;
}

export async function guestTrialStorageKey(giftToken = null, personId = null) {
  if (!giftToken) return guestTrialSelfStorageKey(personId);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(giftToken));
  const fingerprint = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
  return `tateyoko:guest-trial:gift:${fingerprint}:v1`;
}

export function guestTrialSelfStorageKey(personId = null) {
  return personId ? `tateyoko:guest-trial:person:${personId}:v1` : 'tateyoko:guest-trial:self:v1';
}

export function guestTrialRingLoginUrl(personId,search='') {
  const params = new URLSearchParams({ return_trial: '1' });
  if (personIdPattern.test(personId || '')) params.set('person', personId);
  if (new URLSearchParams(search).get('family_record_sharing') === '1')
    params.set('family_record_sharing','1');
  return `/login?${params}`;
}

export function guestTrialRingReturnUrl(search) {
  const personId = new URLSearchParams(search).get('person');
  const params = new URLSearchParams({ guest_trial: '1', save: '1' });
  if (personIdPattern.test(personId || '')) params.set('person', personId);
  if (new URLSearchParams(search).get('family_record_sharing') === '1')
    params.set('family_record_sharing','1');
  return `/?${params}`;
}

export function readGuestTrialSession(storage, key) {
  let value;
  try { value = JSON.parse(storage.getItem(key) || 'null'); } catch { return null; }
  // Do not discard the only recovery capability solely from the old local
  // ten-day timestamp: a completed payment can extend server retention while
  // this device is closed. The server remains the expiry authority.
  if (!value || !/^[a-f0-9]{64}$/.test(value.token || '')
    || !Number.isFinite(Date.parse(value.expiresAt))) {
    try { storage.removeItem(key); } catch { /* Reading still fails closed. */ }
    return null;
  }
  return value;
}

export function ensureGuestTrialStorage(storage) {
  const probe = 'tateyoko:guest-trial:storage-check';
  try {
    storage.setItem(probe, 'ok');
    storage.removeItem(probe);
  } catch {
    throw new Error('このブラウザでは体験を保存できません。プライベートモードを終了して、もう一度お試しください');
  }
}

export function storeGuestTrialSession(storage, key, session) {
  if (!/^[a-f0-9]{64}$/.test(session?.sessionToken || '')) throw new Error('体験を保存できません');
  const expiresAt = String(session.expiresAt || '');
  if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt) > Date.now() + tenDays + 60000)
    throw new Error('体験の期限を確認できません');
  const value = { token: session.sessionToken, expiresAt, sessionId: session.sessionId, ...(session.questionVersion ? {questionVersion:session.questionVersion} : {}) };
  try { storage.setItem(key, JSON.stringify(value)); }
  catch { throw new Error('このブラウザでは体験を保存できません。プライベートモードを終了して、もう一度お試しください'); }
  return value;
}

export function guestTrialResumeUrl(location, session) {
  if (!/^[a-f0-9]{64}$/.test(session?.token || '')) throw new Error('再開URLを作成できません');
  const url = new URL('/', location.origin);
  url.searchParams.set('guest_trial', '1');
  const personId = new URL(location.href || location.origin).searchParams.get('person');
  if (/^[0-9a-f-]{36}$/i.test(personId || '')) url.searchParams.set('person', personId);
  url.hash = `resume=${session.token}`;
  return url.toString();
}

export function guestTrialCanonicalUrl(location, session) {
  const url = new URL(location.href);
  if (url.hostname !== 'tateyoko-book.vercel.app') return null;
  url.hostname = 'www.tateito-yokoito.jp';
  // Keep an existing session when moving between the two production hosts.
  if (!url.hash && /^[a-f0-9]{64}$/.test(session?.token || '')) url.hash = `resume=${session.token}`;
  return url.toString();
}

export function takeGuestTrialResumeToken(location = window.location) {
  const url = new URL(location.href);
  const token = new URLSearchParams(url.hash.slice(1)).get('resume');
  if (!token) return null;
  url.hash = '';
  window.history.replaceState(null, '', url);
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export async function guestTrialRequest(supabaseUrl, action, { sessionToken, giftToken, questionId, audio,
  text, style, discountCode, eventName, photo, photoId, locked, questionVersion, personId, accessToken } = {}) {
  const endpoint = guestTrialEndpoint(supabaseUrl);
  const url = `${endpoint}?action=${encodeURIComponent(action)}`;
  let body;
  let headers;
  if (action === 'start' || action === 'account-resume') {
    body = JSON.stringify({ giftToken: giftToken || null, ...(personId ? { personId } : {}),
      ...(!giftToken && questionVersion === BOOK_CURRICULUM_VERSION ? { questionVersion } : {}) });
    // A simple CORS request avoids the preflight that some mobile browsers
    // complete without sending the actual start POST. The Edge Function uses
    // request.json(), which parses this body independently of Content-Type.
    headers = { 'Content-Type': 'text/plain;charset=UTF-8', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) };
  } else {
    if (!/^[a-f0-9]{64}$/.test(sessionToken || '')) throw new Error('この体験を確認できません');
    body = new FormData();
    body.set('sessionToken', sessionToken);
    if (questionId) {
      if (!ids.has(questionId)) throw new Error('問いを確認できません');
      body.set('questionId', questionId);
    }
    if (audio) body.set('audio', audio, audio.name || 'recording.m4a');
    if (photo) body.set('photo', photo, photo.name || 'photo.jpg');
    if (photoId) body.set('photoId', photoId);
    if (typeof locked === 'boolean') body.set('locked', String(locked));
    if (typeof text === 'string') body.set('text', text);
    if (action === 'polish') {
      if (typeof style === 'string') body.set('style', style);
    }
    if (typeof discountCode === 'string') body.set('discountCode', discountCode);
    if (action === 'event' && typeof eventName === 'string') body.set('eventName', eventName);
  }
  const response = await fetch(url, { method: 'POST', body, headers, cache: 'no-store' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || '接続できませんでした。もう一度お試しください');
    error.status = response.status;
    error.retryable = data.retryable !== false;
    throw error;
  }
  return data;
}
