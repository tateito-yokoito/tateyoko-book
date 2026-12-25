import { startHpAnalytics } from './analytics.js';
if (location.pathname === '/' && !/[=&]/.test(location.hash)) {
  startHpAnalytics({measurementId: document.querySelector('script[data-tag]').dataset.tag,
    location, referrer: document.referrer, document, window});
}
