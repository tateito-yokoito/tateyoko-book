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

export default function PaperPhotoPerspective({ photo, url, value, onChange, onBack }) {
  const dialog = useRef(null);
  const sourceCanvas = useRef(null);
  const resultCanvas = useRef(null);
  const titleId = useId();
  const sourceSize = useCanvasSize(sourceCanvas);
  const resultSize = useCanvasSize(resultCanvas);
  const [naturalSize, setNaturalSize] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState("source");
  const [activeCorner, setActiveCorner] = useState(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);

  const dimensions = bookPhotoDimensions(photo.width, photo.height) ?? naturalSize;
  const result = dimensions && paperPhotoDimensions({ ...dimensions, adjustment: value });
  const style = paperPhotoAdjustmentStyle(value, resultSize.width, resultSize.height);
  const loupePoint = activeCorner === null ? null : value.corners[activeCorner];
  const close = () => {
    dialog.current.close();
    onBack();
  };

  return <dialog ref={dialog} className="paper-perspective" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="paper-perspective__header">
      <h2 id={titleId} className="font-semibold">台形補正</h2>
      <button type="button" className="book-finishing__primary" onClick={close}>紙面に戻る</button>
    </header>
    <div className="paper-perspective__toolbar">
      <div className="paper-perspective__switch" role="group" aria-label="表示する写真">
        <button type="button" aria-pressed={view === "source"} onClick={() => setView("source")}>元写真</button>
        <button type="button" aria-pressed={view === "result"} onClick={() => setView("result")}>補正後</button>
      </div>
      <label>元写真の倍率
        <select value={zoom} onChange={event => { setZoom(Number(event.target.value)); setView("source"); }}>
          <option value={1}>100%</option>
          <option value={1.5}>150%</option>
          <option value={2}>200%</option>
        </select>
      </label>
      <button type="button" onClick={() => onChange({ corners: normalizePaperPhotoAdjustment().corners })}>四隅をリセット</button>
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
            <div ref={resultCanvas} className="paper-perspective__canvas paper-perspective__result"
              style={{ "--photo-ratio": result ? result.width / result.height : 1 }}>
              <div className="paper-perspective__framing" style={{ transform: style.framing }}>
                <img src={url} alt="紙面に載る補正後の写真" draggable={false} style={{ transform: style.perspective }} />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
    <p className="paper-perspective__hint">角は一つずつ、辺のバーは両端を一緒に動かせます。</p>
  </dialog>;
}
