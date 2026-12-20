import { previousLandingPurchase } from '../lib/landingPurchase.js';
import MobileHome from './MobileHome.jsx';
import { bookPrices, yen } from './bookPrices.js';
import { interviews } from './published-interviews.js';
import React, { useState } from 'react';
import HpWordmark from '../HpWordmark.jsx';
import './home-journey-review.css';

const home = document.getElementById('release-note') ? window.location.origin : 'https://www.tateito-yokoito.jp';
const trial = home + '/?guest_trial=1';
const demo = home + '/demo';
const productImage = '/site/hp-renewal/review/book-softcover.jpg';

function TrialLink() {
  return <a className="hjr-primary" href={trial}>無料の3問を試す <span aria-hidden="true">→</span></a>;
}

const invitation = '子どもの頃の話、今度聞かせてほしいな。声でも文字でも答えられる無料の質問が3つあるよ。今度一緒にやってみない？';
const shareText = invitation + '\n' + trial;
const lineShare = 'https://line.me/R/msg/text/?' + encodeURIComponent(shareText);

function SendToFamily({ label = '無料の3問を家族に送る' }) {
  const [copyState, setCopyState] = useState('idle');

  async function copyInvitation() {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  }

  return <details className="hjr-share" onToggle={event => {
    if (!event.currentTarget.open) setCopyState('idle');
  }}>
    <summary>{label}</summary>
    <div>
      <p>LINEでは、次の文面を添えて送れます。</p>
      <p className="hjr-invitation">{copyState === 'manual' ? shareText : invitation}</p>
      <a href={lineShare} target="_blank" rel="noreferrer">LINEを開く</a>
      <button type="button" onClick={copyInvitation}>文面とURLをコピー</button>
      <p role="status">
        {copyState === 'copied' && '文面とURLをコピーしました。'}
        {copyState === 'manual' && '上の文面とURLを選択してコピーしてください。'}
      </p>
    </div>
  </details>;
}

const buy = home + '/?app=1&entry=purchase';
const giftUrl = buy + '&purchase_for=gift';
const login = home + '/login';
const refund = home + '/legal/refunds/';

function Sample() {
  const [page, setPage] = useState(null);
  const player = React.useRef(null);
  const excerpt = React.useRef(false);
  const [playing, setPlaying] = useState(false);
  function previewVoice() {
    const audio = player.current;
    if (playing) {
      audio.pause();
      return;
    }
    if (audio.currentTime > 0) audio.currentTime = 0;
    excerpt.current = true;
    audio.play().catch(() => { excerpt.current = false; });
  }
  const pages = [
    ['/assets/book-sample-page-57-no-qr.jpg', '問いと、家族の写真'],
    ['/assets/book-sample-page-58.jpg', '本人の言葉を綴ったページ'],
  ];
  return <section id="sample" className={'pair hjr-wrap space' + (playing ? ' narrating' : '')}>
    <div>
      <small>たて糸∞よこ糸BOOK</small>
      <h2>声が、本になる。</h2>
      <p>幼い頃の写真の隣に、今、家族に伝えたいこと。<br/>どんな声で、どこで言葉を探したのか。<br/>Webブックなら、その間も一緒に残せます。</p>
      <button type="button" className="voice-start" onClick={previewVoice}>
        <span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span>
        {playing ? '一時停止' : '本人の声を聴く（冒頭20秒）'}
      </button>
      <p className="voice-hint">下のプレーヤーで続きを聴けます（約1分40秒）。</p>
      <audio ref={player} onPlaying={()=>setPlaying(true)}
        onPause={()=>{setPlaying(false); excerpt.current=false;}}
        onSeeking={e=>{if (e.currentTarget.currentTime > 0.5) excerpt.current=false;}}
        onTimeUpdate={({currentTarget: audio})=>{
          if (excerpt.current && audio.currentTime >= 20) {
            excerpt.current = false;
            audio.pause();
            audio.currentTime = 20;
          }
        }}
        controls preload="metadata" aria-label="家族への想いについての本人の語り" src="/assets/book-sample-week3-4-100s.mp3"/>
      <a className="line" href="#book">BOOKの商品・料金を見る →</a>
    </div>
    <div className="folio">
      <blockquote><span>「じゃあ、すぐ調べよう」</span>と言って、<br/>辞書を出して一緒に調べてくれた。<cite>─ 本文より</cite></blockquote>
      <div className="spread">{pages.map(([src,alt],i)=>
        <button key={src} onClick={()=>setPage(i)} aria-label={alt+'を拡大'}><span className="leaf"><img src={src} alt={alt}/></span></button>)}</div>
      <figcaption><span>横にスワイプ・</span>タップでページを拡大</figcaption>
    </div>
    {page !== null && <dialog ref={el=>{if(el && !el.open) el.showModal()}} onClose={()=>setPage(null)} aria-label="見開きの拡大">
      <button onClick={()=>setPage(null)}>閉じる ×</button>
      <span className="leaf"><img src={pages[page][0]} alt={pages[page][1]}/></span>
    </dialog>}
  </section>
}

function Gallery({ label, children, voices = false }) {
  const track = React.useRef(null);
  const [index, setIndex] = useState(0);
  const count = children.length;
  function step() {
    const [a,b] = track.current.children;
    return b ? b.offsetLeft - a.offsetLeft : a.offsetWidth;
  }
  function move(next) {
    track.current.scrollTo({ left: next * step(), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  return <div className={'hjr-gallery ' + (voices ? 'voices' : 'screens')} role="region" aria-label={label}>
    <div className="hjr-track" ref={track} tabIndex={0} aria-label={label+'を横にスクロール'}
      onScroll={e=>setIndex(Math.min(count-1,Math.max(0,Math.round(e.currentTarget.scrollLeft/step()))))}
      onKeyDown={e=>{
        if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
          e.preventDefault();
          move(index+(e.key==='ArrowRight'?1:-1));
        }
      }}>{children}</div>
    {count > 1 && <div className="hjr-controls">
      <button disabled={!index} aria-label={label+'の前へ'} onClick={()=>move(index-1)}>←</button>
      <span aria-live="polite">{index+1} / {count}</span>
      <button disabled={index===count-1} aria-label={label+'の次へ'} onClick={()=>move(index+1)}>→</button>
    </div>}
  </div>;
}

function Screens({ family=false }) {
  const slides = family ? [
    ['/site/hp-renewal/review/near.png','家系図で家族を選ぶ'],
    ['/site/hp-renewal/review/shelf.png','本棚からWebブックを開く'],
    ['/site/hp-renewal/review/rings.png','年輪に新しい語りを重ねる'],
    ['/site/hp-renewal/review/person.png','記録で写真を見返す'],
    ['/site/hp-renewal/review/timeline.png','年表で出来事を振り返る'],
    ['/site/hp-renewal/review/ancestors.png','ご先祖をたどる'],
    ['/site/hp-renewal/review/all.png','家系図全体を見渡す'],
  ] : [
    ['/site/hp-renewal/review/answer.png','無料の3問を始める'],
    ['/site/hp-renewal/review/question.png','質問に声で答える'],
    ['/site/hp-renewal/review/write.png','文字で答える'],
  ];
  return <Gallery label={family?'家族アプリ':'無料体験'}>
    {slides.map(([file,title])=><figure key={file}>
      <img loading="lazy" src={file} alt={title+'画面'}/>
      <figcaption>{title}</figcaption>
    </figure>)}
  </Gallery>;
}

function Voices() {
  if (!interviews.length) return null;
  return <section className="hjr-wrap space hjr-interviews" id="voices">
    <h2>利用者の声</h2>
    <Gallery label="利用者の声" voices>
      {interviews.map(({id,theme,name,age,role,portrait,title,text})=><article key={id}>
        {theme && <small>{theme}</small>}
        <h3>{title}</h3>
        <p>{text}</p>
        <footer>
          {portrait ? <img loading="lazy" src={portrait} alt=""/> :
            <svg viewBox="0 0 64 64" aria-hidden="true">
              <circle cx="32" cy="32" r="32" fill="#e5e9de"/>
              <path fill="#97a58e" d="M8 54Q10 44 22 41Q27 39 26 35C16 26 20 12 32 12S48 26 38 35Q37 39 42 41Q54 44 56 54V64H8Z"/>
            </svg>}
          <div><b>{name} さん</b><span>{age}{role && '　'+role}</span></div>
        </footer>
      </article>)}
    </Gallery>
  </section>;
}

function GiftTerms() {
  return <>対象ギフトのBOOK代金は、まだ贈っていない場合はお支払い日から<strong>3か月以内</strong>、その間に贈った場合は贈呈日から<strong>45日以内</strong>に返金をお申し出いただけます。いずれも完成確定前に限ります。おまかせプラン料は別条件です。</>;
}

function Pricing() {
  return <section id="book" className="space hjr-wrap">
    <h2>BOOKの商品と料金</h2>
    <h3>01　冊子を選ぶ</h3>
    <div className="included">
      <b>どちらのBOOKにも含まれるもの</b>
      <ul>
        <li>紙の本 1冊（国内送料込み）</li>
        <li>本人の声を聴けるWebブック</li>
        <li>人生を振り返る質問と、AIによる文章編集のサポート</li>
        <li>冊子に写真を、Webブックには写真や動画も</li>
      </ul>
      <p>完成したWebブックは無料の家族アプリの本棚から開けます。完成後も、年輪に語りを、記録に写真を追加できます。</p>
    </div>
    <dl className="book-facts">
      <div><dt>冊子</dt><dd>B5判（182 × 257 mm）。語りの長さや写真の量でページ数は変わります。<br/>サンプル原稿では語り21本で100ページ。</dd></div>
      <div><dt>制作期間</dt><dd>制作開始から1年間。おまかせプランは初回の聞き取り実施日から数えます。</dd></div>
      <div><dt>お届け</dt><dd>内容確定後、通常約1か月。製本・配送状況により前後します。</dd></div>
    </dl>
    <product-comparison-media />
    <div className="plans">
      <div>
        <b>スタンダード</b>
        <p>軽やかで、手に取りやすい一冊。</p>
        <span className="binding">上質なソフトカバー</span>
        <span className="finish">表紙は4色
          <span className="swatches" role="img" aria-label="アイボリー、ダスティローズ、セージグリーン、ネイビー">
            {['#e7dfd0','#c99299','#818e72','#273c5f'].map(color=><i key={color} style={{backgroundColor:color}} />)}
          </span>
        </span>
        <span><strong>{yen(bookPrices.standard)}</strong>円<span className="tax">税込</span></span>
      </div>
      <div>
        <b>プレミアム</b>
        <p>想いをのせる、特別な装い。</p>
        <span className="binding">布貼り上製本</span>
        <span className="finish">箔押し</span>
        <span><strong>{yen(bookPrices.premium)}</strong>円<span className="tax">税込</span></span>
      </div>
    </div>
    <h3>02　進め方を選ぶ</h3>
    <div className="method"><b>ご自身やご家族で制作</b><b>追加料金なし</b></div>
    <section id="omakase" aria-labelledby="omakase-title">
      <div className="method"><b id="omakase-title">おまかせプラン</b><b>＋{yen(bookPrices.support)}円（税込）</b></div>
      <p>人生インタビューから、写真の挿入、BOOKの仕上げまでスタッフにお任せいただけます。スマホの操作は最小限で済みます。</p>
      <p>まずはご自身で始めて、制作の途中からでも追加できます。</p>
      <details>
        <summary>詳しい進め方とサービス内容</summary>
        <ol>
          <li><b>お申し込み・お電話でのご相談</b>お申し込み後、スタッフが約5分のお電話でご希望を伺い、進め方をご案内します。</li>
          <li><b>人生インタビュー</b>電話やオンラインで、思い出やご家族への想いを伺います。60〜120分程度、1〜2回を目安に、ご本人のペースに合わせて進めます。対面をご希望の場合は、交通費や会場費が別途かかることがあります。</li>
          <li><b>原稿づくりと写真の挿入</b>お話をもとにAIを活用して原稿を作り、スタッフが文章を確認・調整します。思い出の写真を添えて、一冊に仕上げます。</li>
          <li><b>完成前のご確認</b>アプリまたはPDFで、文章や写真をご確認いただきます。</li>
          <li><b>冊子とWebブックのお届け</b>完成したWebブックは、家族アプリの本棚からもお楽しみいただけます。</li>
        </ol>
        <p>スタンダード、プレミアムのどちらでもご利用いただけます。制作中はご自身でもアプリから語りや写真を追加・編集できます。</p>
        <p>対象ギフトはインタビュー後も、保証期間内で完成確定前ならBOOK代金の返金を申し出られます。おまかせプラン料には別の条件があります。</p>
        <a className="line" href={refund}>キャンセル・返金条件を確認する →</a>
      </details>
      <a className="line" href={home+'/support-consultation/'}>おまかせプランを無料で相談する →</a>
    </section>
    <table className="totals"><caption>冊子と制作方法を合わせた料金（税込）</caption>
      <thead><tr><th scope="col">制作方法</th><th scope="col">スタンダード</th><th scope="col">プレミアム</th></tr></thead>
      <tbody><tr><th scope="row">ご自身・ご家族</th><td>{yen(bookPrices.standard)}円</td><td>{yen(bookPrices.premium)}円</td></tr>
        <tr><th scope="row">おまかせ</th><td>{yen(bookPrices.standard + bookPrices.support)}円</td><td>{yen(bookPrices.premium + bookPrices.support)}円</td></tr></tbody>
    </table>
    <div className="gift-terms"><b>ギフトを贈る方へ｜返金保証</b><p><GiftTerms/></p></div>
    <div className="hjr-actions"><a className="hjr-primary" href={giftUrl}>ギフト用の購入へ →</a><a className="outline" href={buy}>本人用の購入へ →</a></div>
    <details id="guarantee"><summary>対象ギフトの返金保証について</summary>
      <p>贈呈のない代理制作では、ご本人の了承を得て制作を始めた日が贈呈日に相当します。</p>
      <p>同じ主人公につき1回、購入時の追加冊子を含む実際にお支払いのBOOK代金が対象です。本人用は対象外です。おまかせプラン料は、日程未確定の場合、または初回インタビュー予定日の前日中（日本時間）までのお申し出が返金対象です。すでに発生した実費を差し引く場合があります。</p>
      <a className="line" href={refund}>キャンセル・返金ポリシー →</a>
    </details>
  </section>
}

const faq = [
  ['親に、どう切り出せばいいですか？','「この写真、どこで撮ったの？」と、一枚の写真を一緒に見るところから。無料の3問だけを送って、やってみたいか聞くこともできます。'],
  ['スマホが苦手でも、最後まで作れますか？','ご本人の了承を得て、ご家族のスマホで一緒に進められます。インタビューや写真の挿入、仕上げをスタッフに任せられる「おまかせプラン」は、制作途中でも追加できます。'],
  ['全部の質問に、長く答える必要はありますか？','話しやすい問いから、一言でも。答えにくい問いは飛ばし、文字や写真で残すこともできます。'],
  ['無料の3問は、本編に引き継げますか？','購入時に引き継げます。体験だけならお名前や連絡先、カードの登録は不要です。自動で課金されることもありません。'],
  ['制作期間と、冊子のお届け時期は？','制作開始から1年間です。おまかせプランの場合は初回の聞き取り実施日から数えます。冊子は内容の確定後、通常1か月程度でお届けします。'],
  ['語りや写真は誰に見えますか？','家族に見せない語りを選べます。ただし、制作サポーターには制作のために語りや写真が表示されます。依頼する前にご本人と共有範囲をご確認ください。'],
  ['追加の冊子はいくらですか？','1冊あたりスタンダードは5,000円、プレミアムは35,000円です（いずれも税込）。追加冊子はあとからでも注文できます。']
];

const mobileLayout = window.matchMedia('(max-width: 600px)');
function subscribeLayout(update) {
  mobileLayout.addEventListener('change', update);
  return () => mobileLayout.removeEventListener('change', update);
}

export default function HomeJourneyReview() {
  const mobile = React.useSyncExternalStore(subscribeLayout, () => mobileLayout.matches);
  // Keep the quote mounted across the 600px breakpoint, but not across visits.
  const [previous] = useState(previousLandingPurchase);
  const [gift, setGift] = useState(previous?.purchaseFor !== 'self');
  const [edition, setEdition] = useState(previous?.edition ?? 'standard');
  const [method, setMethod] = useState(previous?.productionMethod ?? 'self_or_family');
  if (mobile) return <MobileHome Voices={Voices} GiftTerms={GiftTerms} invitation={invitation}
    selection={{ gift, setGift, edition, setEdition, method, setMethod }} />;

  return <div className="hjr" id="top">
    <header className="hjr-wrap hjr-header">
      <a href="#top"><HpWordmark/></a>
      <nav><a href="#sample">BOOK見本</a><a href="#book">商品・料金</a><a href="#family-app">家族アプリ</a><a href="#faq">よくある質問</a><a href={login}>ログイン</a></nav>
    </header>
    <main>
      <section className="hjr-hero hjr-wrap">
        <div><small>家族の人生を、家族のチカラに。</small>
          <h1>家族でも知らない、<br/>人生がある。</h1>
          <p className="lead">今の私と同じ年に、親は何を夢見ていた？<br/>親しか知らない、祖父母のこと。<br/>子どもにまだ話していない、自分のこと。</p>
        </div>
        <img src={productImage} alt="たて糸∞よこ糸BOOKの冊子と声が聴けるWebブック" width="1536" height="1024"/>
        <div>
          <p>スマホに届く質問に答えて、一冊の本と、声が聴けるWebブックに。完成した物語は家系図にもつながります。</p>
          <div className="hjr-actions">
            <div className="hjr-trial">
              <TrialLink/>
              <p className="hjr-help">登録不要・自動課金なし</p>
            </div>
            <div className="hjr-cost"><a href="#book" className="line">BOOKの商品・料金を見る →</a>
              <p>{yen(bookPrices.standard)}円（税込）〜</p>
            </div>
          </div>
        </div>
      </section>
      <section className="pair hjr-wrap space empathy">
        <div className="album-detail">
          <div className="album-hands"><img src="/site/book-lp/pages.jpg" alt="開いたアルバムの一枚を指さす手元" loading="lazy"/></div>
          <div className="album-print"><img src="/site/book-lp/yard.jpg" alt="家の前で子どもたちと並んだ白黒写真" loading="lazy"/></div>
        </div>
        <div><h2>写真は、残る。<br/>想いはどうだろう。</h2>
          <p>この写真を撮った日のことを、<br/>今、誰が覚えているだろう。</p>
          <p>そして、自分が親になった日のこと。<br/>人生の途中だから、残しておきたいことがある。</p></div>
      </section>
      <section className="origin">
        <div className="pair hjr-wrap space">
          <h2>聞きたいことは、<br/>いなくなってから、<br/>いくつも出てくる。</h2>
          <img src={'/site/hp-story-preview/family-history-blank.jpg'} loading="lazy" alt="祖父が残した家紋と白紙の見開き"/>
          <div><p>祖父が残した、一冊の「わが家の歴史」。<br/>最初のページには、家紋が貼られていました。<br/>その先は、すべて白紙でした。</p>
          <p>何を書こうとしていたのだろう。<br/>どんな人生を歩んできたのだろう。<br/>何を、私たちに伝えたかったのだろう。</p>
          <p>もう、聞くことはできません。</p>
          <footer>たて糸∞よこ糸 創業者　菅原英俊</footer></div>
        </div>
      </section>
      <section className="hope space">
        <div className="hjr-wrap">
          <h2>でも、今ならまだ、<br/>聞けることがある。</h2>
          <div className="conversation">
            <p>「お父さん、<wbr/>今いちばんの楽しみは？」</p>
            <p>「お母さんの育った家って、<wbr/>どんな家？」</p>
          </div>
          <p className="invitation">こうした話をするきっかけに、<br/>無料の3問を送ってみませんか。</p>
          <SendToFamily label="無料の3問を親に送る"/>
          <a className="line" href="#parent-gift">親にBOOKを贈る方法を見る ↓</a>
        </div>
      </section>
      <Sample/>
      <section className="hjr-wrap pair reading">
        <img src="/site/lifestyle.jpg" loading="lazy" alt="親子で一冊の本を開き、ページを一緒に眺める様子"/>
        <div><h2>いつか、孫が<br/>あなたの声を聴く。</h2>
          <p>「おじいちゃんも、子どもの頃はそうだったの？」</p>
          <p>一緒にページをめくって、写真を指さして。<br/>本の中の思い出が、今日の家族の会話になります。</p>
        </div>
      </section>
      <section className="making" id="try-book">
        <div className="pair hjr-wrap space">
          <Screens/>
          <div><h2>最初は、一言から。</h2>
            <p>「あなたの好きなことや、日々の楽しみについて教えてください。」</p>
            <ol><li>スマホに届く質問に、声か文字で答えます。</li><li>整った文章を読み返し、好きな写真を添えます。</li><li>専用の制作画面で仕上がりを確認したら、紙の本とWebブックが完成します。</li></ol>
            <TrialLink/><p className="hjr-help">試した語りは購入時に引き継げます。</p>
          </div>
        </div>
      </section>
      <section className="pair hjr-wrap space interview-intro">
        <div>
          <small>おまかせプラン</small>
          <h2>聞いてくれる人がいると、<br/>もっと話せることがある。</h2>
          <p>スマホの操作が苦手でも、何から話せばいいかわからなくても。電話やオンラインで、専門スタッフがゆっくりお話を伺います。</p>
          <p>写真を添えて、原稿を整え、一冊の本に仕上げるところまでお任せいただけます。</p>
          <a className="line" href="#omakase" onClick={()=>{document.querySelector('#omakase details').open=true}}>おまかせプランの進め方と料金を見る →</a>
        </div>
        <aside>
          <figure>
            <img loading="lazy" src="/site/book-lp/interview.jpg" alt="アルバムを開いて笑顔で話す男性"/>
          </figure>
          <small>インタビューの一例</small>
          <p>「お父さまは、どんな方でしたか？」</p>
          <p>「口数の少ない人でね。でも、日曜になると自転車の後ろに私を乗せてくれて……」</p>
          <p>「お二人で、どこへ行ったんですか？」</p>
        </aside>
      </section>
      <section id="family-app" className="pair hjr-wrap space">
        <div><small>BOOKとつながる、無料の家族アプリ</small>
          <h2>一冊の本から、<br/>家族の物語が育っていく。</h2>
          <p className="legacy">お父さんの人生が、一冊に。<br/>その一冊が、わが家の歴史の一部に。</p>
          <p>家系図でお父さんの顔を選ぶと、その人のページへ。本棚には、声が聴けるWebブックが並びます。</p>
          <figure className="hjr-web"><img loading="lazy" src={'/site/hp-story-preview/web-book-user.png'} alt="冊子のQRから開いたWebブック"/></figure>
          <p>お母さんが見つけた祖父母の写真も、子どもが生まれた日のことも。年表に出来事を、年輪に新しい語りを重ねて、わが家の歴史は続いていきます。</p>
        </div>
        <Screens family/>
      </section>
      <section className="hjr-roots" aria-labelledby="roots-title" id="roots">
        <div className="hjr-wrap space">
          <h2 id="roots-title">あなたは、<br/>どれだけの人生の<br/>先にいるのだろう。</h2>
          <figure>
            <img loading="lazy" src="/site/book-lp/roots.jpg" alt="卓上に広げた、いくつもの時代の家族写真"/>
          </figure>
          <div className="roots-story">
            <p>「じゃあ、すぐ調べよう」</p>
            <p>あの日、母と一緒に引いた辞書。<br/>調べた言葉は、もう忘れても、<br/>一緒に考えてくれたことは覚えている。</p>
            <p>わが子の「どうして？」に、<br/>ふと、母と同じ言葉が口をつく。</p>
            <p>父にも、母にも、知らなかった人生がある。<br/>その父にも、その母にも。</p>
            <p>家族の歩みをたどると、<br/>すでに受け取っていたものに気づく。<br/>まるで、後ろに大きな応援団がいるように。</p>
            <p>そのチカラを、今度は子どもや孫へ。</p>
            <strong>家族の人生を、家族のチカラに。</strong>
          </div>
        </div>
      </section>
      <section className="ways space">
        <div className="hjr-wrap"><h2>誰の人生を、残しますか。</h2>
          <div className="pair">
            <article id="parent-gift"><img src={'/site/hp-story-preview/present-mother-daughter.png'} loading="lazy" alt="母と娘のひととき"/>
              <h3>親に贈りたい。<br/>でも、やってくれるかな。</h3>
              <p><strong>贈るのは、親の人生を一冊にする機会です。</strong></p>
              <p>親御さんのスマホで始めるなら、購入完了画面の「受取リンク」をコピーして、LINEなどで送ります。</p>
              <p>あなたのスマホで一緒に進めるなら、親御さんの登録は不要です。</p>
              <dl className="concerns">
                <dt>興味を持ってくれるかな？</dt><dd>まずは無料の3問を送って、親子で一緒に試せます。</dd>
                <dt>スマホの操作が心配です。</dt><dd>ご家族が聞き手になることも、<a href="#omakase">おまかせプラン</a>でスタッフに頼むこともできます。</dd>
                <dt>贈っても使ってもらえなかったら？</dt><dd><GiftTerms/></dd>
              </dl>
              <a href="#guarantee" className="line" onClick={()=>{document.getElementById('guarantee').open=true}}>対象ギフトの返金保証を見る</a>
              <a href={giftUrl} className="hjr-primary">親にBOOKを贈る →</a>
              <SendToFamily/>
            </article>
            <article><img src="/site/hp-renewal/hero-woman-remembering.png" loading="lazy" alt="自分の歩みを振り返るひととき"/>
              <h3>今の自分だから、<br/>残せることがある。</h3><p>子どもが生まれた日の喜びも、仕事を一区切りした今の気持ちも。いつか子どもや孫に話したいことを、自分のペースで。</p>
              <a href={buy} className="hjr-primary">自分のBOOKをつくる →</a><a className="line" href={trial}>まずは無料で3問試す →</a>
            </article>
          </div>
        </div>
      </section>
      <Pricing/>
      <Voices/>
      <section className="making" id="free"><div className="pair hjr-wrap space">
        <img src="/site/book-lp/gather.jpg" alt="こたつを囲んで、家族３人で昔のアルバムをのぞき込む様子" loading="lazy"/>
        <div><h2>一枚の写真から、<br/>家族の会話が始まる。</h2>
          <p>「これ、おじいちゃん？」<br/>「そうそう、この頃はね……」</p>
          <p>そんな何気ない会話の中に、家族の歴史は眠っています。</p>
          <p>家族アプリはBOOKの購入前から無料で使えます。写真に、今日聞いた話を添えてみませんか。</p>
          <div className="hjr-actions"><a href={login} className="outline">無料で家族アプリを始める</a><a href={demo} className="line">登録せずに体験する →</a></div>
        </div></div>
      </section>
      <section className="pair hjr-wrap space founder">
        <div><small>創業者　菅原英俊</small>
          <h2>家族のチカラが、<br/>人生を照らす。</h2>
          <p>かつて、ある方が25歳のときに語った家族への想いを、12年後にご両親にお届けしました。</p>
          <p>「東京に出てから、あまり話もできていなかった。息子を誇りに思う。」</p>
          <p>その言葉を、今も忘れることができません。</p>
        </div>
        <img src={'/site/hp-story-preview/founder-and-son.jpg'} alt="創業者の菅原英俊と息子" loading="lazy"/>
      </section>
      <section className="hjr-wrap space" id="faq"><h2>よくあるご質問</h2>
        {faq.map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        <a href={home+'/contact/?source=hp'} className="line">個人情報の取り扱いや制作について相談する →</a>
      </section>
      <section className="hjr-end space" id="start">
        <h2>聞ける今、聞いておく。<br/>語れる今、残しておく。</h2>
        <div className="hjr-actions"><a href={giftUrl} className="hjr-primary">家族にBOOKを贈る →</a><a href={buy} className="outline">自分のBOOKをつくる →</a></div>
        <a href={trial} className="line">無料の3問を試す →</a><br/><a href="#free">無料の家族アプリから始める</a>
      </section>
    </main>
    <footer className="hjr-wrap hjr-footer"><a href="#top"><HpWordmark/></a><a href="https://saltlight.co.jp/">運営会社</a><a href={home+'/contact/?source=hp'}>お問い合わせ</a><a href={home+'/legal/privacy/'}>プライバシーポリシー</a><a href={home+'/legal/terms/'}>利用規約</a><a href={home+'/legal/commerce/'}>特定商取引法に基づく表記</a></footer>
  </div>;
}
