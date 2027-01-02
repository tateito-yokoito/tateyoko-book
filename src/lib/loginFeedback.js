// A timeout does not tell us whether the provider delivered the email.
export function emailFeedback(error) {
  if (!error) return { kind: 'sent', seconds: 60 };
  const message = String(error.message || '');
  if (error.status === 429 || /rate limit/i.test(message) || error.code === 'over_email_send_rate_limit') {
    const seconds = Number(message.match(/(?:after|in)\s+(\d+)\s+seconds?\b/i)?.[1] || 0);
    return { kind: 'limited', seconds: Number.isSafeInteger(seconds) ? seconds : 0 };
  }
  if ([0,408,502,503,504].includes(error.status) || error.code === 'request_timeout'
    || error.name === 'AuthRetryableFetchError' || /timeout|failed to fetch|network error/i.test(message)) {
    return { kind: 'uncertain', seconds: 0 };
  }
  return null;
}

export const secondsLeft = (until, now = Date.now()) => Math.max(0, Math.ceil((until - now) / 1000));

// An empty INITIAL_SESSION can also accompany a failed refresh. Let the
// explicit read distinguish that case from a normal signed-out visit.
export function watchFamilyLogin(auth, onUser, onUnavailable) {
  let active = true, changed = false, timer;
  async function read(retry) {
    let result;
    try { result = await auth.getSession(); }
    catch (error) { result = { error }; }
    if (!active || changed) return;
    const { data, error } = result;
    if (!error || [400,401,403].includes(error.status)) {
      onUser(error ? null : data?.session?.user || null);
    } else if (retry) {
      timer = setTimeout(() => read(false), 600);
    } else {
      onUnavailable();
    }
  }
  void read(true);
  const { data } = auth.onAuthStateChange((event, session) => {
    if (!active || (event === 'INITIAL_SESSION' && !session)) return;
    changed = true;
    clearTimeout(timer);
    onUser(session?.user || null);
  });
  return () => { active = false; clearTimeout(timer); data.subscription.unsubscribe(); };
}
