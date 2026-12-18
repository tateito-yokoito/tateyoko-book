import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight, Mic } from 'lucide-react';
import { AnswerBodyEditor, AnswerEntryChoices, AnswerSummary } from './AnswerInputUI.jsx';
import './story-request.css';

const sampleAnswer = '夏休みになると、誠さんとよく川沿いを歩きました。帰り道のアイスが楽しみでした。';

export default function StoryRequestPreview() {
  const track = useRef(null);
  function scroll(direction) {
    const slide = track.current?.firstElementChild;
    if (slide) track.current.scrollBy({
      left: direction * (slide.offsetWidth + 12),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }
  return <details className="story-request-preview answer-light">
    <summary>相手に届く画面を見る</summary>
    <div className="story-request-preview-nav">
      <p>画面の見本</p>
      <button type="button" aria-label="前の画面を見る" onClick={() => scroll(-1)}><ChevronLeft size={20}/></button>
      <button type="button" aria-label="次の画面を見る" onClick={() => scroll(1)}><ChevronRight size={20}/></button>
    </div>
    <div className="story-request-preview-track" ref={track} role="region" aria-label="受け取った人の画面" tabIndex={0}>
      <section>
        <h3>リンクを開く</h3>
        <div className="story-request-preview-phone">
          <p>美咲さんへ</p>
          <h4 className="story-request-invitation"><span>あなたに、聞いてみたい</span><span>ことがあります。</span></h4>
          <p>声でも、文章でも。思い出したことを、あなたの言葉でお聞かせください。</p>
          <button type="button" className="story-request-button story-request-button--primary" onClick={() => scroll(1)}>質問を見る</button>
        </div>
      </section>
      <section>
        <h3>答え方を選ぶ</h3>
        <div className="story-request-preview-phone">
          <p>山田 誠さんの物語</p>
          <h4 lang="ja"><span>誠さんと過ごした時間で、</span><span>心に残っていることは</span><span>ありますか？</span></h4>
          <p className="story-request-hint">よく行った場所、何気ない会話、写真に残っている日のこと。</p>
          <AnswerEntryChoices voiceLabel="声で答える" onVoice={() => scroll(1)} onWrite={() => scroll(1)} onPhoto={() => scroll(1)}/>
        </div>
      </section>
      <section>
        <h3>思い出を残す</h3>
        <div className="story-request-preview-phone">
          <h4>書き込む・声で答える</h4>
          <AnswerBodyEditor value={sampleAnswer} disabled/>
          <p className="story-request-preview-record"><Mic size={17} aria-hidden="true"/>録音や写真も添えられます</p>
          <button type="button" className="story-request-button story-request-button--primary" onClick={() => scroll(1)}>回答を確認する</button>
        </div>
      </section>
      <section>
        <h3>内容を確認する</h3>
        <div className="story-request-preview-phone">
          <h4>回答を送る前に</h4>
          <AnswerSummary body={sampleAnswer}/>
          <p>作品に載せるお名前　美咲</p>
          <p>掲載について確認してから、回答を送ります。</p>
        </div>
      </section>
    </div>
  </details>;
}
