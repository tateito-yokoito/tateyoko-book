const loginPaths = new Set(['/', '/app', '/login']);
const entryParams = new Set(['app', 'beta']);
const errorParams = ['error', 'error_code', 'error_description'];
const credentials = ['access_token', 'refresh_token', 'code', 'token_hash'];

export function expiredResumeEmailDestination(href) {
  const url = new URL(href);
  if (!loginPaths.has(url.pathname)) return null;

  const fragment = new URLSearchParams(url.hash.slice(1));
  const query = url.searchParams;
  if ([...query.keys()].some(key => !entryParams.has(key) && !errorParams.includes(key))) return null;
  if (query.get('error_code') !== 'otp_expired' && fragment.get('error_code') !== 'otp_expired') return null;
  if (credentials.some(key => query.has(key) || fragment.has(key))) return null;

  for (const key of errorParams) {
    query.delete(key);
    fragment.delete(key);
  }
  url.hash = fragment.toString();
  return url.pathname + url.search + url.hash;
}
