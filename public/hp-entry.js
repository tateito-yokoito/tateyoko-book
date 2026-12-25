// Fragments never reach the server. Pass callback fragments to the existing
// application before any measurement starts, retaining the original values.
if (/[=&]/.test(location.hash)) {
  location.replace('/index.html' + location.search + location.hash);
}
if (location.pathname !== '/' || location.search || /[=&]/.test(location.hash)) {
  document.querySelector('meta[name="robots"]').content = 'noindex, nofollow, noarchive';
}
