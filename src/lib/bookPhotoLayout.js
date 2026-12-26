import { bookQuestionLines } from "./bookPagination.js";

export const BOOK_PHOTO_PLACEMENTS = Object.freeze({
  OPENER: "opener",
  AFTER_FULL: "after_full",
  AFTER_HALF: "after_half",
  EXCLUDED: "excluded"
});

const validPlacements = new Set(Object.values(BOOK_PHOTO_PLACEMENTS));

export function photoBookLayout(photo, index = 0) {
  const saved = photo?.bookLayout || photo?.meta_json?.book_layout || {};
  return {
    placement: validPlacements.has(saved.placement)
      ? saved.placement
      : index === 0 ? BOOK_PHOTO_PLACEMENTS.OPENER : BOOK_PHOTO_PLACEMENTS.AFTER_FULL,
    fit: saved.fit === "cover" ? "cover" : "contain",
    positionX: Math.min(100, Math.max(0, Number(saved.positionX ?? 50) || 0)),
    positionY: Math.min(100, Math.max(0, Number(saved.positionY ?? 50) || 0))
  };
}

export function bookPhotoSlots(photos = []) {
  const placed = photos.map((photo, index) => ({ ...photo, bookLayout: photoBookLayout(photo, index) }));
  const opener = placed.find(photo => photo.bookLayout.placement === BOOK_PHOTO_PLACEMENTS.OPENER) || null;
  // Old or malformed records may contain more than one opener. Keep every
  // image in the printed work; only the first can occupy the question page.
  return {
    opener,
    afterFull: placed.filter(photo => photo.bookLayout.placement === BOOK_PHOTO_PLACEMENTS.AFTER_FULL
      || photo !== opener && photo.bookLayout.placement === BOOK_PHOTO_PLACEMENTS.OPENER),
    afterHalf: placed.filter(photo => photo.bookLayout.placement === BOOK_PHOTO_PLACEMENTS.AFTER_HALF),
    excluded: placed.filter(photo => photo.bookLayout.placement === BOOK_PHOTO_PLACEMENTS.EXCLUDED)
  };
}

export function canPlaceBookPhoto(photos, placement, movingId = null) {
  if (!validPlacements.has(placement)) return false;
  // Existing excluded photos remain readable, but new exclusions are no longer offered.
  if (placement === BOOK_PHOTO_PLACEMENTS.EXCLUDED) return false;
  const others = photos.filter(photo => photo.id !== movingId);
  const slots = bookPhotoSlots(others);
  if (placement === BOOK_PHOTO_PLACEMENTS.OPENER) return !slots.opener;
  if (placement === BOOK_PHOTO_PLACEMENTS.AFTER_FULL) return !slots.afterFull.length && !slots.afterHalf.length;
  return !slots.afterFull.length && slots.afterHalf.length < 2;
}

export const LEGACY_PAPER_LAYOUT = "legacy-v1";
export const PHOTO_FIRST_PAPER_LAYOUT = "photo-first-v1";
export const BOOK_PHOTO_LAYOUT_LABELS = Object.freeze({
  standard: "標準",
  text_below: "最後の写真の下から本文",
  portrait_pair: "縦長2枚を横に並べる",
  portrait_page: "縦長写真を独立ページに大きく掲載"
});

const PHOTO_GAP_MM = 10;
const PHOTO_STACK_HEIGHT_MM = 216;
const PORTRAIT_PAGE_HEIGHT_MM = 216;
const PHOTO_CONTINUATION_TOP_MM = 22;
const MAX_WIDTH_MM = 150;
const MIN_PPI = 180;

export function bookPhotoDimensions(width, height) {
  return Number.isInteger(width) && Number.isInteger(height)
    && width > 0 && height > 0 && width <= 100_000 && height <= 100_000
    ? { width, height } : null;
}

export function compareBookPhotoOrder(a, b) {
  const part = item => {
    const value = Number(item.meta_json?.part);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 999999;
  };
  return part(a) - part(b)
    || String(a.created_at || "").localeCompare(String(b.created_at || ""))
    || String(a.id).localeCompare(String(b.id));
}

function fitPhoto(photo, maxWidth, maxHeight) {
  const dimensions = bookPhotoDimensions(photo.width, photo.height);
  if (!dimensions) return { photo, width: maxWidth, height: maxHeight };
  const scale = Math.min(maxWidth / dimensions.width, maxHeight / dimensions.height, 25.4 / MIN_PPI);
  return { photo, width: dimensions.width * scale, height: dimensions.height * scale };
}

const ratio = photo => photo.width / photo.height;
const isPortrait = photo => ratio(photo) < 0.93;
const isSquare = photo => Math.abs(ratio(photo) - 1) < 0.07;
const captionHeight = ({ photo, width }) => photo.caption
  ? 2 + Math.ceil(Array.from(photo.caption).length / Math.max(1, Math.floor(width / 3))) * 4.2 : 0;
const figureHeight = figure => figure.height + captionHeight(figure);

function verticalPage(photos) {
  if (photos.length < 2 || photos.some(p => !bookPhotoDimensions(p.width, p.height) || isPortrait(p))) return null;
  const [first, second] = photos;
  // Near-identical formats share edges. Mixed formats share height, as in the
  // reference book. A low-resolution image limits the size of the pair.
  let figures;
  if (Math.abs(ratio(first) - ratio(second)) < 0.1) {
    const width = Math.min(MAX_WIDTH_MM, first.width * 25.4 / MIN_PPI, second.width * 25.4 / MIN_PPI);
    figures = photos.map(photo => fitPhoto(photo, width, 181));
  } else {
    const height = Math.min(100, ...photos.map(photo => fitPhoto(photo, MAX_WIDTH_MM, 181).height));
    figures = photos.map(photo => fitPhoto(photo, MAX_WIDTH_MM, height));
  }
  const pageHeight = group => group.reduce((total, figure) => total + figureHeight(figure), PHOTO_GAP_MM);
  let height = pageHeight(figures);
  if (height > PHOTO_STACK_HEIGHT_MM && height <= PHOTO_STACK_HEIGHT_MM + 14) {
    // An equal-width pair can need a millimetre or two less width when there
    // are captions. Keep both edges aligned and preserve spacing.
    const photoHeight = figures.reduce((total, figure) => total + figure.height, 0);
    const scale = (photoHeight - (height - PHOTO_STACK_HEIGHT_MM) - 0.5) / photoHeight;
    figures = figures.map(f => fitPhoto(f.photo, f.width * scale, f.height * scale));
    height = pageHeight(figures);
  }
  // Allow strong pairs of landscapes and squares, and give larger/taller
  // photos separate pages rather than compressing the whole group.
  return height <= PHOTO_STACK_HEIGHT_MM && figures.every(f => Math.min(f.width, f.height) >= 65)
    && figures.every(f => f.width >= fitPhoto(f.photo, MAX_WIDTH_MM, 181).width * 0.64)
    ? { figures, direction: "column", top: 22, bottom: 22 + height } : null;
}

function singlePhoto(photo, top, maxHeight, maxWidth = MAX_WIDTH_MM, limit = 241) {
  // The image and its caption share the same printable area.
  let figure = fitPhoto(photo, maxWidth, Math.max(20, Math.min(maxHeight, limit - top)));
  for (let pass = 0; pass < 3 && figureHeight(figure) > limit - top; pass += 1) {
    figure = fitPhoto(photo, maxWidth, Math.max(20, limit - top - captionHeight(figure)));
  }
  return { figures: [figure], direction: "column", top, bottom: top + figureHeight(figure) };
}

function singlePhotoPage(photo, profile, withBody = false, squareWidth = 112) {
  const top = PHOTO_CONTINUATION_TOP_MM;
  const photoAreaBottom = Math.min(top + PORTRAIT_PAGE_HEIGHT_MM, profile.heightMm - 19);
  const page = singlePhoto(photo, top, isPortrait(photo) ? PORTRAIT_PAGE_HEIGHT_MM : 181,
    isSquare(photo) ? squareWidth : MAX_WIDTH_MM, photoAreaBottom);
  if (!withBody && ratio(photo) > 1.07) {
    const offset = Math.max(0, (photoAreaBottom - page.bottom) / 2);
    return { ...page, top: top + offset, bottom: page.bottom + offset };
  }
  return page;
}

function portraitRow(photos, top, maxHeight) {
  const height = Math.min(...photos.map(p => fitPhoto(p, 70, 119).height));
  const figures = photos.map(p => fitPhoto(p, 70, height));
  const blockHeight = Math.max(...figures.map(figureHeight));
  return blockHeight <= maxHeight && figures.every(f => f.width >= 58 && f.height >= 85)
    ? { figures, direction: "row", top, bottom: top + blockHeight } : null;
}

const paperPhotos = story => (story.photos || [])
  .filter((photo, index) => photoBookLayout(photo, index).placement !== BOOK_PHOTO_PLACEMENTS.EXCLUDED);

export const bookStoryDividerMm = (question, charsPerLine) => Math.max(80, 39 + bookQuestionLines(question, charsPerLine).length * 9.6);

export function planBookStoryPhotos(story, profile, bodyBottomMm = profile.bodyBottomMm) {
  const photos = paperPhotos(story);
  const standard = { opening: null, continuation: [] };
  const plans = { standard };
  if (!photos.length) return plans;
  const openerTop = bookStoryDividerMm(story.question, profile.questionCharsPerLine) + 12;
  const openerHeight = Math.max(20, Math.min(132, profile.heightMm - bodyBottomMm - openerTop - 5));
  standard.opening = singlePhoto(photos[0], openerTop, openerHeight);
  for (let index = 1; index < photos.length;) {
    const pair = verticalPage(photos.slice(index, index + 2));
    standard.continuation.push(pair || singlePhotoPage(photos[index], profile));
    index += pair ? 2 : 1;
  }
  if (photos.length > 3) return plans;

  if (isPortrait(photos[0])) {
    const page = singlePhotoPage(photos[0], profile);
    // A dedicated page should offer a visible gain at the source resolution.
    if (page.figures[0].height - standard.opening.figures[0].height >= 25) {
      plans.portrait_page = { opening: null, continuation: [page, ...standard.continuation] };
    }
  }
  if (photos.length === 1) return plans;

  if (story.body?.trim() && photos.every(p => bookPhotoDimensions(p.width, p.height))) {
    const continuation = standard.continuation.slice(0, -1);
    if (standard.continuation.at(-1).figures.length > 1)
      continuation.push(singlePhotoPage(photos.at(-2), profile));
    continuation.push(singlePhotoPage(photos.at(-1), profile, true, 120));
    const bodyTop = Math.ceil(continuation.at(-1).bottom + 14);
    const lastFigure = continuation.at(-1).figures[0];
    if (lastFigure.width >= 75 && lastFigure.height >= 60
      && profile.heightMm - bodyTop - bodyBottomMm >= profile.bodyLineMm * 6) {
      plans.text_below = { opening: standard.opening, continuation, bodyTop };
    }
  }

  const pairIndex = photos.findIndex((photo, index) => index + 1 < photos.length
    && [photo, photos[index + 1]].every(p => bookPhotoDimensions(p.width, p.height) && ratio(p) <= 0.8));
  if (pairIndex === 0) {
    const row = portraitRow(photos.slice(0, 2), openerTop,
      Math.min(139, profile.heightMm - bodyBottomMm - openerTop - 2));
    if (row) plans.portrait_pair = { opening: row, continuation: photos.slice(2).map(p => singlePhotoPage(p, profile)) };
  } else if (pairIndex === 1) {
    const row = portraitRow(photos.slice(1), PHOTO_CONTINUATION_TOP_MM, PORTRAIT_PAGE_HEIGHT_MM);
    if (row) {
      const offset = (PORTRAIT_PAGE_HEIGHT_MM - (row.bottom - row.top)) / 2;
      plans.portrait_pair = { opening: standard.opening, continuation: [{ ...row, top: row.top + offset, bottom: row.bottom + offset }] };
    }
  }
  return plans;
}

export function selectedBookPhotoLayout(story, plans) {
  const setting = story.photoLayout;
  const ids = paperPhotos(story).map(photo => photo.id);
  return setting && Object.hasOwn(plans, setting.variant) && Array.isArray(setting.photoIds)
    && setting.photoIds.length === ids.length && ids.every((id, index) => id === setting.photoIds[index])
    ? setting.variant : "standard";
}
