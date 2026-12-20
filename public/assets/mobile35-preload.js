// Only warm the regular mobile landing page, never checkout or app routes.
if (location.pathname === '/' && !location.search && !location.hash &&
    matchMedia('(max-width: 600px)').matches) {
  const preload = (file, priority) => {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.fetchPriority = priority;
    link.href = file;
    link.addEventListener('load', () => { link.dataset.loaded = 'true'; }, { once: true });
    document.head.append(link);
  };
  preload('/site/mobile-v35/opening-d5827282f9.webp', 'high');
  if (!matchMedia('(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)').matches) {
    preload('/site/mobile-v35/curtain-67586c24e6.webp', 'low');
  }
}
