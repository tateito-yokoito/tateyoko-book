export function checkedBookTranscription(result, audioCount) {
  const text = String(result.transcript_raw || result.transcript || '').trim();
  const segments = result.segment_transcripts;

  if (!Array.isArray(segments) || segments.length !== audioCount) {
    throw Object.assign(new Error('録音ごとの文字起こしを確認できませんでした'), {
      code: 'invalid_transcript_segments',
    });
  }
  if (audioCount && !text) {
    throw Object.assign(new Error('音声から文字を取得できませんでした'), {
      code: 'empty_transcript',
    });
  }
  if (audioCount && segments.some(segment => !String(segment || '').trim())) {
    throw Object.assign(new Error('一部の録音から文字を取得できませんでした'), {
      code: 'incomplete_transcript',
    });
  }

  return { text, segments };
}
