// The root HTML also boots private application routes. Keep those non-indexable
// even for new parameters not yet listed by the deployment headers.
if (location.pathname !== '/' || location.search || /[=&]/.test(location.hash)) {
  document.querySelector('meta[name="robots"]').content = 'noindex, nofollow, noarchive';
}
