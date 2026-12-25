const loginPaths = new Set(['/', '/app', '/login']);
const entryParams = new Set(['app', 'beta']);
const errorParams = ['error', 'error_code', 'error_description'];
export const resumeEmailRetryParam = 'email_retry';
const retryTicketPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(\d{10})$/;

export function canPrepareResumeEmailRetry(href) {
  const url = new URL(href);
  return loginPaths.has(url.pathname) && !url.hash
    && [...url.searchParams.keys()].every(key => entryParams.has(key));
}

export function activeResumeEmailRetryTicket(ticket, now = Date.now()) {
  const expiry = retryTicketPattern.exec(ticket || '')?.[1];
  return expiry && Number(expiry) * 1000 > now ? ticket : null;
}

const credentials = ['access_token', 'refresh_token', 'code', 'token_hash'];

export function expiredResumeEmailDestination(href) {
  const url = new URL(href);
  if (!loginPaths.has(url.pathname) && url.pathname !== '/index.html') return null;

  const fragment = new URLSearchParams(url.hash.slice(1));
  const query = url.searchParams;
  if ([...query.keys()].some(key => !entryParams.has(key) && key !== resumeEmailRetryParam && !errorParams.includes(key))) return null;
  if (query.get('error_code') !== 'otp_expired' && fragment.get('error_code') !== 'otp_expired') return null;
  if (credentials.some(key => query.has(key) || fragment.has(key))) return null;

  for (const key of errorParams) {
    query.delete(key);
    fragment.delete(key);
  }
  query.delete(resumeEmailRetryParam);
  url.hash = fragment.toString();
  // The public homepage relays callback fragments through the app shell.
  if (url.pathname === '/index.html') url.pathname = '/';
  if (url.pathname === '/' && !url.search) url.pathname = '/app';
  return url.pathname + url.search + url.hash;
}

export async function confirmResumeEmailSession(client, ticket) {
  if (!activeResumeEmailRetryTicket(ticket)) return false;
  try {
    const { data:{ session } } = await client.auth.getSession();
    if (!session?.access_token || !session.user?.id) return false;
    const { data, error } = await client.functions.invoke('resume-email-retry', {
      body:{ action:'match_session', ticket },
      headers:{ Authorization:'Bearer ' + session.access_token },
    });
    if (error || data?.status !== 'same_account') return false;
    const current = await client.auth.getSession();
    return current.data.session?.user?.id === session.user.id;
  } catch {
    return false;
  }
}
