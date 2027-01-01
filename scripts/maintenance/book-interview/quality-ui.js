const qualityStates={pass:'基準を満たす',fix:'要修正',human:'人の確認待ち',pending:'判定待ち',optional:'任意'};
let qualityView, qualitySelection, qualityBusy=false, qualityTimer, qualityReading=false;

function enterQuality(){
 if(qualityView&&!by('chief-proposal'))renderQuality();
 if(!qualityReading)void readQuality();
}
async function readQuality(){
 qualityReading=true;
 clearTimeout(qualityTimer);
 try{
  const response=await fetch('quality',{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  if(qualityView?.baseHash===data.baseHash&&qualityView.version>data.version)return;
  const changed=qualityView?.version!==data.version||qualityView?.baseHash!==data.baseHash
   ||!!qualityView?.result!==!!data.result
   ||qualityView?.editorialRound?.status!==data.editorialRound?.status
   ||qualityView?.editorialRound?.done!==data.editorialRound?.done
   ||qualityView?.editorialRound?.activeStory!==data.editorialRound?.activeStory;
  qualityView=data;
  renderDraftOutline();
  if(page===2&&!by('chief-proposal')&&(changed||!by('quality-content').hasChildNodes())){
   renderQuality();
   by('steps').lastElementChild.disabled=!data.approved||!!state.running||!!state.proposedReview;
  }
  if(changed&&page===3)render();
 }catch(error){by('quality-message').textContent=error.message;}
 finally{qualityReading=false;}
 const status=qualityView?.editorialRound?.status;
 if((page===2||page>0&&state.transcriptConfirmation)&&(qualityView?.pending&&!qualityView.result||status==='queued'||status==='running')){
  qualityTimer=setTimeout(readQuality,1600);
 }
}
async function qualityAction(action, data={}){
 if(qualityBusy||!qualityView)return;
 qualityBusy=true;
 by('quality-message').textContent=action==='run'?'選んだ箇所の再処理を開始しています…':'';
 try{
  qualityView=await post('quality',{action,version:qualityView.version,baseHash:qualityView.baseHash,...data});
  if(action==='advance'){await refresh();show(3);return;}
  if(action==='confirm')qualitySelection=undefined;
  if(action.startsWith('chief-')&&action!=='chief-undo')selectedChiefProposal=undefined;
  renderQuality();
  if(action==='run'||['queued','running'].includes(qualityView.editorialRound?.status))qualityTimer=setTimeout(readQuality,1200);
 }catch(error){by('quality-message').textContent=error.message;void readQuality();}
 finally{qualityBusy=false;}
}

function outstandingTargets(item){
 return item.status==='pass'?[]:item.targets.filter(target=>!target.resolved);
}

function qualityItemStatus(item){
 const remaining=outstandingTargets(item).length;
 if(item.id==='timestamps'){
  return item.status==='pass'
   ?'自動確認済み　'+item.total.toLocaleString('ja-JP')+'件すべてに録音と時刻あり'
   :'録音・時刻を確認できた発言 '+(item.count??0)+'／'+(item.total??0)+'件';
 }
 if(remaining&&item.human)return '要確認 '+remaining+'件';
 if(item.total)return '基準を満たす '+item.count+'／'+item.total+(item.note?'　'+item.note:'');
 return item.note||qualityStates[item.status];
}

function showSpellingHistory(){
 show(0);
 const history=by('preflight-items').querySelector('[data-decided]');
 if(history){
  history.open=true;
  history.querySelector('summary')?.focus();
 }
}
function qualityContext(item,target,showOriginal=true){
 const block=el('div');
 block.className='quality-evidence';
 if(target.reason)block.append(el('strong',target.reason));
 if(target.span){
  const {part,start,end}=target.span;
  const span=el('p','音源 '+part+' ／ '+start+'〜'+end+'秒');
  span.className='small';
  const audioHost=el('span');
  const audioButton=button('該当音声を試聴',()=>{
   document.querySelectorAll('#quality-content audio').forEach(player=>player.pause());
   if(end-start<=60){
    const player=el('audio');player.controls=true;
    player.src='reference-audio/'+part+'/'+start.toFixed(2)+'/'+end.toFixed(2);
    audioHost.replaceChildren(player);void player.play().catch(()=>{});
   }else play(audioHost,part,start,end);
  });
  block.append(span,audioButton,audioHost);
 }
 if(showOriginal){
  const before=el('p',target.before);before.className='body';block.prepend(before);
 }
 return block;
}
function renderQualityTarget(item,target){
 const box=qualityContext(item,target);
 const fields={metric:item.id,target:target.id};
 const blocked=!!qualityView.pending;
 if(qualityView.pending?.target.id===target.id&&qualityView.pending.metric===item.id)return box;
 if(target.action)box.append(button(target.action==='exclude'?'未収録の案を作る':'この箇所だけ再処理',()=>qualityAction('run',fields),blocked));
 if(item.override||['title','speaker','asr','recover'].includes(target.action)){
  const manual=el('details');
  const reason=el('textarea');reason.rows=2;
  const reasonLabel=el('label','判断の根拠');reasonLabel.append(reason);
  manual.append(el('summary','手入力・維持の理由を記録'));
  if(['title','speaker','asr'].includes(target.action)){
   const label=el('label',target.action==='speaker'?'確認した話者':target.action==='title'?'修正後のタイトル':'修正後の文字起こし');
   const input=el(target.action==='speaker'?'select':'textarea');
   if(target.action==='speaker'){
    for(const [value,text] of [['','選択'],['narrator','本人'],['interviewer','聞き手'],['other','同席者']]){
     const option=el('option',text);option.value=value;input.append(option);
    }
   }else{input.rows=2;input.value=target.before;}
   label.append(input);
   manual.append(label,reasonLabel,button('確認内容を記録',()=>qualityAction('manual',{...fields,value:input.value,note:reason.value}),blocked));
  }else manual.append(reasonLabel);
  if(target.action==='recover')manual.append(button('理由を記録して未収録にする',()=>qualityAction('exclude-source',{...fields,note:reason.value}),blocked));
  if(item.override)manual.append(button('理由を記録して維持',()=>qualityAction('exception',{...fields,note:reason.value}),blocked));
  box.append(manual);
 }
 return box;
}
function openStoryIssue({phase, item, target}){
 qualitySelection={phase:phase.id,metric:item.id,target:target.id};
 renderQuality();
 const detail=by('quality-'+item.id);
 (detail?.querySelector('details[open] > summary')||detail?.querySelector('summary'))?.focus();
}

function storiesByTheme(stories, themeOrder){
 const groups=new Map(themeOrder.map(theme=>[theme,[]]));
 for(const story of stories){
  const theme=story.theme?.trim()||'テーマ未設定';
  if(!groups.has(theme))groups.set(theme,[]);
  groups.get(theme).push(story);
 }
 return [...groups].filter(([,entries])=>entries.length);
}

function usableAssessment(assessment){
 const reason=assessment?.reason?.trim().replace(/[。．！!]+$/, '');
 return !!reason&&!/^(?:日本語で)?[0-9０-９]+字以内$|^具体的な理由(?:を日本語で[0-9０-９]+字以内)?$|校閲結果を取得できませんでした/.test(reason);
}

function editorialStatus(assessment){
 return usableAssessment(assessment)?assessment.result:'判定を取得できず';
}

let selectedDraftStory, draftOutlineVersion;

function draftOutputProblems(quality, id){
 const items=quality?.phases?.flatMap(phase=>phase.items)||[];
 const has=idOfItem=>items.find(item=>item.id===idOfItem)?.targets.some(target=>target.storyId===id);
 return {title:has('titles')||has('title-errors'),body:has('fallback')};
}

function draftStoryDecision(story, report, approved, problems={}){
 if(problems.body)return {label:'要修正',reason:'本文に未編集の箇所があります'};
 if(problems.title)return {label:'要修正',reason:'見出しを作り直す必要があります'};
 const assessment=report?.current&&report.status==='complete'?report.stories?.[story.id]:null;
 if(!assessment)return {label:'校閲待ち',reason:'各話の校閲結果待ち'};
 if(!usableAssessment(assessment))return {label:'判定未取得',reason:'AI校閲で有効な判定を取得できず'};
 if(assessment.result==='要修正')return {label:'要修正',reason:'AI校閲で修正を指摘'};
 if(report.decisions?.some(item=>item.storyId===story.id))return {label:'収録判断待ち',reason:'担当者の収録判断が必要'};
 if(assessment.result==='掲載候補'){
  return approved?{label:'掲載OK',reason:'掲載承認済み'}:{label:'承認待ち',reason:'AI校閲では掲載候補'};
 }
 return {label:'判定保留',reason:'AI校閲で判定保留'};
}

function openDraftStory(id){
 selectedDraftStory=id;
 editorChatTarget='story:'+id;
 if(page!==2)show(2);
 const chiefStory=by('chief-story');
 if(chiefStory&&qualityView?.chiefReview){
  selectedChiefProposal=undefined;
  renderQuality();
  const selected=by('chief-story');
  selected?.querySelector('h4')?.focus();
  return;
 }
 const detail=by('draft-story-'+id);
 if(detail){
  const outline=by('story-overview').querySelector('[data-story-list]');
  if(outline)outline.open=true;
  detail.open=true;
  detail.querySelector('summary').focus();
 }
 renderDraftOutline();
}

let draftAudioQueue;

function stopDraftAudio(){
 if(!draftAudioQueue)return;
 draftAudioQueue=undefined;
 const audio=by('draft-audio');
 audio.pause();
 audio.removeAttribute('src');
 audio.load();
 by('draft-audio-player').hidden=true;
}

function playDraftAudioTrack(){
 const queue=draftAudioQueue;
 const audio=by('draft-audio');
 const story=queue.stories[queue.index];
 const text=(queue.theme ? queue.theme+'　'+(queue.index+1)+'／'+queue.stories.length+'話　' : '')+story.title;
 const status=by('draft-audio-status');
 status.textContent=text+'　音声を準備中…';
 audio.onplaying=()=>{if(draftAudioQueue===queue)status.textContent=text;};
 audio.src='draft-audio/'+queue.revision+'/'+encodeURIComponent(story.id);
 const source=audio.src;
 void audio.play().catch(error=>{
  if(draftAudioQueue!==queue||audio.src!==source||error.name==='AbortError')return;
  by('draft-audio-status').textContent=text+(error.name==='NotAllowedError'
   ?'。再生ボタンを押してください。':'。音声を開けませんでした。');
 });
}

function listenToDraft(stories, theme){
 const playable=stories.filter(story=>story.spans?.length);
 if(!qualityView?.bookRevision||!playable.length)return;
 stopDraftAudio();
 draftAudioQueue={stories:playable,theme,revision:qualityView.bookRevision,index:0};
 const audio=by('draft-audio');
 audio.onended=()=>{
  const queue=draftAudioQueue;
  if(!queue)return;
  if(queue.index+1>=queue.stories.length){
   by('draft-audio-status').textContent=(queue.theme||queue.stories[queue.index].title)+'　試聴終了';
   return;
  }
  queue.index++;
  playDraftAudioTrack();
 };
 audio.onerror=()=>{
  if(draftAudioQueue)by('draft-audio-status').textContent='収録音声を読み込めませんでした。最新版から試聴し直してください。';
 };
 by('draft-audio-stop').onclick=stopDraftAudio;
 by('draft-audio-player').hidden=false;
 playDraftAudioTrack();
}

// Keep a single recording audible when switching between the draft and source clips.
document.addEventListener('play',event=>{
 const draft=document.getElementById('draft-audio');
 if(!draftAudioQueue||!(event.target instanceof HTMLAudioElement))return;
 if(event.target===draft){
  for(const audio of document.querySelectorAll('audio'))if(audio!==draft)audio.pause();
 }else draft.pause();
},true);

let draftPageRevision;

async function showDraftPageCount(revision){
 if(!revision||draftPageRevision===revision)return;
 draftPageRevision=revision;
 const status=by('draft-page-count');
 status.textContent='紙のBOOKのページ数を計算中…';
 try{
  const response=await fetch('draft-pages/'+revision,{cache:'no-store'});
  const data=await response.json();
  if(!response.ok||data.revision!==revision)throw Error();
  if(draftPageRevision===revision)status.textContent=data.pages===null?'':'紙のBOOK見込み　'+data.pages+'ページ';
 }catch{
  if(draftPageRevision===revision){
   status.textContent='ページ数を計算できませんでした。';
   const retry=button('再計算',()=>{
    draftPageRevision=undefined;
    void showDraftPageCount(qualityView?.bookRevision);
   });
   retry.className='quality-link';
   status.append(' ',retry);
  }
 }
}

function renderDraftOutline(){
 const panel=by('draft-outline');
 if(!panel)return;
 const active=page>0&&!!state?.transcriptConfirmation&&!!state.review?.editorial;
 panel.hidden=!active;
 by('draft-workspace').classList.toggle('has-draft-outline',active);
 if(!active||draftAudioQueue&&draftAudioQueue.revision!==qualityView?.bookRevision)stopDraftAudio();
 if(!active)return;
 const stories=qualityView?.baseRevision===state.review.revision?qualityView.stories
  :state.review.stories.filter(story=>story.include);
 const quality=qualityView?.baseRevision===state.review.revision?qualityView:null;
 if(quality)void showDraftPageCount(quality.bookRevision);
 const approved=!!quality?.approved&&!state.proposedReview&&!state.running&&!quality.pending;
 const scores=quality?.chiefReview?.scores||{};
 const themes=storiesByTheme(stories,state.themes||[]);
 const problems=new Map(stories.map(story=>[story.id,draftOutputProblems(quality,story.id)]));
 const titles=new Map(stories.map((story,index)=>[story.id,
  problems.get(story.id).title||!quality?'第'+(index+1)+'話　'+(quality?(story.title?'仮見出し　'+story.title:'見出し未作成'):'判定を読み込み中'):story.title]));
 const statuses=new Map(stories.map(story=>{
  const prior=draftStoryDecision(story,quality?.editorialRound,approved,problems.get(story.id));
  const chief=quality?.chiefReview;
  if(!chief){
   const report=quality?.editorialRound;
   const completed=report?.current&&report.stories?.[story.id];
   if(report?.current&&['queued','running','failed','interrupted'].includes(report.status)){
    if(problems.get(story.id).title||problems.get(story.id).body)return [story.id,prior];
    if(!completed)return [story.id,{label:['queued','running'].includes(report.status)?'再点検中':'再点検が必要'}];
    if(report.decisions?.some(item=>item.storyId===story.id))return [story.id,{label:'判断待ち',reason:completed.reason}];
    if(completed.result==='要修正')return [story.id,{label:'要改稿',reason:completed.reason}];
    if(completed.result==='掲載候補'&&!quality.episodePendingStories?.includes(story.id)){
     return [story.id,{label:'入稿可',reason:completed.reason}];
    }
    return [story.id,{label:'再点検が必要',reason:completed.reason}];
   }
   return [story.id,prior];
  }
  const assessment=quality.editorialRound.stories[story.id];
  if(prior.label==='要修正'&&!assessment)return [story.id,{label:'要改稿',reason:prior.reason}];
  if(!assessment&&['queued','running'].includes(quality.editorialRound.status)){
   const active=quality.editorialRound.activeStory;
   const progress=active&&active!==story.id?'再点検待ち':'再点検中';
   const marked=chief.stories[story.id]?.acceptedByEditor;
   return [story.id,{label:marked?'OK記録済み・'+progress:progress,reason:'保存済みの最新原稿を点検します'}];
  }
  if(assessment?.result==='要修正')return [story.id,{label:'要改稿',reason:assessment.reason}];
  if(chief.decisions.some(item=>item.storyId===story.id))return [story.id,{label:'判断待ち',reason:assessment?.reason}];
  if(problems.get(story.id).title||problems.get(story.id).body)return [story.id,{label:'要改稿',reason:prior.reason}];
  if(chief.stories[story.id]?.episodePending)return [story.id,{label:'出典の確認待ち',reason:'元発言との対応を確認してください'}];
  if(chief.stories[story.id]?.applicable)return [story.id,{label:'入稿可',reason:assessment?.reason}];
  return [story.id,{label:'再点検が必要',reason:assessment?.reason||prior.reason}];
 }));
 const version=JSON.stringify([selectedDraftStory,approved,themes.map(([theme,group])=>
  [theme,group.map(story=>[story.id,titles.get(story.id),statuses.get(story.id),scores[story.id]?.total,!!quality,!!story.spans?.length])])]);
 if(version===draftOutlineVersion)return;
 draftOutlineVersion=version;
 const ok=[...statuses.values()].filter(status=>['掲載OK','入稿可'].includes(status.label)).length;
 by('draft-outline-header').replaceChildren(el('h2','全'+stories.length+'話・'+themes.length+'テーマ'),
  el('p','入稿可 '+ok+'話 ／ 残り '+(stories.length-ok)+'話'));
 const list=by('draft-outline-list');
 const scrollTop=list.scrollTop;
 const focused=document.activeElement?.dataset.outlineStory;
 list.replaceChildren(...themes.map(([theme,group])=>{
  const block=el('div');
  const heading=el('h3',theme+'（'+group.length+'話）');heading.className='draft-outline-theme';
  const themeRow=el('div');themeRow.className='draft-outline-theme-row';themeRow.append(heading);
  if(quality&&group.some(story=>story.spans?.length)){
   const listen=button('連続再生',()=>{
    const latest=qualityView?.stories.filter(story=>story.theme===theme)||[];
    listenToDraft(latest,theme);
   });
   const playable=group.filter(story=>story.spans?.length).length;
   listen.setAttribute('aria-label',theme+'を通して聴く（'+playable+'話）');
   themeRow.append(listen);
  }
  const entries=el('ul');
  for(const story of group){
   const {label,reason}=statuses.get(story.id);
   const control=button('',()=>openDraftStory(story.id));control.className='draft-outline-row';
   control.dataset.outlineStory=story.id;
   if(selectedDraftStory===story.id)control.setAttribute('aria-current','true');
   const badge=el('strong',label);badge.title=reason;
   badge.className=['掲載OK','入稿可'].includes(label)?'book-verdict-ready':'book-verdict-waiting';
   const total=scores[story.id]?.total;
   const scoreLabel=total===undefined?'未採点':total+'点';
   const indicators=el('span');indicators.className='draft-outline-indicators';
   if(quality){
    const score=el('span',scoreLabel);score.className='draft-outline-score';
    indicators.append(score);
   }
   indicators.append(badge);
   control.setAttribute('aria-label',[titles.get(story.id),quality&&(total===undefined?scoreLabel:total+'／100点'),label,reason].filter(Boolean).join('、'));
   control.append(el('span',titles.get(story.id)),indicators);
   const row=el('li');row.append(control);entries.append(row);
  }
  block.append(themeRow,entries);return block;
 }));
 list.scrollTop=scrollTop;
 if(focused)for(const control of list.querySelectorAll('[data-outline-story]')){
  if(control.dataset.outlineStory===focused)control.focus({preventScroll:true});
 }
}

function reviewRoundSummary(){
 const report=qualityView.editorialRound;
 const busy=report?.status==='queued'||report?.status==='running';
 const panel=el('div');panel.className='next-review-action';panel.id='editorial-round-summary';
 panel.append(el('h4',state.transcriptConfirmation?'AIの校閲結果':'今回の原稿の校閲'));
 if(busy)panel.append(el('p','校閲中　'+report.done+'／'+report.total+'話'));
 else if(!report)panel.append(el('p','原稿と元の発言を照合し、各話とテーマ構成を点検します。'));
 else if(report.status!=='complete')panel.append(el('p','校閲が中断されました。点検を再実行できます。'));
 else if(!report.current)panel.append(el('p','回答や修正を記録しました。再点検して各話と全体の判定を更新できます。'));
 else{
  const results=Object.values(report.stories||{});
  const count=status=>results.filter(item=>item.result===status).length;
  if(state.transcriptConfirmation){
   const statuses=qualityView.stories.map(story=>{
    const problem=draftOutputProblems(qualityView,story.id);
    if(problem.title||problem.body)return '要修正';
    return editorialStatus(report.stories?.[story.id]);
   });
   const assessed=['掲載候補','要修正','判定保留','判定を取得できず']
    .map(status=>status+' '+statuses.filter(value=>value===status).length+'話').join(' ／ ');
   panel.append(el('p','各話の校閲　'+assessed));
   const book=usableAssessment(report.book)?report.book.result+'。'+report.book.reason:'判定を取得できず';
   panel.append(el('p','BOOK全体の自動校閲　'+book));
  }else{
   const unresolved=results.length-count('掲載候補')-count('要修正');
   panel.append(el('p','第'+report.number+'回　掲載候補 '+count('掲載候補')+'話 ／ 要修正 '+count('要修正')+'話 ／ 判定保留 '+unresolved+'話'));
   if(report.method)panel.append(el('p',report.method));
   if(report.book)panel.append(el('p','BOOK全体　'+report.book.result+'。'+report.book.reason));
   if(count('要修正')||unresolved)panel.append(el('p','各話の判定理由はタイトルを開くと確認できます。'));
  }
 }
 if(!state.book?.confirmed){
  panel.append(button(report?'回答・修正を反映して再点検':'各話と全体を点検',()=>qualityAction('editorial-round'),
   busy||!!qualityView.pending||!!state.proposedReview));
 }
 return panel;
}

function humanQuestionList(){
 const questions=qualityView.humanQuestions||[];
 const report=qualityView.editorialRound;
 const decisions=report?.current&&report.status==='complete'?report.decisions||[]:[];
 const count=questions.length+decisions.length;
 const panel=el('details');panel.id='human-question-list';panel.className='next-review-action';
 panel.open=by('human-question-list')?.open??count>0;
 panel.append(el('summary','人の回答が必要な箇所（'+count+'件）'));
 for(const item of decisions){
  panel.append(el('p',item.question),button('「'+item.title+'」を開く',()=>openDraftStory(item.storyId)));
 }
 if(!count)panel.append(el('p','いま回答をお願いする箇所はありません。'));
 if(!questions.length)return panel;
 panel.append(el('p','文字起こしの回答は一件ずつ保存できます。最後の回答を保存すると再点検を始めます。'));
 const blocked=!!qualityView.pending||['queued','running'].includes(qualityView.editorialRound?.status);
 for(const {metric,target} of questions){
  const detail=el('details');
  detail.append(el('summary',(metric==='speaker-queue'?'話者 ／ ':'表記 ／ ')+target.title),
   qualityContext(null,target));
  const label=el('label',metric==='speaker-queue'?'この発言をした人':'正しい表記');
  const input=el(metric==='speaker-queue'?'select':'input');
  if(metric==='speaker-queue'){
   for(const [value,text] of [['','選ぶ'],['narrator','本人'],['interviewer','聞き手'],['other','同席者']]){
    const option=el('option',text);option.value=value;input.append(option);
   }
  }else{input.maxLength=64;input.value=target.title;}
  input.disabled=blocked;label.append(input);
  const save=button('回答を保存',()=>qualityAction('answer',{metric,target:target.id,value:input.value}),blocked||!input.value);
  input.addEventListener('input',()=>{save.disabled=blocked||!input.value.trim();});
  detail.append(label,save);
  if(metric==='transcript'){
   detail.append(el('p','今の表記で合っている場合も、そのまま保存できます。'));
  }
  panel.append(detail);
 }
 return panel;
}

function nextReviewAction(phases,total,approved){
 const {pending,result}=qualityView;
 if(state.book?.confirmed||approved&&!pending&&!state.proposedReview&&!state.running)return null;
 const panel=el('div');panel.id='next-review-action';panel.className='next-review-action';
 panel.append(el('h4','まず対応すること'));
 if(pending){
  panel.append(el('p','「'+pending.target.title+'」の再処理案を確認'));
  if(!result){
   panel.append(el('p','処理が終わると、ここに比較結果と判断ボタンが表示されます。'));
   return panel;
  }
  if(result.error)panel.append(el('p',result.error));
  else{
   panel.append(el('p','原音を聴いて、下の2つを比べてください。'),qualityContext(null,pending.target,false));
   const pair=el('div');pair.className='comparison-pair';
   for(const [label,value] of [['現在の記録',pending.target.before],['再処理案',result.after]]){
    const column=el('div');column.append(el('strong',label),el('p',value));pair.append(column);
   }
   panel.append(pair);
   const note=el('textarea');note.rows=2;
   const label=el('label','判断メモ（任意）');label.append(note);
   panel.append(label,button('再処理案を採用',()=>qualityAction('adopt',{note:note.value}),
    pending.target.action==='speaker'&&!result.role));
  }
  panel.append(button('案を閉じて現在の記録を残す',()=>qualityAction('discard')));
  return panel;
 }
 if(state.running){
  panel.append(el('p','処理が完了すると、次の確認に進めます。'));
  return panel;
 }
 if(state.proposedReview){
  panel.append(el('p','現在の原稿と再生成案を比較し、採用する差分を選んでください。'),
   button('再生成案の比較を開く',()=>{
    const proposal=by('editorial-proposal');
    const heading=proposal.querySelector('h3');
    if(heading){heading.tabIndex=-1;heading.focus();}
   }));
  return panel;
 }
 const phase=phases.find(phase=>!phase.checked);
 if(!phase){
  if(total.ready)panel.append(button('総合確認を記録して反映内容へ',()=>qualityAction('advance')));
  return panel;
 }
 for(const item of phase.items){
  const targets=outstandingTargets(item);
  if(!targets.length)continue;
  const target=targets[0];
  panel.append(el('p',phase.title+' ／ '+item.title+'（残り'+targets.length+'件）'),
   button('「'+target.title+'」を確認',()=>openStoryIssue({phase,item,target})));
  return panel;
 }
 const item=phase.items.find(item=>item.human&&item.status!=='pass');
 if(item){
  panel.append(el('p',phase.title+' ／ '+item.title),el('p',item.standard),
   button('確認結果を記録する',()=>openStoryIssue({phase,item,target:{}})));
 }else if(phase.status==='pass'){
  panel.append(el('p',phase.title+'の確認結果を確定してください。'),
   button('「'+phase.title+'」の確認を完了',()=>qualityAction('confirm',{phase:phase.id})));
 }else{
  panel.append(el('p',phase.title+'の判定・根拠を確認してください。'),
   button('工程の詳細を開く',()=>{
    qualitySelection={phase:phase.id};renderQuality();
    by('quality-'+phase.items[0]?.id)?.querySelector('summary')?.focus();
   }));
 }
 return panel;
}

function renderStoryOverview(phases, stories, total, approved){
 const panel=by('story-overview');
 const allOpen=panel.querySelector('[data-story-list]')?.open;
 const expandedStories=new Set([...panel.querySelectorAll('details[data-story-id][open]')].map(detail=>detail.dataset.storyId));
 const canReflect=approved&&!state.proposedReview&&!state.running&&!qualityView.pending;
 const unlinkedOpen=panel.querySelector('[data-unlinked-issues]')?.open;
 const byStory=new Map(stories.map(story=>[story.id,[]]));
 const unlinked=[];
 for(const phase of phases){
  for(const item of phase.items){
   for(const target of outstandingTargets(item)){
    const ids=new Set([target.storyId,...(target.storyIds||[])]);
    if(target.sourceId){
     for(const story of stories){
      if(story.sourceIds?.includes(target.sourceId))ids.add(story.id);
     }
    }
    const linked=[...ids].filter(id=>byStory.has(id));
    const issue={phase,item,target};
    if(linked.length){
     for(const id of linked)byStory.get(id).push(issue);
    }else unlinked.push(issue);
   }
  }
 }
 const count=[...byStory.values()].filter(issues=>issues.length).length;
 const checked=phases.filter(phase=>phase.checked).length;
 const summary=el('div');summary.className='quality-top';
 const verdict=state.book?.confirmed?'BOOK完成確認済み':canReflect?'BOOK反映OK':'BOOK反映は保留';
 const outcome=state.proposedReview?'再生成案の採用・取り下げが未確定です。':
  state.running?'処理が完了してから原稿を確認できます。':
  qualityView.pending?'個別の再処理案の確認が残っています。':
  total.ready&&!approved?'総合確認を記録すると、BOOKへの反映に進めます。':
  !approved?'原稿と音声を確認し、各工程の確認を記録してください。':'';
 const gate=state.transcriptConfirmation;
 const themes=storiesByTheme(stories,state.themes||[]);
 const report=qualityView.editorialRound;
 const decisions=report?.current&&report.status==='complete'?report.decisions||[]:[];
 const questionCount=(qualityView.humanQuestions?.length||0)+decisions.length;
 const heading=el('h3',gate?'原稿の進捗　'+themes.length+'テーマ・全'+stories.length+'話':'作業中の原稿　全'+stories.length+'話');
 const decision=el('strong',verdict);
 decision.className=canReflect||state.book?.confirmed?'book-verdict-ready':'book-verdict-waiting';
 summary.append(heading,decision);
 if(gate){
  summary.append(
   el('p',gate.confirmed?'文字起こし・話者整理　確定済み':'文字起こし・話者整理　再確認が必要'),
   el('p','テーマ分け・タイトル・本文　初稿作成済み'),
   el('p','いま判断が必要な箇所　'+questionCount+'件'));
  if(!questionCount&&!canReflect&&!state.book?.confirmed){
   summary.append(el('p','現在は原稿の校閲工程です。残っている点検結果は下に表示します。'));
  }
 }else{
  if(outcome)summary.append(el('p',outcome));
  summary.append(el('p','現在の原稿 '+stories.length+'話のうち、個別確認が必要な語り '+count+'話'),
   el('p','原稿に紐づいていない確認 '+unlinked.length+'件 ／ 工程確認 '+checked+'／'+phases.length));
 }
 if(canReflect&&!state.book?.confirmed)summary.append(button('BOOKへの反映内容を開く',()=>show(3)));
 const pendingWork=qualityView.pending||state.proposedReview;
 const next=pendingWork?nextReviewAction(phases,total,approved):null;
 if(next)summary.append(next);
 summary.append(reviewRoundSummary(),humanQuestionList());
 if(!pendingWork&&!questionCount&&qualityView.editorialRound?.status==='complete'
    &&qualityView.editorialRound.current){
  const followup=nextReviewAction(phases,total,approved);
  if(followup){
   if(gate&&!total.ready){
    const workflow=el('details');
    workflow.append(el('summary','工程ごとの点検と確認記録（'+checked+'／'+phases.length+'）'),followup);
    summary.append(workflow);
   }else summary.append(followup);
  }
 }
 function issueList(issues){
  const list=el('ul');
  for(const issue of issues){
   const label=issue.item.title+' ／ '+issue.target.title;
   const row=el('li');
   const control=button(label,()=>openStoryIssue(issue));control.className='quality-link';
   row.append(control);list.append(row);
  }
  return list;
 }
 const storyList=el('details');storyList.dataset.storyList='true';storyList.open=allOpen??true;
 storyList.append(el('summary',themes.length+'テーマ・全'+stories.length+'話の構成'));
 for(const [theme,group] of themes){
  const themeBlock=el('div');themeBlock.className='story-review-theme';
  const flagged=group.filter(story=>byStory.get(story.id).length).length;
  const themeStatus=gate?'':flagged?'要確認 '+flagged+'話':canReflect?'BOOK反映OK':'個別の指摘なし';
  const heading=el('h4',theme);
  heading.append(el('span','　'+group.length+'話'+(themeStatus?' ／ '+themeStatus:'')));
  const entries=el('ol');entries.className='story-review-list';
  for(const story of group){
   const issues=byStory.get(story.id);
   const li=el('li');
   const detail=el('details');
   detail.dataset.storyId=story.id;
   detail.id='draft-story-'+story.id;
   detail.open=expandedStories.has(story.id)||!!gate&&selectedDraftStory===story.id;
   const report=qualityView.editorialRound;
   const editorial=report?.current&&report.status==='complete'?report.stories?.[story.id]:null;
   const draftProblems=gate?draftOutputProblems(qualityView,story.id):{};
   const draftDecision=gate?draftStoryDecision(story,qualityView.editorialRound,canReflect,draftProblems):null;
   const status=gate?draftDecision.label
    :issues.length?'要確認 '+issues.length+'件':canReflect?'BOOK反映OK':editorial?.result||'校閲待ち';
   const title=el('summary',draftProblems.title?'見出し未作成':story.title);
   const badge=el('strong',status);
   badge.className='story-review-status';
   title.append('　',badge);
   const body=el('p',story.body);body.className='body';
   detail.append(title);
   if(gate)detail.append(el('p',draftDecision.reason));
   if(draftProblems.body){
    const draft=el('details');draft.append(el('summary','未編集の本文・生成結果を見る'),body);detail.append(draft);
   }else detail.append(body);
   if(editorial&&(!gate||!draftProblems.title&&!draftProblems.body&&usableAssessment(editorial)))detail.append(el('p','文章の校閲　'+editorial.result+'。'+editorial.reason));
   if(issues.length&&gate){
    const diagnostics=el('details');
    diagnostics.append(el('summary','機械チェックの詳細（'+issues.length+'件）'),issueList(issues));
    detail.append(diagnostics);
   }else if(issues.length)detail.append(issueList(issues));
   detail.append(button('対応する音声を確認',()=>{
    by('quality-manuscript').open=true;
    const destination=by('quality-story-'+story.id);
    if(destination){destination.open=true;destination.querySelector('summary')?.focus();}
   }));
   li.append(detail);entries.append(li);
  }
  themeBlock.append(heading,entries);storyList.append(themeBlock);
 }
 summary.append(storyList);
 if(unlinked.length){
  const list=el('details');list.dataset.unlinkedIssues='true';list.open=!!unlinkedOpen;
  list.append(el('summary',(gate?'特定の話に紐づかない点検':'原稿に紐づいていない確認')+'（'+unlinked.length+'件）'),issueList(unlinked));
  summary.append(list);
 }
 if(state.draftHistory?.length&&!state.proposedReview&&!state.book?.confirmed){
  const history=el('details');history.append(el('summary','過去の原稿に戻す'));
  for(const revision of state.draftHistory){
   const restore=button('版 '+revision+' を復元',()=>{
    if(!window.confirm('版 '+revision+' の原稿を作業中の原稿にします。現在の原稿も履歴に保存され、工程の確認はやり直しになります。'))return;
    void run(async()=>{
     await post('restore-draft',{revision:state.review.revision,restoreRevision:revision});
     qualitySelection=undefined;
    });
   },!!state.running||!!qualityView.pending);
   history.append(restore);
  }
  summary.append(history);
 }
 panel.replaceChildren(summary);
}

let selectedChiefProposal;

function chiefPlan(id){
 const chief=qualityView.chiefReview;
 return chief?.proposals[id]||(id?.startsWith('edit-')?chief?.stories[id.slice(5)]?.manual:null);
}

function chiefProposal(plan){
 const panel=el('section');panel.id='chief-proposal';panel.className='chief-card';
 const heading=el('h4',plan.id.startsWith('edit-')?'見出し・本文を編集':'改良案');heading.tabIndex=-1;
 const close=button('編集を閉じる',()=>{selectedChiefProposal=undefined;renderQuality();});
 if(plan.beforeStory){
  panel.append(heading,el('p',plan.label),button('掲載順を反映して再点検',()=>
   qualityAction('chief-apply',{proposal:plan.id}),!!state.proposedReview||!!qualityView.pending));
  return panel;
 }
 const title=el('input');title.value=plan.title;title.maxLength=30;
 const titleLabel=el('label','改稿後の見出し');titleLabel.append(title);
 panel.append(heading,el('p',plan.label),titleLabel);
 if(plan.into)panel.append(el('p','採用すると、重複する話を統合し、全体の話数が1話減ります。'));
 const pairs=el('div');pairs.className='chief-compare';
 const current=el('div');current.append(el('strong','現在の原稿'),el('p',plan.beforeTitle));
 const changes=el('div');changes.append(el('strong','改稿案'));
 const fields=[];
 for(const [index,value] of plan.paragraphs.entries()){
  const text=el('p',plan.before[index]||'');text.className='body';current.append(text);
  const input=el('textarea');input.rows=4;input.value=value;
  const label=el('label','第'+(index+1)+'段落');label.append(input);changes.append(label);
  fields.push(input);
 }
 pairs.append(current,changes);panel.append(pairs);
 const busy=!!state.proposedReview||!!qualityView.pending;
 const adopt=(edited)=>qualityAction('chief-apply',{proposal:plan.id,
  title:edited?title.value:plan.title,paragraphs:edited?fields.map(n=>n.value):plan.paragraphs});
 const asProposed=plan.into||plan.title!==plan.beforeTitle||plan.paragraphs.some((block,index)=>block!==plan.before[index]);
 if(asProposed)panel.append(button('提案どおり反映して再点検',()=>adopt(false),busy));
 panel.append(button('編集した内容を反映して再点検',()=>adopt(true),busy),close);
 return panel;
}

function showChiefProposal(id){
 selectedChiefProposal=id;
 const plan=chiefPlan(id);
 if(plan)selectedDraftStory=plan.into||plan.storyId;
 renderQuality();
 by('chief-proposal')?.querySelector('h4')?.focus();
}

function interviewClock(seconds){
 const minutes=Math.floor(seconds/60);
 return minutes+':'+(seconds-minutes*60).toFixed(2).padStart(5,'0');
}

function parseInterviewClock(value){
 const text=value.trim();
 if(/^\d+(?:\.\d{1,2})?$/.test(text))return Number(text);
 const match=/^(\d+):([0-5]?\d(?:\.\d{1,2})?)$/.exec(text);
 return match?Number(match[1])*60+Number(match[2]):NaN;
}

function interviewStoryEditor(story){
 const details=el('details');details.id='chief-interview';
 details.append(el('summary','元の質問と収録音声を設定'));
 details.open=!!story.questionIds?.length||!!story.listeningSpans?.length;
 let loaded=false;
 const load=async()=>{
  if(!details.open||loaded)return;
  loaded=true;
  const version=qualityView.bookRevision;
  const content=el('div');
  content.append(el('p','質問を読み込み中…'));
  details.append(content);
  try{
   const response=await fetch('story-interview/'+version+'/'+encodeURIComponent(story.id),{cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   const title=el('input');title.value=story.title;title.maxLength=30;
   const titleLabel=el('label','見出し');titleLabel.append(title);
   const questions=el('fieldset');questions.append(el('legend','聞き手の実際の質問'));
   const selected=new Set(story.questionIds||[]);
   const checks=[];
   for(const question of data.questions){
    const label=el('label');
    const box=el('input');box.type='checkbox';box.checked=selected.has(question.id);
    checks.push({box,question});
    label.append(box,document.createTextNode(interviewClock(question.start)+'　'+question.text));
    const player=el('div');
    questions.append(label,button('この質問を聴く',()=>play(player,question.part,question.start,question.end)),player);
   }
   if(!checks.length)questions.append(el('p','本文の出典の近くに、聞き手の質問候補がありません。'));
   const spans=el('fieldset');spans.append(el('legend','収録音声の範囲'));
   spans.append(el('p','質問や相づちを含めて指定できます。開始と終了は「70:43.62」のように入力します。'));
   const list=el('div');
   const entries=[];
   const add=(clip={})=>{
    const row=el('div');row.className='interview-range';
    const part=el('select');
    for(const source of data.sources){
     const option=el('option','音源 '+source.part);
     option.value=String(source.part);part.append(option);
    }
    part.value=String(clip.part||data.sources[0]?.part||1);
    const partLabel=el('label','録音');partLabel.append(part);
    const field=(label,value)=>{
     const input=el('input');
     input.value=Number.isFinite(value)?interviewClock(value):'';
     const node=el('label',label);node.append(input);row.append(node);return input;
    };
    row.append(partLabel);
    const start=field('開始',clip.start),end=field('終了',clip.end);
    const get=()=>({part:Number(part.value),start:parseInterviewClock(start.value),end:parseInterviewClock(end.value)});
    entries.push(get);
    const player=el('div');
    row.append(button('この範囲を試聴',()=>{
     const range=get();
     const source=data.sources.find(s=>s.part===range.part);
     if(!source||!(0<=range.start&&range.start<range.end&&range.end<=source.duration)){
      player.textContent='開始と終了の時刻を確認してください。';return;
     }
     play(player,range.part,range.start,range.end);
    }),button('外す',()=>{entries.splice(entries.indexOf(get),1);row.remove();}),player);
    list.append(row);
   };
   for(const clip of story.listeningSpans||[])add(clip);
   const fill=button('質問から答えの終わりまでを入れる',()=>{
    const question=checks.find(({box})=>box.checked)?.question;
    const answer=question&&story.spans?.filter(s=>s.part===question.part&&s.end>question.end).at(-1);
    if(!answer){message.textContent='答えと同じ録音にある、最初の質問を選んでください。';return;}
    entries.length=0;list.replaceChildren();add({part:question.part,start:question.start,end:answer.end});
    message.textContent='';
   });
   const message=el('p');message.setAttribute('role','status');
   spans.append(fill,list,button('区間を追加',()=>add()),el('p','範囲が未指定の場合は本文の出典を使って再生します。'));
   const save=button('質問・見出し・収録範囲を保存',()=>{
    if(qualityView.bookRevision!==version){message.textContent='原稿が更新されました。開き直してください。';return;}
    const listeningSpans=entries.map(get=>get());
    if(listeningSpans.some(s=>!Number.isFinite(s.start)||!Number.isFinite(s.end))){
     message.textContent='開始と終了の時刻を入力してください。';return;
    }
    qualityAction('chief-interview',{storyId:story.id,title:title.value,listeningSpans,
     questionIds:checks.filter(({box})=>box.checked).map(({question})=>question.id)});
   });
   content.replaceChildren(questions,titleLabel,spans,save,message);
  }catch(error){
   content.replaceChildren(el('p',error.message||'質問を読み込めませんでした。'));
   loaded=false;
  }
 };
 details.addEventListener('toggle',()=>void load());
 if(details.open)void load();
 return details;
}

function storyVoiceComparison(story){
 const details=el('details');details.id='chief-voice-comparison';
 details.append(el('summary','本文の変更前後を見る'));
 const content=el('div');details.append(content);
 let loaded=false;
 details.addEventListener('toggle',async()=>{
  if(!details.open||loaded)return;
  loaded=true;content.replaceChildren(el('p','本文を読み込み中…'));
  try{
   const response=await fetch('story-source-disposition/'+qualityView.bookRevision+'/'+encodeURIComponent(story.id),{cache:'no-store'});
   const data=await response.json();
   if(!response.ok||!data.voiceComparison)throw Error(data.error);
   const revision=data.voiceComparison;
   const pair=(before,after)=>{
    const row=el('div');row.className='comparison-pair';
    for(const [label,text] of [['変更前',before],['変更後',after]]){
     const column=el('div');column.append(el('h5',label),el('p',text));row.append(column);
    }
    return row;
   };
   content.replaceChildren();
   if(revision.after!==story.body)content.append(el('p','保存された改稿時の比較です。現在の本文は「本文と元の録音区間を見る」で確認できます。'));
   if(revision.changes?.length){
    for(const change of revision.changes){
     const item=el('section');item.className='reference-group';
     item.append(el('p',change.reasons.join('。')+'。'),pair(change.before,change.after));content.append(item);
    }
    const full=el('details');full.append(el('summary','全文を比較する'),pair(revision.before,revision.after));content.append(full);
   }else{
    content.append(pair(revision.before,revision.after));
   }
  }catch(error){
   content.replaceChildren(el('p',error.message||'本文の比較を読み込めませんでした。'));loaded=false;
  }
 });
 return details;
}

function editionRowList(rows,cleanTitle,changedOnly=false){
 const root=el('div');
 const list=el('div');list.className='edition-sources';
 const filter=el('input');filter.type='checkbox';filter.checked=changedOnly;
 const label=el('label');label.append(filter,document.createTextNode(' 整文で表記が変わった箇所だけ表示'));
 const speakers={narrator:'本人',interviewer:'聞き手',other:'同席者',excluded:'収録対象外',review:'話者未確定'};
 let selectedIds;
 const reset=button('話の出典をすべて表示',()=>{selectedIds=undefined;reset.hidden=true;render();});
 reset.hidden=true;
 const render=()=>{
  const visible=rows.filter(row=>(!selectedIds||selectedIds.has(row.id))
   &&(!filter.checked||row.clean!==null&&row.original!==row.clean));
  const fragment=document.createDocumentFragment();
  for(const row of visible){
   const item=el('article');item.className='edition-source';item.dataset.sourceId=row.id;
   const audio=el('div');
   const time='音源 '+row.part+'　'+interviewClock(row.start)+'〜'+interviewClock(row.end);
   item.append(el('strong',(speakers[row.speaker]||'話者要確認')+'　'+time),
    button('試聴',()=>play(audio,row.part,row.start,row.end)),audio);
   const columns=el('div');columns.className='edition-columns';
   const raw=el('div');raw.append(el('small','確定した文字起こし'),el('p',row.original));
   const clean=el('div');
   const text=el('p');
   if(row.clean!==null&&row.clean!==row.original){
    let start=0,end=0;
    while(start<Math.min(row.original.length,row.clean.length)&&row.original[start]===row.clean[start])start++;
    while(end<Math.min(row.original.length,row.clean.length)-start
     &&row.original[row.original.length-1-end]===row.clean[row.clean.length-1-end])end++;
    text.append(row.clean.slice(0,start),el('mark',row.clean.slice(start,row.clean.length-end)||'〔削除〕'),
     row.clean.slice(row.clean.length-end));
   }else text.textContent=row.clean??'この整文版に対応する発言がありません';
   clean.append(el('small',cleanTitle),text);
   columns.append(raw,clean);item.append(columns);fragment.append(item);
  }
  if(!visible.length)fragment.append(el('p','該当する発言はありません。'));
  list.replaceChildren(fragment);
 };
 filter.addEventListener('change',render);
 root.addEventListener('edition-focus',event=>{
  selectedIds=new Set(event.detail);filter.checked=false;reset.hidden=false;
  render();list.scrollTop=0;
 });
 root.append(label,reset,list);render();
 return root;
}

function storyEditionComparison(story){
 const panel=el('details');panel.id='story-editions';
 panel.append(el('summary','文字起こし・整文・書籍本文を見比べる'));
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||panel.children.length>1)return;
  const content=el('div');const loading=el('p','発言と本文を照合中…');
  loading.setAttribute('role','status');content.append(loading);panel.append(content);
  try{
   const response=await fetch('story-editions/'+qualityView.bookRevision+'/'+encodeURIComponent(story.id),{cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   const label=data.confirmed?'確定した整文':'文字起こしから再作成した整文案';
   content.replaceChildren(el('p',data.confirmed?'書籍編集に渡した整文版と、現在の本文を表示しています。':
    '制作時の整文版がないため、確定済みの発言から整文案を再作成しました。'));
   const columns=el('div');columns.className='edition-columns';
   const source=el('div');const sourceList=editionRowList(data.rows,label);
   source.append(el('h5','文字起こしと整文'),sourceList);
   const book=el('div');book.className='edition-sources';
   book.append(el('h5','書籍編集後の本文'));
   const rows=new Map(data.rows.map(row=>[row.id,row]));
   for(const block of data.paragraphs){
    const body=el('p',block.body);body.className='body';
    const refs=block.sourceIds.map(id=>rows.get(id)).filter(Boolean);
    book.append(body);
    if(refs.length){
     const audio=el('div');
     const first=refs[0];
     const linked=button('この段落の出典を表示',()=>sourceList.dispatchEvent(new CustomEvent('edition-focus',{
      detail:refs.map(row=>row.id)
     })));
     linked.className='quality-link';
     book.append(linked,button(interviewClock(first.start)+'の出典を試聴',()=>play(audio,first.part,first.start,first.end)),audio);
    }
   }
   if(!data.paragraphs.length){const body=el('p',data.body);body.className='body';book.append(body);}
   columns.append(source,book);content.append(columns);
   if(data.sourceFirst){
    const report=el('section');report.className='reference-group';
    report.append(el('h5','元発言からの再点検'),el('p',data.sourceFirst.summary));
    if(data.sourceFirst.scores){
     const scores=el('div');scores.append(el('strong','同じ基準での採点'));
     for(const score of data.sourceFirst.scores)scores.append(el('p',score.label+'　'+score.before+' → '+score.after+'／'+score.max));
     report.append(scores);
    }
    if(data.sourceFirst.after){
     const comparison=el('details');comparison.open=true;
     const finishing=data.sourceFirst.stage==='polish';
     comparison.append(el('summary',finishing?'仕上げ案の変更前後':'作り直した初稿の変更前後'));
     const columns=el('div');columns.className='comparison-pair';
     for(const [label,text] of [['変更前',data.sourceFirst.before],[finishing?'元発言を戻した仕上げ案':'確定文字起こしから作り直した初稿',data.sourceFirst.after]]){
      const column=el('div');const body=el('p',text);body.className='body';
      column.append(el('h5',label),body);columns.append(column);
     }
     comparison.append(columns);report.append(comparison);
    }
    const categoryOrder=data.sourceFirst.categories||[];
    const renderFinding=(item)=>{
     const entry=el('div');const audio=el('div');
     entry.append(el('strong',item.label),el('p','元発言　'+item.source),
      el('p',item.note),button(interviewClock(item.start)+'から試聴',()=>
       play(audio,item.part,item.start,item.end)),audio);
     return entry;
    };
    if(categoryOrder.length){
     for(const category of categoryOrder){
      const findings=data.sourceFirst.findings.filter(item=>item.category===category);
      const group=el('details');group.open=category!=='意味は残っているが語り口が変わる';
      group.append(el('summary',category+'（'+findings.length+'件）'));
      group.append(...findings.map(renderFinding));report.append(group);
     }
    }else{
     report.append(...data.sourceFirst.findings.map(renderFinding));
    }
    content.append(report);
   }
   const labels={retained:'本文に残した',moved:'別の話へ移動',omitted:'見送り',pending:'要確認',confirmed:'担当者確認済み'};
   const ledger=el('div');ledger.append(el('h5','本文への反映とその理由'));
   for(const status of ['pending','moved','omitted','retained','confirmed']){
    const entries=data.dispositions.filter(item=>item.status===status);
    if(!entries.length)continue;
    const group=el('details');group.open=['pending','moved','omitted'].includes(status);
    group.append(el('summary',labels[status]+'（'+entries.length+'件）'));
    for(const item of entries){
     const entry=el('details');
     entry.append(el('summary',item.label),el('p',item.reason));
     if(item.destinationTitle)entry.append(el('p','収録先　'+item.destinationTitle));
     if(item.evidence)entry.append(el('p','対応する本文　'+item.evidence));
     for(const id of item.sourceIds){
      const row=rows.get(id);
      if(!row)continue;
      const audio=el('div');
      entry.append(button(interviewClock(row.start)+'の出典を試聴',()=>play(audio,row.part,row.start,row.end)),audio);
     }
     group.append(entry);
    }
    ledger.append(group);
   }
   if(!data.dispositions.length)ledger.append(el('p','エピソードごとの収録判断は記録されていません。'));
   content.append(ledger);
  }catch(error){loading.textContent=error.message;panel.addEventListener('toggle',()=>{if(!panel.open)content.remove();},{once:true});}
 });
 return panel;
}

function storySourceDisposition(story){
 const panel=el('details');panel.id='chief-source-disposition';
 panel.append(el('summary','エピソード・会話・数字の収録先を見る'));
 let loaded=false;
 panel.addEventListener('toggle',async()=>{
  if(!panel.open||loaded)return;
  loaded=true;
  const content=el('div');
  content.append(el('p','出典を照合中…'));panel.append(content);
  try{
   const response=await fetch('story-source-disposition/'+qualityView.bookRevision+'/'+encodeURIComponent(story.id),{cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   const clip=(row,text)=>{
    const wrap=el('div');
    const audio=el('div');
    wrap.append(el('p',text),button(interviewClock(row.start)+'から試聴',()=>play(audio,row.part,row.start,row.end)),audio);
    return wrap;
   };
   content.replaceChildren(el('p','発言が出典に含まれていても、その細部が本文に残っているかは確認が必要です。'));
   const labels={retained:'本文に残した',moved:'別の話に移した',omitted:'見送った',pending:'出典の確認待ち',confirmed:'担当者が確認済み'};
   const kinds={episode:'場面',conversation:'会話',number:'数字'};
   for(const key of ['pending','confirmed','moved','omitted','retained']){
    const episodes=(data.episodes||[]).filter(item=>item.status===key);
    if(!episodes.length)continue;
    const section=el('details');section.open=key==='pending'||key==='moved'||key==='omitted';
    section.append(el('summary',labels[key]+'（'+episodes.length+'件）'));
    for(const item of episodes){
     const entry=el('details');
     entry.append(el('summary',kinds[item.kind]+'　'+item.label),el('p',item.reason));
     if(item.question)entry.append(clip(item.question,'聞き手　'+item.question.text));
     if(item.openingContext&&key==='pending'){
      const reason=el('textarea');reason.maxLength=240;reason.rows=2;
      const label=el('label','見送る理由');label.append(reason);
      const save=button('見送りを記録',()=>qualityAction('chief-omit-opening',{
       storyId:story.id,confirmation:item.confirmationId,reason:reason.value.trim()
      }),true);
      reason.addEventListener('input',()=>{save.disabled=!reason.value.trim();});
      entry.append(label,save);
     }
     if(item.destinationTitle)entry.append(el('p','収録先　'+item.destinationTitle));
     if(item.evidence)entry.append(el('p',(['pending','confirmed'].includes(key)?'照合時の記録　':'対応する本文　')+item.evidence));
     entry.addEventListener('toggle',()=>{
      if(!entry.open||entry.dataset.clips)return;
      entry.dataset.clips='shown';
      for(const row of item.clips)entry.append(clip(row,row.text));
     });
     section.append(entry);
    }
    content.append(section);
   }
   if(!data.episodes?.length)content.append(el('p','エピソード単位の照合結果はありません。以下で元発言を見られます。'));
   const raw=el('details');raw.append(el('summary','発言単位の出典と周辺の発言'));content.append(raw);
   for(const example of data.examples){
    const section=el('details');section.open=true;
    section.append(el('summary',example.title),el('p',example.note));
    for(const row of example.clips)section.append(clip(row,row.text));
    raw.append(section);
   }
   for(const [key,label] of [['excluded','見送り理由を記録済み'],['elsewhere','別の話に紐づく元発言'],
    ['unconfirmed','周辺の元発言・収録先の記録なし'],['linked','この話の出典・本文への反映は要照合']]){
    const rows=data.entries[key];
    if(!rows.length)continue;
    const part=el('details');
    part.append(el('summary',label+'（'+rows.length+'発言）'));
    part.addEventListener('toggle',()=>{
     if(!part.open||part.children.length>1)return;
     for(const row of rows){
      const node=clip(row,row.text);
      if(row.note)node.append(el('p','記録された理由　'+row.note));
      if(row.destinations)node.append(el('p','紐づく話　'+row.destinations.join('、')));
      part.append(node);
     }
    });
    raw.append(part);
   }
  }catch(error){
   content.replaceChildren(el('p',error.message||'出典を読み込めませんでした。'));
   loaded=false;
  }
 });
 return panel;
}

const storyChats=new Map();

function chatProgressText(job){
 const labels={
  queued:'順番待ち',loading:'編集モデルを起動中',sources:'原稿と元発言を準備中',
  prefill:'編集モデルに資料を読み込み中',generating:'回答を作成中',checking:'回答を確認中'
 };
 const count=job.total?(' ／ 資料 '+job.done+'／'+job.total):'';
 const elapsed='　経過 '+Math.floor(job.elapsed)+'秒';
 const idle=job.phase!=='queued'&&job.sinceActivity>=20
  ?' ／ 更新を待っています（'+Math.floor(job.sinceActivity)+'秒）':'';
 return (labels[job.phase]||'点検中')+elapsed+count+idle;
}

function storyEditingChat(story){
 const known=storyChats.get(story.id);
 if(known){void known.load();return known.panel;}
 const panel=el('section');panel.className='reference-group';panel.id='story-editing-chat';
 const history=el('div');history.setAttribute('role','log');
 const message=el('p');message.setAttribute('role','status');
 const input=el('textarea');input.rows=3;input.maxLength=1200;
 const label=el('label','この話へのコメント');label.append(input);
 input.placeholder='例　音声の順に戻してほしい／この学校名で合っていますか？';
 let busy=false,reading=false,waiting=false,refreshTimer,rendered,sequence=0;
 const send=button('送る',()=>void submit('story-chat',{message:input.value}));
 const renderChat=(data)=>{
  const signature=JSON.stringify(data.messages.map(({progress,...entry})=>entry));
  if(rendered!==signature){
   rendered=signature;
   history.replaceChildren(...data.messages.map(entry=>{
    const item=el('div');const request=el('p',entry.message);request.className='body';
    item.append(el('strong','あなた'),request,el('strong','編集アシスタント'));
    if(entry.pending){
     const status=el('p');status.dataset.chatProgress=entry.id;item.append(status);
    }else{
     item.append(el('p',entry.reply));
     if(entry.sources?.length){
      const citations=el('details');citations.append(el('summary','根拠の発言を確認する'));
      for(const source of entry.sources){
       const audio=el('div');
       citations.append(el('p',source.text),button(interviewClock(source.start)+'から試聴',()=>
        play(audio,source.part,source.start,source.end)),audio);
      }
      item.append(citations);
     }
     if(entry.canRetry) item.append(button('このコメントを再試行',()=>void submit('story-chat',{
      message:entry.message,retryId:entry.id
     })));
    }
    if(entry.proposal){
     const details=el('details');details.append(el('summary','提案の変更前後を見る'));
     const beforeBlocks=entry.proposal.blocks?[entry.proposal.before.join('\n\n')]:entry.proposal.before;
     const afterBlocks=entry.proposal.blocks?[entry.proposal.paragraphs.join('\n\n')]:entry.proposal.paragraphs;
     for(const [i,after] of afterBlocks.entries()){
      const before=beforeBlocks[i];
      if(before===after)continue;
      const pair=el('div');pair.className='comparison-pair';
      for(const [name,text] of [['変更前',before],['変更後',after]]){
       const block=el('div');block.append(el('h5',name),el('p',text));pair.append(block);
      }
      details.append(pair);
     }
     item.append(details);
     if(entry.canApply){
      details.append(button('この案を採用して入稿可にする',()=>void submit('story-chat-apply',{entryId:entry.id,approve:true})));
      const applyOnly=button('この提案を反映',()=>void submit('story-chat-apply',{entryId:entry.id}));
      applyOnly.className='quality-link';item.append(applyOnly);
     }
     else if(entry.applied)item.append(el('p','反映済み'));
     else item.append(el('p','原稿が更新されました。最新版で提案し直せます。'));
    }
    return item;
   }));
  }
  const jobs=new Map(data.messages.filter(entry=>entry.progress).map(entry=>[entry.id,entry.progress]));
  for(const status of history.querySelectorAll('[data-chat-progress]')){
   const job=jobs.get(status.dataset.chatProgress);
   if(job)status.textContent=chatProgressText(job);
  }
  waiting=jobs.size>0;
  clearTimeout(refreshTimer);
  if(waiting&&panel.isConnected)refreshTimer=setTimeout(load,1400);
 };
 async function load(){
  if(reading||busy)return;
  reading=true;
  const requestSequence=sequence;
  try{
   const response=await fetch('story-chat/'+encodeURIComponent(story.id),{cache:'no-store',signal:AbortSignal.timeout(8000)});
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   if(requestSequence!==sequence)return;
   renderChat(data);
   if(message.dataset.connection){message.textContent='';delete message.dataset.connection;}
  }catch(error){
   if(waiting){
    message.textContent='処理状況を確認できません。通信を再確認しています。';
    message.dataset.connection='waiting';
   }else message.textContent=error.message;
   if(waiting&&panel.isConnected)refreshTimer=setTimeout(load,2200);
  }
  finally{reading=false;}
 }
 async function submit(route,data){
  if(busy||route==='story-chat'&&!data.retryId&&!input.value.trim())return;
  sequence++;busy=true;send.disabled=true;message.textContent='';
  try{
   const result=await post(route,{storyId:story.id,baseHash:qualityView.baseHash,version:qualityView.version,...data});
   if(route==='story-chat'&&!data.retryId)input.value='';
   if(result.version!==qualityView.version)await readQuality();
   busy=false;
   renderChat(result);
  }catch(error){message.textContent=error.message;}
  finally{
   busy=false;send.disabled=false;
   if(waiting&&panel.isConnected){clearTimeout(refreshTimer);refreshTimer=setTimeout(load,1400);}
  }
 }
 panel.append(history,label,send,message);
 const api={panel,load};storyChats.set(story.id,api);void load();
 return panel;
}

let bookChat;

function bookEditingChat(theme){
 if(bookChat){bookChat.setTheme(theme);return bookChat.panel;}
 const panel=el('section');panel.id='book-editing-chat';
 const history=el('div');history.setAttribute('aria-label','BOOK全体とテーマの編集履歴');
 const input=el('textarea');input.rows=2;input.maxLength=1200;
 input.placeholder='例　なるべく音声の順に沿って文章にして';
 const label=el('label','編集への指示');label.append(input);
 const feedback=el('p');feedback.setAttribute('role','status');
 const send=button('指示を送る',()=>void submit('book-chat',{message:input.value,theme}));
 let busy=false,reading=false,timer,rendered,waiting=false,sequence=0;
 const expanded=new Set();
 const renderBookChat=(data)=>{
  waiting=data.messages.some(entry=>entry.status==='running');
  send.disabled=busy||waiting;
  const signature=JSON.stringify(data.messages.map(({progress,...entry})=>entry));
  if(signature!==rendered){
   rendered=signature;
   history.replaceChildren(...data.messages.slice().reverse().map(entry=>{
    const item=el('section');item.className='reference-group';
    const wording=el('p',entry.message);wording.className='body';item.append(wording);
    const count=entry.findings.length;
    const changes=entry.proposals.length;
    const uncertain=entry.findings.filter(f=>f.status==='要確認').length;
    const unreviewed=entry.findings.filter(f=>f.status==='未点検').length;
    const counts=entry.status==='running'?'点検中　'+(count-unreviewed)+'／'+entry.total+'話　'+(entry.activeTitle||''):
     (entry.status==='complete'?'点検済み　':'点検できた範囲　')+(count-unreviewed)+'／'+entry.total+'話';
    if(entry.scope)item.append(el('p','対象　'+entry.scope+'（'+entry.total+'話）'));
    item.append(el('p',counts+' ／ 改稿案 '+changes+'話'+(uncertain?' ／ 確認が残った話 '+uncertain+'話':'')
     +(unreviewed?' ／ 未点検 '+unreviewed+'話':'')));
    if(entry.status==='running'){
     const status=el('p');status.dataset.bookChatProgress=entry.id;item.append(status);
    }
    if(entry.canRetry)item.append(button('この指示で再試行',()=>void submit('book-chat',{
     retryId:entry.id,message:entry.message
    }),waiting));
    for(const proposal of entry.proposals){
     const details=el('details');const key=entry.id+'/'+proposal.storyId;
     details.open=expanded.has(key);
     details.addEventListener('toggle',()=>details.open?expanded.add(key):expanded.delete(key));
     details.append(el('summary',proposal.title+'　'+(proposal.applied?'反映済み':'変更前後を見る')),el('p',proposal.note));
     const compare=el('div');compare.className='comparison-pair';
     for(const [name,text] of [['変更前',proposal.before],['変更後',proposal.after]]){
      const col=el('div');col.append(el('h5',name),el('p',text));compare.append(col);
     }
     details.append(compare);
     if(proposal.canApply){
      const ids={requestId:entry.id,storyId:proposal.storyId};
      details.append(button('この案を採用して入稿可にする',()=>void submit('book-chat-apply',{...ids,approve:true})));
      const applyOnly=button('この話に反映して再点検',()=>void submit('book-chat-apply',ids));
      applyOnly.className='quality-link';details.append(applyOnly);
     }
     else if(!proposal.applied)details.append(el('p','原稿が更新されたため、変更後の原稿で点検し直してください。'));
     item.append(details);
    }
    if(count){
     const notes=el('details');const key=entry.id+'/findings';
     notes.open=expanded.has(key);
     notes.addEventListener('toggle',()=>notes.open?expanded.add(key):expanded.delete(key));
     notes.append(el('summary','各話の点検結果（'+count+'話）'));
     const list=el('ul');
     for(const f of entry.findings){
      const row=el('li',f.title+'　'+f.status+'。'+f.note);
      for(const source of f.sources||[]){
       const audio=el('div');
       row.append(el('p',source.text),button(interviewClock(source.start)+'から試聴',()=>
        play(audio,source.part,source.start,source.end)),audio);
      }
      list.append(row);
     }
     notes.append(list);item.append(notes);
    }
    return item;
   }));
  }
  const jobs=new Map(data.messages.filter(entry=>entry.progress).map(entry=>[entry.id,entry.progress]));
  for(const status of history.querySelectorAll('[data-book-chat-progress]')){
   const job=jobs.get(status.dataset.bookChatProgress);
   status.textContent=job?chatProgressText(job):'対象の本文と出典を照合中';
  }
  clearTimeout(timer);
  if(waiting&&panel.isConnected)timer=setTimeout(load,1400);
 };
 async function load(force=false){
  if(reading||busy&&!force||!panel.isConnected)return;
  reading=true;
  const requestSequence=sequence;
  try{
   const response=await fetch('book-chat',{cache:'no-store',signal:AbortSignal.timeout(8000)});
   const data=await response.json();
   if(!response.ok)throw Error(data.error);
   if(requestSequence!==sequence)return;
   feedback.textContent='';renderBookChat(data);
  }catch(error){
   feedback.textContent=error.message;
   if(waiting&&panel.isConnected)timer=setTimeout(load,2000);
  }finally{reading=false;}
 }
 async function submit(route,data){
  if(busy||route==='book-chat'&&!data.retryId&&!input.value.trim())return;
  const submittedTheme=theme;
  sequence++;busy=true;send.disabled=true;feedback.textContent='';
  try{
   const result=await post(route,{baseHash:qualityView.baseHash,version:qualityView.version,...data});
   if(route==='book-chat'&&!data.retryId){
    drafts.delete(submittedTheme);
    if(theme===submittedTheme)input.value='';
   }
   if(route==='book-chat-apply')await readQuality();
   busy=false;
   renderBookChat(result);
  }catch(error){feedback.textContent=error.message;}
  finally{busy=false;send.disabled=waiting;if(waiting)void load();}
 }
 const drafts=new Map();
 function setTheme(next){
  if(theme!==next){
   drafts.set(theme,input.value);
   theme=next;input.value=drafts.get(theme)||'';
  }
  if(!busy)queueMicrotask(()=>void load());
 }
 panel.append(label,send,feedback,history);
 bookChat={panel,setTheme,load};queueMicrotask(()=>void load());
 return panel;
}

let editorChatTarget='book';
let editorChat;

function editorialChat(stories){
 if(!editorChat){
  const panel=el('details');panel.className='chief-card';panel.id='editorial-chat';
  const heading=el('summary','編集チャット');
  const select=el('select');
  const label=el('label','編集する対象');label.append(select);
  const target=el('div');
  panel.append(heading,label,target);
  select.addEventListener('change',()=>{editorChatTarget=select.value;showEditorChatTarget();});
  panel.addEventListener('toggle',()=>{if(panel.open)showEditorChatTarget();});
  editorChat={panel,select,target};
 }
 const {panel,select}=editorChat;
 const previous=select.value;
 const themes=storiesByTheme(stories,state.themes||[]);
 const option=(value,caption)=>{const item=el('option',caption);item.value=value;return item;};
 const themeGroup=el('optgroup');themeGroup.label='テーマ';
 for(const [theme] of themes)themeGroup.append(option('theme:'+theme,theme));
 const storyGroups=themes.map(([theme,items])=>{
  const group=el('optgroup');group.label=theme+'の話';
  for(const story of items)group.append(option('story:'+story.id,story.title));
  return group;
 });
 select.replaceChildren(option('book','BOOK全体'),themeGroup,...storyGroups);
 select.value=editorChatTarget;
 if(!select.value){editorChatTarget='book';select.value=editorChatTarget;}
 if(panel.open&&(previous!==select.value||!editorChat.target.firstChild))showEditorChatTarget();
 return panel;
}

function showEditorChatTarget(){
 const {select,target}=editorChat;
 const current=qualityView.stories.find(story=>'story:'+story.id===select.value);
 const panel=current?storyEditingChat(current):bookEditingChat(
  select.value.startsWith('theme:')?select.value.slice(6):null
 );
 if(target.firstChild!==panel)target.replaceChildren(panel);
}

function openEditorialChat(storyId){
 editorChatTarget='story:'+storyId;
 editorChat.select.value=editorChatTarget;
 editorChat.panel.open=true;
 showEditorChatTarget();
 editorChat.select.focus();
}

function renderChiefReview(){
 const panel=el('div');panel.className='chief-review';
 const report=qualityView.editorialRound;
 const chief=qualityView.chiefReview;
 const inProgress=['queued','running'].includes(report?.status);
 const heading=el('h3','編集長レビュー');
 panel.append(heading);
 if(qualityView.chiefLastChange)panel.append(el('p',qualityView.chiefLastChange));
 if(!chief){
  const pending=['queued','running'].includes(report?.status);
  panel.append(el('p',pending?'原稿の点検　'+report.done+'／'+report.total+'話完了。各話の判定は右側で確認できます。':
   '最新版の原稿を編集長レビューで点検できます。'));
  if(!pending)panel.append(button('編集長レビューを実行',()=>qualityAction('editorial-round'),!!qualityView.pending));
  return panel;
 }
 const addProposalButtons=(node,ids)=>{
  for(const id of ids){
   const plan=chief.proposals[id];
   const story=qualityView.stories.find(s=>s.id===plan.storyId);
   const label=plan.beforeStory?'「'+story.title+'」の掲載順を変える案':plan.into?'重複する話を統合する案':'「'+(plan.title===plan.beforeTitle?story.title:plan.title)+'」の改良案';
   const jump=button(label,()=>showChiefProposal(id));jump.className='quality-link';
   node.append(jump);
  }
 };
 if(inProgress)panel.append(el('p','再点検中　'+report.done+'／'+report.total+'話完了。別の話の確認や修正を続けられます。'));
 const overview=el('section');overview.className='chief-card';
 overview.append(el('h4','BOOK全体　'+chief.book.status),el('p',chief.book.reason));
 overview.append(el('p',chief.book.improvement));
 if(chief.episodes?.total){
  const audit=chief.episodes;
  overview.append(el('p','元の語りの照合 '+audit.stories+'話・'+audit.total+'件 ／ 本文 '+audit.retained
   +'件 ／ 移動 '+audit.moved+'件 ／ 見送り '+audit.omitted+'件'
   +(audit.confirmed?' ／ 担当者確認済み '+audit.confirmed+'件':'')+' ／ 再点検 '+audit.pending+'件'));
 }
 const queue=el('section');queue.className='chief-card';queue.id='chief-decisions';
 const sourceStories=qualityView.stories.filter(story=>chief.stories[story.id]?.episodePending);
 const count=chief.decisions.length+qualityView.humanQuestions.length+sourceStories.length;
 queue.append(el('h4','あなたの判断が必要（'+count+'件）'));
 for(const story of sourceStories){
  const link=button(story.title+'の出典を確認',()=>openDraftStory(story.id));link.className='quality-link';
  const row=el('div');row.className='chief-decision';row.append(link);queue.append(row);
 }
 for(const item of chief.decisions){
  const row=el('div');row.className='chief-decision';
  const note=el('p',item.question);
  const preview=button('本文と出典を見る',()=>openDraftStory(item.storyId));
  const decide=(decision)=>qualityAction('chief-decide',{storyId:item.storyId,decision});
  row.append(note,preview,button('今の形で収録',()=>decide('include')),button('今回は見送る',()=>decide('hold')));
  queue.append(row);
 }
 if(qualityView.humanQuestions.length)queue.append(humanQuestionList());
 if(!count)queue.append(el('p','現在、判断が必要な箇所はありません。'));
 panel.append(overview,editorialChat(qualityView.stories),queue);
 const plans=el('section');plans.className='chief-card';plans.append(el('h4','改良案'));
 if(chief.book.proposals.length)addProposalButtons(plans,chief.book.proposals);
 else plans.append(el('p','適用待ちの改稿案はありません。'));
 panel.append(plans);
 if(!qualityView.stories.some(story=>story.id===selectedDraftStory))selectedDraftStory=qualityView.stories[0]?.id;
 const selected=qualityView.stories.find(story=>story.id===selectedDraftStory);
 if(selected){
  const review=report.stories[selected.id];
  const storyPanel=el('section');storyPanel.className='chief-card';storyPanel.id='chief-story';
  const title=el('h4',selected.title);title.tabIndex=-1;
  storyPanel.append(title,el('p',selected.theme+' ／ '+(review?.result||(inProgress?'再点検待ち':'判定保留'))),
   el('p',review?.reason||''),el('p',chief.stories[selected.id].improvement));
  const grade=chief.scores?.[selected.id];
  if(grade){
   const score=el('details');
   const total=grade.previousTotal===undefined?grade.total+'／100点':grade.previousTotal+' → '+grade.total+'／100点';
   score.append(el('summary','仕上がり '+total),el('p',grade.reason));
   const criteria=el('ul');
   for(const item of grade.criteria)criteria.append(el('li',item.label+' '+item.points+'／'+item.max+'点'));
   score.append(criteria);
   storyPanel.append(score);
  }
  addProposalButtons(storyPanel,chief.stories[selected.id].proposals);
  const manual=button('見出し・本文を編集',()=>showChiefProposal('edit-'+selected.id));
  manual.className='quality-link';storyPanel.append(manual);
  const sourcePanel=storySourceDisposition(selected);
  const pendingSources=chief.stories[selected.id].pendingSources;
  if(pendingSources?.length){
   const box=el('section');box.className='reference-group';
   const list=el('ul');
   for(const source of pendingSources)list.append(el('li',source.label));
   const preview=button('元発言を確認する',()=>{
    sourcePanel.open=true;sourcePanel.querySelector('summary').focus();
   });preview.className='quality-link';
   box.append(el('h5','出典の確認待ち'),list,preview);
   if(pendingSources.some(source=>source.openingContext)){
    box.append(el('p','冒頭の答えを残す場合は編集チャットで改稿を依頼できます。見送る場合は元発言を開いて理由を記録してください。'));
   }else{
    box.append(el('p','内容が合っていれば、編集チャットに「出典を確認しました。今の原稿でOK」と送れます。'));
   }
   storyPanel.append(box);
  }
  const currentReview=chief.stories[selected.id];
  if(currentReview.acceptedByEditor){
   storyPanel.append(el('p','この版の原稿に担当者のOKを記録済み'));
  }else if(currentReview.canAccept&&!pendingSources?.length
   &&!chief.decisions.some(item=>item.storyId===selected.id)){
   storyPanel.append(button('今の原稿で入稿可にする',()=>qualityAction('chief-accept',{storyId:selected.id})));
  }
  const chatLink=button('編集チャットへ',()=>openEditorialChat(selected.id));
  chatLink.className='quality-link';storyPanel.append(chatLink);
  if(selected.spans?.length)storyPanel.append(button('この話を通して聴く',()=>listenToDraft([selected])));
  storyPanel.append(interviewStoryEditor(selected),storyEditionComparison(selected));
  if(selected.hasVoiceComparison)storyPanel.append(storyVoiceComparison(selected));
  if(selected.narrativeAudit){
   const {note,playback}=selected.narrativeAudit;
   const audit=el('details');audit.append(el('summary','語りの順序と表現の点検結果'),el('p',note));
   if(playback){
    const comparison=el('div');comparison.className='comparison-pair';
    for(const [label,ranges] of [['変更前の再生範囲',playback.before],['変更後の再生範囲',playback.after]]){
     const column=el('div');const list=el('ul');
     for(const span of ranges)list.append(el('li','音源 '+span.part+'　'+interviewClock(span.start)+'〜'+interviewClock(span.end)));
     column.append(el('h5',label),list);comparison.append(column);
    }
    audit.append(comparison);
   }
   storyPanel.append(audit);
  }
  const details=el('details');details.append(el('summary','本文と元の録音区間を見る'));
  const body=el('p',selected.body);body.className='body';details.append(body);
  if(selected.spans?.length)details.append(el('p',selected.listeningSpans?.length
   ?'以下は本文の出典です。収録音声は「元の質問と収録音声を設定」で指定した範囲を使います。'
   :'収録音声の範囲が未指定なので、以下の録音区間を順につないで再生します。'));
  for(const clip of selected.spans||[]){
   const player=el('div');details.append(button(duration(clip.start)+'から試聴',()=>play(player,clip.part,clip.start,clip.end)),player);
  }
  storyPanel.append(details,sourcePanel);panel.append(storyPanel);
 }
 const proposal=chiefPlan(selectedChiefProposal);
 if(proposal&&(proposal.storyId===selectedDraftStory||proposal.into===selectedDraftStory)){
  panel.append(chiefProposal(proposal));
 }
 const themes=el('section');themes.className='chief-card';themes.append(el('h4','各テーマの評価'));
 for(const theme of chief.themes){
  const row=el('details');
  row.append(el('summary',theme.theme+'　'+theme.status+'（'+theme.ready+'／'+theme.count+'話）'),
   el('p',theme.reason),el('p',theme.improvement));
  addProposalButtons(row,theme.proposals);themes.append(row);
 }
 panel.append(themes);
 const actions=el('div');
 actions.append(button('最新版を再点検',()=>qualityAction('editorial-round'),inProgress||!!qualityView.pending));
 if(chief.undo)actions.append(button('直前の改稿を元に戻して再点検',()=>qualityAction('chief-undo')));
 if(!inProgress&&chief.book.status==='入稿可'&&qualityView.total.ready&&!qualityView.approved){
  actions.append(button('総合確認を記録して反映内容へ',()=>qualityAction('advance')));
 }
 panel.append(actions);
 return panel;
}

function renderQuality(){
 const {phases,total,pending,approved,canCompare,stories}=qualityView;
 const root=by('quality-content');
 renderStoryOverview(phases,stories,total,approved);
 const chiefMode=!!state.transcriptConfirmation;
 by('story-overview').hidden=chiefMode;
 const chief=chiefMode?renderChiefReview():null;
 renderDraftOutline();
 by('quality-message').textContent='';
 const body=[];
 if(canCompare){
  const link=el('a','承認済み原稿との比較を開く（生成後）');
  link.href='quality-comparison';link.target='_blank';link.rel='noreferrer';body.push(link);
 }
 const table=el('table');
 table.className='quality-table';
 const head=table.createTHead().insertRow();
 for(const name of ['工程','確認結果と残りの作業']){const th=el('th',name);th.scope='col';head.append(th);}
 const rows=table.createTBody();
 for(const [index,phase] of phases.entries()){
  const row=rows.insertRow();
  const open=button(phase.title,()=>{
   qualitySelection=qualitySelection?.phase===phase.id?undefined:{phase:phase.id};renderQuality();
  });
  open.className='quality-link';
  open.setAttribute('aria-expanded',String(qualitySelection?.phase===phase.id));
  row.insertCell().append(open);
  const evidenceCell=row.insertCell();
  const status=el('strong',phase.checked?'確認済み':qualityStates[phase.status]);
  status.className='quality-status';
  const items=el('ul');
  items.className='quality-items';
  for(const item of phase.items){
   const li=el('li');
   const metric=button(item.title,()=>{
    qualitySelection={phase:phase.id,metric:item.id};renderQuality();
    by('quality-'+item.id)?.querySelector('summary')?.focus();
   });
   metric.className='quality-link';
   li.append(metric,el('span',qualityItemStatus(item)));items.append(li);
  }
  evidenceCell.append(status,items);
  if(qualitySelection?.phase!==phase.id)continue;
  const detail=rows.insertRow().insertCell();
  detail.colSpan=2;
  for(const item of phase.items){
   const block=el('details');
   block.id='quality-'+item.id;
   block.open=qualitySelection.metric===item.id;
   block.ontoggle=()=>{if(block.open&&qualitySelection?.phase===phase.id)qualitySelection.metric=item.id;};
   block.append(el('summary',item.title+'　'+qualityItemStatus(item)),el('p',item.standard));
   if(item.id==='transcript'){
    const confirmed=(state.preflightNames||[])
     .filter(item=>state.preflightDecisions?.[item.key]?.status==='confirmed').length;
    if(confirmed){
     block.append(el('p','表記を確定済み '+confirmed+'件。ここには再確認が必要な発言を表示します。'),
      button('確定した表記を見る',showSpellingHistory));
    }
    if(!outstandingTargets(item).length)block.append(el('p','個別に再確認が必要な発言はありません。'));
   }
   for(const target of outstandingTargets(item)){
    const issue=el('details');
    issue.open=qualitySelection.target===target.id&&qualitySelection.metric===item.id;
    issue.append(el('summary',target.title));
    issue.ontoggle=()=>{if(issue.open&&qualitySelection?.phase===phase.id){qualitySelection.metric=item.id;qualitySelection.target=target.id;}};
    issue.append(renderQualityTarget(item,target));
    block.append(issue);
   }
   if(item.human&&item.id!=='speaker-queue'){
    const note=el('textarea');note.rows=2;note.value=item.note;
    const label=el('label','確認した箇所と判断の根拠');label.append(note);
    block.append(label,button('確認内容を記録',()=>qualityAction('record',{metric:item.id,note:note.value}),!!pending));
   }
   detail.append(block);
  }
  if(!phase.checked)detail.append(button('この工程の判定を確認',()=>qualityAction('confirm',{phase:phase.id}),
   !!pending||phase.status!=='pass'||phases.slice(0,index).some(p=>!p.checked)));
 }
 body.push(table);
 const manuscript=el('details');
 manuscript.open=!!by('quality-manuscript')?.open;
 manuscript.id='quality-manuscript';
 manuscript.append(el('summary','作業用のBOOK原稿を通読（'+stories.length+'話）'));
 for(const story of stories){
  const row=el('details');
  row.append(el('summary',story.theme+' ／ '+story.title),el('p',story.body));
  row.lastChild.className='body';
  row.id='quality-story-'+story.id;
  const original=state.review.stories.find(s=>s.id===story.id);
  const clips=story.spans||original?.spans||[];
  const host=el('div');
  if(clips.length){
   let current;
   const runClip=i=>{
    const clip=clips[i];
    if(!clip)return;
    root.querySelectorAll('audio').forEach(a=>a.pause());
    const player=el('audio');player.controls=true;
    player.style.maxWidth='100%';
    current=player;
    const next=()=>{if(current===player){current=null;player.pause();if(i+1<clips.length)runClip(i+1);}};
    player.src='audio/'+clip.part+'#t='+clip.start;
    player.ontimeupdate=()=>{if(player.currentTime>=clip.end)next();};
    player.onended=next;
    host.replaceChildren(el('p','音源 '+clip.part+'　'+duration(clip.start)+' 〜 '+duration(clip.end)+'　（'+(i+1)+' / '+clips.length+'）'),player);
    void player.play().catch(()=>{});
   };
   row.append(button('対応する音声を再生',()=>runClip(0)),host);
   row.ontoggle=()=>{if(!row.open){current?.pause();current=null;host.replaceChildren();}};
  }
  const compare=el('details');
  compare.append(el('summary','発言ごとに原音と文字起こしを確認'));
  compare.ontoggle=()=>{
   if(!compare.open||compare.childNodes.length>1)return;
   const ids=new Set(story.sourceIds||original?.sourceIds||[]);
   for(const file of state.transcripts)for(const r of file.segments){
    if(!ids.has(r.id))continue;
    const target=el('div');
    compare.append(button(duration(r.start)+'から試聴',()=>{
     root.querySelectorAll('audio').forEach(a=>a.pause());
     play(target,r.part,r.start,r.end);
    }),target,el('p','通常　'+r.text));
    if(r.iphone)compare.append(el('p','iPhone（参考）　'+r.iphone));
   }
  };
  row.append(compare);
  manuscript.append(row);
 }
 body.splice(1,0,manuscript);
 const unplaced=(state.review.coverage||[]).filter(r=>r.status==='review'&&!r.storyIds?.length);
 if(unplaced.length){
  const pendingAudio=el('details');
  pendingAudio.append(el('summary','初稿で保留した発言を聴く（'+unplaced.length+'件）'));
  pendingAudio.ontoggle=()=>{
   if(!pendingAudio.open||pendingAudio.children.length>1)return;
   for(const reason of new Set(unplaced.map(r=>r.reason))){
    const items=unplaced.filter(r=>r.reason===reason);
    const section=el('details');
    section.append(el('summary',reason+'（'+items.length+'件）'));
    section.ontoggle=()=>{
     if(!section.open||section.children.length>1)return;
     for(const r of items){
      const target=el('div');
      section.append(button('音源 '+r.part+'　'+duration(r.start)+'から再生',()=>{
       root.querySelectorAll('audio').forEach(a=>a.pause());
       play(target,r.part,r.start,r.end);
      }),target,el('p',r.text));
     }
    };
    pendingAudio.append(section);
   }
  };
  body.splice(2,0,pendingAudio);
 }
 if(qualityView.repairs.length){
  const history=el('details');
  history.append(el('summary','採用した修正（'+qualityView.repairs.length+'件）'));
  for(const repair of qualityView.repairs){
   const row=el('details');row.append(el('summary',repair.title),el('p','修正前　'+repair.before),el('p','修正後　'+repair.after));
   if(repair.note)row.append(el('p','判断の根拠　'+repair.note));
   history.append(row);
  }
  body.push(history);
 }
 body.push(button(approved?'反映内容を開く':'総合判定を確認して反映内容へ',()=>approved?show(3):qualityAction('advance'),!!pending||!!state.proposedReview||!total.ready));
 if(chief){
  const detail=el('details');detail.append(el('summary','工程別の記録と元の資料'),...body);
  root.replaceChildren(chief,detail);
 }else root.replaceChildren(...body);
}
