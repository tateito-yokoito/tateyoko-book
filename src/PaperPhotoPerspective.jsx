import { X, RotateCcw } from "lucide-react";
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
  const lastTap = useRef(null);
  const touchStart = useRef(null);
  useEffect(() => {
    const element = canvas.current;
    const wheel = event => {
      if (!event.deltaY || event.ctrlKey || event.metaKey || pointers.current.size) return;
      event.preventDefault();
      const zoom = Math.min(3, Math.max(1, value.zoom - Math.sign(event.deltaY) * .1));
      const scale = zoom / value.zoom;
      const frame = element.getBoundingClientRect();
      const offset = (position, pointer, extent) =>
        50 + (position - 50) * scale + (1 - scale) * 200 * (pointer / extent - .5);
      onChange({ zoom, x: offset(value.x, event.clientX - frame.left, frame.width),
        y: offset(value.y, event.clientY - frame.top, frame.height) });
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [canvas, value, onChange]);
  const snapshot = (element, adjustment) => {
    const frame = element.getBoundingClientRect();
    start.current = { frame, adjustment, point: photoGesture(pointers.current, frame) };
  };
  const move = event => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const tap = touchStart.current;
    if (tap && Math.hypot(tap.x-event.clientX, tap.y-event.clientY)>8) touchStart.current = null;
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
    const tap = touchStart.current;
    touchStart.current = null;
    if (tap && event.type === "pointerup" && event.timeStamp - tap.time < 250) {
      const prev = lastTap.current;
      if (prev && tap.time - prev.time < 350 && Math.hypot(tap.x-prev.x, tap.y-prev.y)<24) {
        onChange({ x:50, y:50, zoom:1 });
        lastTap.current = null;
      } else lastTap.current = tap;
    } else lastTap.current = null;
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
      touchStart.current = event.pointerType === "touch" && !pointers.current.size
        ? { x:event.clientX, y:event.clientY, time:event.timeStamp } : null;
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

export default function PaperPhotoPerspective({ inline, expanded, surface, setSurface, expandButton, qualityNotice, photo, url, value, onChange, onBack }) {
  const dialog = useRef(null);
  const sourceCanvas = useRef(null);
  const resultCanvas = useRef(null);
  const titleId = useId();
  const sourceSize = useCanvasSize(sourceCanvas);
  const resultSize = useCanvasSize(resultCanvas);
  const [naturalSize, setNaturalSize] = useState(null);

  const [localView, setLocalView] = useState("result");
  const view=surface ?? localView, setView=setSurface ?? setLocalView;
  const [activeCorner, setActiveCorner] = useState(null);
  useEffect(() => {
    if (!inline) dialog.current.showModal();
    else dialog.current.focus({preventScroll:true});
  }, []);

  const dimensions = bookPhotoDimensions(photo.width, photo.height) ?? naturalSize;
  const result = dimensions && paperPhotoDimensions({ ...dimensions, adjustment: value });
  const loupePoint = activeCorner === null ? null : value.corners[activeCorner];
  const close = () => {
    if (!inline) dialog.current.close();
    onBack();
  };

  const Container=inline ? "div" : "dialog";
  return <Container ref={dialog} tabIndex={inline ? -1 : undefined} onKeyDown={e=>{if(inline && !expanded && e.key==="Escape"){e.stopPropagation();close();}}} className={inline ? "paper-perspective inline-adjust" : "paper-perspective"} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="paper-perspective__header">
      {expandButton}
      <h2 style={{marginRight:"auto"}} id={titleId} className="font-semibold">写真の調整</h2>
      {!expanded && <button type="button" className="photo-close" aria-label="調整を閉じる" title="調整を閉じる" onClick={close}><X size={21} aria-hidden="true"/></button>}
      <div role="group" aria-label="調整方法" className="adjust-switch">
        <button type="button" aria-pressed={view==="result"} onClick={()=>setView("result")}>ズーム・傾き</button>
        <button type="button" aria-pressed={view==="source"} onClick={()=>setView("source")}>台形補正</button>
      </div>
    </header>
    <div className="paper-perspective__panes" data-view={view}>
      <section className="paper-perspective__pane paper-perspective__pane--source">
        <h3>元写真</h3>
        <div className="paper-perspective__viewport">
          <div className="paper-perspective__mat">
            <div ref={sourceCanvas} className="paper-perspective__canvas"
              style={{ "--photo-ratio": dimensions ? dimensions.width / dimensions.height : 1 }}>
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
        {view === "source" && <h3>仕上がり</h3>}
        <div className="paper-perspective__viewport">
          <div className="paper-perspective__mat">
            <PaperPhotoRangePreview canvas={resultCanvas} url={url} value={value}
              dimensions={result} size={resultSize} onChange={onChange} />
          </div>
        </div>
      </section>
    </div>
    <div className="paper-perspective__footer">
      {view === "source" ? <div className="paper-perspective__toolbar">
        <button type="button" className="photo-reset" aria-label="四隅をリセット" onClick={() => onChange({ corners: normalizePaperPhotoAdjustment().corners })}><RotateCcw size={15} aria-hidden="true"/>リセット</button>
      </div> : <div className="paper-perspective__toolbar paper-perspective__framing-controls">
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
        <button type="button" className="photo-reset" aria-label="ズーム・位置・傾きをリセット" onClick={() => {
          const { x, y, zoom, angle } = normalizePaperPhotoAdjustment();
          onChange({ x, y, zoom, angle });
        }}><RotateCcw size={15} aria-hidden="true"/>リセット</button>
      </div>}
      {qualityNotice}
    </div>
  </Container>;
}
