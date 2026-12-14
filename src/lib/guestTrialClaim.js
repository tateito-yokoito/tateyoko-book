import { guestTrialSelfStorageKey, readGuestTrialSession } from './guestTrialApi.js';
import { clearPendingGuestHandoff, pendingGuestHandoff } from './commercePurchaseHandoff.js';

export const GUEST_TRIAL_CLAIM_PARAM = 'guest_trial_claim';
const trialPersonParam = 'trial_person';
const personIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pendingKey = 'tateyoko:guest-trial:purchase-pending:v1';

export function guestTrialClaimRequested(search = window.location.search) {
  return new URLSearchParams(search).get(GUEST_TRIAL_CLAIM_PARAM) === '1';
}

export function guestTrialPurchasePerson(search = window.location.search) {
  const personId = new URLSearchParams(search).get(trialPersonParam);
  return personIdPattern.test(personId || '') ? personId : null;
}

export function guestTrialReturnUrl(search = window.location.search) {
  const params = new URLSearchParams({ guest_trial: '1' });
  const personId = guestTrialPurchasePerson(search);
  if (personId) params.set('person', personId);
  return `/?${params}`;
}

export function preserveGuestTrialPurchaseContext(source, target) {
  if (!guestTrialClaimRequested(source)) return;
  target.set(GUEST_TRIAL_CLAIM_PARAM, '1');
  const personId = guestTrialPurchasePerson(source);
  if (personId) target.set(trialPersonParam, personId);
}

export function guestTrialPurchaseUrl(location = window.location, personId = null) {
  const url = new URL('/', location.origin);
  url.searchParams.set('app', '1');
  url.searchParams.set('entry', 'purchase');
  url.searchParams.set(GUEST_TRIAL_CLAIM_PARAM, '1');
  if (personIdPattern.test(personId || '')) url.searchParams.set(trialPersonParam, personId);
  return url.toString();
}

export function clearGuestTrialClaimRequest() {
  const url = new URL(window.location.href);
  url.searchParams.delete(GUEST_TRIAL_CLAIM_PARAM);
  window.history.replaceState(null, '', url);
}

export function pendingGuestTrialProject(storage = window.localStorage) {
  return storage.getItem(pendingKey);
}

export function clearGuestTrialPending(storage = window.localStorage) {
  storage.removeItem(pendingKey);
  clearPendingGuestHandoff(storage);
}

async function functionErrorMessage(error) {
  if (!error?.context || typeof error.context.json !== 'function') return null;
  const details = await error.context.json().catch(() => null);
  return typeof details?.error === 'string' ? details.error : null;
}

export async function bindGuestTrialToPurchase(client, projectId, storage = window.localStorage) {
  const handoffToken = pendingGuestHandoff(storage);
  const saved = handoffToken ? null : readGuestTrialSession(storage, guestTrialSelfStorageKey());
  if (!saved?.token && !handoffToken) throw new Error('無料3問の記録が見つかりません。再開URLから開いてください。');
  const { data, error } = await client.functions.invoke('claim-guest-trial', {
    body: { action: 'bind', sessionToken: saved?.token, handoffToken, projectId },
  });
  if (error || data?.status !== 'bound' || data?.projectId !== projectId)
    throw new Error(data?.error || await functionErrorMessage(error)
      || '無料3問を購入に接続できませんでした。もう一度お試しください。');
  storage.setItem(pendingKey, projectId);
  return data;
}

export async function claimGuestTrialForProject(client, projectId, storage = window.localStorage) {
  const handoffToken = pendingGuestHandoff(storage);
  const saved = handoffToken ? null : readGuestTrialSession(storage, guestTrialSelfStorageKey());
  if (!saved?.token && !handoffToken) throw new Error('無料3問の記録が見つかりません。再開URLから開いてください。');
  const { data, error } = await client.functions.invoke('claim-guest-trial', {
    body: { sessionToken: saved?.token, handoffToken, projectId },
  });
  if (error || data?.status !== 'claimed' || data?.projectId !== projectId || data?.count !== 3) {
    throw new Error(data?.error || await functionErrorMessage(error)
      || '無料3問を物語へ引き継げませんでした。もう一度お試しください。');
  }
  clearGuestTrialPending(storage);
  return data;
}
