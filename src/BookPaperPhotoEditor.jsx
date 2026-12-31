import { Check, ChevronDown, TriangleAlert, X } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { BOOK_PHOTO_LAYOUT_LABELS, normalizePaperPhotoAdjustment } from "./lib/bookPhotoLayout.js";
import PaperPhotoPerspective from "./PaperPhotoPerspective.jsx";
import { STORY_PHOTO_LIMIT } from "./lib/storyPhotoLimit.js";

function SizeArrows({inward=false}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
    {[0,90,180,270].map(angle=><path key={angle} transform={`rotate(${angle} 12 12)`} d={inward?"M3 3L9 9M4 9H9V4":"M9 9L3 3M8 3H3V8"}/>)}
  </svg>;
}

const button = "rounded-lg border border-[var(--book-line)] px-3 py-2 text-xs disabled:opacity-40";

export default function BookPaperPhotoEditor({ story, photos, qualityByPhoto, previewUrl = photo => photo.url, variant, variants, onChange, onCancel, onSave, onFiles, onRecords, busy, error, activePanel, onPanelChange, addPanel, initialSelectedId, onPhotoSelect, afterEditor, inlineAdjustment, draftActions, externalActions }) {
  const [selectedId, setSelectedId] = useState(initialSelectedId ?? photos[0]?.id);
  const [perspectiveOpen, setPerspectiveOpen] = useState(false);
  const panelId = React.useId();
  const hasPanels = Boolean(onPanelChange);
  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId]);
  const files = useRef(null);
  const current = photos.find(photo => photo.id === selectedId) || photos[0];
  const index = photos.indexOf(current);
  const quality = qualityByPhoto?.get(current?.id);
  const qualityNotice = quality?.low ?
    <details key={current.id} className="print-alert">
      <summary><TriangleAlert size={16} aria-hidden="true"/><span role="status">印刷画質 <strong>低め</strong>　約{quality.ppi} ppi</span><ChevronDown size={16} aria-hidden="true"/></summary>
      <p>目安は{quality.minimum} ppi以上です。写真サイズかズームを小さくすると改善できます。</p>
    </details> :
    quality !== undefined && <p role="status" className="text-xs">{quality ? <>印刷画質　<strong>{quality.ppi >= 240 ? "良好" : "標準"}</strong>　約{quality.ppi} ppi</> : "印刷画質　確認できません（元写真の画素数が不明です）"}</p>;
  const value = normalizePaperPhotoAdjustment(current?.adjustment);
  const update = patch => onChange(photos.map(photo => photo.id === current.id
    ? { ...photo, adjustment: normalizePaperPhotoAdjustment({ ...value, ...patch }) } : photo), variant);
  const choose = id => {
    setSurface("result");
    setSelectedId(id);
    onPhotoSelect?.(id);
  };
  const reorder = offset => {
    const next = [...photos];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next, variant);
  };
  const orderButtons = (hasPanels ? photos.length > 1 : Boolean(current)) && <div className="flex flex-wrap gap-1" role="group" aria-label="写真の順番">
    <button className={button} type="button" disabled={index < 1} onClick={() => reorder(-1)}>前へ</button>
    <button className={button} type="button" disabled={index === photos.length - 1} onClick={() => reorder(1)}>後ろへ</button>
  </div>;
  const layoutSelect = variants.length > 1 && <label className="block text-xs">写真の配置
    <select className={button + " mt-1 block w-full bg-[var(--book-surface)]"} value={variant} onChange={event => onChange(photos,event.target.value)}>
      {variants.map(key => <option key={key} value={key}>{BOOK_PHOTO_LAYOUT_LABELS[key]}</option>)}
    </select>
  </label>;

  const removalDialog = useRef(null);
  const confirmRemoval = () => removalDialog.current.showModal();
  const removeCurrent = () => {
    removalDialog.current.close();
    if (!current) return;
    const next = photos.filter(photo => photo !== current);
    onChange(next, variant);
    choose(next[Math.min(index, next.length - 1)]?.id);
    if (hasPanels) onPanelChange("adjust");
    if (!next.length) {
      setPerspectiveOpen(false);
      setExpanded(false);
    }
  };
  const adjustment = !hasPanels && <button type="button" className={button} disabled={!current} aria-haspopup="dialog"
    onClick={() => setPerspectiveOpen(true)}>写真の範囲を調整</button>;

  const printSizeControl = inlineAdjustment && current && quality && <div className="print-size">
        <div className="flex justify-between items-center gap-1">
          <strong>紙面での写真サイズ</strong>
          {quality && <span>{Math.round(quality.width)} × {Math.round(quality.height)} mm</span>}
        </div>
        {(quality.resizable || photos.length>1) && <div role="group" aria-label="紙面での写真サイズ" className="print-size-options">
          {[...(photos.length>1?[["auto","おまかせ"]]:[]),["standard","標準"],["large","大きく"],["max","最大"]].map(([size,label])=>
            <button disabled={busy} key={size} type="button" aria-pressed={(current.printSize || "standard")===size}
              onClick={()=>{if((current.printSize || "standard")!==size)
                onChange(photos.map(item=>item.id===current.id ? {...item, printSize:size} : item),variant);
              }}>{label}</button>)}
        </div>}
      </div>;
  const [expanded,setExpanded] = useState(false);
  const [surface,setSurface] = useState("result");
  const modal=useRef(null);
  const opener=useRef(null);
  React.useLayoutEffect(()=>{
    if(!expanded) return;
    const node=modal.current;
    node.showModal();
    return ()=>node.close();
  },[expanded]);
  const collapse=()=>{
    setExpanded(false);
    requestAnimationFrame(()=>opener.current?.focus({preventScroll:true}));
  };
  const expandButton=inlineAdjustment && (expanded || current) && (expanded ?
    <button type="button" className="photo-expand photo-shrink" aria-label="拡大表示を閉じる" title="拡大表示を閉じる" onClick={collapse}><SizeArrows inward/></button> :
    <button type="button" ref={opener} className="photo-expand" aria-label="大きく開く" title="大きく開く" aria-haspopup="dialog" onClick={()=>setExpanded(true)}><SizeArrows/></button>);
  const captionField=current && <label className="book-paper-photo-editor__caption">
    <span>キャプション（任意）</span>
    <small>{Array.from(current.caption || "").length}文字 ／ 目安60文字</small>
    <textarea rows={2} className={button} disabled={busy} aria-label={`写真 ${index+1} の説明`}
      placeholder="いつ頃、どこで、誰と撮った写真ですか？" maxLength={240}
      value={current.caption || ""} onChange={event=>{
        const caption=event.target.value.replace(/[\r\n]+/g," ");
        onChange(photos.map(item=>item.id===current.id ? {...item,caption,bookCaption:caption} : item),variant);
      }}/>
  </label>;
  const adjustView=current && <PaperPhotoPerspective key={current.id} inline expanded={expanded}
    surface={surface} setSurface={setSurface} expandButton={expandButton}
    qualityNotice={!expanded && <>{printSizeControl}{qualityNotice}</>} photo={current} url={previewUrl(current)}
    value={value} onChange={update} onBack={()=>{setSurface("result");setPerspectiveOpen(false)}} />;
  const choosing=inlineAdjustment && activePanel==="add";
  const previous=useRef("adjust");
  const startAdd=()=>{previous.current=activePanel;onPanelChange("add")};
  const closeAdd=()=>{if(!busy)onPanelChange(previous.current || "adjust")};
  const picker=choosing && <section aria-label="写真を追加" className="glass-card book-paper-photo-editor photo-source" onKeyDown={e=>{
    if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeAdd()}
  }}>
    <header className="flex items-center justify-between"><h2 className="font-semibold">写真を追加</h2>
      <button autoFocus type="button" className="photo-close" aria-label="写真の追加を閉じる" disabled={busy} onClick={closeAdd}><X size={21}/></button>
    </header>
    <fieldset disabled={busy}>{addPanel}</fieldset>
    {busy && <p role="status">読み込み中…</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
  if (inlineAdjustment && perspectiveOpen && current && !expanded && !choosing) return <><section className="glass-card book-paper-photo-editor">
    {adjustView}
    {captionField}
    {error && <p role="alert">{error}</p>}
  </section>{draftActions}</>;
  const editor=<section aria-label="写真を編集" className="glass-card book-paper-photo-editor">
    <header className="flex flex-wrap items-center justify-between gap-1">{expandButton}<h2 className="font-semibold" style={{marginRight:"auto"}}>写真を編集</h2>
      <span className="text-xs">{photos.length} / {STORY_PHOTO_LIMIT}枚</span></header>
    <p className="text-sm">{story.question}</p>
    <fieldset disabled={busy} className="book-paper-photo-editor__fields">
      {inlineAdjustment && !current ? <button className="first-photo-add" type="button" onClick={startAdd}>＋写真を追加</button> : <>
      <ol className="book-paper-photo-editor__photos">
        {hasPanels && <li className="book-paper-photo-editor__add">
          <button className={button} type="button" aria-label="＋写真追加"
            disabled={photos.length >= STORY_PHOTO_LIMIT}
            onClick={startAdd}>＋写真追加</button>
        </li>}
        {photos.map((photo, i) => <li key={photo.id}>
          <button className={button + " book-paper-photo-editor__select flex w-full items-center justify-center"} type="button"
            onClick={() => choose(photo.id)} aria-pressed={current?.id === photo.id} aria-label={`写真 ${i + 1}`}>
            <span className="book-paper-photo-editor__thumb">
              <img src={previewUrl(photo)} alt="" className="rounded object-contain" />
              {current?.id === photo.id && <span className="book-paper-photo-editor__check" aria-hidden="true"><Check size={11} strokeWidth={3} /></span>}
            </span>
          </button>
        </li>)}
      </ol>
      {printSizeControl}
      {(!perspectiveOpen || expanded) && qualityNotice}
      {hasPanels ? <>
        <div className="book-paper-photo-editor__tabs" role="group" aria-label="写真の操作">
          {[
            ["layout", "配置を変える", "配置を変える", !orderButtons && !layoutSelect],
            ["adjust", "写真の調整", "写真の調整", !current],
            ["remove", "はずす", "はずす", !current || (photos.length === 1 && !story.body.trim())],
          ].filter(([key])=>!expanded || key!=="adjust").map(([key, label, accessibleLabel, disabled]) => <button type="button" className={button} key={key}
            aria-pressed={key !== "layout" ? undefined : activePanel === key} aria-controls={key !== "layout" ? undefined : panelId}
            aria-haspopup={key === "remove" || (key === "adjust" && !inlineAdjustment) ? "dialog" : undefined} aria-label={accessibleLabel} disabled={disabled}
            onClick={() => key === "remove" ? confirmRemoval() : key === "adjust" ? setPerspectiveOpen(true) : onPanelChange(key)}>{label}</button>)}
        </div>
        <div id={panelId} className="book-paper-photo-editor__panel">

          {activePanel === "layout" && <div className="book-paper-photo-editor__layout-controls">{orderButtons}{layoutSelect}</div>}
        </div>
      </> : <>
        <div className="flex flex-wrap gap-1">
          {onFiles && <><button type="button" className={button} onClick={() => files.current.click()} disabled={photos.length >= STORY_PHOTO_LIMIT}>端末から追加</button>
          <input type="file" ref={files} hidden accept="image/*" multiple onChange={async event => {
            const selected = [...event.target.files];
            event.target.value = "";
            const id = await onFiles(selected);
            if (id) choose(id);
          }} /></>}
          {onRecords && <button className={button} type="button" onClick={onRecords} disabled={photos.length >= STORY_PHOTO_LIMIT}>記録から追加</button>}
          {orderButtons}
          {current && <button className={button} type="button" disabled={photos.length === 1 && !story.body.trim()}
            onClick={confirmRemoval}>はずす</button>}
        </div>
        {adjustment}
        {layoutSelect}
      </>}
      {captionField}
      </>}
    </fieldset>
    {error && <p className="text-xs text-[var(--book-error)]" role="alert">{error}</p>}
    {!externalActions && <footer className="flex justify-between gap-2">
      <button type="button" className={button} disabled={busy} onClick={onCancel}>キャンセル</button>
      <button type="button" className="book-finishing__primary" disabled={busy} onClick={onSave}>
        {busy ? "保存中…" : "編集を反映"}
      </button>
    </footer>}
    {!inlineAdjustment && perspectiveOpen && current && <PaperPhotoPerspective qualityNotice={qualityNotice} photo={current} url={previewUrl(current)}
      value={value} onChange={update} onBack={() => setPerspectiveOpen(false)} />}
    <dialog ref={removalDialog} className="photo-remove-confirm" aria-label="写真をはずす" onCancel={e => e.stopPropagation()}>
      <strong>この写真をBOOKからはずしますか？</strong>
      <p>元の写真は残ります。</p>
      <div className="flex gap-3">
        <button type="button" className={button} onClick={() => removalDialog.current.close()}>キャンセル</button>
        <button type="button" className={button} onClick={removeCurrent}>OK</button>
      </div>
    </dialog>
    {afterEditor}
  </section>;

  return expanded ? <dialog ref={modal} aria-label="写真を大きく編集" className="photo-studio" data-choosing={choosing}
    onCancel={e=>{e.preventDefault();choosing ? closeAdd() : collapse()}}>
    {picker}<div className="studio-tools">{editor}</div>
    {current && <div className="book-paper-photo-editor studio-image">{adjustView}</div>}
    {!choosing && draftActions}
  </dialog> : <>{picker}<div className="photo-edit-content" hidden={choosing}>{editor}</div>{!choosing && draftActions}</>;
}
