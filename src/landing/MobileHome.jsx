import React, { useState, useRef, useEffect } from "react";
import { bookPrices, yen } from "./bookPrices.js";
import { landingPurchaseUrl, rememberLandingPurchase } from "../lib/landingPurchase.js";
import "./mobile35.css";

function Gallery({ children, open }) {
  const images = React.Children.toArray(children);
  const [index, setIndex] = useState(0);
  const touch = useRef(null);
  const step = (n) => setIndex((i) => (i + n + images.length) % images.length);
  return (
    <div
      className="gallery"
      onTouchStart={(e) => {
        touch.current = e.touches[0];
      }}
      onTouchEnd={(e) => {
        const a = touch.current,
          b = e.changedTouches[0];
        if (!a || !b) return;
        const dx = b.clientX - a.clientX;
        if (Math.abs(dx) > Math.max(45, Math.abs(b.clientY - a.clientY)))
          step(dx < 0 ? 1 : -1);
      }}
    >
      <div className="showcase">
        <button
          className="arrow"
          aria-label="前の画面"
          onClick={() => step(-1)}
        >
          ←
        </button>
        <button data-zoom="" aria-label="画面を拡大" onClick={open}>
          {images.map((img, i) =>
            React.cloneElement(img, { hidden: i !== index }),
          )}
        </button>
        <button className="arrow" aria-label="次の画面" onClick={() => step(1)}>
          →
        </button>
      </div>
      <div className="paging" aria-live="polite">
        <b>
          {index + 1} / {images.length}
        </b>
        <span>{images[index].props.alt}</span>
      </div>
    </div>
  );
}

export default function MobileHome({ Voices, GiftTerms, invitation, selection }) {
  const { gift, setGift, edition, setEdition, method, setMethod } = selection;
  const [menu, setMenu] = useState(false);
  const [status, setStatus] = useState(""),
    [topic, setTopic] = useState(0);
  const [playing, setPlaying] = useState(false),
    [ready, setReady] = useState(false);
  const [pages, setPages] = useState([]),
    [page, setPage] = useState(0),
    [zoom, setZoom] = useState(false);
  const [ended, setEnded] = useState(false);
  // Native lazy loading can fetch the whole sample while the film is buffering.
  // Release it immediately for scrolling, anchor navigation or a tall viewport.
  const [showSample, setShowSample] = useState(false);
  const sampleStart = useRef(null);
  const loadSample = ready || showSample;
  useEffect(() => {
    if (loadSample) return;
    const reveal = () => setShowSample(true);
    if (window.scrollY || window.location.hash ||
        sampleStart.current.getBoundingClientRect().top <= window.innerHeight) {
      reveal();
      return;
    }
    window.addEventListener("scroll", reveal, { once: true, passive: true });
    window.addEventListener("resize", reveal, { once: true });
    const fallback = window.setTimeout(reveal, 8000);
    return () => {
      window.removeEventListener("scroll", reveal);
      window.removeEventListener("resize", reveal);
      window.clearTimeout(fallback);
    };
  }, [loadSample]);
  const dialog = useRef(null),
    audio = useRef(null),
    video = useRef(null),
    excerpt = useRef(false),
    film = useRef(null);
  const toggle = useRef(null),
    message = useRef(null),
    refund = useRef(null),
    stop = useRef(null),
    repeat = useRef(null);
  const share = invitation + "\n" + window.location.origin + "/?guest_trial=1";
  const order = { purchaseFor: gift ? "gift" : "self", edition, productionMethod: method };
  const total = bookPrices[edition] + (method === "interview_staff" ? bookPrices.support : 0);
  useEffect(() => {
    let active = true;
    // Hold the opening frame until the remaining layers can play without gaps.
    const images = [...film.current.querySelectorAll("img")];
    // The animated background is not included in the six foreground images.
    // Respect the CSS reduced-motion/data rules and tolerate missing artwork.
    const background = getComputedStyle(
      film.current.querySelector(".cloth"),
    ).backgroundImage;
    if (background.startsWith('url("')) {
      const src = background.slice(5, -2);
      // A finished preload is already consumed by the CSS. On a no-store
      // preview another Image would request that same sprite a second time.
      const loaded = [...document.querySelectorAll('link[rel="preload"][data-loaded]')]
        .some((link) => link.href === src);
      if (!loaded) {
        const curtain = new Image();
        curtain.src = src;
        images.push(curtain);
      }
    }
    const voicePlayer = audio.current;
    const comparisonPlayer = video.current;
    Promise.allSettled(images.map((i) => i.decode())).then(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
      voicePlayer.pause();
      comparisonPlayer.pause();
    };
  }, []);
  useEffect(() => {
    if (!menu) return;
    function close(e) {
      if (!toggle.current?.contains(e.target)) setMenu(false);
    }
    function key(e) {
      if (e.key === "Escape") {
        setMenu(false);
        toggle.current?.focus();
      }
    }
    document.addEventListener("click", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(share);
      setStatus("コピーしました。");
    } catch {
      message.current.focus();
      message.current.select();
      setStatus("選択した文面をコピーしてください。");
    }
  }
  function listen() {
    const a = audio.current;
    if (!a.paused) {
      a.pause();
      return;
    }
    a.currentTime = 0;
    excerpt.current = true;
    a.play().catch(() => {
      excerpt.current = false;
      setPlaying(false);
    });
  }
  function open(e) {
    const imgs = [
      ...e.currentTarget.parentNode.querySelectorAll("img:not([hidden])"),
    ];
    setPages(imgs.map(({ src, alt }) => ({ src, alt })));
    setPage(imgs.indexOf(e.currentTarget.querySelector("img:not([hidden])")));
    setZoom(false);
    dialog.current.showModal();
    dialog.current.scrollTo(0, 0);
  }
  function restart() {
    setEnded(false);
    stop.current.checked = matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    stop.current.focus({ preventScroll: true });
  }
  return (
    <div className="mobile35">
      <header className="hjr-header" id="top">
        <a href="#top" className="brand">
          <img
            width="362"
            height="104"
            src="/site/mobile-v35/logo-b67e664308.png"
            alt="たて糸∞よこ糸"
          />
          <span>声ものこる、人生史</span>
        </a>
        <a href="/login">ログイン</a>
        <button
          id="toggle"
          aria-label="メニュー"
          aria-controls="menu"
          ref={toggle}
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        ></button>
        <nav hidden={!menu} id="menu">
          <a href="#sample">声を聴く・本を開く</a>
          <a href="#who">親に贈る・自分で残す</a>
          <a href="#how">本のつくり方</a>
          <a href="#family">無料の家族アプリ</a>
          <a href="#book">実物動画・料金</a>
          <a href="#free">無料の3問</a>
          <a href="#story">創業のきっかけ</a>
          <a href="#faq">よくある質問</a>
        </nav>
      </header>
      <main>
        <input
          className="switch"
          type="checkbox"
          id="stop"
          ref={stop}
          disabled={ended}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.click();
          }}
          aria-label="映像の一時停止・再開"
        />
        <input
          className="switch"
          type="checkbox"
          id="repeat"
          ref={repeat}
          disabled={!ended}
          onChange={restart}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.click();
          }}
          aria-label="もう一度見る"
        />
        <figure
          ref={film}
          className={ready ? "" : "waiting"}
          onAnimationEnd={(e) => {
            if (e.target.id === "line") {
              const focused = document.activeElement === stop.current;
              setEnded(true);
              if (focused)
                requestAnimationFrame(() =>
                  repeat.current?.focus({ preventScroll: true }),
                );
            }
          }}
          aria-label="家族の記憶をたどる短編"
        >
          <img
            width="900"
            height="1125"
            fetchpriority="high"
            src="/site/mobile-v35/opening-d5827282f9.webp"
            alt="あと何回、父と、母と、話せるだろう。"
          />
          <img
            width="900"
            height="1125"
            src="/site/mobile-v35/birthday-bedda401ba.webp"
            alt="あの日の母は、今の私より、若かった。"
          />
          <img
            width="936"
            height="1053"
            src="/site/mobile-v35/film-17cc1191b2.webp"
            alt="父と母にしか語れない。我が家の歴史。"
          />
          <img
            width="900"
            height="1125"
            src="/site/mobile-v35/room-f959cc59e1.webp"
            alt=""
          />
          <img
            width="900"
            height="1125"
            src="/site/mobile-v35/transition-5bdc0210b3.webp"
            alt=""
          />
          <img
            width="900"
            height="1125"
            src="/site/mobile-v35/family-8f10c84813.webp"
            alt="私は、家族の歴史の途中にいる。受け取る人生があり、手渡す人生がある。"
          />
          <div className="breeze" aria-hidden="true">
            <div className="cloth"></div>
            <div className="sun"></div>
            <div className="shimmer"></div>
          </div>
          <div id="line"></div>
          <label className="watch" htmlFor="stop" aria-label="一時停止・再生">
            <svg viewBox="0 0 20 20">
              <path className="pause" d="M5 3h3v14H5zm7 0h3v14h-3z" />
              <path className="resume" d="M5 2v16l12-8z" />
            </svg>
          </label>
          <label className="watch repeat" htmlFor="repeat">
            <svg viewBox="0 0 20 20">
              <path d="M3 8a7 7 0 1 1 1 6M3 2v6h6" />
            </svg>
            もう一度見る
          </label>
        </figure>
        <div className="intro">
          <h1>家族の人生を、家族のチカラに。</h1>
          <p>
            スマホに届く質問に答えて、
            <br />
            一冊の本と、声が聴けるWebブックに。
          </p>
          <div className="split">
            <div>
              <a className="btn" href="#sample">
                声と本の見本
              </a>
            </div>
            <div>
              <a className="btn alt" href="#book">
                商品・料金
              </a>
            </div>
          </div>
          <div className="under">
            <small>{yen(bookPrices.standard)}円（税込）〜</small>
            <a href="#free" className="quiet">
              無料の3問を試す →
            </a>
          </div>
        </div>
        <section id="sample" className="sand center">
          <div className="tag">BOOK & WEB BOOK</div>
          <h2>声が、本になる。</h2>
          <img
            ref={sampleStart}
            width="1536"
            height="1024"
            loading="lazy"
            decoding="async"
            className="wide"
            src={loadSample ? "/site/mobile-v35/book-55e8e7c99b.jpg" : undefined}
            alt="写真を表紙にしたBOOKとスマホのWebブック"
          />
          <div className="excerpt">
            <small>ある一冊から　／　4歳の誕生日</small>
            <blockquote>
              「じゃあ、すぐ調べよう」
              <br />
              と言って、辞書を出して
              <br />
              一緒に調べてくれた。
            </blockquote>
            <button className="listen" id="listen" onClick={listen}>
              <span>{playing ? "Ⅱ" : "▶"}</span>{" "}
              {playing ? "一時停止" : "本人の声を聴く（冒頭20秒）"}
            </button>
            <audio
              ref={audio}
              onPlay={() => {
                video.current.pause();
                setPlaying(true);
              }}
              onPause={() => {
                excerpt.current = false;
                setPlaying(false);
              }}
              onTimeUpdate={(e) => {
                if (excerpt.current && e.currentTarget.currentTime >= 20)
                  e.currentTarget.pause();
              }}
              controls
              preload="none"
              aria-label="本人の声を全編聴く"
              src="/site/mobile-v35/voice-62759c232a.mp3"
            ></audio>
            <small>続きを含めて約1分40秒。音が出ます。</small>
          </div>
          <div className="spread">
            <button onClick={open} data-zoom="">
              <img
                width="1438"
                height="1969"
                loading="lazy"
                decoding="async"
                src={loadSample ? "/site/mobile-v35/question-3e83b7f375.jpg" : undefined}
                alt="家族への問いと、4歳の誕生日の写真"
              />
            </button>
            <button onClick={open} data-zoom="">
              <img
                width="1438"
                height="1969"
                loading="lazy"
                decoding="async"
                src={loadSample ? "/site/mobile-v35/answer-f31f7747cb.jpg" : undefined}
                alt="母のことを綴った本文"
              />
            </button>
          </div>
          <small>ページをタップして拡大</small>
          <a className="link" href="#book">
            冊子の実物と料金を見る
          </a>
        </section>
        <img
          width="1400"
          height="933"
          loading="lazy"
          decoding="async"
          src={loadSample ? "/site/mobile-v35/reading-df3d373853.jpg" : undefined}
          alt="親子でページをめくる様子"
        />
        <section id="who">
          <div className="tag">大切な人へ</div>
          <h2>誰の人生を、残しますか。</h2>
          <div className="tabs">
            <button
              data-for="gift"
              aria-pressed={gift}
              onClick={() => setGift(true)}
            >
              親に贈る
            </button>
            <button
              data-for="self"
              aria-pressed={!gift}
              onClick={() => setGift(false)}
            >
              自分で残す
            </button>
          </div>
          <div id="gift" hidden={!gift}>
            <h3>
              「お母さんの子どもの頃の話、
              <br />
              聞かせてくれない？」
            </h3>
            <p>
              親に贈るのは、ご自身の人生を一冊にする時間です。購入後に「受取リンク」をLINEなどで送ると、親御さんのスマホで始められます。
            </p>
            <p>
              親御さんの了承を得て、あなたのスマホで一緒に進めることもできます。その場合、親御さんの登録は不要です。
            </p>
          </div>
          <div id="self" hidden={gift}>
            <h3>
              子どもたちに、
              <br />
              いつか話そうと思っていたこと。
            </h3>
            <p>
              初めて働いた日のこと。子どもを迎えた日のこと。ご自身のペースで、今だから話せる思い出を残せます。
            </p>
          </div>
          <a className="btn" href="#book" id="go">
            {gift ? "親に贈るBOOKを選ぶ" : "自分のBOOKを選ぶ"}
          </a>
          <div className="center">
            <a className="quiet" href="#free">
              まずは無料の3問から　→
            </a>
          </div>
        </section>
        <section className="sand" id="how">
          <div className="tag">本ができるまで</div>
          <h2>
            いつもの声で、
            <br />
            話したことが文章に。
          </h2>
          <p>
            スマホに届く質問に、思い出したことをひとつ。話した声が文字になり、AIが文章を整えるお手伝いをします。
          </p>
          <div
            className="slot"
            data-clip="voice-demo.mp4"
            data-title="スマホで話した思い出が文章になるまで"
          >
            <Gallery open={open}>
              <img
                width="780"
                height="1560"
                loading="lazy"
                decoding="async"
                src="/site/mobile-v35/start-30aa308b59.png"
                alt="無料の3問を始める"
              />
              <img
                width="780"
                height="1560"
                loading="lazy"
                decoding="async"
                hidden
                src="/site/mobile-v35/speak-eee61326bb.png"
                alt="声か文字で答える"
              />
              <img
                width="780"
                height="1560"
                loading="lazy"
                decoding="async"
                hidden
                src="/site/mobile-v35/write-24bb92a094.png"
                alt="文字で書き込む"
              />
            </Gallery>
          </div>
          <details>
            <summary>写真を選んでから、本が届くまで</summary>
            <p>
              思い出の写真を添え、文章を確認します。内容を確定してから通常約1か月で製本・配送。Webブックには動画も残せます。
            </p>
          </details>
          <details>
            <summary>聞き手に任せたいときは？</summary>
            <img
              width="1600"
              height="900"
              loading="lazy"
              decoding="async"
              src="/site/mobile-v35/support-5a5028dab0.jpg"
              alt="アルバムを開いて話す男性"
            />
            <p>
              おまかせプランでは、スタッフがお話を伺い、写真の挿入から仕上げまで担当します。途中からでも追加できます。
            </p>
            <small>インタビューの一例</small>
            <p>
              「お父さまは、どんな方でしたか？」
              <br />
              「口数の少ない人でね。でも、日曜になると自転車の後ろに私を乗せてくれて……」
              <br />
              「お二人で、どこへ行ったんですか？」
            </p>
            <a className="link" href="/support-consultation/">
              無料で相談する
            </a>
          </details>
        </section>

        <section id="family">
          <div className="tag">無料の家族アプリ</div>
          <h2>
            スマホで育つ
            <br />
            人生史・家系図
          </h2>
          <div className="kitchen">
            <img
              width="1024"
              height="1536"
              loading="lazy"
              decoding="async"
              src="/site/mobile-v35/kitchen-0dc34cf38b.png"
              alt="台所に並び、笑顔で話す母と娘"
            />
            <div>「あ、そういえばね。」</div>
          </div>
          <div className="memory">
            <p>
              本ができたあとに、ふと思い出した話。
              <br />
              引き出しの奥から出てきた、一枚の写真。
            </p>
            <p>
              大切にしたいものを、
              <br />
              思い出すたびに、ここへ。
            </p>
          </div>
          <div
            className="slot"
            data-clip="family-demo.mp4"
            data-title="家族で語りと写真を重ねていく様子"
          >
            <div className="folio">
              <div className="device">
                <button
                  onClick={open}
                  data-zoom=""
                  aria-label="アプリ画面を拡大"
                >
                  <img
                    width="780"
                    height="1576"
                    loading="lazy"
                    decoding="async"
                    src="/site/mobile-v35/story-aebfbedb9e.png"
                    alt="年輪に語りを追加する画面"
                    hidden={topic !== 0}
                  />
                  <img
                    width="780"
                    height="1576"
                    loading="lazy"
                    decoding="async"
                    src="/site/mobile-v35/pictures-2b772b851a.png"
                    alt="記録に写真を残す画面"
                    hidden={topic !== 1}
                  />
                  <img
                    width="780"
                    height="1576"
                    loading="lazy"
                    decoding="async"
                    src="/site/mobile-v35/invite-1e382c182b.png"
                    alt="家系図から家族を招待する画面"
                    hidden={topic !== 2}
                  />
                </button>
              </div>
              <div className="actions">
                <button aria-pressed={topic === 0} onClick={() => setTopic(0)}>
                  語り足す
                </button>
                <button aria-pressed={topic === 1} onClick={() => setTopic(1)}>
                  写真を残す
                </button>
                <button aria-pressed={topic === 2} onClick={() => setTopic(2)}>
                  家族を招く
                </button>
              </div>
            </div>
            <p id="caption" aria-live="polite">
              {
                [
                  <>
                    本に書ききれなかった思い出を、
                    <br />
                    「年輪」に少しずつ語り足せます。
                  </>,
                  <>
                    大切な写真を「記録」に残し、
                    <br />
                    家族でいつでも見返せます。
                  </>,
                  <>
                    家系図から家族を招待。
                    <br />
                    みんなでわが家の歴史を育てられます。
                  </>,
                ][topic]
              }
            </p>
          </div>
          <details className="extra">
            <summary>本棚や年表など、ほかの画面も見る</summary>
            <Gallery open={open}>
              <img
                width="780"
                height="1576"
                loading="lazy"
                decoding="async"
                src="/site/mobile-v35/shelf-d6b0ba33f8.png"
                alt="本棚からWebブックを開く"
              />
              <img
                width="780"
                height="1576"
                loading="lazy"
                decoding="async"
                hidden
                src="/site/mobile-v35/timeline-a280eb7320.png"
                alt="年表をたどる"
              />
              <img
                width="780"
                height="1576"
                loading="lazy"
                decoding="async"
                hidden
                src="/site/mobile-v35/detail-781b93ed4a.png"
                alt="ご先祖をたどる"
              />
              <img
                width="780"
                height="1576"
                loading="lazy"
                decoding="async"
                hidden
                src="/site/mobile-v35/screen-9dffca7d32.png"
                alt="家系図全体を見る"
              />
            </Gallery>
          </details>
          <div className="closing">
            <span>∞</span>
            <p>
              家族を招くと、同じ一日に、
              <br />
              それぞれの思い出が重なっていく。
            </p>
            <h2>
              家族みんなで育てていく。
              <br />
              いつか、わが家の家宝に。
            </h2>
            <a className="btn" href="/demo">
              家族アプリを体験する
            </a>
          </div>
        </section>
        <section id="book" className="sand">
          <div className="tag">BOOK</div>
          <h2>手に取る一冊を選ぶ。</h2>
          <p>
            写真を表紙にしたソフトカバーと、布に箔を押した上製本。動画で大きさや厚み、ページをめくる様子をご覧ください。
          </p>
          <video
            ref={video}
            onPlay={() => audio.current.pause()}
            className="wide"
            controls
            playsInline
            preload="none"
            poster="/site/mobile-v35/poster-5086b0e3da.jpg"
            src="/site/mobile-v35/compare-698aedba90.mp4"
            aria-label="スタンダードとプレミアムの実物比較"
          ></video>
          <small>実物の比較動画　約1分44秒／音声あり</small>
          <p>
            どちらもB5判の本1冊と、声が聴けるWebブックのセットです。国内送料を含みます。
          </p>
          <form id="choice" onSubmit={(e) => e.preventDefault()}>
            <fieldset>
              <legend>どなたの本をつくりますか？</legend>
              <div className="who">
                <label>
                  <input
                    type="radio"
                    name="who"
                    value="gift"
                    checked={gift}
                    onChange={() => setGift(true)}
                  />
                  親に贈る
                </label>
                <label>
                  <input
                    type="radio"
                    name="who"
                    value="self"
                    checked={!gift}
                    onChange={() => setGift(false)}
                  />
                  自分のために
                </label>
              </div>
              <p id="info">
                {gift
                  ? "お父さん、お母さんに、ご自身の人生を語ってもらう時間を贈ります。"
                  : "これまでの人生を振り返り、子どもたちに手渡したい思い出を自分のことばで綴ります。"}
              </p>
            </fieldset>
            <fieldset>
              <legend>本の仕立て</legend>
              <label>
                <input
                  name="cover"
                  type="radio"
                  value={bookPrices.standard}
                  checked={edition === "standard"}
                  onChange={() => setEdition("standard")}
                />
                <span>
                  スタンダード
                  <small>
                    ソフトカバー・表紙は4色
                    <span
                      className="colors"
                      aria-label="アイボリー、ダスティローズ、セージグリーン、ネイビー"
                    >
                      <i style={{ background: "#e7dfd0" }}></i>
                      <i style={{ background: "#c99299" }}></i>
                      <i style={{ background: "#818e72" }}></i>
                      <i style={{ background: "#273c5f" }}></i>
                    </span>
                  </small>
                </span>
                <b>{yen(bookPrices.standard)}</b>
              </label>
              <label>
                <input
                  name="cover"
                  type="radio"
                  value={bookPrices.premium}
                  checked={edition === "premium"}
                  onChange={() => setEdition("premium")}
                />
                <span>
                  プレミアム<small>布貼り上製本・箔押し</small>
                </span>
                <b>{yen(bookPrices.premium)}</b>
              </label>
              <small>どちらにも声が聴けるWebブックが付きます。</small>
            </fieldset>
            <fieldset>
              <legend>つくり方</legend>
              <label>
                <input
                  type="radio"
                  name="help"
                  value={0}
                  checked={method === "self_or_family"}
                  onChange={() => setMethod("self_or_family")}
                />
                <span>ご自身やご家族で制作</span>追加なし
              </label>
              <label>
                <input
                  type="radio"
                  name="help"
                  value={bookPrices.support}
                  checked={method === "interview_staff"}
                  onChange={() => setMethod("interview_staff")}
                />
                <span>
                  おまかせプラン
                  <small>
                    取材から写真の挿入、
                    <br />
                    仕上げまでスタッフが担当
                  </small>
                </span>
                <b>＋{yen(bookPrices.support)}</b>
              </label>
              <a className="link" href="/support-consultation/">
                おまかせプランを無料で相談する
              </a>
            </fieldset>
            <div className="price">
              合計（税込）
              <span>
                <output aria-live="polite">{yen(total)}</output> 円
              </span>
            </div>
            <a className="btn" id="buy" href={landingPurchaseUrl(order)}
              onClick={() => rememberLandingPurchase(order)}>
              {gift ? "ギフト用の購入画面へ" : "自分用の購入画面へ"}
            </a>
            <div className="center" hidden={!gift}>
              <a
                className="link"
                onClick={() => (refund.current.open = true)}
                id="guarantee"
                href="#refund"
              >
                ギフトの返金保証と適用条件
              </a>
            </div>
          </form>
          <details ref={refund} id="refund">
            <summary>ギフトの返金保証について</summary>
            <p>
              <GiftTerms />
            </p>
            <p>
              贈呈のない代理制作では、ご本人の了承を得て制作を始めた日が贈呈日に相当します。
            </p>
            <p>
              同じ主人公につき1回、購入時の追加冊子を含む実際にお支払いのBOOK代金が対象です。本人用は対象外です。おまかせプラン料は、日程未確定の場合、または初回インタビュー予定日の前日中（日本時間）までのお申し出が返金対象です。すでに発生した実費を差し引く場合があります。
            </p>
            <a className="link" href="/legal/refunds/">
              キャンセル・返金ポリシー →
            </a>
          </details>
        </section>
        <div className="hjr voices-holder">
          <Voices />
        </div>
        <section id="free" className="center">
          <div className="tag">無料体験</div>
          <h2>今度、話を聞かせて。</h2>
          <p>
            ご自身で答えてみるのも、
            <br />
            親子で一緒に試してみるのも。
          </p>
          <a className="btn" href="/?guest_trial=1">
            無料の3問を試す
          </a>
          <small>登録不要・自動課金なし</small>
          <details>
            <summary>親に無料の3問を送る</summary>
            <p>LINEなどに貼り付けて使える文面です。</p>
            <textarea
              ref={message}
              readOnly
              value={share}
              rows="6"
              aria-label="親へのメッセージ"
            />
            <a
              className="link"
              target="_blank"
              rel="noreferrer"
              href={"https://line.me/R/msg/text/?" + encodeURIComponent(share)}
            >
              LINEを開く
            </a>
            <button className="btn alt" id="copy" onClick={copy}>
              文面とURLをコピー
            </button>
            <small id="status" role="status">
              {status}
            </small>
          </details>
        </section>
        <section id="story" className="story">
          <div className="tag">創業のきっかけ</div>
          <h2>
            祖父の本は、
            <br />
            白紙のままでした。
          </h2>
          <img
            width="1052"
            height="746"
            loading="lazy"
            decoding="async"
            src="/site/mobile-v35/founder-1d2c5aed1d.jpg"
            alt="祖父の残した家紋と白紙の見開き"
          />
          <p>
            祖父が残した、一冊の『わが家の歴史』。
            <br />
            最初のページには家紋が貼られ、その先はすべて白紙でした。
          </p>
          <p>
            何を書こうとしていたのだろう。
            <br />
            何を、私たちに伝えたかったのだろう。
            <br />
            もう、祖父に聞くことはできません。
          </p>
          <div className="by">
            <img
              width="894"
              height="1122"
              loading="lazy"
              decoding="async"
              src="/site/mobile-v35/closing-edb50762a9.jpg"
              alt="菅原英俊と息子"
            />
            <span>
              たて糸∞よこ糸　創業者
              <br />
              菅原 英俊
            </span>
          </div>
        </section>
        <section id="faq">
          <div className="tag">FAQ</div>
          <h2>よくある質問</h2>
          <br />
          <details>
            <summary>文章を書くのが苦手でも大丈夫？</summary>
            <p>
              スマホに向かって話すと、声を文字に起こせます。仕上げる前に文章を確認できます。
            </p>
          </details>
          <details>
            <summary>親がスマホに慣れていません。</summary>
            <p>
              ご家族と一緒に進められます。スタッフが聞き取りから仕上げまで担当するおまかせプランは、途中からでも追加できます。
            </p>
          </details>
          <details>
            <summary>無料体験のあとに料金がかかりますか？</summary>
            <p>無料の3問を試しても、自動で課金されることはありません。</p>
          </details>
          <details>
            <summary>完成した本はいつ届きますか？</summary>
            <p>
              内容を確定してから通常約1か月です。製本や配送の状況で前後することがあります。
            </p>
          </details>
          <details>
            <summary>制作期間はどれくらいですか？</summary>
            <p>
              制作開始から1年間です。おまかせプランの場合は、初回の聞き取り実施日から数えます。
            </p>
          </details>
          <h3 className="center">
            聞ける今、聞いておく。
            <br />
            語れる今、残しておく。
          </h3>
          <a className="btn" href="#book">
            BOOKの仕立てと料金を選ぶ
          </a>
          <div className="center">
            <a href="#free" className="quiet">
              無料の3問を試す　→
            </a>
          </div>
        </section>
      </main>
      <footer>
        <a href="#top" className="logo">
          たて糸<i>∞</i>よこ糸
        </a>
        <p>家族の人生を、家族のチカラに。</p>
        <a href="https://saltlight.co.jp/">運営会社</a>
        <a href="/contact/?source=hp">お問い合わせ</a>
        <a href="#top">ページ上部へ ↑</a>
        <br />
        <a href="/legal/privacy/">プライバシーポリシー</a>
        <a href="/legal/terms/">利用規約</a>
        <a href="/legal/commerce/">特商法表記</a>
        <small>© SaltLight Inc.</small>
      </footer>
      <dialog ref={dialog} className={zoom ? "zoom" : ""} aria-label="拡大表示">
        <div>
          <button
            id="zoom"
            onClick={() => {
              setZoom(!zoom);
              dialog.current.scrollTo(0, 0);
            }}
          >
            {zoom ? "縮小 −" : "拡大 ＋"}
          </button>
          <button
            id="next"
            hidden={pages.length < 2}
            onClick={() => {
              setPage(1 - page);
              setZoom(false);
              dialog.current.scrollTo(0, 0);
            }}
          >
            {page ? "左ページへ" : "右ページへ"}
          </button>
          <button id="close" onClick={() => dialog.current.close()}>
            閉じる ×
          </button>
        </div>
        {pages[page] && <img {...pages[page]} />}
      </dialog>
    </div>
  );
}
