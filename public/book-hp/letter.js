;(()=>{
 const root=document.querySelector('#story'),leaves=root.querySelector('.leaves')
 const pages=[...leaves.children], [prev,next]=root.querySelectorAll('.turns button')
 const count=root.querySelector('.turns span')
 let index=0,start=null
 const hint=root.querySelector(".hint");hint.onclick=()=>turn(index+1)
 pages.forEach((p,i)=>{p.inert=i!==0;p.hidden=false})
 // Hidden pages do not trigger native lazy loading on mobile. Start the
 // first photo at low priority and warm the rest as the letter approaches.
 const photos=pages.map(page=>page.querySelector('figure img'))
 function preparePhoto(img){
   img.loading='eager'
   if(img.complete && !img.naturalWidth)retryPhoto(img)
 }
 const retried=new WeakSet()
 function retryPhoto(img){
   if(retried.has(img))return
   retried.add(img)
   const url=new URL(img.src)
   url.searchParams.set('retry','1')
   img.src=url.href
 }
 for(const img of [...photos,root.querySelector('.sig img')]){
   img.addEventListener('error',()=>retryPhoto(img))
 }
 photos[0].fetchPriority='low'
 preparePhoto(photos[0])
 function warmLetter(){
   preparePhoto(root.querySelector('.sig img'))
   photos.forEach(preparePhoto)
 }
 if('IntersectionObserver' in window){
   const observer=new IntersectionObserver(entries=>{
     if(entries.some(entry=>entry.isIntersecting)){
       observer.disconnect()
       warmLetter()
     }
   },{rootMargin:'1500px 0px'})
   observer.observe(root)
 }else warmLetter()
 const portrait=matchMedia('(max-width:850px) and (orientation:portrait)')
 function fitLetter(){
   root.classList.remove('tight','short')
   root.style.removeProperty('--photo')
   if(!portrait.matches)return
   const image=pages[index].querySelector('figure img')
   const limit=Math.min(window.innerHeight,window.visualViewport?.height||innerHeight)-6
   const available=()=>limit-root.offsetHeight+image.offsetHeight
   if(available()<122)root.classList.add('tight')
   if(available()<100)root.classList.add('short')
   else root.style.setProperty('--photo',Math.floor(Math.min(available(),image.offsetWidth*.53))+'px')
 }
 fitLetter()
 document.fonts.ready.then(fitLetter)
 window.addEventListener('resize',fitLetter)
 function turn(n){
   if(n<0||n===index)return
   const direction=n<index?-1:1
   const was=root.getBoundingClientRect()
   pages[index].inert=true
   index=n%pages.length
   const page=pages[index]
   page.inert=false
   const upcoming=pages[(index+1)%pages.length]
   preparePhoto(photos[index])
   preparePhoto(photos[(index+1)%pages.length])
   prev.disabled=index===0
   count.textContent='0'+(index+1)+' / 0'+pages.length
   hint.textContent=count.textContent+(index===pages.length-1?" ↺":" →")
   next.querySelector('small').textContent=index===pages.length-1?'':'次の頁'
   next.querySelector('b').textContent=index===pages.length-1?'最初の頁へ':upcoming.dataset.short
   next.lastChild.textContent=index===pages.length-1?' ↺':' →'
   fitLetter()
   if(was.top < -8 || was.top+root.offsetHeight>innerHeight || was.top>innerHeight*.25)root.scrollIntoView({block:'start',behavior:'instant'})
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)page.animate([{opacity:0,transform:'translateX('+direction*38+'px)'},{opacity:1,transform:'none'}],{duration:360,easing:'ease-out'})
 }
 prev.onclick=()=>turn(index-1)
 next.onclick=()=>turn(index+1)
 root.onkeydown=e=>{
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();turn(index+(e.key==='ArrowLeft'?-1:1))}
 }
 leaves.onpointerdown=e=>{start=e.isPrimary?[e.clientX,e.clientY]:null}
 leaves.onpointercancel=()=>{start=null}
 leaves.onpointerup=e=>{
   if(!start)return
   const dx=e.clientX-start[0],dy=e.clientY-start[1]
   start=null
   if(Math.abs(dx)>Math.max(45,Math.abs(dy)*1.4)&&!window.getSelection()?.toString())turn(index+(dx<0?1:-1))
 }
})()
