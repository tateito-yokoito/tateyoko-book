import React, {useLayoutEffect, useRef} from "react";
import {Volume2, X} from "lucide-react";

export default function PaperStoryIndex({spread={}, mobile, groups, total, current, playing, locked,
  draftTitle, photoDraft, photoUrl, onSelect, onClose}) {
  const panel = useRef(null);
  const active = useRef(null);
  const Wrapper = mobile ? "dialog" : "nav";
  useLayoutEffect(() => {
    const element = panel.current;
    if (mobile) element.showModal();
    return () => { if (mobile) element.close(); };
  }, [mobile]);
  useLayoutEffect(() => {
    const row = active.current;
    if (!row) return;
    const box = row.closest(".story-index-scroll");
    const bounds = box.getBoundingClientRect();
    const position = row.getBoundingClientRect();
    if (position.top < bounds.top || position.bottom > bounds.bottom) {
      box.scrollTop += position.top - bounds.top - bounds.height / 3;
    }
  }, [mobile, current]);
  let number = 0;
  return <Wrapper ref={panel} className="story-index" aria-label="語り一覧"
    onCancel={mobile ? onClose : undefined}
    onClick={mobile ? e => { if (e.clientX > e.currentTarget.getBoundingClientRect().right) onClose(); } : undefined}>
    <div className="story-index-title">
      <strong>語り一覧</strong><span>全{total}話</span>
      {mobile && <button type="button" aria-label="一覧を閉じる" onClick={onClose}><X size={20}/></button>}
    </div>
    <div className="story-index-scroll">
      {[...groups].map(([theme,stories]) => <section key={theme}>
        <h3>{theme}</h3>
        {stories.map(story => {
          const shown = spread.leftId===story.id || spread.rightId===story.id;
          const selected = current === story.id;
          const photos = photoDraft?.storyId === story.id ? photoDraft.photos : story.photos;
          return <button type="button" key={story.id} ref={selected ? active : null}
            data-shown={shown} aria-current={selected || undefined} disabled={locked && !selected}
            onClick={() => selected && locked ? onClose() : onSelect(story)}>
            <span className="story-number">{String(++number).padStart(2,"0")}</span>
            <span className="story-name">{(selected && draftTitle?.trim()) || story.question}</span>
            {playing === story.id && <Volume2 role="img" aria-label="再生中" size={16}/>}
            {!!photos?.length && <span className="story-thumbs" role="img" aria-label={`写真${photos.length}枚`}>
              {photos.map(photo => <img key={photo.id || photo.url} src={photoUrl(photo)} alt="" loading="lazy"/>)}
            </span>}
          </button>;
        })}
      </section>)}
    </div>
  </Wrapper>;
}
