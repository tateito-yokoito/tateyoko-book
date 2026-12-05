import React from 'react';
import './book-loading.css';

export default function BookLoading({message = 'BOOKを読み込んでいます…', onRetry, onBack}) {
  return <main className="book-loading">
    <p role={onRetry ? 'alert' : 'status'}>{message}</p>
    {onRetry && <button type="button" onClick={onRetry}>もう一度読み込む</button>}
    {onBack && <button type="button" onClick={onBack}>戻る</button>}
  </main>;
}
