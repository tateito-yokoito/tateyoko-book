const q=s=>document.querySelector(s),dialog=q('dialog'),big=q('dialog img'),z=q('#zoom')
let pages=[],pos=0
function displayPage(){big.src=pages[pos].src;big.alt=pages[pos].alt;dialog.classList.remove('zoom');z.textContent='拡大 ＋';q('#next').hidden=pages.length<2;q('#next').textContent=pos?'左ページへ':'右ページへ';dialog.scrollTo(0,0)}
q('#next').onclick=()=>{pos=1-pos;displayPage()}
z.onclick=()=>{z.textContent=dialog.classList.toggle('zoom')?'縮小 −':'拡大 ＋';dialog.scrollTo(0,0)}
q('#close').onclick=()=>dialog.close()
document.querySelectorAll('[data-zoom]').forEach(el=>el.onclick=()=>{dialog.classList.toggle("bookpage",!!el.closest(".spread"));pages=Array.from(el.parentNode.querySelectorAll('img:not([hidden])'));pos=pages.indexOf(el.querySelector('img:not([hidden])'));displayPage();dialog.showModal()})
const topics=[...document.querySelectorAll('.actions button')],pictures=[...document.querySelectorAll('.device img')],captions=['家系図から家族を招いて、<br>一緒に思い出を残せます。','大切な写真を「記録」に残し、<br>家族でいつでも見返せます。','本に書ききれなかった思い出を、<br>あとから声で語り足せます。','完成したWeb BOOKを、<br>本棚から開けます。','家族の歩みを、年表で<br>振り返ることができます。','ご先祖のページを開いて、<br>その人の歩みをたどれます。','家系図を広げると、<br>家族のつながりが見えます。'];
topics.forEach((b,i)=>b.onclick=()=>{topics.forEach((a,j)=>{a.setAttribute('aria-pressed',i===j);pictures[j].hidden=i!==j});q('#caption').innerHTML=captions[i]})
const phone=q('#family .device')
let origin
phone.addEventListener('touchstart',e=>{origin=e.touches.length===1?e.touches[0]:null},{passive:true})
phone.addEventListener('touchend',e=>{
 if(!origin)return
 const dx=e.changedTouches[0].clientX-origin.clientX,dy=e.changedTouches[0].clientY-origin.clientY
 origin=null
 if(Math.abs(dx)>Math.max(45,Math.abs(dy))){
 const i=pictures.findIndex(pic=>!pic.hidden)
 topics[(i+(dx<0?1:-1)+topics.length)%topics.length].click()
 }
},{passive:true})
if ('IntersectionObserver' in window) {
  const preloadFamily = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      pictures.forEach(pic => pic.loading = 'eager')
      preloadFamily.disconnect()
    }
  }, {rootMargin:'800px'})
  preloadFamily.observe(phone)
}
