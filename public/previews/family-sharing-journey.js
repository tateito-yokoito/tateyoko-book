const root = document.querySelector('#journey');
const escape = text => String(text).replace(/[&<>"']/g, char =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
const roles = ['配偶者', '子供', '父', '母', '兄弟姉妹'];
const tabs = ['記録', '年表', '年輪', '本棚'];
const scopes = { tree:'家系図参加者', group:'家族グループ', private:'非公開' };
const relationNames = ['由美本人', '由美の母', '由美の父', '由美のきょうだい', '夫', '子供'];
const model = {
  name:'紡木 誠', relatives:[], invite:'group', selectedRelatives:relationNames.slice(0,4),
  groupName:'由美の家族', subject:'由美', tab:'記録', firstSaved:false,
  basics:{ 記録:{scope:'tree',groups:[]}, 年表:{scope:'tree',groups:[]},
    年輪:{scope:'group',groups:[]}, 本棚:{scope:'group',groups:[]} },
  individual:{}, editing:null, savedNotice:'',
};

const originalGroup = () => model.name.replaceAll(' ','').replaceAll('　','') + 'の家族';
const groups = () => model.motherMode === 'new' ? [originalGroup(),model.groupName] : [originalGroup()];
const radio = (name,value,label,checked) =>
  `<label><input type="radio" name="${name}" value="${value}" ${checked ? 'checked' : ''}>${escape(label)}</label>`;
const check = (name,value,checked) =>
  `<label><input type="checkbox" name="${name}" value="${escape(value)}" ${checked ? 'checked' : ''}>${escape(value)}</label>`;
const button = (action,label,className='quiet') =>
  `<button type="button" class="${className}" data-action="${action}">${label}</button>`;
const actions = (back,next,label) =>
  `<div class="actions">${button(back,'戻る')}${button(next,label,'primary')}</div>`;

function show(title, body) {
  root.innerHTML = `<h1 tabindex="-1">${title}</h1>${body}`;
  root.querySelector('h1').focus();
}

function home() {
  show('家族の場所', `<section class="card"><h2>${escape(originalGroup())}</h2><p>${escape(model.name)} · 家系図参加 1人</p>
    <p class="note">一人でも始められます。</p></section>
    ${button('relatives','家系図に人物を追加','primary')}`);
}

function relatives() {
  show('家系図に人物を追加', `<fieldset class="card"><legend>家系図に登録する人物</legend>
    ${roles.map(role=>check('relative',role,model.relatives.includes(role))).join('')}
    <p class="note">配偶者と子供を初期グループにも登録します。アカウントの閲覧権限は、招待を承諾してから有効になります。</p></fieldset>
    ${actions('home','save-relatives','人物を追加する')}`);
}

function added() {
  const groupRelatives = model.relatives.filter(role=>['配偶者','子供'].includes(role));
  show('家系図', `<section class="card"><h2>${escape(originalGroup())}</h2>
    <ul class="people"><li>${escape(model.name)}（本人）</li>${groupRelatives.map(role=>`<li>${role}（人物）</li>`).join('')}</ul>
    <p class="note">家系図参加 1人</p></section>
    ${button('father','父を招待する','primary')}`);
}

function father() {
  show('父を招待する', `<section class="card">${check('group-invite','家族グループにも招待する',model.invite==='group')}
    <p><strong>${escape(originalGroup())}</strong></p>
    <p class="note">参加すると、このグループに共有されている過去の写真・年表・語り・BOOKを閲覧できます。共有範囲や所属は後から変更できます。</p></section>
    ${actions('added','accept-invite','招待を送る')}`);
}

function accepted() {
  show('招待を承諾しました', `<section class="card"><p>父が家系図に参加しました。</p>
    <p class="note">${model.invite==='group' ? escape(originalGroup())+' に参加済み' : '家系図のみに参加'}</p></section>
    ${button('first-story','父として、最初の語りを保存','primary')}`);
}

function firstStory() {
  show('語りの共有範囲', `<section class="card"><p><strong>${model.invite==='group' ? escape(originalGroup()) : '非公開'}</strong></p>
    <p>${model.invite==='group' ? 'あなたの語りは、この家族グループに共有されます。' : '語りを保存してから、家族グループを作成したり、参加を希望したりできます。'}</p>
    <p class="note">共有範囲は後から変更できます。語りごとに非公開にもできます。</p>
    <label><input type="checkbox" name="private-first" ${model.firstPrivate ? 'checked' : ''}>この語りを非公開にする</label></section>
    ${actions('accepted','save-story','この内容で保存する')}`);
}

function inviteMother() {
  show('由美が自分の母を招待する', `<fieldset class="card"><legend>招待先</legend>
    ${radio('mother-mode','new','自分の家族グループを作って招待',true)}
    ${radio('mother-mode','existing','既存の家族グループに招待',false)}
    ${radio('mother-mode','tree','家系図のみに招待',false)}</fieldset>
    ${actions('first-story','mother-choice','次へ')}`);
}

function members() {
  show('新しい家族グループ', `<section class="card"><label class="field">グループ名<input type="text" name="group-name" value="${escape(model.groupName)}" maxlength="80"></label>
    <fieldset><legend>構成員候補</legend>${relationNames.map(name=>check('member',name,model.selectedRelatives.includes(name))).join('')}</fieldset>
    <p class="note">人物の登録後、招待を承諾したアカウントに閲覧権限が付きます。</p>
    <p class="note" role="status"></p></section>${actions('invite-mother','save-group','このグループで招待する')}`);
}

const selection = name => [...root.querySelectorAll(`input[name="${name}"]:checked`)].map(input=>input.value);
const selectedSubjectGroups = () => model.subject === '由美の母' ? [model.groupName] : groups();
const defaultBook = () => model.subject === '由美の母' && model.motherMode !== 'new'
  ? {scope:model.motherMode==='existing' ? 'group' : 'private',groups:model.motherMode==='existing' ? [originalGroup()] : []}
  : {scope:'group',groups:selectedSubjectGroups()};

function person() {
  const base = model.tab==='本棚' && model.subject==='由美の母' ? model.motherBook : model.basics[model.tab];
  const key = model.subject + ':' + model.tab;
  const individual = model.individual[key];
  const saved = model.savedNotice ? `<p class="notice" role="status">${escape(model.savedNotice)}</p>` : '';
  const highlightedTabs = tabs.map(tab=>`<button role="tab" aria-selected="${tab===model.tab}" data-tab="${tab}">${tab}</button>`).join('');
  show(model.subject + 'の人物ページ', `<div class="tabs" role="tablist" aria-label="人物ページ">${highlightedTabs}</div>
    ${saved}<section class="card scope"><h2>${model.tab}</h2>
    ${button('edit-base', '基本共有 · '+scopes[base.scope])}</section>
    <section class="card"><h2>${({記録:'アルバムの写真',年表:'家族で暮らした家',年輪:'幼い頃の語り',本棚:'人生のBOOK'})[model.tab]}</h2>
    ${individual ? `<p class="note">個別設定 · ${scopes[individual.scope]}</p>` : ''}
    <div class="actions">${button('edit-item','この項目の共有範囲')}</div></section>
    <div class="actions">${button('invite-mother','招待へ戻る')}${button('show-book','母のBOOKの共有を確認','primary')}</div>`);
}
function currentBase() {
  return model.tab === '本棚' && model.subject === '由美の母' ? model.motherBook : model.basics[model.tab];
}

function editAudience() {
  const { target, scope } = model.editing;
  const base = currentBase();
  const options = target === 'item' ? (base.scope==='tree' ? ['inherit','group','private']
    : base.scope==='group' ? ['inherit','group','private'] : ['inherit','private']) : ['tree','group','private'];
  const available = model.subject==='由美の母' ? defaultBook().groups : groups();
  const choices = target === 'item' && base.scope==='group' ? available.filter(group=>base.groups.includes(group)) : available;
  const selectable = options.filter(value=>value!=='group'||choices.length);
  show(target==='base' ? model.tab+'の基本共有範囲' : 'この項目の共有範囲',
    `<section class="card"><fieldset><legend>共有先</legend>${selectable.map(value=>radio('scope',value,
      scopes[value] || '基本設定に従う',value===scope)).join('')}</fieldset>
    ${scope==='group' ? `<fieldset><legend>家族グループ</legend>${choices.map(group=>check('audience-group',group,model.editing.groups.includes(group))).join('')}</fieldset>` : ''}
    <p class="note">${target==='base' ? '基本設定に従う記録にも反映します。ほかの登録者が許可した範囲は保たれます。' : 'この項目の共有先を絞れます。'}</p>
    <p class="note" role="status"></p></section>
    ${actions('person','save-scope','共有範囲を保存する')}`);
}

function openPerson() {
  model.subject='由美';
  model.tab='記録';
  model.basics.年輪={scope:'group',groups:groups()};
  model.basics.本棚={scope:'group',groups:groups()};
  model.motherBook=defaultBook();
  model.savedNotice=model.firstPrivate ? '父の語りを非公開で保存しました。' : '父の語りを保存しました。';
  person();
}

function storeAudience() {
  const { target, scope } = model.editing;
  const selectedGroups = selection('audience-group');
  if(scope==='group' && !selectedGroups.length) {
    root.querySelector('[role=status]').textContent='共有する家族グループを選んでください。';
    return;
  }
  const key = model.subject + ':' + model.tab;
  const next = {scope,groups:selectedGroups};
  if (target==='base') {
    const base=currentBase();
    const expands=base.scope!==scope && scope==='tree'
      || base.scope==='private' && scope==='group'
      || base.scope==='group' && scope==='group' && selectedGroups.some(group=>!base.groups.includes(group));
    if(expands && !window.confirm('基本設定に従う既存の記録にも影響します。共有先を広げますか？')) return;
    if(model.subject==='由美の母' && model.tab==='本棚') model.motherBook=next;
    else model.basics[model.tab]=next;
  } else if(scope==='inherit') delete model.individual[key];
  else model.individual[key]=next;
  model.savedNotice='共有範囲を保存しました。';
  person();
}

root.addEventListener('submit', event => {
  event.preventDefault();
  const input = event.target.elements.name;
  const name = input.value.trim();
  if(!name || ['あなた','名前未登録'].includes(name)) {
    input.setCustomValidity('家系図で表示する名前を入力してください。');
    input.reportValidity();
    return;
  }
  model.name=name;
  home();
});

root.addEventListener('input', event => {
  if(event.target.name === 'name') event.target.setCustomValidity('');
});

root.addEventListener('change', event => {
  if(event.target.name==='scope'){
    model.editing.scope=event.target.value;
    editAudience();
  }
});

root.addEventListener('click', event => {
  const target=event.target.closest('button');
  if(!target) return;
  if(target.dataset.tab) {
    if(model.subject==='由美の母' && target.dataset.tab!=='本棚') model.subject='由美';
    model.tab=target.dataset.tab;
    model.savedNotice='';
    person();
    return;
  }
  switch(target.dataset.action){
    case 'home': home(); break;
    case 'relatives': relatives(); break;
    case 'save-relatives': model.relatives=selection('relative'); added(); break;
    case 'added': added(); break;
    case 'father': father(); break;
    case 'accept-invite': model.invite=selection('group-invite').length?'group':'tree'; accepted(); break;
    case 'accepted': accepted(); break;
    case 'first-story': firstStory(); break;
    case 'save-story':
      model.firstPrivate=model.invite==='tree'||selection('private-first').length>0;
      inviteMother();
      break;
    case 'invite-mother': inviteMother(); break;
    case 'mother-choice':
      [model.motherMode]=selection('mother-mode');
      if(model.motherMode==='new') members(); else openPerson();
      break;
    case 'save-group': {
      const name=root.querySelector('[name=group-name]').value.trim();
      if(!name) { root.querySelector('[role=status]').textContent='グループ名を入力してください。'; return; }
      model.groupName=name;
      model.selectedRelatives=selection('member');
      openPerson();
      break;
    }
    case 'person': person(); break;
    case 'edit-base': model.editing={...currentBase(),target:'base'}; editAudience(); break;
    case 'edit-item': model.editing={scope:'inherit',groups:[],...model.individual[model.subject + ':' + model.tab],target:'item'}; editAudience(); break;
    case 'save-scope': storeAudience(); break;
    case 'show-book':
      model.subject='由美の母'; model.tab='本棚'; model.savedNotice='母が所属するグループを共有先にしています。';
      person();
      break;
  }
});
