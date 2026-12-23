// Keep everything readable by default, including deep links and restored scroll positions.
;(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  if (reduced.matches || !window.IntersectionObserver || !Element.prototype.animate) return
  const active = new Map()
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const el = entry.target
      observer.unobserve(el)
      if (entry.boundingClientRect.top < innerHeight * .35 || el.matches(':target, :target *, :focus-within') || document.hidden || reduced.matches) continue
      const photo = el.matches('img, .slot, .kitchen, .editions, .post')
      const lift = innerWidth <= 850 ? 12 : 18
      const animation = el.animate([
        {opacity: .12, translate: '0 ' + lift + 'px'},
        {opacity: 1, translate: '0 0'}
      ], {duration: photo ? 850 : 700, easing: 'cubic-bezier(.22,.68,.22,1)'})
      active.set(el, animation)
      animation.onfinish = animation.oncancel = () => active.delete(el)
    }
  }, {rootMargin:'0px 0px 8px 0px'})
  const targets = document.querySelectorAll(
    '#sample .set, #sample .editions, #sample .excerpt, .pair > img, #who, #how .process-copy h2, #how .process-demo, #family > .treeScene, #family > .slot, #family .familyText, #story .post, ' +
    ':is(#sample,#how,#family,#free,#faq,.compare) > :is(.tag,h2)'
  )
  for (const el of targets) {
    if (el.getBoundingClientRect().top >= innerHeight) observer.observe(el)
  }
  function stop() {
    observer.disconnect()
    for (const animation of active.values()) animation.cancel()
  }
  reduced.addEventListener?.('change', e => { if (e.matches) stop() })
  window.addEventListener('pagehide', stop, {once:true})
  document.addEventListener('focusin', e => {
    for (const [el, animation] of active) if (el.contains(e.target)) animation.cancel()
  })
})()
