import React, {useRef} from 'react';

export default function BookJourneyEnd({onBook,onQuestions,onHome,onRestart}) {
  const confirmation=useRef(null);
  return <main className="flow-scene-shell answer-light-page book-user-light">
    <section className="mx-auto flex w-full max-w-[520px] flex-col gap-6 text-center" aria-labelledby="book-journey-end-title">
      <button type="button" className="entry-back min-h-11 self-start" onClick={onHome}>← BOOKホームへ</button>
      <div className="space-y-3">
        <h1 id="book-journey-end-title" className="text-[1.3rem] leading-relaxed text-narrative">テーマを順に語る旅は、これで終わりです。</h1>
        <p>BOOKの仕上げに進んでください。</p>
      </div>
      <button type="button" className="book-primary-action rounded-full py-4" onClick={onBook}>BOOKを仕上げる</button>
      <p className="leading-relaxed">もう少し語りたいときは、<br/>
        <button type="button" className="min-h-11 font-medium underline underline-offset-4" onClick={onQuestions}>質問と収録内容</button>から、<br/>
        好きな問いを開けます。
      </p>
      {onRestart && <>
        <button type="button" className="min-h-11 self-center text-sm underline underline-offset-4" onClick={()=>confirmation.current.showModal()}>まだ続ける</button>
        <dialog ref={confirmation} className="m-auto w-[calc(100%-2rem)] max-w-[26rem] rounded-2xl bg-[#faf9f4] p-6 text-[#243e32] backdrop:bg-black/35" aria-labelledby="book-journey-restart-title">
          <h2 id="book-journey-restart-title" className="mb-5 leading-relaxed">最初のテーマから、もう一度見ていきますか？</h2>
          <form method="dialog" className="grid gap-2">
            <button type="button" className="book-primary-action rounded-full py-3" onClick={()=>{confirmation.current.close();onRestart();}}>最初のテーマから見る</button>
            <button type="submit" className="min-h-11 text-sm">キャンセル</button>
          </form>
        </dialog>
      </>}
    </section>
  </main>;
}
