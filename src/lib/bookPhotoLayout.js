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
  standard: "1枚目をタイトル下に",
  lead: "1枚目をタイトル下に・残り2枚をまとめる",
  side_by_side: "横に並べる",
  stacked: "縦に並べる",
  one_plus_two: "大1枚・小2枚",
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

export function paperPhotoDimensions(photo) {
  const source = bookPhotoDimensions(photo.width, photo.height);
  if (!source || !photo.adjustment) return source;
  const [topLeft, topRight, bottomRight, bottomLeft] =
    normalizePaperPhotoAdjustment(photo.adjustment).corners;
  // Estimate the rectified size from opposite edges in source-pixel space.
  const length = ([ax, ay], [bx, by]) => Math.hypot(
    (bx - ax) * source.width / 100, (by - ay) * source.height / 100
  );
  return {
    width: (length(topLeft, topRight) + length(bottomLeft, bottomRight)) / 2,
    height: (length(topLeft, bottomLeft) + length(topRight, bottomRight)) / 2
  };
}

// Shared by the print document and the finishing screen. Round only once,
// after zoom, to the pixels that actually cover the printed frame.
export function paperFramePixels(width, height, zoom) {
  return { width:Math.max(1, Math.round(width / zoom)), height:Math.max(1, Math.round(height / zoom)) };
}

export function paperPhotoQuality({photo, width, height}) {
  const size = paperPhotoDimensions(photo);
  if (!size || !(width>0 && height>0)) return null;
  const pixels = paperFramePixels(size.width, size.height, normalizePaperPhotoAdjustment(photo.adjustment).zoom);
  const ppi = Math.round(25.4 * Math.min(pixels.width/width, pixels.height/height));
  return { width, height, ppi, low:ppi < MIN_PPI, minimum:MIN_PPI };
}

function fitPhoto(photo, maxWidth, maxHeight) {
  const dimensions = paperPhotoDimensions(photo);
  if (!dimensions) return { photo, width: maxWidth, height: maxHeight };
  const scale = Math.min(maxWidth / dimensions.width, maxHeight / dimensions.height, 25.4 / MIN_PPI);
  return { photo, width: dimensions.width * scale, height: dimensions.height * scale };
}

const ratio = photo => {
  const dimensions = paperPhotoDimensions(photo);
  return dimensions ? dimensions.width / dimensions.height : NaN;
};
const isPortrait = photo => ratio(photo) < 0.93;
const isSquare = photo => Math.abs(ratio(photo) - 1) < 0.07;
const captionHeight = ({ photo, width }) => photo.caption
  ? 2 + Math.ceil(Array.from(photo.caption).length / Math.max(1, Math.floor(width / 3))) * 4.2 : 0;
const figureHeight = figure => figure.height + captionHeight(figure);

function verticalPage(photos) {
  if (photos.length < 2 || photos.some(p => !paperPhotoDimensions(p) || isPortrait(p))) return null;
  const [first, second] = photos;
  // Near-identical formats share edges. Mixed formats share height, as in the
  // reference book. A low-resolution image limits the size of the pair.
  let figures;
  if (Math.abs(ratio(first) - ratio(second)) < 0.1) {
    const width = Math.min(MAX_WIDTH_MM, paperPhotoDimensions(first).width * 25.4 / MIN_PPI, paperPhotoDimensions(second).width * 25.4 / MIN_PPI);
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
  if ((profile.photoDefaults || story.photoLayout?.order) && photos.length >= 2 && photos.length <= 3) {
    const top = PHOTO_CONTINUATION_TOP_MM;
    const stackHeight = Math.min(PHOTO_STACK_HEIGHT_MM, profile.heightMm - 25 - top);
    const fitBlock = (items, width, height) => items.map(photo => {
      const figure = fitPhoto(photo, width, height);
      const caption = captionHeight(figure);
      return caption ? fitPhoto(photo, width, Math.max(16, height - caption)) : figure;
    });
    const select = (direction, figures, blockHeight) => ({
      opening: null, continuation: [{ figures, direction, top, bottom: top + blockHeight }]
    });
    const stack = fitBlock(photos, 133, (stackHeight - PHOTO_GAP_MM * (photos.length - 1)) / photos.length);
    plans.stacked = select("column", stack, stack.reduce((sum, figure) => sum + figureHeight(figure), PHOTO_GAP_MM * (photos.length - 1)));
    if (photos.length === 2) {
      const pair = fitBlock(photos, 68, stackHeight);
      plans.side_by_side = select("row", pair, Math.max(...pair.map(figureHeight)));
    } else {
      if (profile.alignedOpening && standard.continuation.length > 1) {
        const rest = photos.slice(1);
        const across = rest.every(isPortrait);
        const pair = fitBlock(rest, across ? 68 : 133, across ? stackHeight : (stackHeight - PHOTO_GAP_MM) / 2);
        const height = across ? Math.max(...pair.map(figureHeight)) : pair.reduce((sum,f)=>sum+figureHeight(f),PHOTO_GAP_MM);
        plans.lead = { ...select(across ? "row" : "column", pair, height), opening:standard.opening };
      }
      const lead = fitBlock(photos.slice(0, 1), 132, (stackHeight - PHOTO_GAP_MM) * .54);
      const pair = fitBlock(photos.slice(1), 68, (stackHeight - PHOTO_GAP_MM) * .46);
      plans.one_plus_two = select("one-plus-two", [...lead, ...pair], figureHeight(lead[0]) + PHOTO_GAP_MM + Math.max(...pair.map(figureHeight)));
    }
  }

  if (isPortrait(photos[0])) {
    const page = singlePhotoPage(photos[0], profile);
    // A dedicated page should offer a visible gain at the source resolution.
    if (page.figures[0].height - standard.opening.figures[0].height >= 25) {
      plans.portrait_page = { opening: null, continuation: [page, ...standard.continuation] };
    }
  }
  if (photos.length === 1) return plans;

  if (story.body?.trim() && photos.every(p => paperPhotoDimensions(p))) {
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
    && [photo, photos[index + 1]].every(p => paperPhotoDimensions(p) && ratio(p) <= 0.8));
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

export function selectedBookPhotoLayout(story, plans, photoDefaults = false, alignedOpening = false) {
  const setting = story.photoLayout;
  const photos = paperPhotos(story);
  const ids = photos.map(photo => photo.id);
  if (setting && Object.hasOwn(plans, setting.variant) && Array.isArray(setting.photoIds)
    && setting.photoIds.length === ids.length && ids.every((id, index) => id === setting.photoIds[index])) return setting.variant;
  if (alignedOpening) return plans.lead ? "lead" : "standard";
  if (photoDefaults) {
    if (photos.length === 3 && plans.one_plus_two) return "one_plus_two";
    if (photos.length === 2 && plans.side_by_side && plans.stacked)
      return photos.every(isPortrait) ? "side_by_side" : "stacked";
  }
  return "standard";
}

const CORNER_DEFAULTS = [[0, 0], [100, 0], [100, 100], [0, 100]];
const bounded = (value, minimum, maximum, fallback) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(minimum, Math.min(maximum, value)) : fallback;

export function normalizePaperPhotoAdjustment(value) {
  const corners = CORNER_DEFAULTS.map(([x, y], index) => [
    bounded(value?.corners?.[index]?.[0], x ? 60 : 0, x ? 100 : 40, x),
    bounded(value?.corners?.[index]?.[1], y ? 60 : 0, y ? 100 : 40, y)
  ]);
  return {
    x: bounded(value?.x, 0, 100, 50),
    y: bounded(value?.y, 0, 100, 50),
    zoom: bounded(value?.zoom, 1, 3, 1),
    angle: bounded(value?.angle, -45, 45, 0),
    corners
  };
}

export function paperPhotoAdjustmentStyle(value, width, height) {
  const { x, y, zoom, angle, corners } = normalizePaperPhotoAdjustment(value);
  const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]] = corners.map(point => point.map(n => n / 100));
  // Invert the map from a unit rectangle to the four selected source points.
  const dx1 = x1 - x2, dy1 = y1 - y2, dx2 = x3 - x2, dy2 = y3 - y2;
  const dx3 = x0 - x1 + x2 - x3, dy3 = y0 - y1 + y2 - y3;
  const denominator = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / denominator;
  const h = (dx1 * dy3 - dx3 * dy1) / denominator;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;
  const inverse = [e - y0*h, y0*g - d, d*h - e*g, x0*h - b, a - x0*g,
    b*g - a*h, b*y0 - x0*e, x0*d - a*y0, a*e - b*d];
  const [i,j,k,l,m,n,o,p,q] = inverse.map(coefficient => coefficient / inverse[8]);
  const ratio = width / height;
  // A residual perspective coefficient as small as 1e-19 is enough to
  // rasterize even a rectangular crop in Chromium. Test in unit space.
  const projective = Math.max(Math.abs(g), Math.abs(h)) > 1e-12;
  const perspective = `matrix3d(${[i,j/ratio,0,projective ? k/width : 0,l*ratio,m,0,projective ? n/height : 0,0,0,1,0,o*width,p*height,0,q].join(",")})`;
  return {
    perspective,
    // Bake every non-identity frame, even affine crops. PDF clip paths
    // otherwise leave the original photo extractable.
    printWarp: x!==50 || y!==50 || zoom!==1 || angle!==0 ||
      corners.some((pt,i) => pt.some((v,j) => v!==CORNER_DEFAULTS[i][j]))
      ? { matrix:[a,b,x0,d,e,y0,g,h], x, y, angle, zoom, ratio } : null,
    framing: `translate(${(x - 50) / 2}%, ${(y - 50) / 2}%) rotate(${angle}deg) scale(${zoom})`
  };
}

export function applyPaperPhotoChoice(photos, choice) {
  if (!Array.isArray(choice?.hiddenIds) && !Array.isArray(choice?.order) && !choice?.adjustments && !choice?.captions && !choice?.printSizes) return photos;
  const hidden = new Set(Array.isArray(choice.hiddenIds) ? choice.hiddenIds : []);
  const order = new Map((Array.isArray(choice.order) ? choice.order : []).map((id, index) => [id, index]));
  return photos.filter(photo => !hidden.has(photo.id))
    .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
    .map(photo => {
      const value = choice.adjustments && Object.hasOwn(choice.adjustments, photo.id) && choice.adjustments[photo.id];
      const caption = choice.captions && Object.hasOwn(choice.captions, photo.id) && choice.captions[photo.id];
      const printSize = choice.printSizes?.[photo.id];
      if (!value && typeof caption !== "string" && !printSize) return photo;
      return {
        ...photo,
        ...(["auto","standard","large","max"].includes(printSize) ? { printSize } : {}),
        ...(value ? { adjustment: normalizePaperPhotoAdjustment(value) } : {}),
        ...(typeof caption === "string" ? { caption } : {})
      };
    });
}

// Keep pagination and the chosen photo pattern fixed. All distances are mm
// from the trim edge or from the inside of the mirrored 150 mm photo area.
export function balancePhotoPage(page, { opening, bodyTop, divider, profile }) {
  // Only change dedicated pages whose entire photo group uses automatic sizing.
  const count=page.figures.length;
  const autoGroup=profile.alignedOpening && !opening && !bodyTop && page.figures.every(f=>f.photo.printSize==="auto");
  const verticalPair=autoGroup && page.direction==="column" && count===2;
  const gap=verticalPair ? 14 : autoGroup && page.direction==="row" && count===2 ? 9
    : autoGroup && page.direction==="column" && count===3 ? 10 : 7;
  const groupWidth=verticalPair ? 123 : 150;
  const top = opening ? divider + 11 : PHOTO_CONTINUATION_TOP_MM;
  const end = bodyTop ? bodyTop - 6 : Math.min(profile.heightMm - 19, opening ? 238 : top + 216);
  const available = end - top;
  const rows = page.direction === "row" ? [page.figures]
    : page.direction === "one-plus-two" ? [page.figures.slice(0, 1), page.figures.slice(1)]
    : page.figures.map(f => [f]);
  // Keep the original pagination, row order, and standard fit. Enlarge only
  // requested photos, measuring captions again for each proposed width.
  let wideCaption=false;
  const widths = new Map();
  const layout = (row, scale) => {
    const widthLimit = (groupWidth - gap * (row.length - 1)) / row.length;
    const sizes = row.map(f => {
      const width = widths.get(f) ?? Math.min(widthLimit, f.width * scale);
      const height = f.height * width / f.width;
      const captionWidth=wideCaption ? Math.max(width,72) : width;
      const lines = wrapCaption(f.photo.caption, captionWidth, profile.photoDefaults ? 10 : 9.5);
      return { ...f, width, height, lines, captionWidth, captionMm: lines.length ? 3 + lines.length * 5 : 0 };
    });
    const h = Math.max(...sizes.map(f => f.height));
    const total = sizes.reduce((sum, f) => sum + f.width, gap * (sizes.length - 1));
    let x = (150 - total) / 2;
    let bottom = 0;
    for (const f of sizes) {
      f.x = x;
      f.y = (h - f.height) / 2;
      bottom = Math.max(bottom, f.y + f.height + f.captionMm);
      x += f.width + gap;
    }
    return { sizes, height: bottom };
  };
  const build = scale => {
    let y = 0;
    const figures = rows.flatMap(row => {
      const { sizes, height } = layout(row, scale);
      for (const f of sizes) f.y += y;
      y += height + gap;
      return sizes;
    });
    return { figures, height: y - gap };
  };
  let scale = 1, block = build(scale);
  // Scaling down can also create extra lines. Re-measure instead of assuming
  // that a linear scale will fit. Never truncate a saved caption.
  for (let i = 99; block.height > available && i >= 50; i--) block = build(scale = i / 100);
  if(block.height>available && profile.alignedOpening && rows.every(row=>row.length===1)){
    wideCaption=true;
    block=build(scale=1);
    for(let i=99;block.height>available && i>=40;i--)block=build(scale=i/100);
  }
  if (block.height > available) return page;
  const enlarging = page.figures.filter(f=>["large","max"].includes(f.photo.printSize));
  if (enlarging.length) {
    const standard = new Map(block.figures.map(f=>[f.photo.id,f.width]));
    const grow = (targets, fraction) => {
      const ranges = targets.map(f=>{
        const row = rows.find(r=>r.includes(f));
        const limit = (150-gap*(row.length-1))/row.length;
        return {f, from:widths.get(f) ?? standard.get(f.photo.id), limit};
      });
      const propose = amount => {
        for (const {f,from,limit} of ranges) widths.set(f,from+(limit-from)*amount);
        return build(scale);
      };
      let low=0, high=1;
      if (propose(1).height<=available) low=1;
      else for(let pass=0;pass<14;pass++){
        const mid=(low+high)/2;
        if(propose(mid).height<=available) low=mid;
        else high=mid;
      }
      const candidate=propose(low*fraction);
      if(candidate.height<=available) block=candidate;
      else propose(0);
    };
    grow(enlarging, .5);
    const maximum=enlarging.filter(f=>f.photo.printSize==="max");
    if(maximum.length) grow(maximum, 1);
    for(const f of block.figures) f.atLimit = ["large","max"].includes(f.photo.printSize) && f.width-standard.get(f.photo.id)<.5;
  }
  // Only probe the current draft. Reflow the same block with all other
  // settings fixed so captions and adjacent images count towards the limit.
  // Fit only automatic figures, after honoring all manually sized neighbors.
  // Keep the same rows, page breaks and caption wrapping rules.
  const automatic = block.figures.filter(f=>f.photo.printSize==="auto");
  if(automatic.length){
    const original=block;
    const targets=new Map();
    const byId=new Map(original.figures.map(f=>[f.photo.id,f]));
    const column=rows.every(row=>row.length===1);
    const match=(items,axis)=>{
      const bound=f=>Math.min((150-gap*(items.length-1))/items.length/f.width,1.35);
      const upper=Math.min(...items.map(f=>f[axis]*(axis==="height"?bound(f):Math.min(1.35,150/f.width))));
      const biggest=Math.max(...items.map(f=>f[axis]));
      // Do not shrink a whole group to the size of a tiny outlier.
      return Math.max(.80*biggest,Math.min(upper,biggest));
    };
    const sharedWidth=match(original.figures,"width");
    for(const row of rows){
      const height=match(row.map(f=>byId.get(f.photo.id)),"height");
      for(const item of row){
        const f=byId.get(item.photo.id);
        if(f.photo.printSize!=="auto") continue;
        const max=(groupWidth-gap*(row.length-1))/row.length;
        const desired=row.length>1 ? height*f.width/f.height :
          column && rows.length>1 ? sharedWidth : max;
        targets.set(f.photo.id, Math.min(max,desired, f.width*1.35));
      }
    }
    // Widths are keyed by the source figure, not the positioned copy.
    const proposeAuto=t=>{
      for(const f of page.figures){
        const id=f.photo.id;
        if(!targets.has(id))continue;
        const from=byId.get(id).width;
        const target=targets.get(id);
        // In a full column the common width may need to decrease for captions.
        const floor=column && rows.length>1 && automatic.length===original.figures.length ?
          Math.min(target, Math.max(from*.80, Math.min(...automatic.map(a=>a.width)))) : Math.min(from,target);
        widths.set(f,floor+(target-floor)*t);
      }
      return build(scale);
    };
    let candidate=proposeAuto(1);
    if(candidate.height>available){
      let lo=0,hi=1;
      for(let i=0;i<14;i++){
        const t=(lo+hi)/2;
        if(proposeAuto(t).height<=available)lo=t;else hi=t;
      }
      candidate=proposeAuto(lo);
    }
    if(candidate.height<=available) block=candidate;
  }
  if (profile.checkPrintSizes) {
    const options = { opening, bodyTop, divider, profile:{ ...profile, checkPrintSizes:false } };
    for (const figure of block.figures) {
      const id = figure.photo.id;
      figure.resizable = ["standard","max","large"].some(printSize => {
        if (printSize === (figure.photo.printSize || "standard")) return false;
        const figures = page.figures.map(f => f.photo.id === id
          ? { ...f, photo:{ ...f.photo, printSize } } : f);
        const other = balancePhotoPage({ ...page, figures }, options).figures.find(f=>f.photo.id===id);
        return Math.abs(other.width-figure.width) >= .5 || Math.abs(other.height-figure.height) >= .5;
      });
    }
  }
  // The divider sits 3 mm above the minimum photo top. Distribute the
  // full space beneath the rule without sacrificing that minimum clearance.
  const start = opening && profile.alignedOpening
    ? top + Math.max(0, (available + 3 - block.height) * .35 - 3)
    : top + (opening || bodyTop ? 0 : (available - block.height) * .45);
  return { ...page, ...block, ...(gap!==7 ? {alignedGroup:true} : {}), balanced: true, largeCaptions: !!profile.photoDefaults, top: start, bottom: start + block.height };
}

function wrapCaption(text, width, points) {
  if (!text?.trim()) return [];
  const chars = Array.from(new Intl.Segmenter("ja").segment(text.trim()), s => s.segment);
  const count = Math.max(1, Math.floor(width / (points * 25.4 / 72 + .04)));
  const lines = [];
  while (chars.length) {
    let n = Math.min(chars.length, count);
    // Avoid a final line containing just a verb ending and punctuation.
    if (points === 10 && chars.length > count && chars.length < count + Math.min(6, count / 2))
      n = Math.ceil(chars.length / 2);
    while (n > 1 && chars[n] && (/[、。！？）」』】〕]/u.test(chars[n]) || /[（「『【〔]/u.test(chars[n - 1]))) n--;
    lines.push(chars.splice(0, n).join(""));
  }
  return lines;
}
