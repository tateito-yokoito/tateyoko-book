const app = document.querySelector('#app');
const catalog = Object.freeze({
  standard: { name: 'スタンダードBOOK', amount: 35000 },
  premium: { name: 'プレミアムBOOK', amount: 65000 },
  interview: { name: '聞き取り・制作サポート', amount: 30000 },
});
const entries = { hp: 'HPから購入', family: '家族アプリから購入', individual: '個別WEB申込み' };
const relations = ['ご本人','父','母','配偶者','祖父','祖母','子','兄弟姉妹','その他の親族','仕事関係の方','その他（友人など）'];
const people = { self: '紡木 誠', parent: '紡木 健一', mother: '紡木 文子' };
const number = new Intl.NumberFormat('ja-JP', { style: 'currency', currency: 'JPY' });
const yen = amount => number.format(amount);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const option = (value, label, current) => `<option value="${escape(value)}"${value === current ? ' selected' : ''}>${escape(label)}</option>`;
const button = (label, action, secondary = false) => `<button type="button" class="${secondary ? 'secondary' : 'primary'}" data-action="${action}">${label}</button>`;
const submit = label => `<button class="primary" type="submit">${label}</button>`;
const actions = (...buttons) => `<div class="actions">${buttons.join('')}</div>`;
const input = (label, key, type = 'text', required = true) =>
  `<label>${label}<input type="${type}" name="${key}" maxlength="120" value="${escape(state[key])}" ${required ? 'required' : ''}></label>`;
const title = (heading, intro = '') => `<h1 tabindex="-1">${heading}</h1>${intro ? `<p>${intro}</p>` : ''}`;
const formatName = () => state.entry === 'family' ? people[state.person] : state.relation === 'ご本人' ? state.contact : state.subject;
const price = () => catalog[state.edition].amount + (state.support ? catalog.interview.amount : 0);
const protectedName = () => escape(formatName());
const showOrder = () => `<dl class="totals">
  <div><dt>BOOK</dt><dd>${catalog[state.edition].name}</dd></div>
  ${state.support ? `<div><dt>聞き取り・制作サポート</dt><dd>${yen(catalog.interview.amount)}</dd></div>` : ''}
  <div><dt>お支払い合計（税込）</dt><dd><strong>${yen(price())}</strong></dd></div></dl>`;
const receipt = (status, heading) => `${title(heading)}<p>受付番号　DEMO-001</p><p>お支払い状況　${status}</p>${showOrder()}`;
const fixtures = new URLSearchParams(location.search);
let state = {};
let step = 'entry';

function begin(entry) {
  state = {
    entry, edition: entry === 'individual' ? 'premium' : 'standard',
    support: entry === 'individual' && fixtures.get('offer') !== 'book', role: 'personal', relation: 'ご本人',
    person: 'self', purchase: 'self', contact: entry === 'family' ? people.self : '',
    channel: 'line',
  };
  go('plan');
}

function purchasePlan() {
  const family = state.entry === 'family';
  const individual = state.entry === 'individual';
  return `${title(individual ? 'ご案内の内容を確認する' : 'どなたの人生をBOOKにまとめますか？')}
    <form class="stack" data-form="plan">
      <label>${family ? '主人公を選ぶ' : '主人公と申込者の関係'}
      <select name="${family ? 'person' : 'relation'}">
        ${family ? Object.entries(people).map(([id,name]) => option(id,name,state.person)).join('')
          : relations.map(item => option(item,item,state.relation)).join('')}
      </select></label>
      <label id="purchase-kind" hidden>購入の目的<select name="purchase">
        ${option('assisted','本人・家族などと制作する',state.purchase)}
        ${option('gift','ギフトとして贈る',state.purchase)}
      </select></label>
      ${individual ? `<div><h2>個別見積もりの内容</h2>${showOrder()}</div>`
        : `<label>BOOKの種類<select name="edition">${Object.entries(catalog).filter(([key]) => key !== 'interview')
            .map(([key,item]) => option(key,item.name,key === state.edition ? key : '')).join('')}</select></label>
          <label class="tick"><input type="checkbox" name="support" ${state.support ? 'checked' : ''}>
            聞き取り・制作サポートをつける（${yen(catalog.interview.amount)}）</label>
          <small>本人や家族で始めてから、聞き取りサポートを相談することもできます。</small>
          <div id="estimate" aria-live="polite"></div>`}
      ${actions(submit('申込者情報へ'),button('入口を選び直す','entry',true))}
    </form>`;
}

function contact() {
  const family = state.entry === 'family';
  return `${title('申込者情報')}
    <form class="stack" data-form="contact">
      ${family ? '<p>申込者　紡木 誠（ログイン中）</p>' :
        `<label>購入名義<select name="role">${option('personal','個人',state.role)}${option('company','法人',state.role)}</select></label>
          <div id="company-field" hidden>${input('法人名','company')}</div>
          ${input('申込者の氏名','contact')}${input('申込者のふりがな','kana')}${input('連絡先メールアドレス','email','email')}
          ${state.relation !== 'ご本人' ? `${input('主人公の氏名','subject')}${input('主人公のふりがな（任意）','subjectKana','text',false)}` : ''}
          ${button('架空の情報を入力','fill-sample',true)}`}
      ${state.purchase === 'assisted' && (family || state.relation !== 'ご本人')
        ? '<small>一緒に制作する場合は、ご本人の承諾が確認できてから制作を始めます。</small>' : ''}
      ${actions(submit('申込み内容を確認する'),button('商品に戻る','plan',true))}
    </form>`;
}

function review() {
  const bank = state.entry === 'individual';
  return `${title('申込み内容の確認')}${showOrder()}
    <dl class="totals">
      ${state.role === 'company' ? `<div><dt>契約名義</dt><dd>${escape(state.company)}</dd></div>` : ''}
      <div><dt>申込者</dt><dd>${escape(state.contact)}</dd></div>
      <div><dt>BOOKの主人公</dt><dd>${protectedName()}</dd></div>
      <div><dt>お支払い方法</dt><dd>${bank ? '銀行振込' : 'クレジットカード'}</dd></div>
    </dl>
    <form class="stack" data-form="review">
      <label class="tick"><input type="checkbox" name="consent" required>商品・金額・お支払い条件を確認しました</label>
      <label class="tick"><input type="checkbox" name="documents" required>利用規約・プライバシーポリシー・返金条件を確認しました（模擬同意）</label>
      <small>契約条件や返金ルールの改定は、今回の確認対象外です。</small>
      ${actions(submit(bank ? '申込みを確定する' : 'カード決済へ進む'),button('入力内容に戻る','contact',true))}
    </form>`;
}

function paid() {
  const next = state.purchase === 'gift'
    ? actions(button('今すぐ贈る','gift-compose'),button('あとで贈る','gift-later',true))
    : actions(button(state.support ? '聞き取りの案内を見る' : 'BOOK制作を続ける','activate'));
  return `${receipt('お支払い済み（模擬）','お支払いを確認しました')}${next}`;
}

const screens = {
  entry: () => `${title('お申込みから、BOOK制作へ','確認したい入口を選んでください。')}
    <div class="choices">
      <button class="choice" data-entry="hp">HPから購入<small>自分のBOOKを作る、大切な方へ贈る</small></button>
      <button class="choice" data-entry="family">家族アプリから購入<small>登録済みの人物を選んで進む</small></button>
      <button class="choice" data-entry="individual">個別WEB申込み<small>ご案内を受けた見積もりで申し込む</small></button>
    </div>`,
  plan: purchasePlan, contact, review,
  payment: () => `${title('カード決済の確認','決済完了を模擬します。カード情報の入力はありません。')}${showOrder()}
    ${actions(button('模擬決済を完了する','paid'),button('決済を中断する','review',true))}`,
  'bank-pending': () => `${receipt('銀行振込・入金確認待ち','お申込みを受け付けました')}
    <p>振込先と期限は申込み控えに表示されます。入金確認後、次のご案内に進みます。</p>
    ${actions(button('入金確認済みの画面を再現する','paid'))}`,
  paid,
  'gift-later': () => `${receipt('お支払い済み・未贈呈','お申込み控え')}
    <p>贈る準備ができたときに、この控えから贈呈手続きに戻れます。</p>
    ${actions(button('贈呈手続きに戻る','gift-compose'),button('支払い完了画面へ','paid',true))}`,
  'gift-compose': () => `${title(`${protectedName()}さんへBOOKを贈る`)}
    <form class="stack" data-form="gift">
      <label>贈り主の表示名<input name="sender" maxlength="60" required value="${escape(state.sender || state.contact)}"></label>
      <label>添えるメッセージ<textarea name="message" maxlength="400" placeholder="たとえば、これまでの話を、ゆっくり聞かせてください。">${escape(state.message)}</textarea></label>
      <label>贈り方<select name="channel">${option('line','LINE',state.channel)}${option('mail','メール',state.channel)}</select></label>
      ${actions(submit('贈り物の画面を確認する'),button('控えに戻る','gift-later',true))}
    </form>`,
  'gift-send': () => `${title('この内容で贈る')}${giftCard()}
    <p>${state.channel === 'line' ? 'LINE' : 'メール'}で贈る操作を再現します。</p>
    ${actions(button('贈呈を再現する','gift-received'),button('メッセージを編集する','gift-compose',true))}`,
  'gift-received': () => `${title('あなたへ、人生のBOOKが届きました')}${giftCard()}
    ${actions(button('贈り物を受け取る','activate'))}`,
  activation: () => `${title('ご本人を確認する','このBOOKの制作へ進むため、ご利用の方法で続けてください。')}
    ${actions(button('LINEで続ける','auth-line'),button('メールで続ける','auth-email',true))}`,
  'email-auth': () => `${title('メールで続ける')}
    <form class="stack" data-form="email">
      <label>メールアドレス<input type="email" name="authEmail" required value="${escape(state.authEmail)}" autocomplete="email"></label>
      ${actions(submit('確認コードを送る（模擬）'),button('認証方法を選び直す','activation',true))}
    </form>`,
  'email-code': () => `${title('メールの確認コードを入力')}
    <p>確認用コードは 123456 です。</p>
    <form class="stack" data-form="code">
      <label>確認コード<input name="code" inputmode="numeric" maxlength="6" pattern="123456" required></label>
      ${actions(submit('確認する'),button('メールアドレスに戻る','email-auth',true))}
    </form>`,
  'auth-result': () => `${title(`${state.authMethod}認証後の画面を確認`)}
    <p>確認用の分岐です。実際の画面は認証結果に応じて進みます。</p>
    ${actions(button('既存アカウントが見つかった','existing-account'),button('初めて利用する','new-account',true))}`,
  'new-account': () => `${title('はじめての方')}
    <form class="stack" data-form="profile">
      <label>ご自身の表示名<input name="displayName" maxlength="60" required value="${escape(state.displayName || (state.purchase === 'self' && state.role !== 'company' ? state.contact : ''))}"></label>
      <small>BOOKの利用に必要な情報です。</small>
      ${actions(submit('続ける'))}
    </form>`,
  'production-role': () => `${title('どなたが制作を進めますか？')}
    ${actions(button('ご本人が制作する','subject-handoff'),button('家族が制作をサポートする','consent',true))}`,
  'subject-handoff': () => `${title('ご本人へ制作の案内を渡す','ご本人が案内を開き、認証してから制作を始めます。')}
    ${actions(button('ご本人が案内を開いた場合を再現','authenticate-subject'),button('制作する人に戻る','production-role',true))}`,
  consent: () => `${title('ご本人に制作の確認をお願いする','BOOK制作を始める前に、主人公ご本人の承諾が必要です。')}
    ${actions(button('確認リンクを作る（模擬）','consent-pending'),button('制作する人に戻る','production-role',true))}`,
  'consent-pending': () => `${title('ご本人の承諾を待っています','承諾の確認後、制作へ進めます。')}
    ${actions(button('ご本人の承諾が確認できた場合を再現','consent-confirmed'),button('制作する人に戻る','production-role',true))}`,
  start: () => `${title('BOOK制作をはじめる','制作を始める操作をした日から1年間、制作できます。')}
    ${actions(button('このBOOKの制作を始める','begin-production'),button('あとで始める','book',true))}`,
  trial: () => `${title('無料の3問で語ったことを、本編に引き継ぎますか？')}
    <p>引き継ぐと「幼い頃」に収録され、同じ内容を語り直さずに進めます。</p>
    ${actions(button('引き継ぐ','carry-trial'),button('引き継がない','skip-trial',true))}`,
  interview: () => `${title('聞き取りの日程を相談する','電話やオンラインで、担当者がお話を伺います。')}
    <form class="stack" data-form="interview">
      <label>ご希望の時間帯（任意）<input name="availability" maxlength="100" placeholder="例 平日の午後"></label>
      ${actions(submit('日程相談を申し込む（模擬）'))}
    </form>`,
  'interview-pending': () => `${title('日程相談を受け付けました','担当者からのご案内で日時を調整します。制作期間は初回の聞き取り実施日から始まります。')}`,
  book: () => `${title(`${protectedName()}さんの人生の物語`)}
    ${state.trialCarried ? '<p role="status">無料3問の語りを3件、引き継ぎました。</p>' : ''}
    ${state.productionStarted
      ? actions(button('人生を語る','story'),button('質問と収録内容','questions',true),button('BOOKを仕上げる','finish',true))
      : actions(button('制作開始の確認へ','start'))}`,
  questions: () => `${title('質問と収録内容')}<p>お名前をフルネームで教えてください。</p>${actions(button('この質問に答える','story'),button('制作ホームへ','book',true))}`,
  finish: () => `${title('BOOKを仕上げる','語りがたまったら、収録内容と表紙を確認して完成へ進めます。')}${actions(button('制作ホームへ','book',true))}`,
  story: () => `${title('お名前をフルネームで教えてください。')}
    <form class="stack" data-form="story">
      <label>文章で語る<textarea name="story" maxlength="1000" required></textarea></label>
      ${actions(submit('最初の語りを保存する'),button('制作ホームへ','book',true))}
    </form>`,
  saved: () => `${title('最初の語りを保存しました','制作ホームから、いつでも続きを始められます。')}
    ${actions(button('制作ホームへ','book'))}`,
};

function giftCard() {
  return `<div class="gift-note"><img class="gift-photo" src="./family.jpg" alt=""><strong>${escape(state.sender)}さんから</strong><p>${escape(state.message || 'これまでの歩みを、一冊のBOOKに。')}</p></div>`;
}

function updateForm(form) {
  if (form.dataset.form === 'plan') {
    const other = form.elements.person ? form.elements.person.value !== 'self' : form.elements.relation.value !== 'ご本人';
    form.querySelector('#purchase-kind').hidden = !other;
    if (form.elements.edition) {
      const amount = catalog[form.elements.edition.value].amount + (form.elements.support.checked ? catalog.interview.amount : 0);
      form.querySelector('#estimate').textContent = `お見積もり（税込） ${yen(amount)}`;
    }
  }
  if (form.dataset.form === 'contact' && form.elements.role) {
    const company = form.elements.role.value === 'company';
    form.querySelector('#company-field').hidden = !company;
    form.elements.company.disabled = !company;
  }
}

function go(next) {
  step = next;
  const recipientScreen = state.purchase === 'gift' && !['plan','contact','review','payment','paid','gift-later','gift-compose','gift-send','bank-pending'].includes(step);
  const showSummary = ['contact','review','payment','bank-pending','paid','gift-later'].includes(step);
  app.innerHTML = (step !== 'entry' && !recipientScreen ? `<nav class="breadcrumb" aria-label="入口">
    <a href="./">${entries[state.entry]}</a></nav>` : '') +
    `<div class="${showSummary ? 'layout' : ''}"><section class="panel">${screens[step]()}</section>
      ${showSummary ? `<aside class="summary" aria-label="申込みの概要"><h2>選択内容</h2>
        <p>${catalog[state.edition].name}${state.support ? ' ＋ 聞き取り・制作サポート' : ''}</p>
        <strong>${yen(price())}（税込）</strong></aside>` : ''}</div>`;
  const form = app.querySelector('form');
  if (form) updateForm(form);
  window.scrollTo(0,0);
  app.querySelector('h1')?.focus({preventScroll:true});
}

app.addEventListener('input', event => {
  if (event.target.form) updateForm(event.target.form);
});
function afterAuthentication() {
  if (state.support) { go('interview'); return; }
  go(state.purchase === 'assisted' && !state.subjectHandoff ? 'production-role' : 'start');
}

function authAction(action) {
  switch (action) {
    case 'activate':
      if (state.entry === 'family' && state.purchase !== 'gift') {
        state.accountKind = 'existing';
        afterAuthentication();
      } else go('activation');
      return true;
    case 'authenticate-subject':
      state.subjectHandoff = true;
      state.authEmail = '';
      state.displayName = '';
      go('activation');
      return true;
    case 'auth-line':
      state.authMethod = 'LINE';
      go('auth-result');
      return true;
    case 'auth-email':
      state.authMethod = 'メール';
      state.authEmail ??= state.purchase === 'gift' ? '' : state.email || '';
      go('email-auth');
      return true;
    case 'existing-account':
      state.accountKind = 'existing';
      afterAuthentication();
      return true;
    case 'consent-confirmed':
      go('start');
      return true;
    case 'begin-production':
      if (fixtures.get('trial') === '1' && state.accountKind === 'existing' &&
          (state.purchase !== 'assisted' || state.subjectHandoff)) go('trial');
      else { state.productionStarted = true; go('book'); }
      return true;
    case 'carry-trial':
    case 'skip-trial':
      state.trialCarried = action === 'carry-trial';
      state.productionStarted = true;
      go('book');
      return true;
    default:
      return false;
  }
}

app.addEventListener('click', event => {
  const trigger = event.target.closest('button');
  if (!trigger) return;
  if (trigger.dataset.entry) begin(trigger.dataset.entry);
  const action = trigger.dataset.action;
  if (action === 'fill-sample') {
    const fields = trigger.form.elements;
    fields.contact.value = '紡木 誠';
    fields.kana.value = 'つむぎ まこと';
    fields.email.value = 'sample@example.test';
    fields.company.value = '見本商事';
    if (fields.subject) fields.subject.value = state.relation === '母' ? people.mother : people.parent;
  } else if (action && !authAction(action) && screens[action]) go(action);
});
app.addEventListener('submit', event => {
  const form = event.target;
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  switch (form.dataset.form) {
    case 'plan': {
      const self = fields.person ? fields.person === 'self' : fields.relation === 'ご本人';
      state = {...state,...fields,purchase:self ? 'self' : fields.purchase, support:state.entry === 'individual' ? state.support : fields.support === 'on'};
      go('contact');
      break;
    }
    case 'contact':
      state = {...state,...fields};
      go('review');
      break;
    case 'review':
      go(state.entry === 'individual' ? 'bank-pending' : 'payment');
      break;
    case 'gift':
      state = {...state,...fields};
      go('gift-send');
      break;
    case 'email':
      state.authEmail = fields.authEmail;
      go('email-code');
      break;
    case 'code':
      go('auth-result');
      break;
    case 'profile':
      state.accountKind = 'new';
      state.displayName = fields.displayName;
      afterAuthentication();
      break;
    case 'interview':
      go('interview-pending');
      break;
    case 'story':
      go('saved');
      break;
  }
});
go('entry');
