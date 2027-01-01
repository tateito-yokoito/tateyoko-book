/* TEST: keep the transcript position and selection across case refreshes. */
const transcriptDesk={row:null,seek:false,mode:'latest',query:'',onlyIssues:false,onlySpeakers:false,
 speakerSelection:new Set(),speakerBatchRole:'',top:0,sequence:0,bump:false,editing:null};
const issuesOnlyPreference='interview-transcript-issues-only';
const speakersOnlyPreference='interview-transcript-speakers-only';
try{
 transcriptDesk.onlyIssues=localStorage.getItem(issuesOnlyPreference)==='true';
 transcriptDesk.onlySpeakers=localStorage.getItem(speakersOnlyPreference)==='true';
}catch{}
const transcriptModes=[['latest','最新版'],['text','AI版（元の文字起こし）'],['iphone','iPhone版（照合できた発言）']];
const speakerReviewReasons={
 boundary:'発言の境目や声の切り替わりを要確認',
 short:'声を判定できる長さの音声が不足',
 context:'前後に比較できる確かな声が不足',
 voice:'声の一致度が判定基準に届かない'
};

function transcriptPreview(row){
 const source=state.sources[row.part-1];
 if(!source||!Number.isFinite(row.start)||!Number.isFinite(row.end)||row.start<0||row.end<=row.start){
  return el('span','発言の試聴区間がありません。');
 }
 const short=row.end-row.start<2;
 const start=Math.max(0,row.start-(short?1:0));
 const end=Math.min(source.duration||Infinity,row.end+(short?1:0),start+59.9);
 const range={part:row.part,start:Number(start.toFixed(3)),end:Number(end.toFixed(3))};
 if(range.end<=range.start)return el('span','発言の試聴区間がありません。');
 const preview=referencePreview(()=>range,false);
 if(short)preview.title='短い発言の前後も再生します';
 if(end<row.end&&end===start+59.9)preview.title='発言の冒頭を約1分再生します';
 return preview;
}

function transcriptContext(rows,row,mode){
 if(row.hold||row.end-row.start>=4)return null;
 const index=rows.indexOf(row);
 const passage=[row];
 for(const direction of [-1,1]){
  let edge=row;
  for(let step=1;step<=3;step++){
   const next=rows[index+step*direction];
   if(!next||next.part!==row.part||next.hold||!next[mode])break;
   if(next.speaker!==row.speaker&&next.speaker!=='review'&&row.speaker!=='review')break;
   const gap=direction<0?edge.start-next.end:next.start-edge.end;
   if(gap<0||gap>.35)break;
   direction<0?passage.unshift(next):passage.push(next);
   edge=next;
  }
 }
 if(passage.length===1)return null;
 const range={part:row.part,start:passage[0].start,end:passage.at(-1).end};
 if(range.end-range.start>60)return null;
 const context=el('div');context.className='transcript-context';
 context.append(el('strong','前後の文字起こし'),el('p',passage.map(line=>line[mode]).join('')),
  referencePreview(()=>range,false,'前後をまとめて試聴'));
 return context;
}

function reviewGroupTime(group){
 return clipTime(group[0].start)+'〜'+clipTime(group[group.length-1].end);
}

function speakerRoleSelect(text,locked,allowHold){
 const label=el('label',text), select=el('select');
 select.setAttribute('aria-label',text);
 const choices=[['','選んでください'],...speakerRoles,['other','同席者']];
 if(allowHold)choices.push(['excluded','原稿から保留']);
 for(const [value,name] of choices){
  const option=el('option',name);option.value=value;select.append(option);
 }
 select.disabled=locked;label.append(select);
 return {label,select};
}

function speakerReviewCard(group,locked){
 const first=group[0], multi=group.length>1;
 const card=el('div');card.className='speaker-review-card';card.dataset.speakerGroup=first.id;
 const range={part:first.part,start:first.start,end:group[group.length-1].end};
 card.append(el('p',group.map(row=>row.text).join(multi?'　':'')),
  multi?referencePreview(()=>range,false,'まとめて試聴'):transcriptPreview(first));
 const reasons=[...new Set(group.map(row=>speakerReviewReasons[row.reason]).filter(Boolean))];
 if(reasons.length){
  const note=el('p',reasons.join(' ／ '));note.className='small';card.append(note);
 }
 const controls=el('div');controls.className='transcript-speaker-controls';
 const {label,select}=speakerRoleSelect(multi?'このまとまりの話者':'話者を指定',locked,!multi);
 const save=button(multi?'まとめて保存':'話者を保存',()=>transcriptEdit('gate-role',
  multi?{assignments:Object.fromEntries(group.map(row=>[row.id,select.value]))}:{id:first.id,role:select.value},first.id),true);
 select.onchange=()=>{save.disabled=locked||!select.value;};
 const omit=button(multi?'このまとまりを省く':'この発言を省く',()=>transcriptEdit('gate-line',
  multi?{ids:group.map(row=>row.id),kind:'omit'}:{id:first.id,kind:'omit'},first.id),locked);
 controls.append(label,save,omit);card.append(controls);
 if(multi){
  const split=el('details');
  split.append(el('summary','区間ごとに話者を指定・省く'));
  const selects=group.map(row=>{
   const part=el('div');part.className='speaker-review-segment';
   const field=speakerRoleSelect(clipTime(row.start)+'　'+row.text,locked,true);
   part.append(field.label,transcriptPreview(row),button('この区間の文を編集',()=>inspectTranscriptRow(row.id,true),locked),
    button('この区間を省く',()=>transcriptEdit('gate-line',{id:row.id,kind:'omit'},row.id),locked));
   split.append(part);
   if(speakerReviewReasons[row.reason])part.append(el('p',speakerReviewReasons[row.reason]));
   return field.select;
  });
  const saveSplit=button('区間ごとの話者を保存',()=>transcriptEdit('gate-role',{
   assignments:Object.fromEntries(group.map((row,i)=>[row.id,selects[i].value]))
  },first.id),true);
  for(const field of selects)field.onchange=()=>{saveSplit.disabled=locked||selects.some(item=>!item.value);};
  split.append(saveSplit);card.append(split);
 }
 return card;
}

function inspectTranscriptRow(id, edit=false){
 transcriptDesk.row=id;
 transcriptDesk.editing=edit?id:null;
 transcriptDesk.seek=true;
 transcriptDesk.mode='latest';
 transcriptDesk.query='';
 const field=by('transcript-search');
 if(field)field.value='';
 if(by('transcript-review-window'))renderTranscriptReader();
}

function transcriptEdit(path,data={},segment){
 const gate=state.transcriptConfirmation;
 void run(async()=>{
  await post(path,{...data,editSerial:gate.edit.serial});
  for(const id of data.ids||[])transcriptDesk.speakerSelection.delete(id);
  transcriptDesk.bump=true;
  transcriptDesk.editing=null;
  if(segment){
   transcriptDesk.row=segment;
   transcriptDesk.seek=true;
  }
  transcriptDesk.mode='latest';
  by('gate-action-message').textContent=({
   'gate-answer':'回答を保存しました。最新版を更新します。',
   'gate-role':'話者を保存しました。最新版を更新します。',
   'gate-line':({
    edit:'修正した文を保存しました。','narrator-excerpt':'本人の語りとして文と話者を保存しました。'
   })[data.kind]||'この発言を原稿用の版から省きました。',
   'gate-undo':'前の回答に戻しました。',
   'gate-redo':'元に戻した回答をやり直しました。'
  })[path]||'最新版を更新しました。';
 });
}

function transcriptReader(){
 const ui=transcriptDesk;
 const previous=by('transcript-reading');
 if(previous?.clientHeight>0)ui.top=previous.scrollTop;
 const block=el('section');block.id='transcript-review-window';block.setAttribute('aria-label','文字起こしの全文');
 const head=el('div');head.className='transcript-reader-head';
 const heading=el('h3','文字起こしの全文');
 const controls=el('div');controls.className='controls';
 for(const [path,label,allowed] of [['gate-undo','元に戻す',state.transcriptConfirmation.edit.canUndo],
                                    ['gate-redo','やり直す',state.transcriptConfirmation.edit.canRedo]]){
  controls.append(button(label,()=>transcriptEdit(path),!allowed||!!state.running||!!state.book?.confirmed));
 }
 head.append(heading,controls);
 const filters=el('div');filters.className='transcript-reader-filters';
 const modeLabel=el('label','表示する版');
 const mode=el('select');mode.id='transcript-view-mode';mode.setAttribute('aria-label','表示する版');
 for(const [value,label] of transcriptModes){
  const option=el('option',label);option.value=value;mode.append(option);
 }
 mode.value=ui.mode;
 mode.onchange=()=>{ui.mode=mode.value;ui.top=0;renderTranscriptReader();};
 modeLabel.append(mode);
 const searchLabel=el('label','全文内を検索');
 const search=el('input');search.id='transcript-search';search.type='search';search.value=ui.query;
 search.placeholder='名前・語句・時刻（49:38など）';
 search.oninput=()=>{ui.query=search.value;ui.top=0;renderTranscriptReader();};
 searchLabel.append(search);
 const filterLabel=el('label');
 const filter=el('input');filter.type='checkbox';filter.id='transcript-issues-only';filter.checked=ui.onlyIssues;
 filter.onchange=()=>{
  ui.onlyIssues=filter.checked;
  try{localStorage.setItem(issuesOnlyPreference,String(ui.onlyIssues));}catch{}
  ui.top=0;
  renderTranscriptReader();
 };
 filterLabel.append(filter,' 要確認だけ');
 const speakerLabel=el('label');
 const speakerFilter=el('input');speakerFilter.type='checkbox';speakerFilter.checked=ui.onlySpeakers;
 speakerFilter.onchange=()=>{
  ui.onlySpeakers=speakerFilter.checked;
  if(ui.onlySpeakers)ui.mode='latest';
  else ui.speakerSelection.clear();
  try{localStorage.setItem(speakersOnlyPreference,String(ui.onlySpeakers));}catch{}
  ui.top=0;
  renderTranscriptReader();
 };
 speakerLabel.append(speakerFilter,' 話者未確定だけ');
 filters.append(modeLabel,searchLabel,filterLabel,speakerLabel);
 const batch=el('div');batch.id='transcript-speaker-batch';batch.hidden=true;
 const footer=el('p','全文を読み込んでいます。');footer.id='transcript-reader-summary';footer.className='small';
 footer.setAttribute('role','status');
 const reading=el('div');reading.id='transcript-reading';reading.className='transcript-reading';
 reading.tabIndex=0;reading.setAttribute('aria-label','時刻順の文字起こし');
 reading.onscroll=()=>{ui.top=reading.scrollTop;};
 reading.dataset.loading='true';
 block.append(head,filters,batch,footer,reading);
 return block;
}

async function refreshTranscriptReader(){
 const reading=by('transcript-reading');
 if(!reading)return;
 const seq=++transcriptDesk.sequence;
 try{
  const response=await fetch('gate-transcript',{cache:'no-store'});
  if(!response.ok)throw Error('全文を読み込めませんでした。');
  const data=await response.json();
  if(seq!==transcriptDesk.sequence||reading!==by('transcript-reading'))return;
  if(transcriptDesk.bump&&data.edit.affected){
   transcriptDesk.row=data.edit.affected;
   transcriptDesk.seek=true;
   transcriptDesk.mode='latest';
   transcriptDesk.query='';
  }
  transcriptDesk.bump=false;
  transcriptDesk.data=data;
  delete reading.dataset.loading;
  renderTranscriptReader();
 }catch(error){
  if(seq===transcriptDesk.sequence&&reading===by('transcript-reading')){
   by('transcript-reader-summary').replaceChildren(error.message,button('全文を再読み込み',refreshTranscriptReader));
  }
 }
}

function renderTranscriptReader(){
 const ui=transcriptDesk, reading=by('transcript-reading'), data=ui.data;
 if(!reading||reading.dataset.loading||!data)return;
 const top=ui.top, query=ui.query.trim().normalize('NFKC').toLocaleLowerCase('ja');
 by('transcript-view-mode').value=ui.mode;by('transcript-issues-only').checked=ui.onlyIssues;
 if(by('transcript-search').value!==ui.query)by('transcript-search').value=ui.query;
 const isPending=row=>row.speaker==='review'&&!row.hold;
 const rows=data.rows.filter(row=>{
  const text=row[ui.mode]||'';
  return (ui.mode!=='iphone'||text) && (ui.onlySpeakers?isPending(row):!ui.onlyIssues||row.issueKeys.length||isPending(row))
   && (!query||text.normalize('NFKC').toLocaleLowerCase('ja').includes(query)||clipTime(row.start).startsWith(query));
 });
 const gate=state.transcriptConfirmation;
 const locked=!!state.running||!!state.book?.confirmed;
 const groupsByRow=new Map();
 if(data.reviewed&&!gate?.confirmed&&ui.mode==='latest'){
  for(const group of gate?.speakerReviewGroups??gate?.uncertainVoices.map(row=>[row])??[]){
   for(const row of group)groupsByRow.set(row.id,group);
  }
 }
 const batch=by('transcript-speaker-batch');
 const batchEnabled=ui.onlySpeakers&&data.reviewed&&ui.mode==='latest'&&!gate?.confirmed;
 batch.hidden=!batchEnabled;
 const batchChecks=[];
 let refreshBatch=()=>{};
 if(batchEnabled){
  const selection=ui.speakerSelection;
  for(const id of selection)if(!groupsByRow.has(id))selection.delete(id);
  const status=el('span');status.setAttribute('role','status');
  const {label,select}=speakerRoleSelect('一括で指定する話者',locked,false);
  select.value=ui.speakerBatchRole;
  const save=button('一括保存',()=>{
   const ids=[...selection];
   transcriptEdit('gate-role',{ids,role:select.value},ids[0]);
  },true);
  const clear=button('選択を解除',()=>{selection.clear();refreshBatch();},true);
  refreshBatch=()=>{
   const visible=new Set(batchChecks.flatMap(item=>item.ids));
   const hidden=[...selection].filter(id=>!visible.has(id)).length;
   status.textContent=selection.size+'区間を選択'+(hidden?'（表示外 '+hidden+'区間）':'');
   save.disabled=locked||!select.value||!selection.size;
   clear.disabled=!selection.size;
   for(const item of batchChecks){
    const count=item.ids.filter(id=>selection.has(id)).length;
    item.input.checked=count===item.ids.length;
    item.input.indeterminate=count>0&&count<item.ids.length;
   }
  };
  select.onchange=()=>{ui.speakerBatchRole=select.value;refreshBatch();};
  batch.replaceChildren(status,label,save,clear);
 }
 function batchCheck(group){
  const input=el('input');input.type='checkbox';input.disabled=locked;
  input.setAttribute('aria-label',reviewGroupTime(group)+' を一括選択');
  const ids=group.map(row=>row.id);
  input.onchange=()=>{
   for(const id of ids){
    if(input.checked)ui.speakerSelection.add(id);
    else ui.speakerSelection.delete(id);
   }
   refreshBatch();
  };
  batchChecks.push({input,ids});
  return input;
 }
 const shownGroups=new Set();
 let shown=0;
 by('transcript-reader-summary').textContent=(data.confirmed?'文字起こし確定版':data.reviewed?'最新の照合結果':'照合前の文字起こし')
  +' ／ 回答の更新 '+data.edit.serial+'回 ／ '+rows.length.toLocaleString('ja-JP')+'区間を表示';
 const children=document.createDocumentFragment();
 const sourceLabels={narrator:'本人',interviewer:'聞き手',other:'同席者',excluded:'原稿から保留',review:'話者未確定'};
 let selected;
 for(const row of rows){
  const group=groupsByRow.get(row.id);
  if((ui.onlySpeakers||ui.onlyIssues)&&group?.length>1){
   if(!shownGroups.has(group)){
    shownGroups.add(group);shown++;
    const details=el('details');details.className='transcript-group-line';
    const container=el('div');container.className='transcript-line transcript-group-entry';
    if(batchEnabled)container.append(batchCheck(group));
    container.append(details);
    details.append(el('summary',reviewGroupTime(group)+'　話者未確定（'+group.length+'区間）'),
     speakerReviewCard(group,locked),button('全文の位置を見る',()=>inspectTranscriptRow(group[0].id)));
    if(ui.seek&&group.some(member=>member.id===ui.row)){
     details.open=true;selected=container;
     const target=data.rows.find(line=>line.id===ui.row);
     const context=target&&transcriptContext(data.rows,target,ui.mode);
     if(context)details.append(context);
    }
    children.append(container);
   }
   if(ui.editing!==row.id&&(ui.onlySpeakers||!row.issueKeys.length))continue;
  }
  shown++;
  const item=el('article');item.className='transcript-line';item.dataset.segment=row.id;
  const heading=el('div');heading.className='transcript-line-meta';
  if(batchEnabled&&group)heading.append(batchCheck(group));
  heading.append(el('span','音源 '+row.part+'　'+clipTime(row.start)),el('span',sourceLabels[row.speaker]||'話者判定前'));
  const flag=row.lineEdit==='backchannel'?'聞き手の相づち・原稿から除外':row.lineEdit==='omit'?'原稿から除外':
   row.issueKeys.length?'要確認':row.hold?'原稿から保留':
   row.lineEdit==='edit'||Object.keys(row.changes).length?'反映済み':'';
  if(flag){
   const label=el('strong',flag);label.className='transcript-flag'+(row.issueKeys.length?' transcript-flag-open':'');heading.append(label);
  }
  const content=el('button',row[ui.mode]||(ui.mode==='latest'&&row.lineEdit?'（原稿用の版には入れません）':''));
  content.type='button';content.className='transcript-line-text';
  content.setAttribute('aria-pressed',String(row.id===ui.row));
  content.onclick=()=>{if(ui.row!==row.id)ui.editing=null;ui.row=row.id;ui.seek=false;renderTranscriptReader();by('transcript-line-selected')?.focus({preventScroll:true});};
  item.append(heading,content);
  if(row.id===ui.row){
   selected=item;item.classList.add('transcript-line-selected');content.id='transcript-line-selected';
   item.append(transcriptPreview(row));
   const context=transcriptContext(data.rows,row,ui.mode);
   if(context)item.append(context);
   if(ui.mode==='latest'&&data.reviewed){
    if(group?.length>1){
     const section=el('div');section.className='transcript-context';
     section.append(el('strong','まとめて話者を確認　'+reviewGroupTime(group)),speakerReviewCard(group,locked));
     item.append(section);
    }else if(group){
     const controls=el('div');controls.className='transcript-speaker-controls';
     const label=el('label','話者を指定');
     const select=el('select');select.disabled=locked;
     for(const [value,name] of [['','選んでください'],...speakerRoles,['other','同席者']]){
      const option=el('option',name);option.value=value;select.append(option);
     }
     label.append(select);
     const save=button('話者を保存',()=>transcriptEdit('gate-role',{id:row.id,role:select.value},row.id),true);
     select.onchange=()=>{save.disabled=locked||!select.value;};
     controls.append(label,save);item.append(controls);
     if(speakerReviewReasons[group[0].reason])item.append(el('p',speakerReviewReasons[group[0].reason]));
    }
    if(ui.editing===row.id){
     const label=el('label','原稿に残す文');
     const text=el('textarea');text.rows=2;text.maxLength=3000;text.value=row.latest||row.text;
     text.disabled=locked;label.append(text);
     const excerpt=el('input');excerpt.type='checkbox';excerpt.disabled=locked;
     const excerptLabel=el('label');excerptLabel.append(excerpt,' 本人の語りだけを残し、話者を「本人」にする');
     const hint=el('p','聞き手の文を入力欄から除いてください。試聴では聞き手の声も含む元の音声が流れます。');
     hint.className='small';hint.hidden=true;
     const save=button('文を保存',()=>transcriptEdit('gate-line',{
      id:row.id,kind:excerpt.checked?'narrator-excerpt':'edit',value:text.value
     },row.id),locked);
     function updateSave(){
      hint.hidden=!excerpt.checked;
      save.textContent=excerpt.checked?'本人の語りとして保存':'文を保存';
      save.disabled=locked||!text.value.trim()||(excerpt.checked&&text.value.trim()===row.text.trim());
     }
     text.oninput=excerpt.onchange=updateSave;
     const cancel=button('編集を閉じる',()=>{ui.editing=null;renderTranscriptReader();});
     item.append(label);
     if(!gate?.confirmed&&!row.hold&&['review','narrator'].includes(row.speaker))item.append(excerptLabel,hint);
     item.append(save,cancel);
    }else if(!row.hold){
     const actions=el('div');actions.className='controls';
     actions.append(button('一部を省く・文を直す',()=>{
      ui.editing=row.id;renderTranscriptReader();
      by('transcript-reading').querySelector('textarea')?.focus({preventScroll:true});
     },locked),button('この発言を省く',()=>transcriptEdit('gate-line',{id:row.id,kind:'omit'},row.id),locked),
     button('聞き手の相づちとして省く',()=>transcriptEdit('gate-line',{id:row.id,kind:'backchannel'},row.id),locked));
     item.append(actions);
    }
   }
   const evidence=el('details');evidence.append(el('summary','変更前と根拠を見る'));
   if(row.speakerFromContext)evidence.append(el('p','この区間と前後の声を照合し、同じ話者と判定しました。'));
   const original=el('p',row.text);original.className='body';evidence.append(original);
   if(row.iphone)evidence.append(el('p','iPhone版　'+row.iphone));
   for(const alt of row.alternates||[])evidence.append(el('p',alt.name+'　'+alt.text));
   for(const [word,change] of Object.entries(row.changes)){
    evidence.append(el('p',word+' → '+change.value+' ／ '+change.evidence.join('・')));
   }
   item.append(evidence);
  }
  children.append(item);
 }
 if(ui.onlySpeakers||ui.onlyIssues){
  const label=ui.onlySpeakers?'話者未確定 ':'確認箇所 ';
  by('transcript-reader-summary').textContent=label+shown.toLocaleString('ja-JP')+'件を表示';
 }
 if(!rows.length)children.append(el('p','条件に合う発言はありません。'));
 reading.replaceChildren(children);
 refreshBatch();
 if(selected&&ui.seek){
  reading.scrollTop+=selected.getBoundingClientRect().top-reading.getBoundingClientRect().top-9;
  if(matchMedia('(max-width: 760px)').matches)selected.scrollIntoView({block:'nearest'});
 }else reading.scrollTop=top;
 ui.seek=false;
}
