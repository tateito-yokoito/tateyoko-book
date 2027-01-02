import {ProofBar} from "./BookProofReview.jsx";
import { Download, Maximize, X } from "lucide-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

const PAGE_WIDTH = 688;
const PAGE_HEIGHT = 971;
const GAP = 8;
const SIDE_GUTTER = 26;
const MIN_SPREAD_PAGE_WIDTH = 198;
const MIN_SPREAD_WIDTH = MIN_SPREAD_PAGE_WIDTH * 2 + GAP + SIDE_GUTTER * 2;

// The viewer and PDF consume the same print HTML. Keep its CSS and render one
// page per iframe; a srcDoc script would be blocked by the app's strict CSP.
export function bookViewerPages(printHtml) {
  if (!printHtml || typeof DOMParser === "undefined") return [];
  const document = new DOMParser().parseFromString(printHtml, "text/html");
  const sections = [...document.querySelectorAll("section.book-page")];
  const override = document.createElement("style");
  override.textContent = `html,body{margin:0!important;padding:0!important;width:${PAGE_WIDTH}px!important;height:${PAGE_HEIGHT}px!important;overflow:hidden!important;background:white!important}section.book-page{display:block!important;margin:0!important;box-shadow:none!important;break-after:auto!important;page-break-after:auto!important}`;
  document.head.append(override);
  return sections.map((section, index) => {
    const page = section.cloneNode(true);
    document.querySelectorAll("section.book-page").forEach(node => node.remove());
    document.body.append(page);
    const html = `<!DOCTYPE html>${document.documentElement.outerHTML}`;
    page.remove();
    // Preserve the original page order even when two half photos share one page.
    return { number: index + 1, html, proofText: section.textContent.trim() };
  });
}

function PageFrame({ select, html, scale, blank = false }) {
  const width = PAGE_WIDTH * scale;
  const height = PAGE_HEIGHT * scale;
  if (blank) return <div aria-hidden="true" style={{ width, height, flex: "none" }} />;
  return <div {...select} style={{ cursor:select ? "pointer" : undefined, width, height, flex: "none", position: "relative", boxShadow: "0 8px 30px #0005", background: "white" }}>
    <iframe title="本の紙面" srcDoc={html} sandbox="" style={{ width: PAGE_WIDTH, height: PAGE_HEIGHT, border: 0, position: "absolute", left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: "top left", pointerEvents: "none" }} />
  </div>;
}

function storyEditingPages(pages, storyId) {
  const storyIndex = pages.findIndex(item => item.storyId === storyId);
  if (storyIndex < 0) return null;
  const story = pages[storyIndex];
  const belongsToTheme = item => item.storyId === storyId || (Boolean(item.storyId) && (
    story.themeCode && item.themeCode ? story.themeCode === item.themeCode
      : Boolean(story.themeLabel && item.themeLabel === story.themeLabel)
  ));
  const edge = direction => {
    let boundary = storyIndex;
    for (let index = storyIndex + direction; pages[index]; index += direction) {
      const item = pages[index];
      if (item.kind === "blank") continue;
      if (!belongsToTheme(item)) break;
      boundary = index;
    }
    return boundary + 1;
  };
  return { first: edge(-1), last: edge(1) };
}

export default function BookPaperViewer({ open, printHtml, pages = [], initialStoryId = null, initialPageNumber = null, startAtPhoto = false, onClose, onDownload, downloading, downloadError,
  onEditPhotos, onEditStory, onPreviewStories, jump, onSpread, onVisibleStory, editingPhotos, editingStory, proof, toolbarAction, inline = false }) {
  const stageRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const embedded = inline && !expanded;
  const close = () => inline ? setExpanded(false) : onClose();
  const anchorRef = useRef(null);
  const editingStoryRef = useRef(null);
  const touchRef = useRef(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const viewerPages = useMemo(() => open ? bookViewerPages(printHtml) : [], [open, printHtml]);
  const total = viewerPages.length;
  const editingId = editingStory || editingPhotos;
  const editingRange = useMemo(() => editingId ? storyEditingPages(pages, editingId) : null,
    [pages, editingId]);
  const desktop = size.width >= MIN_SPREAD_WIDTH;
  const spreadStart = n => n <= 1 ? 1 : Math.floor(n / 2) * 2;
  const first = desktop ? spreadStart(page) : page;
  const last = desktop && first > 1 ? Math.min(total, first + 1) : first;
  const visiblePages = pages.slice(first - 1, last);
  const visibleStoryIds = [...new Set(visiblePages.map(item => item.storyId).filter(Boolean))];
  const photoStoryScope = JSON.stringify([...new Set([...visibleStoryIds, editingPhotos].filter(Boolean))]);
  useEffect(() => {
    if (open) onPreviewStories?.(JSON.parse(photoStoryScope));
  }, [open, photoStoryScope, onPreviewStories]);
  const count = desktop ? 2 : 1;
  const fit = Math.min(.98, (size.width - SIDE_GUTTER * 2 - (count - 1) * GAP) / (PAGE_WIDTH * count),
    (size.height - 12) / PAGE_HEIGHT);
  const scale = Math.max(.1, fit * zoom);

  useEffect(() => {
    if (!open || !stageRef.current) return;
    const observer = new ResizeObserver(entries => {
      const rect = entries[0]?.contentRect;
      if (rect?.width && rect.height) setSize({ width: rect.width, height: rect.height });
    });
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [open, embedded]);

  useEffect(() => {
    if (!open) return;
    anchorRef.current = null;
    const firstStoryPage = initialStoryId && pages.find(item => item.storyId === initialStoryId);
    const photoPage = startAtPhoto && initialStoryId
      && pages.find(item => item.storyId === initialStoryId && item.photoPage?.figures.length);
    setPage(initialPageNumber ?? (photoPage || firstStoryPage)?.pageNumber ?? 1);
    setZoom(1);
  }, [open, initialStoryId, initialPageNumber, startAtPhoto, jump]);

  useEffect(() => {
    if (!open) return;
    const previousEditingStory = editingStoryRef.current;
    editingStoryRef.current = editingPhotos;
    const anchor = anchorRef.current;
    if (!anchor) return;
    if (editingPhotos && editingPhotos !== previousEditingStory) {
      const visible = pages.slice(first - 1, last);
      if (!visible.some(item => item.storyId === editingPhotos && item.photoPage?.figures?.length)) {
        const withPhotos = pages.find(item => item.storyId === editingPhotos && item.photoPage?.figures?.length);
        if (withPhotos) {
          setPage(withPhotos.pageNumber);
          return;
        }
      }
      if (editingRange) setPage(current => Math.max(editingRange.first, Math.min(editingRange.last, current)));
      return;
    }
    const found = anchor.storyId && (pages.find(item => item.storyId === anchor.storyId
      && item.kind === anchor.kind && item.partIndex === anchor.partIndex)
      || pages.find(item => item.storyId === anchor.storyId));
    if (found) setPage(found.pageNumber);
    else if (editingRange) setPage(current => Math.max(editingRange.first, Math.min(editingRange.last, current)));
  }, [pages, open, editingPhotos, editingRange]);

  useEffect(() => {
    if (!open) return;
    const item = pages[page - 1];
    if (item) anchorRef.current = { storyId: item.storyId, kind: item.kind, partIndex: item.partIndex };
  }, [open, page]);

  const leftId = visiblePages[0]?.storyId || null;
  const rightId = visiblePages[1]?.storyId || null;
  useEffect(()=>{
    if(open) onSpread?.({leftId,rightId});
  },[open,leftId,rightId,onSpread]);
  const selection = n => {
    const item=pages[n-1];
    if(!onVisibleStory || !item?.storyId || !desktop || leftId===rightId) return;
    const select=()=>{ setPage(n); onVisibleStory(item.storyId); };
    return {role:"button",tabIndex:0,"aria-label":n+"ページの語りを選択", onClick:select,
      onKeyDown:e=>{if(e.key==="Enter" || e.key===" "){e.preventDefault();select();}}};
  };
  const visibleId = pages[page-1]?.storyId || visibleStoryIds[0];
  useEffect(() => {
    if (open && visibleId) onVisibleStory?.(visibleId);
  }, [open, visibleId, onVisibleStory]);

  const pageInDirection = (current, delta) => {
    if (zoom > 1 || (editingId && !editingRange)) return null;
    const spread = spreadStart(current);
    const next = desktop ? spread + (delta > 0 ? (spread === 1 ? 1 : 2) : (spread <= 2 ? -1 : -2))
      : current + delta;
    if (next < 1 || next > total) return null;
    if (!editingRange) {
      if (delta>0 && desktop && next>1 && pages[next]?.kind==="story-opener") return next+1;
      return next;
    }
    const nextEnd = desktop && next > 1 ? Math.min(total, next + 1) : next;
    if (nextEnd < editingRange.first || next > editingRange.last) return null;
    // At the chapter boundary a spread can straddle two themes. Anchor to the
    // page in the edited theme so resizing still lands in that theme.
    return Math.max(next, editingRange.first);
  };

  const move = delta => {
    setPage(current => pageInDirection(current, delta) ?? current);
  };

  useEffect(() => {
    if (!open || embedded || editingId) return;
    const keydown = event => {
      if (event.target.closest?.(".proof-dialog")) return;
      if (event.key === "Escape") close();
      if (event.key === "ArrowRight") { event.preventDefault(); move(1); }
      if (event.key === "ArrowLeft") { event.preventDefault(); move(-1); }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [open, embedded, desktop, total, zoom, onClose, editingId]);

  if (!open) return null;
  const fullScreenLabel = embedded ? "全画面" : "閉じる";
  const downloadLabel = downloading ? "PDFを作成中…" : "校正用PDFをダウンロード（入稿不可）";
  const viewer = <div className={`book-paper-viewer ${embedded ? "book-paper-embedded flex flex-col book-user-light" : "fixed inset-0 z-[10001] flex flex-col book-user-light pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"}`}
    role={embedded ? "region" : "dialog"} aria-modal={embedded ? undefined : "true"} aria-label="本の紙面を見る">
    <header className="book-paper-viewer__toolbar">
      <button type="button" className="book-paper-viewer__action" aria-label={fullScreenLabel} title={fullScreenLabel}
        disabled={Boolean(editingId)} onClick={embedded ? () => setExpanded(true) : close}>
        {embedded ? <Maximize size={16} aria-hidden="true" /> : <X size={17} aria-hidden="true" />}
        <span className="book-paper-viewer__action-text">{fullScreenLabel}</span>
      </button>
      <div className="book-paper-viewer__position">
        <span aria-live="polite">{first === last ? first : `${first}–${last}`} / {total}<span className="book-paper-viewer__action-text">ページ</span></span>
        {toolbarAction}
      </div>
      <button type="button" className="book-paper-viewer__action" aria-label="縮小" onClick={() => setZoom(value => Math.max(1, value - .5))}>−</button>
      <button type="button" className="book-paper-viewer__action" aria-label="拡大" onClick={() => setZoom(value => Math.min(3, value + .5))}>＋</button>
      {onDownload && <button type="button" className="book-paper-viewer__action" onClick={onDownload}
        disabled={downloading || Boolean(editingId)} aria-label={downloadLabel} title={downloadLabel}>
        <Download size={17} aria-hidden="true" /><span className="book-paper-viewer__action-text">{downloading ? "作成中…" : "校正用PDF"}</span>
      </button>}
    </header>
    <div ref={stageRef} className="relative min-h-0 flex-1 overflow-auto" onTouchStart={event => { if (event.touches.length === 1) touchRef.current = [event.touches[0].clientX, event.touches[0].clientY]; }} onTouchEnd={event => {
      if (!touchRef.current || event.changedTouches.length !== 1) return;
      const dx = event.changedTouches[0].clientX - touchRef.current[0];
      const dy = event.changedTouches[0].clientY - touchRef.current[1];
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) move(dx < 0 ? 1 : -1);
      touchRef.current = null;
    }}>
      {downloadError && <p role="alert" className="book-paper-viewer__download-error">{downloadError}</p>}
      <div key={`${desktop ? "spread" : "single"}-${first}`} className="book-paper-turn flex min-h-full items-center justify-center" style={{ minWidth: count * PAGE_WIDTH * scale + (count - 1) * GAP + SIDE_GUTTER * 2, minHeight: `max(100%, ${PAGE_HEIGHT * scale + 12}px)`, gap: GAP }}>
        {desktop && first === 1 && <PageFrame blank scale={scale} />}
        <PageFrame select={selection(first)} html={viewerPages[first - 1]?.html || ""} scale={scale} />
        {desktop && first > 1 && last > first && <PageFrame select={selection(last)} html={viewerPages[last - 1]?.html || ""} scale={scale} />}
      </div>
      <button type="button" disabled={pageInDirection(page, -1) === null} onClick={() => move(-1)} aria-label="前のページ" className="absolute left-1 top-1/2 rounded-full border border-[var(--book-line)] bg-[var(--book-surface)] text-[var(--book-primary)] px-3 py-3 text-xl">‹</button>
      <button type="button" disabled={pageInDirection(page, 1) === null} onClick={() => move(1)} aria-label="次のページ" className="absolute right-1 top-1/2 rounded-full border border-[var(--book-line)] bg-[var(--book-surface)] text-[var(--book-primary)] px-3 py-3 text-xl">›</button>
    </div>
    {proof && !editingId && visiblePages.length>0 && <ProofBar key={proof.pid} {...proof}
      first={first} desktop={desktop} last={last===total}
      pages={visiblePages.map((item,i)=>({...item,pageNumber:first+i,proofText:viewerPages[first+i-1]?.proofText||""}))}/>}
    {(onEditPhotos || onEditStory) && embedded && visibleStoryIds.length > 0 && !editingId && <footer className="border-t border-[var(--book-line)] p-3 text-center">
      {onEditPhotos && embedded && !editingId && visibleStoryIds.map(storyId => {
        const edit = onEditPhotos(storyId);
        if (!edit) return null;
        return <button type="button" key={storyId} onClick={edit.open}
          className={edit.label ? "book-finishing__primary m-1 px-4 py-2 text-sm" : "m-1 rounded-full border border-[var(--book-line)] px-4 py-2 text-sm"}>
          {edit.label ?? (visibleStoryIds.length > 1 ? `${edit.title}の写真を編集` : "写真を編集")}
        </button>;
      })}
      {onEditStory && embedded && !editingId && visibleStoryIds.map(storyId => {
        const edit = onEditStory(storyId);
        const side = visiblePages[0]?.storyId === storyId ? "左ページ" : "右ページ";
        return edit && <button type="button" key={storyId} onClick={edit.open} className="story-preview__pick">
          <small>{edit.label ?? (visibleStoryIds.length > 1 ? side : "この語りを編集")}</small>
          <span>{edit.title}</span>
        </button>;
      })}
    </footer>}
  </div>;
  return embedded ? viewer : createPortal(viewer, document.body);
}
