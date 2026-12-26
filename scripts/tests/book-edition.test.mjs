import assert from "node:assert/strict";
import { bookBodyParagraphs, buildBookPages, createBookEdition, selectedBookText } from "../../src/lib/bookEdition.js";
import { renderBookPrintHtml } from "../../src/lib/bookPrintHtml.js";
import { renderBookHtml } from "../render_book_html.mjs";

const first = "昔の思い出。".repeat(160);
const edition = createBookEdition({ title: "私の歩み", mode: "draft", stories: [
  { id: "a", question: "子どものころ", body: first, photos: [{ url: "https://example.com/photo.jpg", caption: "家族写真" }] },
  { id: "b", question: "いま", body: "今も元気です。" }
] });
const pages = buildBookPages(edition);
assert.equal(pages[0].kind, "title");
assert.deepEqual(pages.slice(0, 4).map(page => page.kind),
  ["title", "web-entry", "reader-message", "contents"]);
assert.equal(pages.find(page => page.storyId === "a" && page.kind === "story-opener")?.pageNumber, 5);
assert.deepEqual(pages[3].entries.map(entry => [entry.storyId, entry.pageNumber]), [
  ["a", 5], ["b", pages.find(page => page.storyId === "b" && page.kind === "story-opener").pageNumber]
]);
assert.equal(pages.filter(page => page.storyId === "a" && page.kind === "story-body")
  .flatMap(page => page.paragraphs).join(""), first);
assert.equal(pages.find(page => page.storyId === "b" && page.kind === "story-opener").pageNumber % 2, 1);
assert.deepEqual(pages.find(page => page.storyId === "b" && page.kind === "story-opener").paragraphs, ["今も元気です。"]);
assert.equal(pages.some(page => page.storyId === "b" && page.kind === "story-body"), false);
assert.equal(pages.length % 4, 0);
for (const paperLayout of ["photo-first-v1", "legacy-v1"]) {
  const coverText = createBookEdition({ ...edition, paperLayout, title: "新しい表紙",
    subtitle: "表紙の副題", footerText: "家族への一行", subjectName: "語り手の名前" });
  const titlePage = value => renderBookPrintHtml(value)
    .match(/data-kind="title"[\s\S]*?<\/section>/)[0];
  assert.match(titlePage(coverText), /<h1>新しい表紙<\/h1>/);
  assert.match(titlePage(coverText), /<p class="subtitle">表紙の副題<\/p>/);
  assert.match(titlePage(coverText), /<p class="title-footer">家族への一行<\/p>/);
  assert.doesNotMatch(titlePage({ ...coverText, subtitle: "", footerText: "" }),
    /class="(?:subtitle|title-footer)"|語り手の名前/);
}
const themedEdition = createBookEdition({ title: "テーマ索引", stories: [
  { id: "theme", question: "家族の思い出は？", body: first, themeCode: "ty_theme_family",
    themeLabel: "家族の記憶", themeOrder: 7 }
] });
const themedPages = buildBookPages(themedEdition).filter(page => page.storyId === "theme");
assert.ok(themedPages.length > 1);
assert.ok(themedPages.every(page => page.themeLabel === "家族の記憶" && page.themeOrder === 7));
const themedHtml = renderBookPrintHtml(themedEdition);
assert.equal((themedHtml.match(/class="theme-index-mark"/g) || []).length, themedPages.length);
assert.match(themedHtml, /class="theme-index-mark" style="top:122mm"/);
assert.doesNotMatch(themedHtml, /Story 01|contents-index/);
assert.match(themedHtml, /font: 11pt sans-serif/);
const unpicturedText = "海辺の町で暮らしました。朝には潮の香りがしました。".repeat(30);
const unpicturedPages = buildBookPages(createBookEdition({ title: "試し読み", stories: [
  { id: "plain", question: "どこで暮らしましたか？", body: unpicturedText }
] }));
assert.equal(unpicturedPages.find(page => page.kind === "story-opener").paragraphs.length > 0, true);
assert.equal(unpicturedPages.filter(page => page.storyId === "plain")
  .flatMap(page => page.paragraphs || []).join(""), unpicturedText);
assert.equal(unpicturedPages.some(page => page.kind === "story-body"), true);
assert.deepEqual(bookBodyParagraphs("一文目です。\n二文目です。"), ["一文目です。\n二文目です。"]);
assert.deepEqual(bookBodyParagraphs("【TEST用・架空の語り】子どもの頃は海辺の町で暮らしていました。朝、窓を開けると潮の匂いがして、通学路から遠くの船が見えました。"),
  ["【TEST用・架空の語り】子どもの頃は海辺の町で暮らしていました。朝、窓を開けると潮の匂いがして、通学路から遠くの船が見えました。"]);
assert.match(renderBookPrintHtml(createBookEdition({ title: "試し読み", stories: [
  { id: "plain", question: "どこで暮らしましたか？", body: "短い語り。" }
] })), /class="book-page page-odd kind-story-opener"[^>]*>[\s\S]*?<div class="body-copy"><p>短い語り。<\/p>/);
const photoPlan = renderBookHtml({ title: "写真ページ検証", mode: "draft", stories: [
  { id: "a", body: "本文", photos: [
    { url: "https://example.com/first.jpg" }, { url: "https://example.com/second.jpg" }
  ] }
] });
assert.deepEqual(photoPlan.plannedColorPages, [2, 5, 7, 8]);
assert.deepEqual(photoPlan.photoPages, [
  { page: 5, storyId: "a", photoIndex: 1 },
  { page: 7, storyId: "a", photoIndex: 2 }
]);
assert.equal(photoPlan.plannedMonochromePages + photoPlan.plannedColorPages.length,
  photoPlan.pageCount);
assert.equal(selectedBookText({ selected_style: "essay", transcript_essay: "整文", transcript_raw: "原文" }), "整文");
assert.equal(selectedBookText({ selected_style: "clean", transcript_readable: "読みやすい版", transcript_clean: "整えた版" }), "整えた版");
assert.throws(() => createBookEdition({ title: "x", mode: "final", stories: [{ body: "本文" }] }), /permanent/);
const privateEdition = createBookEdition({ title: "私の歩み", mode: "final", includeWebBookQr: false,
  confirmed_at: "2026-12-07T15:00:00Z",
  stories: [{ id: "a", body: "本文" }] });
assert.equal(privateEdition.webBookUrl, null);
assert.deepEqual(buildBookPages(privateEdition).slice(0, 3).map(page => page.kind),
  ["title", "brand-front", "reader-message"]);
const publicEdition = createBookEdition({ title: "私の歩み", mode: "final", includeWebBookQr: true,
  subjectName: "語り手の名前", confirmedAt: "2026-12-07T15:00:00Z",
  webBookUrl: `https://www.tateito-yokoito.jp/?voice=${"a".repeat(48)}`,
  stories: [{ id: "a", body: "本文" }] });
assert.equal(buildBookPages(publicEdition)[1].kind, "web-entry");
assert.match(renderBookPrintHtml(publicEdition), /<h2>目次<\/h2>/);
const manyStories = Array.from({ length: 23 }, (_, index) => ({
  id: `story-${index + 1}`, question: `質問${index + 1}`, body: "本文。",
  themeLabel: `テーマ${Math.min(9, Math.floor(index * 9 / 23) + 1)}`
}));
const manyPages = buildBookPages(createBookEdition({ stories: manyStories }));
const contentsPages = manyPages.filter(page => page.kind === "contents");
assert.deepEqual(contentsPages.map(page => page.pageNumber), [4, 5]);
assert.equal(contentsPages.flatMap(page => page.entries).length, 23);
assert.equal(manyPages[5].kind, "blank");
assert.equal(manyPages[6].kind, "story-opener");
assert.equal(contentsPages.at(-1).entries.at(-1).pageNumber,
  manyPages.find(page => page.kind === "story-opener" && page.storyId === "story-23").pageNumber);
const stagingEdition = createBookEdition({ ...publicEdition,
  webBookUrl: `https://tateyoko-book-test.vercel.app/?voice=${"b".repeat(48)}` });
assert.equal(buildBookPages(stagingEdition)[1].webBookUrl, stagingEdition.webBookUrl);
assert.throws(() => createBookEdition({ ...publicEdition,
  webBookUrl: `https://example.org/?voice=${"c".repeat(48)}` }), /permanent/);
const proof = createBookEdition({ ...publicEdition, mode: "proof" });
assert.match(renderBookPrintHtml(proof), /校正用・入稿不可/);
const colophon = edition => renderBookPrintHtml(edition).match(/data-kind="colophon"[\s\S]*?<\/section>/)[0];
assert.match(colophon(proof), /完成時に確定/);
assert.match(colophon(publicEdition), /<dd>2026年12月8日<\/dd>/);
assert.match(colophon(publicEdition), /<dd>語り手の名前<\/dd>/);
assert.match(colophon(publicEdition), /株式会社ソルトライト/);
assert.doesNotMatch(colophon(proof), /class="page-number"/);
assert.throws(() => createBookEdition({ ...publicEdition, confirmedAt: null }), /confirmation timestamp/);
assert.doesNotMatch(renderBookPrintHtml(publicEdition), /校正用・入稿不可/);
const withVoice = createBookEdition({ ...publicEdition, stories: [{ ...publicEdition.stories[0], hasAudio: true }] });
const voiceDraft = createBookEdition({ ...withVoice, mode: "draft", webBookUrl: null });
assert.deepEqual(buildBookPages(voiceDraft).map(page => [page.kind, page.pageNumber]),
  buildBookPages(withVoice).map(page => [page.kind, page.pageNumber]));
assert.match(renderBookPrintHtml(voiceDraft), /kind-web-entry[^>]*>[\s\S]*?class="entry-logo"[\s\S]*?class="rule"[\s\S]*?この物語を<br><span class="entry-copy-ending">声と共に。<\/span>[\s\S]*?class="qr"/);
assert.match(renderBookPrintHtml(voiceDraft), /class="entry-label">Web BOOK<\/div>/);
assert.doesNotMatch(renderBookPrintHtml(voiceDraft), /スマートフォンで読み取ると/);
assert.match(renderBookPrintHtml(themedEdition), /class="contents-theme">家族の記憶<\/li>/);
const bleedCandidate = renderBookPrintHtml(publicEdition, { bleedMm: 3 });
assert.match(bleedCandidate, /@page \{ size: 188mm 263mm; margin: 0; \}/);
assert.match(bleedCandidate, /class="trim-area"/);
assert.match(bleedCandidate, /left: 3mm; top: 3mm; width: 182mm; height: 257mm/);
const pdfxHtml = renderBookPrintHtml(publicEdition, { bleedMm: 3,
  cmykProfileUrl: "file:///tmp/print-profile.icc" });
assert.match(pdfxHtml, /@page \{ size: 182mm 257mm; margin: 0; bleed: 3mm; \}/);
assert.match(pdfxHtml, /left: 0mm; top: 0mm; width: 182mm; height: 257mm/);
assert.match(pdfxHtml, /@color-profile device-cmyk/);
assert.throws(() => renderBookPrintHtml(publicEdition, {
  cmykProfileUrl: 'https://example.com/profile.icc' }), /local ICC/);
assert.throws(() => renderBookPrintHtml(publicEdition, { bleedMm: -1 }), RangeError);
console.log("book edition: OK");
