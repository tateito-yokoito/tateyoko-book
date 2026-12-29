import React, { useEffect, useId, useRef, useState } from "react";
import { bookPhotoDimensions, normalizePaperPhotoAdjustment, paperPhotoAdjustmentStyle, paperPhotoDimensions } from "./lib/bookPhotoLayout.js";
import PhotoPerspectiveHandles from "./PhotoPerspectiveHandles.jsx";

function useCanvasSize(ref) {
  const [size, setSize] = useState({ width: 1, height: 1 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setSize({ width, height });
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

function photoGesture(points, frame) {
  const [first, second = first] = points.values();
  return {
    x: (first.x + second.x) / 2 - frame.left - frame.width / 2,
    y: (first.y + second.y) / 2 - frame.top - frame.height / 2,
    distance: Math.hypot(second.x - first.x, second.y - first.y)
  };
}

function PaperPhotoRangePreview({ canvas, url, value, dimensions, size, onChange }) {
  const pointers = useRef(new Map());
  const start = useRef(null);
  const snapshot = (element, adjustment) => {
    const frame = element.getBoundingClientRect();
    start.current = { frame, adjustment, point: photoGesture(pointers.current, frame) };
  };
  const move = event => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { frame, adjustment, point } = start.current;
    const next = photoGesture(pointers.current, frame);
    const zoom = point.distance > 0
      ? Math.max(1, Math.min(3, adjustment.zoom * next.distance / point.distance))
      : adjustment.zoom;
    const scale = zoom / adjustment.zoom;
    // Keep the photo point under the pinch midpoint as both fingers move.
    onChange({
      zoom,
      x: 50 + (adjustment.x - 50) * scale + 200 * (next.x - point.x * scale) / frame.width,
      y: 50 + (adjustment.y - 50) * scale + 200 * (next.y - point.y * scale) / frame.height
    });
  };
  const stop = event => {
    if (!pointers.current.delete(event.pointerId)) return;
    if (pointers.current.size) snapshot(event.currentTarget, value);
  };
  const style = paperPhotoAdjustmentStyle(value, size.width, size.height);

  return <div ref={canvas} className="paper-perspective__canvas paper-perspective__result"
    style={{ "--photo-ratio": dimensions ? dimensions.width / dimensions.height : 1 }}
    tabIndex={0} role="group" aria-label="紙面に載る写真の位置"
    onKeyDown={event => {
      const shift = { ArrowLeft: ["x", -2], ArrowRight: ["x", 2], ArrowUp: ["y", -2], ArrowDown: ["y", 2] }[event.key];
      if (!shift) return;
      event.preventDefault();
      const [axis, amount] = shift;
      onChange({ [axis]: value[axis] + amount });
    }}
    onPointerDown={event => {
      if (event.button !== 0 || pointers.current.size >= 2) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      snapshot(event.currentTarget, value);
    }}
    onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
    <div className="paper-perspective__framing" style={{ transform: style.framing }}>
      <img src={url} alt="紙面に載る補正後の写真" draggable={false}
        style={{ transform: style.perspective }} />
    </div>
  </div>;
}

export default function PaperPhotoPerspective({ qualityNotice, photo, url, value, onChange, onBack }) {
  const dialog = useRef(null);
  const sourceCanvas = useRef(null);
  const resultCanvas = useRef(null);
  const titleId = useId();
  const sourceSize = useCanvasSize(sourceCanvas);
  const resultSize = useCanvasSize(resultCanvas);
  const [naturalSize, setNaturalSize] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState("result");
  const [activeCorner, setActiveCorner] = useState(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);

  const dimensions = bookPhotoDimensions(photo.width, photo.height) ?? naturalSize;
  const result = dimensions && paperPhotoDimensions({ ...dimensions, adjustment: value });
  const loupePoint = activeCorner === null ? null : value.corners[activeCorner];
  const close = () => {
    dialog.current.close();
    onBack();
  };

  return <dialog ref={dialog} className="paper-perspective" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="paper-perspective__header">
      <h2 id={titleId} className="font-semibold">写真の範囲を調整</h2>
      <button type="button" className="book-finishing__primary" onClick={close}>紙面に戻る</button>
    </header>
    <div className="paper-perspective__toolbar">
      <button type="button" aria-pressed={view === "source"}
        onClick={() => setView(view === "source" ? "result" : "source")}>四隅を合わせる</button>
      {view === "source" && <>
        <label>元写真の倍率
          <select value={zoom} onChange={event => setZoom(Number(event.target.value))}>
            <option value={1}>100%</option>
            <option value={1.5}>150%</option>
            <option value={2}>200%</option>
          </select>
        </label>
        <button type="button" onClick={() => onChange({ corners: normalizePaperPhotoAdjustment().corners })}>四隅をリセット</button>
        <button type="button" className="paper-perspective__show-result" onClick={() => setView("result")}>補正後を見る</button>
      </>}
    </div>
    <div className="paper-perspective__panes" data-view={view}>
      <section className="paper-perspective__pane paper-perspective__pane--source">
        <h3>元写真</h3>
        <div className="paper-perspective__viewport">
          <div className="paper-perspective__mat">
            <div ref={sourceCanvas} className="paper-perspective__canvas"
              style={{ "--photo-ratio": dimensions ? dimensions.width / dimensions.height : 1, "--photo-zoom": zoom }}>
              <img src={url} alt="元写真" draggable={false} onLoad={event => {
                const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
                if (width && height) setNaturalSize({ width, height });
              }} />
              <PhotoPerspectiveHandles corners={value.corners} size={sourceSize}
                onChange={corners => onChange({ corners })} onCornerDrag={setActiveCorner} />
            </div>
          </div>
        </div>
        {loupePoint && <div className="paper-perspective__loupe" aria-hidden="true"
          data-side={loupePoint[0] < 50 ? "end" : "start"} data-vertical={loupePoint[1] < 50 ? "end" : "start"}>
          <img src={url} alt="" draggable={false} style={{
            width: sourceSize.width * 2, height: sourceSize.height * 2,
            left: `calc(50% - ${sourceSize.width * loupePoint[0] / 50}px)`,
            top: `calc(50% - ${sourceSize.height * loupePoint[1] / 50}px)`
          }} />
        </div>}
      </section>
      <section className="paper-perspective__pane paper-perspective__pane--result">
        <h3>補正後</h3>
        <div className="paper-perspective__viewport">
          <div className="paper-perspective__mat">
            <PaperPhotoRangePreview canvas={resultCanvas} url={url} value={value}
              dimensions={result} size={resultSize} onChange={onChange} />
          </div>
        </div>
      </section>
    </div>
    <div className="paper-perspective__footer">
      <div className="paper-perspective__toolbar paper-perspective__framing-controls">
        <div className="paper-perspective__zoom" role="group" aria-label="写真の拡大・縮小">
          <button type="button" aria-label="縮小" disabled={value.zoom <= 1}
            onClick={() => onChange({ zoom: Math.round((value.zoom - .1) * 100) / 100 })}>−</button>
          <output aria-label="拡大率">{Math.round(value.zoom * 100)}%</output>
          <button type="button" aria-label="拡大" disabled={value.zoom >= 3}
            onClick={() => onChange({ zoom: Math.round((value.zoom + .1) * 100) / 100 })}>＋</button>
        </div>
        <label className="paper-perspective__angle">傾き
          <input type="range" min={-45} max={45} step={1} value={value.angle}
            onChange={event => onChange({ angle: Number(event.target.value) })} />
          <output aria-label="傾きの角度">{value.angle}°</output>
        </label>
        <button type="button" onClick={() => {
          const { x, y, zoom, angle } = normalizePaperPhotoAdjustment();
          onChange({ x, y, zoom, angle });
        }}>位置・倍率・傾きを戻す</button>
      </div>
      {qualityNotice}
      <p className="paper-perspective__hint">{view === "source"
        ? "写真の角に点を合わせます。辺のバーは両端を一緒に動かせます。"
        : "写真をドラッグして移動。拡大・縮小はピンチ、または−／＋で調整できます。"}</p>
    </div>
  </dialog>;
}
