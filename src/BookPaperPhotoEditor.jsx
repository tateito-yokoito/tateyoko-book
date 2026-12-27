import React, { useEffect, useRef, useState } from "react";
import { BOOK_PHOTO_LAYOUT_LABELS, normalizePaperPhotoAdjustment, paperPhotoAdjustmentStyle } from "./lib/bookPhotoLayout.js";
import { STORY_PHOTO_LIMIT } from "./lib/storyPhotoLimit.js";

const modes = { position: "位置", crop: "切り抜き", angle: "角度", corners: "台形補正" };
const corners = ["左上", "右上", "右下", "左下"];
const button = "rounded-lg border border-[var(--book-line)] px-3 py-2 text-xs disabled:opacity-40";
const selectedStyle = " aria-pressed:bg-[var(--book-selected)] aria-pressed:font-semibold";

function PhotoAdjustment({ photo, previewUrl, mode, value, onChange, children }) {
  const frame = useRef(null);
  const drag = useRef(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  const style = paperPhotoAdjustmentStyle(value, size.width, size.height);
  const changeCorner = (index, point) => onChange({ corners: value.corners.map((old, i) => i === index ? point : old) });
  const start = (event, corner) => {
    if (corner === null && mode !== "position") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { corner, x: event.clientX, y: event.clientY, start: value };
  };
  const move = event => {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { corner, x, y, start } = drag.current;
    const dx = 100 * (event.clientX - x) / size.width;
    const dy = 100 * (event.clientY - y) / size.height;
    if (corner === null) onChange({ x: start.x + dx, y: start.y + dy });
    else changeCorner(corner, [start.corners[corner][0] + dx, start.corners[corner][1] + dy]);
  };
  const range = (key, label, min, max, step = 1) => <label className="flex items-center gap-2 text-xs">
    <span className="shrink-0">{label}</span>
    <input className="min-w-0 flex-1" type="range" min={min} max={max} step={step} value={value[key]}
      onChange={event => onChange({ [key]: Number(event.target.value) })} />
    <output className="min-w-[2ch] text-right tabular-nums">{value[key].toFixed(key === "zoom" ? 2 : 0)}</output>
  </label>;
  const aspectRatio = photo.width && photo.height ? Math.min(2, Math.max(.72, photo.width / photo.height)) : 1;
  return <div className="book-paper-photo-editor__adjustment">
    <div className="book-paper-photo-editor__preview">
      <div ref={frame} className="book-paper-photo-editor__frame"
        style={{ aspectRatio, "--paper-photo-ratio": aspectRatio }}>
        <div className="absolute inset-0 overflow-hidden" style={{ touchAction: mode === "position" ? "none" : undefined }}
          onPointerDown={event => start(event, null)} onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}>
          <div className="h-full w-full" style={{ transform: mode === "corners" ? undefined : style.framing }}>
            <img className="h-full w-full object-fill" src={previewUrl(photo)} alt="" draggable={false}
              style={{ transformOrigin: "top left", transform: mode === "corners" ? undefined : style.perspective }} />
          </div>
        </div>
        {mode === "corners" && <>
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100"
            preserveAspectRatio="none" aria-hidden="true">
            <polygon points={value.corners.map(point => point.join(",")).join(" ")} fill="none" stroke="white" strokeWidth="1" />
          </svg>
          {value.corners.map(([x, y], index) => <button key={corners[index]} type="button" aria-label={corners[index] + "の角"}
            className="absolute z-10 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#28493d]"
            style={{ left: x + "%", top: y + "%", touchAction: "none" }}
            onPointerDown={event => start(event, index)} onPointerMove={move} onLostPointerCapture={() => { drag.current = null; }}
            onKeyDown={event => {
              const offset = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[event.key];
              if (offset) { event.preventDefault(); changeCorner(index, [x + offset[0], y + offset[1]]); }
            }} />)}
        </>}
      </div>
    </div>
    <div className="book-paper-photo-editor__values">
      {children}
      {mode === "position" && <>{range("x", "左右", 0, 100)}{range("y", "上下", 0, 100)}</>}
      {mode === "crop" && range("zoom", "拡大", 1, 3, .05)}
      {mode === "angle" && range("angle", "角度", -45, 45)}
      {mode === "corners" && <p className="text-xs">写真の四隅にハンドルを合わせます。</p>}
      <button type="button" className={button} onClick={() => {
        const defaults = normalizePaperPhotoAdjustment();
        const fields = { position: ["x", "y"], crop: ["zoom"], angle: ["angle"], corners: ["corners"] }[mode];
        onChange(Object.fromEntries(fields.map(key => [key, defaults[key]])));
      }}>この調整をリセット</button>
    </div>
  </div>;
}

export default function BookPaperPhotoEditor({ story, photos, previewUrl = photo => photo.url, variant, variants, onChange, onCancel, onSave, onFiles, onRecords, busy, error }) {
  const [selectedId, setSelectedId] = useState(photos[0]?.id);
  const [mode, setMode] = useState("position");
  const [remove, setRemove] = useState(false);
  const files = useRef(null);
  const current = photos.find(photo => photo.id === selectedId) || photos[0];
  const index = photos.indexOf(current);
  const value = normalizePaperPhotoAdjustment(current?.adjustment);
  const update = patch => onChange(photos.map(photo => photo.id === current.id
    ? { ...photo, adjustment: normalizePaperPhotoAdjustment({ ...value, ...patch }) } : photo), variant);
  const choose = id => { setSelectedId(id); setMode("position"); setRemove(false); };
  const reorder = offset => {
    const next = [...photos];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next, variant);
  };
  return <section aria-label="写真を編集" className="glass-card book-paper-photo-editor">
    <header className="flex items-center justify-between gap-2"><h2 className="font-semibold">写真を編集</h2>
      <span className="text-xs">{photos.length} / {STORY_PHOTO_LIMIT}枚</span></header>
    <p className="text-sm">{story.question}</p>
    <fieldset disabled={busy} className="book-paper-photo-editor__fields">
      <ol className="book-paper-photo-editor__photos">
        {photos.map((photo, i) => <li key={photo.id}>
          <button className={button + selectedStyle + " flex w-full items-center gap-2 text-left"} type="button"
            onClick={() => choose(photo.id)} aria-pressed={current?.id === photo.id} title={photo.caption || undefined}>
            <img src={previewUrl(photo)} alt="" className="h-8 w-8 shrink-0 rounded object-cover" />
            <span className="truncate">{photo.caption || `写真 ${i + 1}`}</span>
          </button>
        </li>)}
      </ol>
      <div className="flex flex-wrap gap-1">
        <button type="button" className={button} onClick={() => files.current.click()} disabled={photos.length >= STORY_PHOTO_LIMIT}>端末から追加</button>
        <input type="file" ref={files} hidden accept="image/*" multiple onChange={async event => {
          const selected = [...event.target.files];
          event.target.value = "";
          const id = await onFiles(selected);
          if (id) choose(id);
        }} />
        {onRecords && <button className={button} type="button" onClick={onRecords} disabled={photos.length >= STORY_PHOTO_LIMIT}>記録から追加</button>}
        {current && <>
          <button className={button} type="button" disabled={index < 1} onClick={() => reorder(-1)}>前へ</button>
          <button className={button} type="button" disabled={index === photos.length - 1} onClick={() => reorder(1)}>後ろへ</button>
          <button className={button} type="button" disabled={photos.length === 1 && !story.body.trim()} onClick={() => setRemove(true)}>このBOOKから外す</button>
        </>}
      </div>
      {remove && current && <div className="space-y-1">
        <p className="text-xs">BOOKでの掲載を解除します。元の写真は残ります。</p>
        <button className={button} type="button" onClick={() => setRemove(false)}>戻る</button>
        <button className={button} type="button" onClick={() => {
          setRemove(false);
          onChange(photos.filter(photo => photo !== current), variant);
        }}>掲載を解除</button>
      </div>}
      {current && <PhotoAdjustment key={current.id} photo={current} previewUrl={previewUrl} mode={mode} value={value} onChange={update}>
        <div className="book-paper-photo-editor__modes" role="group" aria-label="調整項目">
          {Object.entries(modes).map(([key, label]) => <button type="button" key={key} className={button + selectedStyle}
            aria-pressed={mode === key} onClick={() => setMode(key)}>{label}</button>)}
        </div>
      </PhotoAdjustment>}
      {variants.length > 1 && <label className="block text-xs">写真の配置
        <select className={button + " mt-1 block w-full bg-[var(--book-surface)]"} value={variant} onChange={event => onChange(photos,event.target.value)}>
          {variants.map(key => <option key={key} value={key}>{BOOK_PHOTO_LAYOUT_LABELS[key]}</option>)}
        </select>
      </label>}
    </fieldset>
    {error && <p className="text-xs text-[var(--book-error)]" role="alert">{error}</p>}
    <footer className="flex justify-between gap-2">
      <button type="button" className={button} disabled={busy} onClick={onCancel}>キャンセル</button>
      <button type="button" className="book-finishing__primary" disabled={busy} onClick={onSave}>
        {busy ? "保存中…" : "編集を反映"}
      </button>
    </footer>
  </section>;
}
