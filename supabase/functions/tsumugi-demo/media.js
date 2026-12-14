export const demoMediaBucket = "tsumugi-demo-media";
const mediaLimit = 1_000_000_000;
const publishedPath = /^published\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/\d+$/i;

export class ReviewError extends Error {}

export function addMediaSize(total, size) {
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new ReviewError("公開に対応していないファイル形式です。");
  }
  const next = total + size;
  if (next > mediaLimit) {
    throw new ReviewError("公開するファイルの合計は1GBまでです。点数を減らすか、小さめの写真に差し替えてください。");
  }
  return next;
}

export function publicationPaths({ records, stories }) {
  const references = [...records.map(record => record.sourceUrl), ...stories.flatMap(story => story.clips)];
  return [...new Set(references.filter(path => publishedPath.test(path)))];
}

export function mapPublicationMedia({ records, stories }, replace) {
  return {
    records: records.map(record => ({ ...record, sourceUrl: replace(record.sourceUrl) })),
    stories: stories.map(story => ({ ...story, clips: story.clips.map(replace) })),
  };
}
