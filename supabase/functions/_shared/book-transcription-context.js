function compact(value) {
  return String(value || '').normalize('NFKC').replace(/[\s、。,.!?「」『』]/gu, '');
}

export function vocabularyPrompt(terms) {
  return [...new Set(terms.map(term => term.canonical_value?.trim()).filter(Boolean))]
    .join('、').slice(0, 350);
}

export function containsTranscriptionInstructions(value) {
  const text = String(value || '').normalize('NFKC');
  return /(?:今回の問い|固有名詞の候補|直前の語り)\s*:/.test(text)
    || /上記の表記を優先してください/.test(text);
}

export async function transcribeWithVocabulary(transcribe, prompt, question) {
  const first = String(await transcribe(prompt) || '').trim();
  const echoed = value => containsTranscriptionInstructions(value)
    || (compact(question) && compact(value) === compact(question));
  if (!echoed(first) && !(prompt && compact(first) === compact(prompt))) return first;
  const retry = String(await transcribe('') || '').trim();
  return echoed(retry) ? '' : retry;
}
