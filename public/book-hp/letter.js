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
const patterns=[
[null,'二十代の私は、/自分の力で/人生を/切りひらこうと、|夢中で/働いていました。|人一倍努力しました。/仕事も面白かった。','ところが、/実績を積み、|人から/認めてもらえる/ようになるにつれて、|心の中には、|言いようのない/虚しさや不安が/募っていきました。',null,'苦しい。こわい。|この先もずっと、|自分に/自信が持てない/ままなんだろうか。'],
['父方の祖父と母方の祖母が、|そう遠くない時期に、|相次いで/天寿を全うしました。','それぞれのお通夜で、|みんなが語る/二人の人柄に/耳を/傾けながら、|私も/祖父や祖母のことを/思い出していました。','はっとしたのか、/じんわりと気づいたのか、|覚えていません。|必死に頑張って、/ようやく/自分の/強み/だと/思えるようになった、|いくつかのこと。','なんだ。/おじいちゃんと、|おばあちゃんの/人柄そのものじゃん。','自分のちっぽけさを/感じました。|同時に、/努力で得るものとは/まるで違う、|大きな力と/安心感が、/すっと入ってきました。'],
['不思議なもので、/仕事のやり方は/何も/変えて/いないのに、|目に見えて/成果が出る/ようになりました。','何より、/一生埋まらないと/思っていた|自信のゲージが、|ぐんと上がった気がしました。','父がいて、母がいる。|その父にも母にも、/父と母がいる。|幾百、幾千もの人が、/それぞれの時代を/生きてきた。|その一人でも欠けていたら、/今の私はいない。','これだけのものを/受け取ってきたのだから、|私も、/誰かに手渡したい。','「自分は何をしたいのか」に加えて、|「自分は何を/担っていくのか」を/考えるようになりました。']
]
// Prefer sentence and phrase boundaries without increasing the measured height.
// A content edit invalidates only the corresponding paragraph's hints.
 const blocks=[]
 patterns.forEach((hints,i)=>pages[i+1].querySelectorAll('.prose p').forEach((p,j)=>{
   const hint=hints[j]
   if(hint && hint.replace(/[|/]/g,'')===p.textContent)
     blocks.push({p,parts:hint.split(/([|/])/),text:p.textContent})
 }))
 function resetFlow(){
   for(const {p,text} of blocks){
     if(p.childElementCount)p.textContent=text
     p.style.removeProperty('letter-spacing')
     p.style.removeProperty('margin-inline')
   }
 }
 function flow(){
   for(const {p,parts,text} of blocks){
     const height=p.offsetHeight
     if(!height)continue
     const style=getComputedStyle(p)
     const lines=Math.round(height/parseFloat(style.lineHeight))
     if(lines<2)continue
     const avg=text.length/lines, options=[]
     function split(start,rows,cost){
       const left=lines-rows.length
       if(!left){
         if(start>=parts.length)options.push({rows,cost})
         return
       }
       let row=''
       for(let j=start;j<=parts.length-1-2*(left-1);j+=2){
         row+=parts[j]
         if(left===1 && j<parts.length-1)continue
         const weight=(!parts[j+1]||row.endsWith('。'))?0:parts[j+1]==='|'?0.6:row.endsWith('、')?1.2:3.8
         split(j+2,rows.concat(row),cost+weight+18*((row.length-avg)/avg)**2)
       }
     }
     split(0,[],0)
     options.sort((a,b)=>a.cost-b.cost)
     const fits=()=>{
       const limit=Math.ceil(p.clientWidth/parseFloat(style.fontSize))+1
       for(const {rows} of options){
         if(rows.some(t=>t.length>limit))continue
         p.replaceChildren(...rows.flatMap((line,i)=>i?[document.createElement('br'),line]:[line]))
         if(p.offsetHeight===height && p.scrollWidth<=p.clientWidth)return true
       }
       return false
     }
     if(fits())continue
     p.style.letterSpacing=portrait.matches?'-.018em':'0'
     p.style.marginInline=portrait.matches?'-.7vw':'0 -1.6vw'
     if(fits())continue
     p.style.removeProperty('letter-spacing')
     p.style.removeProperty('margin-inline')
     p.textContent=text
   }
 }
 function fitLetter(){
   resetFlow()
   root.classList.remove('tight','short')
   root.style.removeProperty('--photo')
   if(!portrait.matches)return flow()
   const image=pages[index].querySelector('figure img')
   const limit=Math.min(window.innerHeight,window.visualViewport?.height||innerHeight)-6
   const available=()=>limit-root.offsetHeight+image.offsetHeight
   if(available()<122)root.classList.add('tight')
   if(available()<100)root.classList.add('short')
   else root.style.setProperty('--photo',Math.floor(Math.min(available(),image.offsetWidth*.53))+'px')
   flow()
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
