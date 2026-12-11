import assert from "node:assert/strict";
import { BOOK_PRINT_PROFILE, buildBookPages, createBookEdition } from "../../src/lib/bookEdition.js";
import { editionFromBookWork } from "../../src/lib/bookEditionAdapter.js";
import { LEGACY_PAPER_LAYOUT, PHOTO_FIRST_PAPER_LAYOUT, planBookStoryPhotos } from "../../src/lib/bookPhotoLayout.js";
import { renderBookPrintHtml } from "../../src/lib/bookPrintHtml.js";
import { renderBookHtml } from "../render_book_html.mjs";
import { buildBookPages as historicalPages, createBookEdition as historicalEdition } from "../../src/lib/bookEditionLegacy.js";
import { renderBookPrintHtml as historicalHtml } from "../../src/lib/bookPrintHtmlLegacy.js";

const photo = (id, width = 1800, height = 1200, bookLayout) => ({
  id, width, height, bookLayout, url: `https://example.com/${id}.jpg`, caption: `写真 ${id}`
});
const photos = [photo("first", 1816, 1427, { placement: "after_half", fit: "cover" }),
  photo("second", 1057, 721), photo("third", 961, 656)];
const body = "山で遊んだことを、今でもよく思い出します。".repeat(27) + "\n\n" + "家の窓から桜が見えました。".repeat(36);
const story = { id: "story", question: "昔の写真ときょうだいの記憶", body, photos };
const solo = { id: "single", body, photos: [photos[0]] };
const vertical = { id: "portrait", body, photos: [photo("v1", 1155, 1644), photo("v2", 1049, 1534)] };
const unknown = { ...story, photos: [photos[0], photo("unknown", null, null)] };
const tiny = { ...vertical, photos: [photo("tiny", 140, 205), vertical.photos[0]] };
assert.deepEqual(Object.keys(planBookStoryPhotos(solo, BOOK_PRINT_PROFILE)), ["standard"]);
assert.deepEqual(Object.keys(planBookStoryPhotos(unknown, BOOK_PRINT_PROFILE)), ["standard"]);
assert.deepEqual(Object.keys(planBookStoryPhotos(tiny, BOOK_PRINT_PROFILE)), ["standard"]);
assert.ok(Object.hasOwn(planBookStoryPhotos(vertical, BOOK_PRINT_PROFILE), "portrait_pair"));

const portraitPair = { ...vertical, photoLayout: { variant: "portrait_pair", photoIds: ["v1", "v2"] } };
const largePortrait = photo("large", 1600, 2400);
const singlePortrait = { id: "singlePortrait", question: "大判の縦長写真", body, photos: [largePortrait],
  photoLayout: { variant: "portrait_page", photoIds: [largePortrait.id] } };
const mixed = { id: "mixed", question: "縦横の写真", body, photos: [photos[0], largePortrait, photos[1]] };
const mixedPortraitPair = { ...mixed, photos: [photos[0], ...vertical.photos] };
const mixedPlans = planBookStoryPhotos(mixed, BOOK_PRINT_PROFILE);
const [portraitPage, landscapePage] = mixedPlans.standard.continuation;
assert.equal(portraitPage.figures[0].width / portraitPage.figures[0].height, 1600 / 2400);
assert.ok(portraitPage.figures[0].height > 205 && portraitPage.figures[0].height <= 216);
assert.equal(portraitPage.top, 22);
assert.ok(landscapePage.top > 22);
assert.equal((landscapePage.top + landscapePage.bottom) / 2, 130);
assert.equal(mixedPlans.text_below.continuation.at(-1).top, 22);
assert.equal(mixedPlans.text_below.continuation.at(-1).figures[0].width, landscapePage.figures[0].width);
const mixedPairPlans = planBookStoryPhotos(mixedPortraitPair, BOOK_PRINT_PROFILE);
assert.equal(mixedPairPlans.portrait_pair.continuation[0].direction, "row");
assert.deepEqual(mixedPairPlans.portrait_pair.continuation[0].figures.map(f => f.photo.id), ["v1", "v2"]);
assert.equal(planBookStoryPhotos({ ...mixedPortraitPair, photos: [vertical.photos[0], photos[0], vertical.photos[1]] },
  BOOK_PRINT_PROFILE).portrait_pair, undefined); // Never move a photo to make a pair.
const uncropped = planBookStoryPhotos({ ...singlePortrait, photos: [{ ...largePortrait, caption: "" }] }, BOOK_PRINT_PROFILE);
assert.equal(uncropped.standard.opening.figures[0].height, 132);
assert.equal(uncropped.portrait_page.continuation[0].figures[0].height, 216);
assert.equal(uncropped.portrait_page.continuation[0].figures[0].width, 144);

const textBelow = { ...story, photoLayout: { variant: "text_below", photoIds: photos.map(p => p.id) } };
const draftSource = { title: "組版テスト", stories: [textBelow, portraitPair, solo, singlePortrait, mixed, { id: "text", body }],
  paperLayout: PHOTO_FIRST_PAPER_LAYOUT, includeWebBookQr: false };
const draft = createBookEdition(draftSource);
const final = createBookEdition({ ...draft, confirmedAt: "2026-12-09T01:00:00Z", mode: "final" });
const pages = buildBookPages(draft);
const finalPages = buildBookPages(final);
assert.deepEqual(finalPages.map(page => page.kind === "colophon" ? { ...page, issueDate: "" } : page),
  pages.map(page => page.kind === "colophon" ? { ...page, issueDate: "" } : page));
assert.equal(pages.length % 4, 0);
for (const draftStory of draft.stories) {
  const entries = pages.filter(page => page.storyId === draftStory.id);
  assert.equal(entries[0].pageNumber % 2, 1);
  const toc = pages.flatMap(page => page.entries || []).find(entry => entry.storyId === draftStory.id);
  assert.equal(toc.pageNumber, entries[0].pageNumber);
  const lastPhotoPage = entries.findLastIndex(page => page.photoPage);
  const firstProsePage = entries.findIndex(page => page.paragraphs?.length);
  assert.ok(firstProsePage >= lastPhotoPage);
  assert.deepEqual(entries.flatMap(page => page.photoPage?.figures.map(f => f.photo.id) || []),
    draftStory.photos.map(photo => photo.id));
  assert.equal(entries.flatMap(page => page.paragraphs || []).join(""), body.replace(/\n/g, ""));
}
assert.equal(pages.find(page => page.storyId === "portrait").photoPage.direction, "row");
const portraitOnlyPages = pages.filter(page => page.storyId === singlePortrait.id);
assert.equal(portraitOnlyPages[0].photoPage, null);
assert.equal(portraitOnlyPages[0].paragraphs, undefined);
assert.equal(portraitOnlyPages[1].photoPage.figures[0].photo.id, largePortrait.id);
assert.ok(portraitOnlyPages[2].paragraphs?.length);
assert.ok(pages.some(page => page.storyId === "story" && page.photoPage && page.paragraphs?.length));
assert.equal(pages.find(page => page.storyId === "text").bodyTopMm, 93);

const standard = buildBookPages(createBookEdition({ ...draftSource, stories: [story] }));
const pair = standard.find(page => page.kind === "story-photos");
assert.equal(pair.photoPage.figures.length, 2);
assert.equal(pair.photoPage.figures[0].width, pair.photoPage.figures[1].width);
assert.ok(pair.photoPage.figures[1].width < 150); // limited by source resolution
assert.equal(pair.paragraphs, undefined);
const reordered = buildBookPages(createBookEdition({ ...draftSource, stories: [{
  ...portraitPair, photos: portraitPair.photos.slice().reverse()
}] }));
assert.equal(reordered.find(page => page.kind === "story-opener").photoPage.direction, "column");

const html = renderBookPrintHtml(draft);
assert.match(html, /class="photo-running-title"/);
assert.equal([...html.matchAll(/kind-story-opener story-title-centered/g)].length, draft.stories.length);
assert.match(html, /top: calc\(\(22mm \+ var\(--opener-body-top\) - 5mm\) \/ 2 - 5mm\)/);
assert.match(html, /\.book-page\.body-only-inset \.body-copy \{ top: 30mm; \}/);
const insetSections = [...html.matchAll(/<section class="[^"]* body-only-inset"[^>]*data-kind="([^"]+)"/g)];
assert.deepEqual(insetSections.map(match => match[1]), pages.filter(page => page.kind === "story-body").map(page => page.kind));
const legacy = renderBookPrintHtml(createBookEdition({ ...draftSource, paperLayout: null }));
assert.doesNotMatch(legacy, /kind-story-opener story-title-centered/);
assert.doesNotMatch(legacy, /class="[^"]* body-only-inset"/);
assert.match(html, /class="paper-photos row"/);
assert.doesNotMatch(html, /object-fit:cover"/);
assert.match(html, /校正用・入稿不可/);
assert.doesNotMatch(renderBookPrintHtml(final), /校正用・入稿不可/);
const plan = renderBookHtml(final);
assert.equal(plan.photoPages.length, 10);
assert.ok(plan.photoPages.every(({ page }) => plan.plannedColorPages.includes(page)));

const adapted = editionFromBookWork({
  title: "組版テスト", answers: [{ id: "story", transcript_edited: body }],
  questionForAnswer: () => ({ content: story.question }),
  paper: { version: PHOTO_FIRST_PAPER_LAYOUT, choices: { story: textBelow.photoLayout },
    photoSizes: { second: { width: 1057, height: 721 } } },
  mediaByAnswerId: { story: photos.slice().reverse().map(item => ({
    ...item, asset_type: "photo", meta_json: { part: photos.indexOf(item) + 1, caption: item.caption }
  })) }
});
assert.deepEqual(adapted.stories[0].photos.map(p => p.id), photos.map(p => p.id));
assert.equal(adapted.stories[0].photos[1].width, 1057);
assert.equal(adapted.stories[0].photoLayout.variant, "text_below");

// Exercise the historical route using a legacy snapshot that has photos and
// enough prose for different pagination in the new renderer.
const completedSource = { ...draftSource, paperLayout: LEGACY_PAPER_LAYOUT, mode: "final", includeWebBookQr: false };
const frozenExisting = createBookEdition(completedSource);
const originalExisting = historicalEdition(completedSource);
const originalPlan = historicalPages(originalExisting);
const pageShape = pages => pages.map(page => [page.kind, page.pageNumber, page.question, page.paragraphs]);
assert.deepEqual(pageShape(buildBookPages(frozenExisting)), pageShape(originalPlan));
assert.equal(renderBookPrintHtml(frozenExisting), historicalHtml(originalExisting));
assert.doesNotMatch(renderBookPrintHtml(frozenExisting), /校正用・入稿不可/);
assert.notDeepEqual(pageShape(buildBookPages(draft)), pageShape(originalPlan));
