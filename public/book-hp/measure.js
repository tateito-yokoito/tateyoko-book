import { startHpAnalytics } from './analytics.js';

// Revalidate campaign values through the existing HP allowlist.
try {
  const entry = JSON.parse(sessionStorage.getItem('hp-entry') || 'null')
  sessionStorage.removeItem('hp-entry')
  const recent = entry && Date.now() - entry.at < 60000
  if ((!recent || entry.context) && !location.search && !/[=&]/.test(location.hash)) {
    const context = recent ? entry.context : {}
    const safe = new URL('/', location.origin)
    if (context.campaign_source) safe.searchParams.set('utm_source', context.campaign_source)
    if (context.campaign_medium) safe.searchParams.set('utm_medium', context.campaign_medium)
    startHpAnalytics({
      measurementId: document.querySelector('script[data-tag]').dataset.tag,
      location: safe, referrer: recent ? context.page_referrer : document.referrer,
      document, window,
    })
  }
} catch { /* The HP works without browser storage or analytics. */ }
