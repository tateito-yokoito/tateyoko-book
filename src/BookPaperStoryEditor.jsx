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

function WritingField({label,value,onChange,...props}) {
  const ref = React.useRef(null);
  React.useLayoutEffect(()=>{
    const field = ref.current;
    if (CSS.supports("field-sizing","content")) return;
    const resize = () => {
      if (!field.clientWidth) return;
      field.style.height = "auto";
      field.style.height = field.scrollHeight + 2 + "px";
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(field.parentElement);
    return ()=>observer.disconnect();
  },[value]);
  return <textarea {...props} ref={ref} aria-label={label} value={value} rows={1}
    onChange={event=>onChange(event.target.value)} />;
}

export default function BookPaperStoryEditor({story, draft, editable, media, hasPlayer, loadAudio, busy, error, onChange}) {
  const {question, body, includeAudio=true} = draft || story;
  return <article className="paper-reader" aria-label="語りの本文">
    {error && <p role="alert">{error}</p>}
    <WritingField label="見出し" className="paper-heading" maxLength={200} readOnly={!editable || busy}
      value={question} onChange={question=>onChange({question})}/>
    <WritingField label="BOOKの本文" className="paper-body" maxLength={20000} readOnly={!editable || busy}
      value={body || ""} onChange={body=>onChange({body})}/>
    {editable && media.length > 0 && <label className="paper-include">
      <input type="checkbox" checked={draft ? includeAudio : story.hasAudio} disabled={busy}
        onChange={event=>onChange({includeAudio:event.target.checked})}/> Web BOOKに音声を載せる
    </label>}
    {!hasPlayer && media.length>0 && <OriginalAudio media={media} loadAudio={loadAudio}/>}
  </article>;
}
