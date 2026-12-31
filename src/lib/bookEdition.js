import { buildBookPages as buildLegacyPages } from "./bookEditionLegacy.js";
import { bookQuestionLines, paginatePrintBody } from "./bookPagination.js";
import { balancePhotoPage, bookPhotoDimensions, bookPhotoSlots, photoBookLayout, LEGACY_PAPER_LAYOUT, PHOTO_FIRST_PAPER_LAYOUT,
  applyPaperPhotoChoice, bookStoryDividerMm, normalizePaperPhotoAdjustment, planBookStoryPhotos, selectedBookPhotoLayout } from "./bookPhotoLayout.js";

export const BOOK_EDITION_SCHEMA_VERSION = 1;
export const BOOK_PRINT_PROFILE = Object.freeze({
  widthMm: 182,
  heightMm: 257,
  bodyCharsPerLine: 22,
  bodyLinesPerPage: 21,
  bodyLineMm: 16 * 25.4 / 72 * 1.65,
  bodyBottomMm: 24
});

export const BOOK_EDITORIAL_TYPOGRAPHY = "editorial-b5-v1";
export const BOOK_EDITORIAL_PROFILE = Object.freeze({
  ...BOOK_PRINT_PROFILE,
  bodyCharsPerLine: 30,
  bodyLinesPerPage: 27,
  bodyLineMm: 20 * 25.4 / 72,
  paragraphGap: 6 / 20,
  questionCharsPerLine: 21,
  editorial: true,
});
export function bookPrintProfile(edition) {
  return edition?.typography === BOOK_EDITORIAL_TYPOGRAPHY && edition.paperLayout === PHOTO_FIRST_PAPER_LAYOUT
    ? BOOK_EDITORIAL_PROFILE : BOOK_PRINT_PROFILE;
}

const text = value => String(value ?? "").trim();
const named = value => text(value).endsWith("さん") ? text(value) : `${text(value)}さん`;

// Blank lines separate authored paragraphs; a single newline within prose
// remains a soft line break. Legacy one-newline text still keeps every break.
export function bookBodyParagraphs(body) {
  return text(body).replace(/\r\n?/g, "\n").split(/\n[^\S\n]*\n+/u)
    .map(paragraph => paragraph.trim()).filter(Boolean);
}

// Reserve space for the contents heading and folio. Match the 11 pt rows,
// their padding, and the smaller theme headings in the print stylesheet.
const TOC_HEIGHT_MM = 185;
const TOC_THEME_HEADING_MM = 11.5;
const tocRowMm = entry => 3.2 + 6.2 * Math.max(1,
  Math.ceil(Array.from(entry.question || "この語り").length / 30));
const sameTheme = (a, b) => (a?.themeCode && b?.themeCode ? a.themeCode === b.themeCode : a?.themeLabel === b?.themeLabel);

function paginateContents(stories) {
  // Allocate the fewest pages, then favor even use of space and intact themes.
  const plan = Array(stories.length + 1);
  plan[stories.length] = { count: 0, splits: 0, penalty: 0, groups: [] };
  for (let start = stories.length - 1; start >= 0; start -= 1) {
    let used = 0;
    for (let end = start; end < stories.length; end += 1) {
      const entry = stories[end];
      used += tocRowMm(entry) + (entry.themeLabel && (end === start || !sameTheme(entry, stories[end - 1]))
        ? TOC_THEME_HEADING_MM : 0);
      if (used > TOC_HEIGHT_MM && end > start) break;
      const tail = plan[end + 1];
      const splitTheme = entry.themeLabel && end + 1 < stories.length && sameTheme(entry, stories[end + 1]);
      const count = tail.count + 1;
      const splits = tail.splits + Number(Boolean(splitTheme));
      const penalty = tail.penalty + (TOC_HEIGHT_MM - used) ** 2;
      const current = plan[start];
      if (!current || count < current.count || (count === current.count
        && (splits < current.splits || (splits === current.splits && penalty < current.penalty)))) {
        plan[start] = { count, splits, penalty, groups: [stories.slice(start, end + 1), ...tail.groups] };
      }
    }
  }
  return plan[0].groups;
}

function openerLayout(story, profile, referenceCount, hasPhoto = false) {
  const bodyTopMm = 49 + (bookQuestionLines(story.question).length - 1) * 10.5;
  const bodyBottomMm = referenceCount ? Math.max(profile.bodyBottomMm, 27 + referenceCount * 4.25) : profile.bodyBottomMm;
  const firstPageLines = Math.max(1, Math.min(profile.bodyLinesPerPage,
    Math.floor((profile.heightMm - bodyTopMm - bodyBottomMm) / profile.bodyLineMm)));
  const bodyPages = paginatePrintBody(bookBodyParagraphs(story.body), {
    charsPerLine: profile.bodyCharsPerLine, linesPerPage: profile.bodyLinesPerPage,
    firstPageLines: hasPhoto ? profile.bodyLinesPerPage : firstPageLines
  });
  const openingBody = hasPhoto ? {} : bodyPages.shift();
  return { bodyTopMm, bodyBottomMm, openingBody, bodyPages };
}

export function selectedBookText(answer) {
  if (text(answer?.transcript_edited)) return text(answer.transcript_edited);
  if (answer?.selected_style === "essay") {
    return text(answer.transcript_essay || answer.transcript_readable || answer.transcript_clean || answer.transcript_raw);
  }
  if (answer?.selected_style === "clean") {
    return text(answer.transcript_clean || answer.transcript_raw);
  }
  return text(answer?.transcript_readable || answer?.transcript_clean || answer?.transcript_raw);
}

const issueDateFormatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo", year: "numeric", month: "long", day: "numeric"
});

export function createBookEdition({
  editionId = null,
  title,
  subtitle = "",
  subjectName = "",
  footerText = "",
  stories = [],
  contributions = [],
  webBookUrl = null,
  includeWebBookQr = true,
  mode = "draft",
  confirmed_at = null,
  confirmedAt = confirmed_at,
  paperLayout = null,
  photoBalance = null, typography = null
}) {
  if (!["draft", "proof", "final"].includes(mode)) throw new Error("Unknown edition mode");
  if (mode !== "draft" && includeWebBookQr && !/^https:\/\/(?:www\.tateito-yokoito\.jp|tateyoko-book-test\.vercel\.app)\/\?voice=[a-f0-9]{48}$/.test(webBookUrl || "")) {
    throw new Error("A final edition requires the permanent first-party Web Book URL");
  }
  // Use the stored work confirmation timestamp on every print and reprint.
  if (mode === "final" && paperLayout !== LEGACY_PAPER_LAYOUT && (!confirmedAt || !Number.isFinite(Date.parse(confirmedAt)))) {
    throw new Error("A final edition requires the stored BOOK confirmation timestamp");
  }
  const normalizedStories = stories.map((story, index) => {
    const body = text(story.body);
    const sourcePhotos = (story.photos || []).filter(photo => photo?.url || photo?.path).map((photo, photoIndex) => ({
      id: text(photo.id) || `photo-${photoIndex + 1}`,
      url: text(photo.url || photo.path),
      caption: text(photo.caption),
      ...bookPhotoDimensions(photo.width, photo.height),
      bookLayout: photoBookLayout(photo, photoIndex),
      ...(photo.adjustment ? { adjustment: normalizePaperPhotoAdjustment(photo.adjustment) } : {})
    }));
    const photos = applyPaperPhotoChoice(sourcePhotos, story.photoLayout);
    if (!body && !photos.some(photo => photo.bookLayout.placement !== "excluded")) {
      throw new Error(`Story ${index + 1} has no printable content`);
    }
    return {
      id: text(story.id) || `story-${index + 1}`,
      sourceUserQuestionId: text(story.sourceUserQuestionId),
      question: text(story.question),
      themeCode: text(story.themeCode),
      themeLabel: text(story.themeLabel),
      themeOrder: story.themeOrder != null && Number.isInteger(Number(story.themeOrder)) && Number(story.themeOrder) >= 0
        && Number(story.themeOrder) <= 9 ? Number(story.themeOrder) : null,
      body,
      hasAudio: story.hasAudio === true,
      photoLayout: story.photoLayout || null,
      photos
    };
  });
  if (!normalizedStories.length) throw new Error("The book needs at least one story");
  const normalizedContributions = contributions.map((item, index) => ({
    id: text(item.id) || `contribution-${index + 1}`,
    responderName: text(item.responderName) || "大切な人",
    relationship: text(item.relationship),
    sourceUserQuestionId: text(item.sourceUserQuestionId),
    question: text(item.question), body: text(item.body), hasAudio: item.hasAudio === true,
    photos: (item.photos || []).filter(photo => photo?.url || photo?.path).map((photo, photoIndex) => ({
      id: text(photo.id) || `contribution-photo-${photoIndex + 1}`,
      url: text(photo.url || photo.path), caption: text(photo.caption),
      bookLayout: photoBookLayout(photo, photoIndex)
    }))
  })).filter(item => item.body);

  return {
    schemaVersion: BOOK_EDITION_SCHEMA_VERSION,
    editionId,
    ...(["balanced-v1", "balanced-v2", "balanced-v3", "balanced-v4"].includes(photoBalance) && paperLayout === PHOTO_FIRST_PAPER_LAYOUT ? { photoBalance } : {}),
    paperLayout: [PHOTO_FIRST_PAPER_LAYOUT, LEGACY_PAPER_LAYOUT].includes(paperLayout) ? paperLayout : null,
    ...(typography === BOOK_EDITORIAL_TYPOGRAPHY && paperLayout === PHOTO_FIRST_PAPER_LAYOUT ? { typography } : {}),
    confirmedAt,
    title: text(title) || "わたしの物語",
    subtitle: text(subtitle),
    subjectName: text(subjectName),
    footerText: text(footerText),
    stories: normalizedStories,
    contributions: normalizedContributions,
    includeWebBookQr: Boolean(includeWebBookQr),
    webBookUrl: includeWebBookQr ? webBookUrl : null,
    mode
  };
}

function photoFirstStoryPages(story, profile, referenceCount, kind, attributes) {
  const bodyBottomMm = referenceCount ? Math.max(profile.bodyBottomMm, 27 + referenceCount * 4.25)
    : profile.bodyBottomMm;
  const plans = planBookStoryPhotos(story, profile, bodyBottomMm);
  const layout = plans[selectedBookPhotoLayout(story, plans, profile.photoDefaults, profile.alignedOpening)];
  const dividerTopMm = bookStoryDividerMm(story.question, profile.questionCharsPerLine);
  if (profile.balanced) {
    if (story.checkPrintSizes) profile = { ...profile, checkPrintSizes:true };
    if (layout.opening) layout.opening = balancePhotoPage(layout.opening, { profile, opening: true, divider: dividerTopMm });
    layout.continuation = layout.continuation.map((page, index) => balancePhotoPage(page, {
      profile, bodyTop: index === layout.continuation.length - 1 ? layout.bodyTop : null
    }));
  }
  const bodyTopMm = dividerTopMm + 13;
  const hasPhotos = Boolean(layout.opening || layout.continuation.length);
  const startsUnderPhoto = Boolean(layout.bodyTop);
  const initialTop = hasPhotos ? layout.bodyTop || 25 : bodyTopMm;
  const firstPageLines = Math.max(1, Math.min(profile.bodyLinesPerPage,
    Math.floor((profile.heightMm - initialTop - bodyBottomMm) / profile.bodyLineMm)));
  const paragraphs = paginatePrintBody(bookBodyParagraphs(story.body), {
    charsPerLine: profile.bodyCharsPerLine, linesPerPage: profile.bodyLinesPerPage, firstPageLines,
    paragraphGap: profile.paragraphGap, unindentedQuestions: profile.editorial
  });
  const pages = [{
    kind: kind + "-opener", question: story.question, photoFirst: true, ...attributes,
    bodyTopMm, bodyBottomMm, dividerTopMm, photoPage: layout.opening,
    ...(hasPhotos ? {} : paragraphs.shift())
  }];
  const continuationKind = kind + "-body";
  for (const [index, photoPage] of layout.continuation.entries()) {
    const endsPhotos = index === layout.continuation.length - 1;
    pages.push({
      kind: "story-photos", ...attributes, partIndex: index, question: story.question, photoPage,
      ...(endsPhotos && startsUnderPhoto ? { ...paragraphs.shift(), bodyTopMm: layout.bodyTop, bodyBottomMm } : {})
    });
  }
  pages.push(...paragraphs.map((paragraph, index) => ({
    kind: continuationKind, ...attributes, partIndex: index, ...paragraph
  })));
  return pages;
}

export function buildBookPages(edition, profile) {
  if (edition?.paperLayout === LEGACY_PAPER_LAYOUT) return buildLegacyPages(edition, profile);
  profile ??= bookPrintProfile(edition);
  if (["balanced-v1", "balanced-v2", "balanced-v3", "balanced-v4"].includes(edition.photoBalance)) profile = { ...profile, balanced: true, photoDefaults: ["balanced-v3","balanced-v4"].includes(edition.photoBalance), alignedOpening: edition.photoBalance === "balanced-v4" };
  if (edition?.schemaVersion !== BOOK_EDITION_SCHEMA_VERSION) throw new Error("Unsupported book edition schema");
  const photoFirst = edition.paperLayout === PHOTO_FIRST_PAPER_LAYOUT;
  const pages = [];
  const add = page => pages.push({ ...page, pageNumber: pages.length + 1 });
  add({ kind: "title", title: edition.title, subtitle: edition.subtitle, footerText: edition.footerText });
  if (edition.includeWebBookQr) {
    // The combined brand and QR page faces the reader message.
    add({ kind: "web-entry", webBookUrl: edition.webBookUrl,
      hasAudio: [...edition.stories, ...(edition.contributions || [])].some(story => story.hasAudio) });
  } else {
    add({ kind: "brand-front" });
  }
  add({ kind: "reader-message" });

  const contents = paginateContents(edition.stories);
  contents.forEach((entries, index) => add({ kind: "contents", entries, showHeading: index === 0 }));
  const contributionCounts = new Map();
  for (const item of edition.contributions || []) {
    if (item.sourceUserQuestionId) contributionCounts.set(item.sourceUserQuestionId,
      (contributionCounts.get(item.sourceUserQuestionId) || 0) + 1);
  }
  const ownerQuestionIds = new Set(edition.stories.map(item => item.sourceUserQuestionId).filter(Boolean));

  for (let storyIndex = 0; storyIndex < edition.stories.length; storyIndex += 1) {
    const story = edition.stories[storyIndex];
    if (pages.length % 2 !== 0) add({ kind: "blank" }); // Story opener is always on a right-hand page.
    const references = contributionCounts.get(story.sourceUserQuestionId) || 0;
    if (photoFirst) {
      photoFirstStoryPages(story, profile, references, "story", {
        storyId: story.id, storyIndex: storyIndex + 1, sourceUserQuestionId: story.sourceUserQuestionId,
        themeCode: story.themeCode, themeLabel: story.themeLabel, themeOrder: story.themeOrder
      }).forEach(add);
      continue;
    }
    const photoSlots = bookPhotoSlots(story.photos);
    const hasOpeningPhoto = Boolean(photoSlots.opener);
    const { bodyTopMm, bodyBottomMm, openingBody, bodyPages } = openerLayout(story, profile,
      contributionCounts.get(story.sourceUserQuestionId) || 0, hasOpeningPhoto);
    const theme = { themeCode: story.themeCode, themeLabel: story.themeLabel,
      themeOrder: story.themeOrder };
    add({ kind: "story-opener", storyId: story.id, storyIndex: storyIndex + 1, ...theme,
      sourceUserQuestionId: story.sourceUserQuestionId, question: story.question, photo: photoSlots.opener,
      paragraphs: [], ...openingBody, bodyTopMm, bodyBottomMm });
    for (const [partIndex, body] of bodyPages.entries()) {
      add({ kind: "story-body", storyId: story.id, partIndex, ...body, ...theme });
    }
    for (const photo of photoSlots.afterFull) add({ kind: "photo", storyId: story.id, photo, ...theme });
    for (let index = 0; index < photoSlots.afterHalf.length; index += 2) {
      const photos = photoSlots.afterHalf.slice(index, index + 2);
      add({ kind: "photo-half", storyId: story.id, photo: photos[0], photos, ...theme });
    }
  }
  if (edition.contributions?.length) {
    if (pages.length % 2 !== 0) add({ kind: "blank" });
    add({ kind: "contribution-divider" });
    let previousPerson = "";
    for (const contribution of edition.contributions) {
      if (contribution.responderName !== previousPerson) {
        if (pages.length % 2 !== 0) add({ kind: "blank" });
        add({ kind: "contributor-title", responderName: contribution.responderName,
          relationship: contribution.relationship });
        previousPerson = contribution.responderName;
      }
      if (photoFirst) {
        if (pages.length % 2 !== 0) add({ kind: "blank" });
        photoFirstStoryPages(contribution, profile, ownerQuestionIds.has(contribution.sourceUserQuestionId) ? 1 : 0,
          "contribution", { contributionId: contribution.id, responderName: contribution.responderName,
            relationship: contribution.relationship, sourceUserQuestionId: contribution.sourceUserQuestionId }).forEach(add);
        continue;
      }
      const { bodyTopMm, bodyBottomMm, openingBody, bodyPages } = openerLayout(contribution, profile,
        ownerQuestionIds.has(contribution.sourceUserQuestionId) ? 1 : 0);
      add({ kind: "contribution-opener", contributionId: contribution.id,
        responderName: contribution.responderName, relationship: contribution.relationship,
        sourceUserQuestionId: contribution.sourceUserQuestionId,
        question: contribution.question, ...openingBody, bodyTopMm, bodyBottomMm });
      for (const [partIndex, body] of bodyPages.entries())
        add({ kind: "contribution-body", contributionId: contribution.id, partIndex, ...body });
      for (const photo of contribution.photos || [])
        add({ kind: "photo", contributionId: contribution.id, photo });
    }
  }
  const ownerPages = new Map(pages.filter(page => page.kind === "story-opener" && page.sourceUserQuestionId)
    .map(page => [page.sourceUserQuestionId, page.pageNumber]));
  const relatedContributions = new Map();
  for (const page of pages.filter(page => page.kind === "contribution-opener" && page.sourceUserQuestionId)) {
    if (!relatedContributions.has(page.sourceUserQuestionId)) relatedContributions.set(page.sourceUserQuestionId, []);
    relatedContributions.get(page.sourceUserQuestionId).push(page);
  }
  for (const page of pages) {
    if (page.kind === "story-opener") page.crossReferences = (relatedContributions.get(page.sourceUserQuestionId) || [])
      .map(related => `${named(related.responderName)}の語り → P.${related.pageNumber}`);
    if (page.kind === "contribution-opener" && ownerPages.has(page.sourceUserQuestionId))
      page.crossReferences = [`本人の語り → P.${ownerPages.get(page.sourceUserQuestionId)}`];
  }
  add({ kind: "colophon", title: edition.title, author: edition.subjectName,
    issueDate: edition.mode === "final"
      ? issueDateFormatter.format(new Date(edition.confirmedAt))
      : "完成時に確定" });
  while (pages.length % 4 !== 0) add({ kind: "blank" });
  const openerPages = new Map(pages.filter(page => page.kind === "story-opener")
    .map(page => [page.storyId, page.pageNumber]));
  for (const page of pages.filter(page => page.kind === "contents")) {
    page.entries = page.entries.map((story, index, entries) => ({
      storyId: story.id, question: story.question, themeLabel: story.themeLabel,
      startsTheme: Boolean(story.themeLabel) && (index === 0 || !sameTheme(story, entries[index - 1])),
      pageNumber: openerPages.get(story.id)
    }));
  }
  return pages;
}
