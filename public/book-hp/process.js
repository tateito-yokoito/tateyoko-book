(()=>{
 const track=document.querySelector('#process-track')
 const slides=[...document.querySelectorAll('#how .process-slide')]
 const dots=[...document.querySelectorAll('#how .process-pagination button')]
 if(track&&slides.length===dots.length){
  const update=()=>{
   const left=track.scrollLeft
   let nearest=0
   slides.forEach((slide,i)=>{if(Math.abs(slide.offsetLeft-slides[0].offsetLeft-left)<Math.abs(slides[nearest].offsetLeft-slides[0].offsetLeft-left))nearest=i})
   dots.forEach((dot,i)=>dot.setAttribute('aria-current',String(i===nearest)))
  }
  dots.forEach((dot,i)=>dot.addEventListener('click',()=>{
   dots.forEach((other,j)=>other.setAttribute('aria-current',String(i===j)))
   track.scrollTo({left:slides[i].offsetLeft-slides[0].offsetLeft,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
  }))
  track.addEventListener('scroll',update,{passive:true})
 }
})()
