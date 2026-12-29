import React, { useEffect, useRef, useState } from "react";
import CoverPhotoFrame, { normalizeCoverPhotoTransform } from "./CoverPhotoFrame.jsx";
import BookRecordPhotoPicker from "./BookRecordPhotoPicker.jsx";
import PhotoPerspectiveHandles from "./PhotoPerspectiveHandles.jsx";
import { normalizePaperPhotoAdjustment } from "./lib/bookPhotoLayout.js";

const modes = { position: "位置", crop: "切り抜き", angle: "角度", corners: "台形補正", tone: "明るさ・濃さ" };
const resetByMode = {
  position: { pan_x: 0, pan_y: 0 },
  crop: { zoom: 1 },
  angle: { rotation: 0 },
  corners: { corners: undefined },
  tone: { brightness: 0, contrast: 1 }
};

export default function CoverPhotoCorrectionFlow({ open, photo, recordPhotos, renderRecordPicker, onClose, onComplete, onRemove, busy }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const frame = useRef(null);
  const localUrl = useRef(null);
  const pointers = useRef(new Map());
  const [pickingRecords, setPickingRecords] = useState(false);
  const [draft, setDraft] = useState(null);
  const [mode, setMode] = useState("position");
  const [sourceAspect, setSourceAspect] = useState(4 / 3);
  const [frameSize, setFrameSize] = useState({ width: 1, height: 1 });

  useEffect(() => {
    if (!open && localUrl.current) {
      if (localUrl.current !== photo?.url) URL.revokeObjectURL(localUrl.current);
      localUrl.current = null;
    }
    if (!open) { setPickingRecords(false); return; }
    const element = dialog.current;
    setDraft(photo ? { ...photo, transform: normalizeCoverPhotoTransform(photo.transform) } : null);
    setMode("position");
    pointers.current.clear();
    element.showModal();
    return () => element.close();
  }, [open, photo]);

  useEffect(() => {
    const node = frame.current;
    if (!open || !node) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setFrameSize({ width, height });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, draft?.url]);

  const update = patch => {
    if (!busy) setDraft(current => current && ({ ...current, transform: normalizeCoverPhotoTransform({ ...current.transform, ...patch }) }));
  };

  const select = file => {
    if (!file?.type.startsWith("image/")) return;
    if (localUrl.current) URL.revokeObjectURL(localUrl.current);
    localUrl.current = URL.createObjectURL(file);
    setSourceAspect(4 / 3);
    setDraft({ file, url: localUrl.current, name: file.name, transform: normalizeCoverPhotoTransform({ fit_mode: "contain" }) });
    setMode("position");
  };

  const startPosition = event => {
    if (busy || mode !== "position" || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };
  const movePosition = event => {
    const before = pointers.current.get(event.pointerId);
    if (!before || busy) return;
    const after = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, after);
    if (other) {
      const beforeDistance = Math.hypot(before.x - other.x, before.y - other.y);
      const afterDistance = Math.hypot(after.x - other.x, after.y - other.y);
      update({ zoom: transform.zoom * afterDistance / Math.max(1, beforeDistance) });
    } else {
      update({
        pan_x: transform.pan_x + (after.x - before.x) / frameSize.width,
        pan_y: transform.pan_y + (after.y - before.y) / frameSize.height
      });
    }
  };

  const transform = normalizeCoverPhotoTransform(draft?.transform);
  const angle = transform.rotation > 180 ? transform.rotation - 360 : transform.rotation;
  const slider = (key, label, min, max, step = 1, value = transform[key]) => <label>
    {label}<input type="range" min={min} max={max} step={step} value={value}
      onChange={event => update({ [key]: Number(event.target.value) })} />
  </label>;

  return <dialog ref={dialog} className="book-cover-photo-editor book-user-light" aria-labelledby="cover-photo-title"
    onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
    {open && <>
      <header>
        <h2 id="cover-photo-title">表紙の写真</h2>
        <button type="button" className="book-finishing__control" autoFocus disabled={busy} onClick={onClose}>表紙に戻る</button>
      </header>
      <input ref={input} type="file" accept="image/*" hidden onChange={event => { select(event.target.files?.[0]); event.target.value = ""; }} />
      <fieldset disabled={busy} className="book-cover-photo-editor__body">
        {draft && <>
          <div className="book-cover-photo-editor__modes" role="group" aria-label="調整項目">
            {Object.entries(modes).map(([id, label]) => <button key={id} type="button"
              className="book-finishing__control" aria-pressed={mode === id} onClick={() => setMode(id)}>{label}</button>)}
          </div>
          <div className="book-cover-photo-editor__adjustment">
            <div className="book-cover-photo-editor__preview">
              <div ref={frame} className="book-cover-photo-editor__frame"
                style={{ aspectRatio: mode === "corners" ? sourceAspect : 4 / 3,
                  "--cover-edit-ratio": mode === "corners" ? sourceAspect : 4 / 3,
                  touchAction: mode === "position" ? "none" : undefined }}
                onPointerDown={startPosition} onPointerMove={movePosition}
                onLostPointerCapture={event => pointers.current.delete(event.pointerId)}>
                {mode === "corners" ? <>
                  <img src={draft.url} alt="" draggable={false} onLoad={event => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (naturalWidth && naturalHeight) setSourceAspect(naturalWidth / naturalHeight);
                  }} />
                  <PhotoPerspectiveHandles corners={normalizePaperPhotoAdjustment(transform).corners}
                    size={frameSize} onChange={corners => update({ corners })} />
                </> : <CoverPhotoFrame photo={draft} showGrid className="absolute inset-0" />}
              </div>
            </div>
            <div className="book-cover-photo-editor__controls">
              {mode === "position" && <>
                {slider("pan_x", "左右", -2, 2, .01)}{slider("pan_y", "上下", -2, 2, .01)}
              </>}
              {mode === "crop" && <>
                {slider("zoom", "拡大率", 1, 3, .01)}
                <label>写真の収め方
                  <select value={transform.fit_mode} onChange={event => update({ fit_mode: event.target.value })}>
                    <option value="contain">写真全体を入れる</option>
                    <option value="cover">枠いっぱいに入れる</option>
                  </select>
                </label>
              </>}
              {mode === "angle" && <>
                {slider("rotation", "角度", -180, 180, 1, angle)}
                <button type="button" className="book-finishing__control" onClick={() => update({ rotation: transform.rotation + 90 })}>90度回転</button>
              </>}
              {mode === "corners" && <p>四隅の点は個別に、辺のバーは両端を一緒に動かせます。</p>}
              {mode === "tone" && <>
                {slider("brightness", "明るさ", -35, 35)}{slider("contrast", "濃さ", .7, 1.35, .01)}
              </>}
              <button type="button" className="book-finishing__control" onClick={() => update(resetByMode[mode])}>この調整をリセット</button>
            </div>
          </div>
        </>}
        <footer>
          <button type="button" className="book-finishing__control" onClick={() => input.current.click()}>{draft ? "別の写真を選ぶ" : "端末から選ぶ"}</button>
          {(recordPhotos || renderRecordPicker) && <button type="button" disabled={busy} className="book-finishing__control"
            onClick={() => setPickingRecords(true)}>記録から選ぶ</button>}
          {photo && <button type="button" className="book-finishing__control" onClick={onRemove}>表紙写真を外す</button>}
          {draft && <button type="button" className="book-finishing__primary" onClick={() => onComplete(draft)}>{busy ? "保存しています…" : "編集を確定"}</button>}
        </footer>
      {pickingRecords && (recordPhotos ? <BookRecordPhotoPicker store={recordPhotos}
        onFiles={([file]) => select(file)} onClose={() => setPickingRecords(false)}/>
        : renderRecordPicker?.({onFiles:([file]) => select(file),onClose:() => setPickingRecords(false)}))}
      </fieldset>
    </>}
  </dialog>;
}
