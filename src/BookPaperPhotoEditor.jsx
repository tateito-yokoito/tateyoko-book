import { Check } from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { BOOK_PHOTO_LAYOUT_LABELS, normalizePaperPhotoAdjustment } from "./lib/bookPhotoLayout.js";
import PaperPhotoPerspective from "./PaperPhotoPerspective.jsx";
import { STORY_PHOTO_LIMIT } from "./lib/storyPhotoLimit.js";

const button = "rounded-lg border border-[var(--book-line)] px-3 py-2 text-xs disabled:opacity-40";

export default function BookPaperPhotoEditor({ story, photos, qualityByPhoto, previewUrl = photo => photo.url, variant, variants, onChange, onCancel, onSave, onFiles, onRecords, busy, error, activePanel, onPanelChange, addPanel, initialSelectedId, onPhotoSelect, afterEditor, externalActions }) {
  const [selectedId, setSelectedId] = useState(initialSelectedId ?? photos[0]?.id);
  const [perspectiveOpen, setPerspectiveOpen] = useState(false);
  const [remove, setRemove] = useState(false);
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
  const qualityNotice = quality !== undefined && <p role="status" aria-atomic="true"
    className={quality?.low ? "rounded-lg bg-amber-50 px-2 py-1 text-sm text-amber-900" : "text-xs"}>
    {quality ? <>印刷画質　<strong>{quality.low ? "低め" : quality.ppi >= 240 ? "良好" : "標準"}</strong>　約{quality.ppi} ppi
      {quality.low && <><strong>（目安 {quality.minimum} ppi 未満）</strong>
        <br />印刷で粗く見える場合があります。倍率を下げるか、画素数の多い元写真をお試しください。</>}</>
      : "印刷画質　確認できません（元写真の画素数が不明です）"}
  </p>;
  const value = normalizePaperPhotoAdjustment(current?.adjustment);
  const update = patch => onChange(photos.map(photo => photo.id === current.id
    ? { ...photo, adjustment: normalizePaperPhotoAdjustment({ ...value, ...patch }) } : photo), variant);
  const choose = id => {
    setSelectedId(id);
    setRemove(false);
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

  const removal = current && <div className="space-y-1">
    <p className="text-xs">写真 {index + 1} をBOOKから外します。元の写真は残ります。</p>
    {hasPanels ? null : <button className={button} type="button" onClick={() => setRemove(false)}>戻る</button>}
    <button className={button} type="button" onClick={() => {
      setRemove(false);
      onChange(photos.filter(photo => photo !== current), variant);
      if (hasPanels) onPanelChange(photos.length === 1 ? "add" : "adjust");
    }}>{hasPanels ? "この写真を外す" : "掲載を解除"}</button>
  </div>;
  const adjustment = !hasPanels && <button type="button" className={button} disabled={!current} aria-haspopup="dialog"
    onClick={() => setPerspectiveOpen(true)}>写真の範囲を調整</button>;

  return <section aria-label="写真を編集" className="glass-card book-paper-photo-editor">
    <header className="flex items-center justify-between gap-2"><h2 className="font-semibold">写真を編集</h2>
      <span className="text-xs">{photos.length} / {STORY_PHOTO_LIMIT}枚</span></header>
    <p className="text-sm">{story.question}</p>
    <fieldset disabled={busy} className="book-paper-photo-editor__fields">
      <ol className="book-paper-photo-editor__photos">
        {hasPanels && <li className="book-paper-photo-editor__add">
          <button className={button} type="button" aria-expanded={activePanel === "add"} aria-controls={panelId}
            disabled={photos.length >= STORY_PHOTO_LIMIT}
            onClick={() => onPanelChange(activePanel === "add" ? "adjust" : "add")}>＋写真追加</button>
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
      {!perspectiveOpen && qualityNotice}
      {hasPanels ? <>
        <div className="book-paper-photo-editor__tabs" role="group" aria-label="写真の操作">
          {[
            ["layout", "配置を変える", "配置を変える", !orderButtons && !layoutSelect],
            ["adjust", "写真の調整", "写真の調整", !current],
            ["remove", "はずす", "はずす", !current || (photos.length === 1 && !story.body.trim())],
          ].map(([key, label, accessibleLabel, disabled]) => <button type="button" className={button} key={key}
            aria-pressed={key === "adjust" ? undefined : activePanel === key} aria-controls={key === "adjust" ? undefined : panelId}
            aria-haspopup={key === "adjust" ? "dialog" : undefined} aria-label={accessibleLabel} disabled={disabled}
            onClick={() => key === "adjust" ? setPerspectiveOpen(true) : onPanelChange(key)}>{label}</button>)}
        </div>
        <div id={panelId} className="book-paper-photo-editor__panel">
          {activePanel === "add" && photos.length < STORY_PHOTO_LIMIT && addPanel}
          {activePanel === "layout" && <div className="book-paper-photo-editor__layout-controls">{orderButtons}{layoutSelect}</div>}
          {activePanel === "remove" && removal}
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
            onClick={() => setRemove(true)}>この写真を外す</button>}
        </div>
        {remove && removal}
        {adjustment}
        {layoutSelect}
      </>}
      {current && <details className="book-paper-photo-editor__caption">
        <summary>キャプション</summary>
        <label className="block text-xs">
          <span>写真 {index + 1} の説明（任意）</span>
          <input className={button + " mt-1 block w-full bg-[var(--book-surface)]"} type="text"
            aria-label={`写真 ${index + 1} の説明`} placeholder="いつ頃、どこで、誰と撮った写真ですか？"
            value={current.caption || ""} maxLength={240} onChange={event => {
              const caption = event.target.value;
              onChange(photos.map(photo => photo.id === current.id ? { ...photo, caption, bookCaption: caption } : photo), variant);
            }} />
        <small className="block mt-1">{Array.from(current.caption || "").length}文字 ／ 60文字程度がおすすめです</small>
        </label>
      </details>}
    </fieldset>
    {error && <p className="text-xs text-[var(--book-error)]" role="alert">{error}</p>}
    {!externalActions && <footer className="flex justify-between gap-2">
      <button type="button" className={button} disabled={busy} onClick={onCancel}>キャンセル</button>
      <button type="button" className="book-finishing__primary" disabled={busy} onClick={onSave}>
        {busy ? "保存中…" : "編集を反映"}
      </button>
    </footer>}
    {perspectiveOpen && current && <PaperPhotoPerspective qualityNotice={qualityNotice} photo={current} url={previewUrl(current)}
      value={value} onChange={update} onBack={() => setPerspectiveOpen(false)} />}
    {afterEditor}
  </section>;
}
