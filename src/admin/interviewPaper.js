// Both desks keep their own revision-checked private manuscript. Never write
// through customer RPCs or persist temporary browser URLs in the document.
export function privateLayout(doc) {
  const layout = doc.coverSettings?.paper_layout ?? {};
  return { ...layout, choices: doc.choices ?? layout.choices ?? {} };
}

export function withPrivatePaper(doc, layout, additions = []) {
  const paper = { ...privateLayout(doc), ...layout };
  const stories = doc.stories.map(story => {
    const extra = additions.filter(item => item.storyId === story.id).map(item => item.photo);
    return extra.length ? { ...story, photos: [...story.photos, ...extra] } : story;
  });
  if (additions.some(item => !stories.some(s => s.id === item.storyId))) {
    throw Error("対象の語りを確認できませんでした。");
  }
  return { ...doc, stories, choices: paper.choices,
    coverSettings: { ...doc.coverSettings, paper_layout: paper } };
}

export function privateMedia(story, urls) {
  return [
    ...story.photos.map(f => ({ id:f.path, storage_path:f.path, url:urls[f.path], asset_type:'photo',
      meta_json:{book_layout:f.layout,width:f.width,height:f.height,caption:f.caption} })),
    ...story.audio.map((f,i) => ({ id:f.path, storage_path:f.path, asset_type:'audio',
      meta_json:{part:i+1,duration_seconds:f.seconds} }))
  ];
}
