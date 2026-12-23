(()=>{
 const questions=["幼い頃、どんなところに住んでいましたか？","その頃、よく一緒にいた人を一人思い浮かべてください。どんな人でしたか？","その頃、どんな遊びが好きでしたか？"]
 const scene=document.querySelector('.scene8')
 if(scene){
 const p=scene.querySelector('p'),buttons=[...scene.querySelectorAll('button')],pause=buttons.pop()
 let index=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,visible=false,timer
 function sync(){
 clearInterval(timer)
 if(playing&&visible&&!document.hidden)timer=setInterval(()=>change(index+1),8000)
 pause.textContent=playing?'Ⅱ':'▶'
 pause.setAttribute('aria-label','質問の自動切替を'+(playing?'停止':'再開'))
 }
 function change(n){
 index=(n+3)%3
 buttons.forEach((b,i)=>b.setAttribute('aria-pressed',i===index))
 p.textContent=questions[index]
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)p.animate?.([{opacity:.25},{opacity:1}],{duration:450})
 }
 buttons.forEach((b,i)=>{b.setAttribute('aria-label',(i+1)+'問目　'+questions[i]);b.onclick=()=>{playing=false;change(i);sync()}})
 pause.onclick=()=>{playing=!playing;sync()}
 document.addEventListener('visibilitychange',sync)
 new IntersectionObserver(([e])=>{visible=e.intersectionRatio>=.4;sync()},{threshold:[0,.4]}).observe(scene)
 sync()
 }
 document.querySelectorAll('a[href="#free"]').forEach(link=>link.addEventListener('click',()=>document.querySelector('#free details').open=true))
 document.querySelectorAll('a[href="#refund"]').forEach(link=>link.addEventListener('click',()=>document.querySelector('#refund').open=true))
 // 掲載許可済みの声だけを追加。{quote: 本文, by: 署名, published: true}
 const reviews=[]
 const root=document.querySelector('#voices8')
 for(const item of reviews.filter(r=>r.published===true&&r.quote?.trim()&&r.by?.trim())){
 const block=document.createElement('blockquote'),by=document.createElement('cite')
 block.textContent=item.quote;by.textContent=item.by;block.append(by);root.lastElementChild.append(block);root.hidden=false
 }
})()
