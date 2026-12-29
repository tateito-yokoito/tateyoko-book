import React, { useRef } from "react";

const cornerLabels = ["左上", "右上", "右下", "左下"];
const edges = [
  { label: "上辺", points: [0, 1], axis: 1, min: 0, max: 40 },
  { label: "右辺", points: [1, 2], axis: 0, min: 60, max: 100 },
  { label: "下辺", points: [3, 2], axis: 1, min: 60, max: 100 },
  { label: "左辺", points: [0, 3], axis: 0, min: 0, max: 40 }
];
const arrowOffsets = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export default function PhotoPerspectiveHandles({ corners, size, onChange, onCornerDrag }) {
  const drag = useRef(null);
  const changeCorner = (index, point) => onChange(corners.map((old, i) => i === index ? point : old));
  const changeEdge = ({ points, axis, min, max }, delta, startCorners) => {
    const coordinates = points.map(index => startCorners[index][axis]);
    // Limit both ends together so the edge keeps its angle at the boundary.
    const shift = Math.max(min - Math.min(...coordinates), Math.min(max - Math.max(...coordinates), delta));
    onChange(startCorners.map((point, index) => points.includes(index)
      ? point.map((coordinate, i) => i === axis ? coordinate + shift : coordinate)
      : point));
  };
  const start = (event, handle) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { handle, x: event.clientX, y: event.clientY, start: corners };
    if (typeof handle === "number") onCornerDrag?.(handle);
  };
  const stop = () => {
    drag.current = null;
    onCornerDrag?.(null);
  };
  const move = event => {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { handle, x, y, start } = drag.current;
    const dx = 100 * (event.clientX - x) / size.width;
    const dy = 100 * (event.clientY - y) / size.height;
    if (typeof handle === "number") changeCorner(handle, [start[handle][0] + dx, start[handle][1] + dy]);
    else changeEdge(handle, handle.axis === 0 ? dx : dy, start);
  };
  return <>
    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 100 100"
      preserveAspectRatio="none" aria-hidden="true">
      <polygon points={corners.map(point => point.join(",")).join(" ")} fill="none" stroke="white" strokeWidth={onCornerDrag ? "1.5" : "1"}
        vectorEffect={onCornerDrag ? "non-scaling-stroke" : undefined} />
    </svg>
    {edges.map(edge => {
      const [[x1, y1], [x2, y2]] = edge.points.map(index => corners[index]);
      const dx = (x2 - x1) * size.width / 100;
      const dy = (y2 - y1) * size.height / 100;
      return <button key={edge.label} type="button" aria-label={edge.label + "を平行移動"}
        className="book-paper-photo-editor__edge"
        style={{
          left: (x1 + x2) / 2 + "%",
          top: (y1 + y2) / 2 + "%",
          width: Math.min(62, Math.hypot(dx, dy) * .5),
          transform: `translate(-50%, -50%) rotate(${Math.atan2(dy, dx)}rad)`,
          cursor: edge.axis === 0 ? "ew-resize" : "ns-resize"
        }}
        onPointerDown={event => start(event, edge)} onPointerMove={move} onLostPointerCapture={stop}
        onKeyDown={event => {
          const delta = arrowOffsets[event.key]?.[edge.axis];
          if (delta) {
            event.preventDefault();
            changeEdge(edge, delta, corners);
          }
        }} />;
    })}
    {corners.map(([x, y], index) => <button key={cornerLabels[index]} type="button" aria-label={cornerLabels[index] + "の角"}
      className={onCornerDrag ? "paper-perspective__corner"
        : "absolute z-20 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[#28493d]"}
      style={{ left: x + "%", top: y + "%", touchAction: "none" }}
      onPointerDown={event => start(event, index)} onPointerMove={move} onLostPointerCapture={stop}
      onKeyDown={event => {
        const offset = arrowOffsets[event.key];
        if (offset) { event.preventDefault(); changeCorner(index, [x + offset[0], y + offset[1]]); }
      }} />)}
  </>;
}
