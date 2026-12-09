export function joinStoryPassages(...passages) {
  return passages.map(passage => String(passage ?? '').trim()).filter(Boolean).join('\n\n');
}

export function buildPolishedStoryVariants(previous, polished, raw, appendBase = '') {
  const clean = polished.transcript_clean || (appendBase ? raw : previous.transcriptClean || raw);
  const readable = polished.transcript_readable || polished.transcript_clean
    || (appendBase ? raw : previous.transcriptReadable || raw);
  return {
    transcriptClean: joinStoryPassages(appendBase, clean),
    transcriptReadable: joinStoryPassages(appendBase, readable),
    transcriptEssay: polished.transcript_essay
      ? joinStoryPassages(appendBase, polished.transcript_essay)
      : previous.transcriptEssay || '',
  };
}
