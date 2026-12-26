import assert from "node:assert/strict";
import test from "node:test";
import { BOOK_EDITORIAL_TYPOGRAPHY, bookPrintProfile, buildBookPages, createBookEdition } from "../../src/lib/bookEdition.js";
import { editionFromBookWork } from "../../src/lib/bookEditionAdapter.js";
import { renderBookPrintHtml } from "../../src/lib/bookPrintHtml.js";
import { PHOTO_FIRST_PAPER_LAYOUT } from "../../src/lib/bookPhotoLayout.js";

const dialogue = [
  "――何を覚えていますか。",
  "ちっちゃい頃は、庭の木の下でばあちゃんと、いろんな話をしたんですよね。".repeat(37)
].join("\n\n");
const options = {
  title: "組版確認",
  subtitle: "試作",
  answers: [{ id: "story", transcript_edited: dialogue }],
  questionForAnswer: () => ({ text: "子どもの頃に祖母の庭で聞いた言葉と、今も思い出すこと" }),
};
test("the same B5 edition drives the draft preview and re-rendered PDF layout", () => {
  const preview = editionFromBookWork({ ...options, paper: {
    version: PHOTO_FIRST_PAPER_LAYOUT, typography: BOOK_EDITORIAL_TYPOGRAPHY,
  } });
  const restored = createBookEdition(JSON.parse(JSON.stringify(preview)));
  const pages = buildBookPages(preview);
  assert.deepEqual(buildBookPages(restored), pages);
  assert.equal(renderBookPrintHtml(restored), renderBookPrintHtml(preview));
  assert.equal(bookPrintProfile(preview).bodyLineMm, 20 * 25.4 / 72);
  const html = renderBookPrintHtml(preview);
  assert.match(html, /font-size: 12pt; line-height: 20pt/);
  assert.match(html, /<p class="interview-question">――何を覚えていますか。<\/p>/);
  assert.match(html, /\.body-copy p \+ p \{ margin-top: 6pt; \}/);
  const opener = pages.find(page => page.kind === "story-opener");
  assert.equal(opener.pageNumber % 2, 1);
  assert.equal(pages.find(page => page.kind === "contents").entries[0].pageNumber, opener.pageNumber);
  assert.equal(pages.filter(page => page.paragraphs).flatMap(page => page.paragraphs).join("").replace(/\s/g,""),
    dialogue.replace(/\s/g,""));
  for (const page of pages.filter(page => page.kind === "story-body")) {
    assert.doesNotMatch(page.paragraphs[0], /^[、。）」』]/u);
  }
});

test("a frozen edition without an editorial profile keeps its existing layout", () => {
  const historical = editionFromBookWork({ ...options, paper: { version: PHOTO_FIRST_PAPER_LAYOUT } });
  assert.equal(historical.typography, undefined);
  assert.match(renderBookPrintHtml(historical), /font-size: 16pt; line-height: 1.65/);
  assert.equal(createBookEdition({ ...historical, typography: "unknown" }).typography, undefined);
});
