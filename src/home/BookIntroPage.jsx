import React from 'react';
import './book-intro-page.css';

export default function BookIntroPage({name, message, children}) {
  return <main className="book-user-light book-intro-page">
    <div className="book-intro-column">
      <h1 className="book-intro-story-title">{name}さんの物語</h1>
      <p className="book-intro-status" role="status" aria-live="polite">{message}</p>
      {children}
    </div>
  </main>;
}

export function FirstStoryGuide({name, message, busy, onStart, onHome}) {
  return <BookIntroPage name={name} message={message}>
    <section aria-labelledby="first-story-title">
      <div className="book-intro-panel book-first-story-panel">
        <h2 id="first-story-title">まずは、ひとつ<br/>話してみましょう。</h2>
        <p>質問を見て、思い浮かんだことを話すだけ。<br/>うまくまとめなくても大丈夫です。</p>
      </div>
      <button type="button" className="book-intro-primary" disabled={busy} onClick={onStart}>最初の問いを見る</button>
      <button type="button" className="book-intro-home-link" disabled={busy} onClick={onHome}>BOOK制作ホームへ</button>
    </section>
  </BookIntroPage>;
}
