/* TEST transcript confirmation. The normal production path does not use this panel. */
let gateQuestionLimit=12, gateSpeakerLimit=8;

function gateAction(path,data={},onSaved){
 void run(async()=>{
  await post(path,data);
  onSaved?.();
 });
}
function gateScan(){
 gateAction('gate-scan');
}
async function openCleanTranscript(){
 if(page!==0)show(0);
 const panel=by('clean-transcript');
 panel.hidden=false;
 const heading=el('h2','整文を確認');heading.id='clean-transcript-heading';heading.tabIndex=-1;
 const status=el('p','整文案を読み込み中…');status.setAttribute('role','status');
 panel.replaceChildren(heading,status);
 heading.focus();
 try{
  const response=await fetch('clean-text',{cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  status.textContent=data.confirmed?'この文字起こしの整文は確定済みです。':'句読点や数字の表記を整えます。話者、発言の順序、本人の言葉はそのまま引き継ぎます。';
  const changeCount=data.rows.filter(row=>row.original!==row.clean).length;
  const inspect=el('details');inspect.append(el('summary','文字起こしと比較（'+changeCount+'区間に変更）'));
  inspect.addEventListener('toggle',()=>{
   if(inspect.open&&inspect.children.length===1)inspect.append(editionRowList(data.rows,data.confirmed?'確定した整文':'整文案',true));
  });
  const start=button(data.confirmed?'書籍編集を始める':'整文を確定して書籍編集へ',()=>{
   if(dirty){status.textContent='現在の原稿を保存してから書籍編集を始めてください。';return;}
   start.disabled=true;
   void run(async()=>{
    try{
     if(!data.confirmed)await post('clean-text-confirm',{revision:data.revision});
     await post('generate',{background:by('options').elements.background.value,cleanRevision:data.revision});
     panel.hidden=true;page=1;
    }catch(error){
     status.textContent=error.message;start.disabled=false;
    }
   });
  },!!state.running||!!state.book?.confirmed);
  panel.append(start,inspect);
 }catch(error){status.textContent=error.message;}
}
function renderTranscriptGate(){
 const panel=by('transcript-gate'), gate=state.transcriptConfirmation;
 panel.hidden=!gate;
 by('legacy-transcript-names').hidden=!!gate;
 by('legacy-start-controls').hidden=!!gate;
 by('reference-generation-mode').hidden=!!gate;
 by('legacy-background-note').hidden=!!gate;
 if(!gate)return;
 if(!gate.confirmed)by('clean-transcript').hidden=true;

 const locked=!!state.running||!!state.book?.confirmed;
 const speakerGroups=gate.speakerReviewGroups??gate.uncertainVoices.map(row=>[row]);
 const body=by('gate-content');
 const open=new Set([...body.querySelectorAll('details[data-gate-key][open]')].map(item=>item.dataset.gateKey));
 function disclosure(key,title,expanded=false){
  const item=el('details');item.dataset.gateKey=key;
  item.open=body.querySelector('[data-gate-key="'+key+'"]')?open.has(key):expanded;
  item.append(el('summary',title));
  return item;
 }
 const formState=new Map([...body.querySelectorAll('[data-gate-draft]')].map(input=>[input.dataset.gateDraft,input.value]));
 if(transcriptDesk.bump&&gate.edit.affected){
  for(const issue of gate.issues){
   if(issue.source.id===gate.edit.affected)formState.delete('term-'+issue.key);
  }
 }
 function preserve(input,key){
  input.dataset.gateDraft=key;
  if(formState.has(key))input.value=formState.get(key);
  return input;
 }
 const next=[], reviewLists=[];
 const remaining=gate.issues.filter(q=>!q.answer);
 if(state.running==='gate-scan'){
  const info=state.stage;
  const label={reference:'声の候補を探しています',speaker:'本人と聞き手を判定しています'+(info?.total?'　'+info.processed+'／'+info.total+'件':''),
   'speaker-recheck':'話者が曖昧な箇所を音声で再確認しています',
   transcribe:'録音を文字に起こしています','transcript-reconcile':'参考資料と表記を照合しています'}[info?.name];
  next.push(el('p',label||'文字起こしの照合を準備しています'));
 }
 if(gate.voice&&gate.status!=='voice'){
  const voices=disclosure('voice',gate.voice.method==='manual'?'話者を手動で確認済み':'話者を自動で確認済み');
  for(const [role,label] of speakerRoles){
   const refs=gate.voice.references?.[role]||[];
   for(const ref of refs){
    const row=el('div');row.className='reference-row';
    row.append(el('span',label+'　音源 '+ref.part+' ／ '+clipTime(ref.start)+'〜'+clipTime(ref.end)),
     referencePreview(()=>ref,false));voices.append(row);
   }
  }
  voices.append(button('基準音源を変更',()=>{
   applyReferences(gate.voice.references);
   by('reference-method').value='manual';
   by('options').elements.mode.value='assisted';
   openSettings();
   by('gate-save-voice').scrollIntoView({block:'nearest'});
  },locked));
  if(gate.voice.method==='manual')voices.append(button('自動判定に戻す',()=>{
   void run(async()=>{await post('gate-auto',{});await post('gate-scan',{});});
  },locked));
  next.push(voices);
 }
 if(gate.status==='voice'&&!locked){
  const notice=el('div');notice.className='gate-voice-alert';notice.setAttribute('role','alert');
  notice.append(el('h3','再照合の前に、本人と聞き手の声を確認してください'),
   el('p',gate.reason||'試聴して役割を選んでください。'),
   button('声の候補を確認する',()=>{
    by('reference-method').value=state.referenceCandidates?'search':'manual';
    by('options').elements.mode.value='assisted';
    openSettings();
    by('editor-settings').scrollIntoView({block:'start'});
   }));
  next.push(notice);
 }else if(gate.status==='scan'&&!locked){
  next.push(el('h3','音声と参考資料から照合する'),
   button('話者判定と照合を始める',gateScan, !state.sources.length));
 }
 if(gate.status==='review'){
  if(gate.confirmed){
   next.push(el('h3','文字起こし確定済み'),el('p','原稿に使う本人の発言 '+(gate.confirmedCounts.narrator||0)+'件'),
    button('整文を確認する',openCleanTranscript,locked));
  }else{
   const summary=el('div');summary.className='gate-recheck-summary';
   summary.append(el('h3','再照合の結果'),
    el('p','AIの聞き直しで話者を解決 '+gate.recheckedSpeakers+'件 ／ 表記の修正を反映 '+gate.changes.length+'件'),
    el('p','あなたの確認が必要　話者 '+speakerGroups.length+'件（'+gate.uncertainVoices.length+'区間） ／ 表記 '+remaining.length+'件'));
   const reasons=Object.entries(speakerReviewReasons).map(([key,label])=>{
    const count=gate.uncertainVoices.filter(row=>row.reason===key).length;
    return count?el('li',label+'　'+count+'区間'):null;
   }).filter(Boolean);
   if(reasons.length){
    const details=el('details');const list=el('ul');list.append(...reasons);
    details.append(el('summary','話者確認が残った理由'),list);summary.append(details);
   }
   next.push(summary);
   if(gate.hadConfirmation)next.push(el('p','保存済みの確定版があります。回答や資料を変更したため、次に原稿を作る前に最新版を確定してください。'));
  }
  const questionList=disclosure('terms','表記の回答（未確認 '+remaining.length+'件）',!gate.confirmed&&remaining.length>0);
  const ordered=[...remaining,...gate.issues.filter(q=>q.answer)];
  for(const issue of ordered.slice(0,gateQuestionLimit)){
   const details=disclosure('term-'+issue.key,issue.term+(issue.answer?'　回答済み':''));
   details.querySelector('summary').addEventListener('click',()=>inspectTranscriptRow(issue.source.id));
   const row=issue.source;
   details.append(el('p',issue.reason),el('p',row.text),referencePreview(()=>row,false));
   if(row.iphone)details.append(el('p','iPhone版　'+row.iphone));
   for(const alt of row.alternates)details.append(el('p',alt.name+'　'+alt.text));
   const label=el('label','原稿に使う表記');const input=preserve(el('input'),'term-'+issue.key);
   input.maxLength=64;if(!input.value)input.value=issue.answer?.value||'';
   input.disabled=locked;label.append(input);
   const save=button('表記を保存',()=>transcriptEdit('gate-answer',{key:issue.key,kind:'spelling',value:input.value},row.id),locked||!input.value.trim());
   input.oninput=()=>{save.disabled=locked||!input.value.trim();};
   details.append(button('一部を省く',()=>inspectTranscriptRow(row.id,true),locked),label,save,button('この発言を原稿から保留',()=>transcriptEdit('gate-answer',{key:issue.key,kind:'hold'},row.id),locked));
   questionList.append(details);
  }
  if(ordered.length>gateQuestionLimit)questionList.append(button('さらに表示',()=>{gateQuestionLimit+=12;renderTranscriptGate();}));
  reviewLists.push(questionList);

  if(!gate.confirmed){
   const voices=disclosure('uncertain','話者を確認する（'+speakerGroups.length+'件）');
   for(const group of speakerGroups.slice(0,gateSpeakerLimit)){
    const item=el('div');item.className='question';
    item.append(el('strong',reviewGroupTime(group)),speakerReviewCard(group,locked),
     button('全文の位置を見る',()=>inspectTranscriptRow(group[0].id)));
    voices.append(item);
   }
   if(speakerGroups.length>gateSpeakerLimit)voices.append(button('さらに表示',()=>{gateSpeakerLimit+=8;renderTranscriptGate();}));
   if(gate.uncertainVoices.length)reviewLists.push(voices);
   const finish=button('文字起こしを確定',()=>gateAction('gate-confirm',{omitUncertain:omit.checked,editSerial:gate.edit.serial}),locked||remaining.length>0||gate.uncertainVoices.length>0);
   const omit=el('input');omit.type='checkbox';omit.disabled=locked;
   if(gate.uncertainVoices.length){
    const label=el('label');label.append(omit,' 話者が未確定の '+speakerGroups.length+'件は原稿から保留する');
    omit.onchange=()=>{finish.disabled=locked||remaining.length>0||!omit.checked;};next.push(label);
   }
   next.push(finish);
  }
 }
 if(gate.hasTranscript){
  const desk=el('div');desk.className='transcript-desk';
  const side=el('aside');side.className='transcript-issue-side';side.setAttribute('aria-label','確認する箇所');
  side.append(el('h3','確認する箇所'));
  if(!reviewLists.length)side.append(el('p',gate.status==='review'?'確認の回答は保存済みです。':'照合が終わると、ここに確認する箇所が並びます。'));
  side.append(...reviewLists);
  desk.append(side,transcriptReader());
  next.push(desk);
 }
 const materials=disclosure('materials','参考資料と照合結果');
 const evidence=el('ul');
 for(const item of gate.materials){
  evidence.append(el('li',item.kind+' ／ '+item.name+(item.value?'　'+item.value:'')+(item.used!=null?'　照合 '+item.used+'件':'')));
 }
 materials.append(evidence);
 if(gate.changes.length){
  const changes=el('details');changes.append(el('summary','根拠のある修正（'+gate.changes.length+'件）'));
  const list=el('ul');
  for(const entry of gate.changes)list.append(el('li',entry.term+' → '+entry.value+'　'+entry.evidence.join('・')));
  changes.append(list);materials.append(changes);
 }
 if(gate.added.length&&gate.status==='scan'){
  materials.append(el('p','照合待ち　'+gate.added.map(x=>x.name).join('・')));
 }
 const accountLabel=el('label','アカウント表示名（確認できた場合）');
 const account=el('input');account.value=gate.identity?.['アカウント表示名']||'';
 preserve(account,'identity-account');account.maxLength=160;account.disabled=locked;accountLabel.append(account);
 const orderLabel=el('label','申込名（確認できた場合）');
 const order=el('input');order.value=gate.identity?.['申込名']||'';
 preserve(order,'identity-order');order.maxLength=160;order.disabled=locked;orderLabel.append(order);
 const identities=disclosure('identity','アカウント表示名・申込名を追加する');
 identities.append(accountLabel,orderLabel,button('登録名を保存',()=>gateAction('gate-identity',{
  accountName:account.value,applicationName:order.value
 }),locked));
 materials.append(identities);
 const kindLabel=el('label','資料の種類');const kind=el('select');
 for(const name of ['別の文字起こし','参考メモ','チャット指示']){
  const option=el('option',name);kind.append(option);
 }
 preserve(kind,'material-kind');kindLabel.append(kind);
 const fileLabel=el('label','テキストファイル（任意）');
 const file=el('input');file.type='file';file.accept='.txt,.srt,.vtt,.tsv,text/plain';fileLabel.append(file);
 const bodyLabel=el('label','資料や指示の本文');const content=preserve(el('textarea'),'material-text');bodyLabel.append(content);
 const nameLabel=el('label','資料名');const name=preserve(el('input'),'material-name');name.maxLength=100;nameLabel.append(name);
 file.onchange=async()=>{
  const source=file.files[0];
  if(!source)return;
  if(source.size>600000){by('message').textContent='テキストファイルを60万バイト以内にしてください。';return;}
  try{content.value=await source.text();name.value=source.name.slice(0,100);kind.value='別の文字起こし';}
  catch{by('message').textContent='テキストファイルを読み込めませんでした。';}
 };
 const add=button('資料を保存して再照合',()=>{
  void run(async()=>{
   await post('gate-material',{kind:kind.value,name:name.value||kind.value,text:content.value});
   content.value='';name.value='';
   await post('gate-scan',{});
  });
 },locked);
 for(const node of [kind,file,content,name])node.disabled=locked;
 materials.append(kindLabel,fileLabel,nameLabel,bodyLabel,add);
 if(gate.status==='review')materials.append(button('再照合する',gateScan,locked));
 next.push(materials);
 body.replaceChildren(...next);
 if(gate.hasTranscript)void refreshTranscriptReader();
 const ref=by('gate-save-voice');
 ref.hidden=!gate;
 ref.disabled=locked;
}
