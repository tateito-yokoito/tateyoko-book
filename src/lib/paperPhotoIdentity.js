// studio_desk returns the BOOK id and the updated manuscript. Only a
// media_assets response carries a media id in the top-level id field.
export function attachedPaperPhoto(result, storyId) {
  if (!result.doc) return { path: result.path, id: result.id };
  const path = result.doc.stories?.find(story => story.id === storyId)?.photos?.at(-1)?.path;
  return { path, id: path };
}

// Read old private choices without rewriting the manuscript. Recover a
// BOOK-keyed setting only when exactly one active path is unaccounted for.
export function studioPaperLayout(doc, project) {
  const layout = doc.coverSettings?.paper_layout;
  const choices = { ...(doc.choices ?? layout?.choices) };
  const photoSizes = { ...layout?.photoSizes };
  for (const story of doc.stories || []) {
    const choice = choices[story.id];
    const photos = story.photos || [];
    for (const {path, width, height} of photos) {
      if (width > 0 && height > 0 && photoSizes[path]) photoSizes[path] = {width, height};
    }
    const ids = choice?.order ?? choice?.photoIds;
    if (!project || !ids?.includes(project) || ids.filter(id => id === project).length !== 1) continue;
    const missing = photos.filter(p => !ids.includes(p.path) && !choice.hiddenIds?.includes(p.path));
    if (missing.length !== 1) continue;
    const path = missing[0].path;
    const next = { ...choice };
    for (const key of ['order', 'photoIds']) {
      if (choice[key]) next[key] = choice[key].map(id => id === project ? path : id);
    }
    for (const key of ['captions', 'adjustments', 'printSizes']) {
      const values = choice[key];
      if (values && Object.hasOwn(values, project) && !Object.hasOwn(values, path)) {
        const { [project]: value, ...rest } = values;
        next[key] = { ...rest, [path]: value };
      }
    }
    choices[story.id] = next;
  }
  return { ...layout, choices, photoSizes };
}
