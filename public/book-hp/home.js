// Reuse the in-context questions before binding the navigation links.
for (const slot of document.querySelectorAll('#faq template[data-repeat]')) {
  const source = document.querySelector('details[data-question="' + slot.dataset.repeat + '"]')
  const copy = source.cloneNode(true)
  copy.removeAttribute('id')
  copy.removeAttribute('data-question')
  copy.open = false
  slot.replaceWith(copy)
}

const q=s=>document.querySelector(s),menu=q('nav'),toggle=q('#toggle'),form=q('form'),buy=q('#buy');
function show(on){menu.hidden=!on;toggle.setAttribute('aria-expanded',on)}
toggle.onclick=()=>show(menu.hidden);document.addEventListener('click',e=>{if(!toggle.contains(e.target))show(false)});document.onkeydown=e=>{if(e.key==='Escape')show(false)};
function calc(){
let f=new FormData(form),gift=f.get('who')==='gift';
q('output').textContent=(+f.get('cover') + +f.get('help')).toLocaleString('ja-JP');
q('#info').textContent=[f.get('cover')==='65000'?'プレミアム':'スタンダード',gift?'ギフト用':'自分のために',f.has('help')?'おまかせプラン':''].filter(Boolean).join('・');
if(!gift)q('#refund').open=false
q('#refund').hidden=!gift
buy.href='/?'+new URLSearchParams({app:1,entry:'purchase',purchase_for:gift?'gift':'self',edition:f.get('cover')==='65000'?'premium':'standard',production_method:f.get('help')==='30000'?'interview_staff':'self_or_family'})
buy.textContent=f.get('help')==='30000'?'おまかせプランの申込画面へ':gift?'ギフト用の購入画面へ':'自分用の購入画面へ'
}
form.onchange=calc;calc();
// A restored history entry may have its radio state restored after the script ran.
window.addEventListener('pageshow', calc)
q('.readpage').onclick=()=>q('.spread button').click()
const dialog=q('dialog'),big=q('dialog img'),z=q('#zoom'),audio=q('audio'),video=q('#sample video'),listen=q('#listen')
const seek=q('#memory-seek'),clock=q('#memory-clock')
function sync(){
 const paused=audio.paused
 const duration=Number.isFinite(audio.duration)?audio.duration:30
 const fmt=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
 clock.textContent=fmt(audio.currentTime)+' / '+fmt(duration)
 seek.max=duration
 seek.value=audio.currentTime
 seek.style.setProperty('--played',100*audio.currentTime/duration+'%')
 listen.setAttribute('aria-label',paused?'本人の声を聴く（30秒）':'一時停止')
 listen.querySelector('path').setAttribute('d',paused?'M6 4 Q6 2 8 3 L21 11 Q22 12 21 13 L8 21 Q6 22 6 20Z':'M8 4V20 M16 4V20')
 q('#shortVoice').textContent=audio.paused?'▶　本人の声を聴く（30秒）':'Ⅱ　声を一時停止'
}
function playVoice(){
 if(!audio.paused){audio.pause();return}
 if(audio.ended)audio.currentTime=0
 document.querySelectorAll('video').forEach(v=>v.pause())
 audio.play().catch(sync)
 sync()
}
listen.onclick=playVoice
seek.oninput=()=>{audio.currentTime=Number(seek.value);sync()}
for(const e of ['loadedmetadata','play','pause','timeupdate','ended'])audio.addEventListener(e,sync)
sync()
video.onplay=()=>{audio.pause()}
let pages=[],pos=0
function displayPage(){big.src=pages[pos].src;big.alt=pages[pos].alt;dialog.classList.remove('zoom');z.textContent='拡大 ＋';q('#next').hidden=pages.length<2;q('#next').textContent=pos?'左ページへ':'右ページへ';dialog.scrollTo(0,0)}
q('#next').onclick=()=>{pos=1-pos;displayPage()}
z.onclick=()=>{z.textContent=dialog.classList.toggle('zoom')?'縮小 −':'拡大 ＋';dialog.scrollTo(0,0)}
q('#close').onclick=()=>dialog.close()
document.querySelectorAll('[data-zoom]').forEach(el=>el.onclick=()=>{dialog.classList.toggle("bookpage",!!el.closest(".spread"));pages=Array.from((el.closest('.spread')||el).querySelectorAll('img:not([hidden])'));pos=pages.indexOf(el.querySelector('img:not([hidden])'));displayPage();dialog.showModal()})

function select(val){form.elements.who.value=val;document.querySelectorAll('[data-for]').forEach(b=>{let a=b.dataset.for===val;b.setAttribute('aria-pressed',a);q('#'+b.dataset.for).hidden=!a});q('#go').textContent=val==='gift'?'大切な人に贈る本を選ぶ':'自分の本を選ぶ';calc()}
document.querySelectorAll('[data-for]').forEach(b=>b.onclick=()=>select(b.dataset.for))
form.onchange=()=>select(form.elements.who.value)
const film=q('#material'),filmButton=q('#texture')
function showFilm(open){
 film.hidden=!open
 filmButton.setAttribute('aria-expanded',String(open))
 filmButton.textContent=open?'動画を閉じる':'実物の質感を動画で見る'
 if(open)film.play().catch(()=>{})
 else film.pause()
}
filmButton.onclick=()=>showFilm(film.hidden)
film.onended=()=>showFilm(false)
q('#refund').ontoggle=()=>{q('#refund').hidden=!q('#refund').open&&form.elements.who.value!=='gift'}

const invitation = q('#free textarea')
invitation.value = invitation.value.replace('/?guest_trial=1', location.origin + '/?guest_trial=1')
q('#copy').onclick=async()=>{let a=q('textarea');try{await navigator.clipboard.writeText(a.value);q('#status').textContent='コピーしました。'}catch{a.focus();a.select();q('#status').textContent='選択した文面をコピーしてください。'}}
// Drop either optional MP4 beside this HTML. Keep the interactive fallback until metadata loads.
for(const slot of document.querySelectorAll('.slot[data-enabled]')){
const clip=document.createElement('video');clip.playsInline=true;clip.controls=true;clip.preload='metadata';clip.setAttribute('aria-label',slot.dataset.title);
clip.onloadedmetadata=()=>{if(clip.videoWidth)slot.append(clip)}
clip.onerror=()=>clip.remove()
clip.src=slot.dataset.clip
}
document.addEventListener('play',ev=>{for(const m of document.querySelectorAll('audio, video'))if(m!==ev.target)m.pause()},true)

q('#giftLink').onclick=()=>select('gift')


document.querySelectorAll('a[href="#interview"]').forEach(link=>link.addEventListener('click',()=>q('#interview').open=true))

const still=q('.still'),quick=q('#shortVoice')
quick.onclick=playVoice
if(q('.ribbon-voice'))q('.ribbon-voice').onclick=()=>quick.click()
async function watch(t){
 audio.pause();still.hidden=true;video.hidden=false;video.controls=true
 q('.error').textContent=''
 if(video.getBoundingClientRect().top<0)video.scrollIntoView({block:'center'})
 try{video.currentTime=t;await video.play()}catch(e){if(e.name!=='AbortError')q('.error').textContent='動画の再生ボタンを押してください。'}
}
q('.start').onclick=()=>watch(0)

video.onended=()=>{video.hidden=true;still.hidden=false;video.load()}
q('#story').addEventListener('focusin',()=>video.pause())
function openWebSample(){
 if(location.hash!=='#web-book')return
 q('#web-book').scrollIntoView({block:'start'})
}
window.addEventListener('hashchange',openWebSample)
openWebSample()

select(form.elements.who.value)

document.querySelectorAll('[data-binding]').forEach(link=>link.addEventListener('click',()=>{
 form.elements.cover.value=link.dataset.binding
 calc()
}))
const desktopBooks=matchMedia('(min-width:851px)')
desktopBooks.addEventListener('change',()=>{video.pause()})
const guide=q('#qr-guide'),qrLink=q('#qr-link')
function showGuide(open){
 guide.hidden=!open
 qrLink.setAttribute('aria-expanded',String(open))
 qrLink.textContent=open?'動画を閉じる':'本のQRコードから声を聴く方法'
 if(!open){guide.pause();return}
 guide.currentTime=0
 guide.play().catch(()=>{})
 if(guide.getBoundingClientRect().bottom>innerHeight) guide.scrollIntoView({block:'center',behavior:'instant'})
}
qrLink.onclick=()=>showGuide(guide.hidden)
guide.onended=()=>showGuide(false)
const bindingFilm=q('#binding-film'),bindingPlay=q('.binding-play')
function toggleBindingFilm(open){
 bindingFilm.hidden=!open
 bindingPlay.setAttribute('aria-expanded',String(open))
 bindingPlay.textContent=open?'動画を閉じる':'実物を動画で見る'
 if(open){
  bindingFilm.currentTime=0
  bindingFilm.play().catch(()=>{}) // Native controls remain available.
 }else bindingFilm.pause()
}
bindingPlay.onclick=()=>toggleBindingFilm(bindingFilm.hidden)
bindingFilm.onended=()=>toggleBindingFilm(false)
desktopBooks.addEventListener('change',()=>toggleBindingFilm(false))
