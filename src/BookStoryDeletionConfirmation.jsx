import React, { useId } from 'react';
import './book-story-deletion.css';

export default function BookStoryDeletionConfirmation({ fromRing = false, busy, onCancel, onConfirm }) {
  const titleId = useId();
  return <section className="book-story-deletion-confirmation" aria-labelledby={titleId}>
    <h3 id={titleId}>この語りを削除しますか？</h3>
    <p>{fromRing ? 'この語りは、年輪と制作中のBOOKの両方から削除されます。' : '削除されるのはこの語りだけです。'}元には戻せません。<br/>
      同じ質問に、また最初から語りを残せます。</p>
    <div>
      <button type="button" autoFocus disabled={busy} onClick={onCancel}>キャンセル</button>
      <button type="button" disabled={busy} onClick={onConfirm}>削除する</button>
    </div>
  </section>;
}
