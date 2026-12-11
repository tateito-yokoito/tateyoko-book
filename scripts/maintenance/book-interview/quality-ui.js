const qualityStates={pass:'基準を満たす',fix:'要修正',human:'人の確認待ち',pending:'判定待ち',optional:'任意'};
let qualityView, qualitySelection, qualityBusy=false, qualityTimer, qualityReading=false;

function enterQuality(){
 if(qualityView)renderQuality();
 if(!qualityReading)void readQuality();
}
async function readQuality(){
 qualityReading=true;
 clearTimeout(qualityTimer);
 try{
  const response=await fetch('quality',{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  const changed=qualityView?.version!==data.version||qualityView?.baseHash!==data.baseHash
   ||!!qualityView?.result!==!!data.result;
  qualityView=data;
  if(page===2&&(changed||!by('quality-content').hasChildNodes())){
   renderQuality();
   by('steps').lastElementChild.disabled=!data.approved||!!state.running;
  }
  if(changed&&page===3)render();
 }catch(error){by('quality-message').textContent=error.message;}
 finally{qualityReading=false;}
 if(qualityView?.pending&&!qualityView.result&&page===2)qualityTimer=setTimeout(readQuality,1600);
}
async function qualityAction(action, data={}){
 if(qualityBusy||!qualityView)return;
 qualityBusy=true;
 by('quality-message').textContent=action==='run'?'選んだ箇所の再処理を開始しています…':'';
 try{
  qualityView=await post('quality',{action,version:qualityView.version,baseHash:qualityView.baseHash,...data});
  if(action==='advance'){await refresh();show(3);return;}
  if(action==='confirm')qualitySelection=undefined;
  renderQuality();
  if(action==='run')qualityTimer=setTimeout(readQuality,1200);
 }catch(error){by('quality-message').textContent=error.message;void readQuality();}
 finally{qualityBusy=false;}
}

function scoreText(points){
 return points==null?'採点対象外':points+'点';
}
function qualityContext(item,target){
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
 const before=el('p',target.before);
 before.className='body';
 block.prepend(before);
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
function renderQuality(){
 const {phases,total,pending,result,approved,canCompare,stories}=qualityView;
 const root=by('quality-content');
 by('quality-message').textContent='';
 const aggregate=el('div');
 aggregate.className='quality-top';
 const title=el('strong',approved?'総合判定　確認済み':total.ready?'総合判定　反映内容の確認に進めます':'総合判定　確認が残っています');
 aggregate.append(title,el('p','機械計測 '+scoreText(total.points)+'（'+total.measured+'項目） / 収録予定 '+total.stories+'話 / 工程確認 '+phases.filter(p=>p.checked).length+'／'+phases.length));
 if(canCompare){
  const link=el('a','承認済み原稿との比較を開く（生成後）');
  link.href='quality-comparison';link.target='_blank';link.rel='noreferrer';aggregate.append(link);
 }
 const body=[aggregate];
 if(pending){
  const proposal=el('div');
  proposal.className='quality-top';
  proposal.append(el('h3','再処理案 ／ '+pending.target.title));
  if(!result)proposal.append(el('p','選んだ箇所だけを再処理しています。'));
  else if(result.error)proposal.append(el('p',result.error));
  else{
   const pair=el('div');
   pair.className='comparison-pair';
   for(const [label,value] of [['処理前',pending.target.before],['再処理案',result.after]]){
    const column=el('div');column.append(el('strong',label),el('p',value));pair.append(column);
   }
   proposal.append(pair);
   if(result.scores?.length)proposal.append(el('p','声の類似度（本人／聞き手） '+result.scores.map(v=>v.map(n=>n.toFixed(2)).join('／')).join('、')));
   const note=el('textarea');note.rows=2;
   const label=el('label','採用理由・メモ（任意）');label.append(note);
   proposal.append(label,button('案を採用して再評価',()=>qualityAction('adopt',{note:note.value}),
    pending.target.action==='speaker'&&!result.role));
  }
  if(result)proposal.append(button('この案を閉じる',()=>qualityAction('discard')));
  body.push(proposal);
 }
 const table=el('table');
 table.className='quality-table';
 const head=table.createTHead().insertRow();
 for(const name of ['工程','点数','判定・根拠']){const th=el('th',name);th.scope='col';head.append(th);}
 const rows=table.createTBody();
 for(const [index,phase] of phases.entries()){
  const row=rows.insertRow();
  const open=button(phase.title,()=>{
   qualitySelection=qualitySelection?.phase===phase.id?undefined:{phase:phase.id};renderQuality();
  });
  open.className='quality-link';
  open.setAttribute('aria-expanded',String(qualitySelection?.phase===phase.id));
  row.insertCell().append(open);
  row.insertCell().textContent=scoreText(phase.points);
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
   const justification=item.total?item.count+'／'+item.total+' · '+scoreText(item.points):item.note||qualityStates[item.status];
   li.append(metric,el('span',justification));items.append(li);
  }
  evidenceCell.append(status,items);
  if(qualitySelection?.phase!==phase.id)continue;
  const detail=rows.insertRow().insertCell();
  detail.colSpan=3;
  for(const item of phase.items){
   const block=el('details');
   block.id='quality-'+item.id;
   block.open=qualitySelection.metric===item.id;
   block.ontoggle=()=>{if(block.open&&qualitySelection?.phase===phase.id)qualitySelection.metric=item.id;};
   const evidence= [item.total?item.count+'／'+item.total:null,item.note].filter(Boolean).join('　');
   block.append(el('summary',item.title+'　'+qualityStates[item.status]+(item.points!=null?' ／ '+scoreText(item.points):'')+(evidence?' ／ '+evidence:'')),
    el('p',item.standard));
   for(const target of item.targets){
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
  manuscript.append(row);
 }
 body.push(manuscript);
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
 body.push(button(approved?'反映内容を開く':'総合判定を確認して反映内容へ',()=>approved?show(3):qualityAction('advance'),!!pending||!total.ready));
 root.replaceChildren(...body);
}
