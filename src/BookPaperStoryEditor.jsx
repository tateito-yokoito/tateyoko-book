import React, { useEffect, useState } from "react";

function OriginalAudio({ media, loadAudio }) {
  const [selected, setSelected] = useState(0);
  const [url, setUrl] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const path = media[selected]?.storage_path;

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let preview;
    setUrl(null);
    setError(false);
    loadAudio(path, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      preview = URL.createObjectURL(blob);
      setUrl(preview);
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => {
      controller.abort();
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [loadAudio, path, attempt]);

  if (!media.length) return null;
  return <div className="book-paper-story-editor__recording">
    {media.length > 1 ? <label>元の録音<select value={selected} onChange={event => {
      setUrl(null);
      setSelected(Number(event.target.value));
    }}>
      {media.map((item, index) => <option key={item.id} value={index}>録音 {index + 1}</option>)}
    </select></label> : <span>元の録音</span>}
    {url ? <audio key={url} controls src={url} aria-label="元の録音" />
      : error ? <button type="button" className="book-finishing__control" onClick={() => setAttempt(value => value + 1)}>
        録音を読み直す
      </button> : <span role="status">録音を読み込んでいます…</span>}
  </div>;
}

export default function BookPaperStoryEditor({ draft, media, loadAudio, onChange, onPhotos, onSave, onCancel, busy, error }) {
  return <form className="glass-card book-paper-story-editor" aria-label="語りを編集"
    onSubmit={event => { event.preventDefault(); onSave(); }}>
    <header>
      <h2>語りを編集</h2>
      {draft.dirty && <span>未反映</span>}
    </header>
    <OriginalAudio media={media} loadAudio={loadAudio} />
    <fieldset disabled={busy}>
      <label>見出し<input value={draft.question} required maxLength={200}
        onChange={event => onChange({ question: event.target.value })} /></label>
      <label>BOOKの本文<textarea value={draft.body} required maxLength={20000} rows={6}
        onChange={event => onChange({ body: event.target.value })} /></label>
      {media.length > 0 && <label className="book-paper-story-editor__checkbox">
        <input type="checkbox" checked={draft.includeAudio} onChange={event => onChange({ includeAudio: event.target.checked })} />
        <span>Web BOOKに音声を載せる</span>
      </label>}
    </fieldset>
    {error && <p role="alert" className="text-xs">{error}</p>}
    <footer>
      <button type="button" className="book-finishing__control" disabled={busy} onClick={onCancel}>キャンセル</button>
      <button type="button" className="book-finishing__control" disabled={busy || draft.dirty} onClick={onPhotos}>写真を編集</button>
      <button type="submit" className="book-finishing__primary"
        disabled={busy || !draft.question.trim() || !draft.body.trim()}>{busy ? "保存中…" : "編集を反映"}</button>
    </footer>
  </form>;
}
