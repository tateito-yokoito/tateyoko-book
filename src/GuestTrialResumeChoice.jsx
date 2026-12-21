import React from 'react';

export default function GuestTrialResumeChoice({ completed, canResume, busy, error, onResume, onRestart, ringUrl }) {
  return <main className="guest-trial-exit">
    <h1>無料３問を試す</h1>
    <p>{completed ? '保存した回答を見直すか、最初の質問から始められます。'
      : '前回の続きから、または最初の質問から始められます。'}</p>
    {canResume && <button type="button" disabled={busy} onClick={onResume} className="guest-trial-exit-primary">
      {completed ? '保存した回答を見直す' : '続きから再開'}
    </button>}
    <button type="button" disabled={busy} onClick={onRestart} className="guest-trial-exit-secondary">最初からやり直す</button>
    <p>年輪に保存した語りは、やり直してもそのまま残ります。</p>
    <a className="guest-trial-exit-back" href={ringUrl}>年輪へ戻る</a>
    {error && <p role="alert" className="guest-trial-exit-error">{error}</p>}
  </main>;
}
