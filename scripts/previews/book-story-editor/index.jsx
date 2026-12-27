import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import BookPaperViewer from "../../../src/BookPaperViewer.jsx";
import { BOOK_EDITORIAL_TYPOGRAPHY, buildBookPages, createBookEdition } from "../../../src/lib/bookEdition.js";
import { PHOTO_FIRST_PAPER_LAYOUT } from "../../../src/lib/bookPhotoLayout.js";
import { renderBookPrintHtml } from "../../../src/lib/bookPrintHtml.js";
import homeAudio from "./home.wav";
import eggAudio from "./egg.wav";
import "../../../src/index.css";
import "../../../src/book-production-tokens.css";
import "../../../src/book-user-light.css";
import "../../../src/book-finishing.css";
import "./preview.css";

const chapter = { themeCode: "home", themeLabel: "家族と過ごした日々", themeOrder: 1 };
const sample = [
  {
    ...chapter, id: "rain", question: "雨の日の玄関", includeAudio: true, audio: homeAudio,
    body: [
      "雨が降ると、父が玄関に椅子を出してくれました。二人で並んで、「雨のにおいがするね」と話したのを覚えています。",
      "あの頃の玄関には、小さな椅子が二つありました。父の椅子は背もたれが少し傾いていて、私の椅子には、名前を書いた紙が貼ってありました。父が帰ってくる前に、母と一緒にその紙を貼ったんです。",
      "父は普段あまりおしゃべりをする人ではありませんでした。でも雨の日だけは、傘を差して学校に通った時のことや、川の音で目が覚めたことを、ぽつりぽつりと話してくれました。私はどちらかというと聞いている方が好きでした。",
      "雨が弱くなると、屋根の端から落ちるしずくの間隔が長くなります。父はちょっと手を伸ばして、「もうすぐやむな」と言いました。私はもう少し降っていてほしいと思ったものです。晴れたら椅子を片付けなくちゃいけないでしょう。",
      "今でも雨が続く日には、窓を指一本分だけ開けます。空気がひんやりして、あの頃の玄関のにおいがすることがあります。父とどんな話をしたか、もう思い出せない日の方が多いんですけど、隣に座っていた時の気持ちは残っています。"
    ].join("\n\n")
  },
  {
    ...chapter, id: "egg", question: "祖母の卵焼き", includeAudio: true, audio: eggAudio,
    body: "土曜日の朝は、祖母がよく卵焼きを作ってくれました。少し焦げていても、砂糖がたっぷり入って甘くてね。\n\n台所の窓から光が差していたのを、今でもよく覚えています。"
  },
  {
    ...chapter, id: "walk", question: "いつもの帰り道", includeAudio: false,
    body: "小学校からの帰り道には、低い石垣がありました。その上にときどき猫が座っていて、会えた日は少し遠回りをしてから帰りました。"
  }
];

function AudioPlayer({ src, label }) {
  return <audio controls preload="metadata" src={src} aria-label={label} />;
}

function WebBookSample({ story, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="story-preview__web book-user-light" aria-labelledby="web-sample-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header>
      <span id="web-sample-title">Web BOOKの掲載見本</span>
      <button type="button" className="book-finishing__control" onClick={onClose}>閉じる</button>
    </header>
    <article>
      <h2>{story.question}</h2>
      <p>{story.body}</p>
      {story.includeAudio && story.audio && <AudioPlayer src={story.audio} label="Web BOOKに載る音声" />}
    </article>
  </dialog>;
}

function Preview({ role }) {
  const [stories, setStories] = useState(sample);
  const [draft, setDraft] = useState(null);
  const [view, setView] = useState("editor");
  const [webStoryId, setWebStoryId] = useState(null);
  const [notice, setNotice] = useState("");
  const savedStory = stories.find(story => story.id === draft?.id);
  const webStory = stories.find(story => story.id === webStoryId);
  const unsaved = draft && (draft.body !== savedStory.body || draft.question !== savedStory.question ||
    draft.includeAudio !== savedStory.includeAudio);
  const edition = useMemo(() => createBookEdition({
    title: "ある家族の思い出",
    paperLayout: PHOTO_FIRST_PAPER_LAYOUT,
    typography: BOOK_EDITORIAL_TYPOGRAPHY,
    stories: stories.map(story => ({ ...story, hasAudio: Boolean(story.includeAudio && story.audio) }))
  }), [stories]);
  const pages = useMemo(() => buildBookPages(edition), [edition]);
  const html = useMemo(() => renderBookPrintHtml(edition), [edition]);

  const change = patch => {
    setDraft(current => ({ ...current, ...patch }));
    setNotice("");
  };
  const select = storyId => {
    const story = stories.find(item => item.id === storyId);
    return story && {
      title: story.question,
      open: () => {
        setDraft({ ...story });
        setView("editor");
        setNotice("");
      }
    };
  };
  const apply = event => {
    event.preventDefault();
    const next = { ...draft, question: draft.question.trim(), body: draft.body.trim() };
    if (!next.question || !next.body) return;
    setStories(items => items.map(story => story.id === draft.id ? next : story));
    setDraft(null);
    setNotice("紙面とWeb BOOKの掲載見本に反映しました。");
  };

  return <main className="story-preview book-finishing book-user-light">
    <header className="book-finishing__header">
      <div className="story-preview__context book-finishing__width">
        <span>TESTサンプル・{role === "studio" ? "制作代行" : "顧客"}</span>
        <span>ある家族の思い出</span>
      </div>
      <div className="book-finishing__bar book-finishing__width"><h1>BOOKを仕上げる</h1></div>
      <nav className="book-finishing__steps book-finishing__width" aria-label="BOOKを仕上げる工程">
        {["表紙", "収録内容", "紙面確認", "注文"].map((step, index) => (
          <button type="button" key={step} aria-current={index === 2 ? "step" : undefined} disabled={index !== 2}>
            <span aria-hidden="true">{index + 1}</span>{step}
          </button>
        ))}
      </nav>
    </header>
    <div className="story-preview__scroll">
      <div className="book-finishing__width story-preview__content">
        {draft && <div className="book-finishing__paper-edit-switch" role="group" aria-label="語り編集中の表示">
          <button type="button" aria-pressed={view === "paper"} onClick={() => setView("paper")}>紙面を見る</button>
          <button type="button" aria-pressed={view === "editor"} onClick={() => setView("editor")}>語りを編集</button>
        </div>}
        <div className="book-finishing__paper-layout story-preview__layout" data-edit-view={draft ? view : undefined}>
          <div className="book-finishing__paper-panel">
            <BookPaperViewer inline open pages={pages} printHtml={html} initialStoryId="egg"
              onEditStory={select} editingStory={draft?.id} />
          </div>
          <aside className="book-finishing__paper-settings">
            {draft ? (
              <form className="glass-card story-preview__form" aria-label="語りを編集" onSubmit={apply}>
                <header>
                  <h2>語りを編集</h2>
                  {unsaved && <span>未反映</span>}
                </header>
                {draft.audio && <div className="story-preview__recording">
                  <span>元の録音（サンプル）</span>
                  <AudioPlayer src={draft.audio} label="元の録音" />
                </div>}
                <label>見出し<input value={draft.question} onChange={event => change({ question: event.target.value })} required /></label>
                <label>BOOKの本文<textarea value={draft.body} onChange={event => change({ body: event.target.value })} rows={6} required /></label>
                {draft.audio && <label className="story-preview__checkbox">
                  <input type="checkbox" checked={draft.includeAudio} onChange={event => change({ includeAudio: event.target.checked })} />
                  <span>Web BOOKに音声を載せる</span>
                </label>}
                <footer>
                  <button type="button" className="book-finishing__control" onClick={() => setDraft(null)}>キャンセル</button>
                  <button type="submit" className="book-finishing__primary" disabled={!draft.question.trim() || !draft.body.trim()}>編集を反映</button>
                </footer>
              </form>
            ) : (
              <div className="glass-card story-preview__form">
                <h2>語りの掲載を確認</h2>
                <p role="status">{notice || "紙面の下から、編集する語りを選べます。"}</p>
                {stories.filter(story => story.audio).map(story => (
                  <button key={story.id} type="button" className="book-finishing__control story-preview__sample"
                    onClick={() => setWebStoryId(story.id)}>
                    <span>{story.question}<small>{story.includeAudio ? "音声あり" : "音声なし"}</small></span>
                    <span>Web BOOKを見る</span>
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
    {webStory && <WebBookSample story={webStory} onClose={() => setWebStoryId(null)} />}
  </main>;
}

const query = new URLSearchParams(location.search);
const role = query.get("role") === "studio" ? "studio" : "customer";
const root = createRoot(document.querySelector("#root"));
if (query.get("device") === "mobile") {
  root.render(<iframe className="story-preview__phone" title="スマホ幅のプレビュー" src={`?role=${role}`} />);
} else {
  root.render(<Preview role={role} />);
}
