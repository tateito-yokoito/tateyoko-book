import assert from "node:assert/strict";
import { editionFromBookWork } from "../../src/lib/bookEditionAdapter.js";
import { questionForStory } from "../../src/lib/storyPages.js";
import { buildBookPages, createBookEdition } from "../../src/lib/bookEdition.js";
import { renderBookPrintHtml } from "../../src/lib/bookPrintHtml.js";

const answers = [
  { id: "later", selected_style: "essay", transcript_essay: "後の語り。" },
  { id: "first", transcript_edited: "最初の語り。" }
];
const edition = editionFromBookWork({
  title: "試しの本", answers, questionForAnswer: answer => ({ content: `${answer.id}の問い`,
    theme_code: answer.id === "later" ? "ty_theme_family" : "ty_theme_childhood" }),
  mediaByAnswerId: { later: [{ asset_type: "photo", url: "https://example.com/photo.jpg", caption: "一枚目" }] }
});
assert.deepEqual(edition.stories.map(story => story.id), ["later", "first"]);
assert.equal(edition.stories[0].body, "後の語り。");
assert.equal(edition.stories[1].body, "最初の語り。");
assert.equal(edition.stories[0].photos[0].caption, "一枚目");
assert.deepEqual(edition.stories.map(story => [story.themeLabel, story.themeOrder]),
  [["家族の記憶", 7], ["幼い頃のこと", 1]]);
const oldEdition = editionFromBookWork({
  title: "旧質問の本", answers: [{ id: "old", transcript_edited: "短い語り。" }],
  questionForAnswer: () => ({ content: "覚えていることは？", chapter_label: "仕事と担ってきた役割" })
});
assert.deepEqual([oldEdition.stories[0].themeLabel, oldEdition.stories[0].themeOrder], ["仕事・役割", 3]);
assert.match(renderBookPrintHtml(oldEdition), /class="theme-heading">仕事・役割<\/span>/);
assert.match(renderBookPrintHtml(oldEdition), /class="theme-index-mark" style="top:66mm"/);
const introEdition = editionFromBookWork({
  title: "導入の本", answers: [{ id: "intro", transcript_edited: "短い語り。" }],
  questionForAnswer: () => ({ content: "今の暮らしは？", chapter_label: "はじめの会話" })
});
assert.deepEqual([introEdition.stories[0].themeLabel, introEdition.stories[0].themeOrder], ["はじまりの章", 0]);
assert.match(renderBookPrintHtml(introEdition), /class="theme-index-mark" style="top:24mm"/);
const pages = buildBookPages(edition);
assert.equal(pages[0].kind, "title");
assert.equal(pages[1].kind, "web-entry");
assert.equal(pages.length % 4, 0);
const html = renderBookPrintHtml(edition);
assert.ok(html.includes("後の語り。"));
assert.ok(html.includes("最初の語り。"));
assert.ok(html.includes("QRコードは完成時に表示"));
assert.ok(html.includes('class="theme-heading">家族の記憶</span>'));
assert.ok(html.includes('class="theme-index-mark" style="top:122mm"'));
assert.ok(!html.includes("Story 01"));
assert.ok(!html.includes("<script>alert"));
const withoutQr = editionFromBookWork({
  title: "QRなし", answers, questionForAnswer: () => null, includeWebBookQr: false
});
assert.ok(!buildBookPages(withoutQr).some(page => page.kind === "web-entry"));
assert.ok(!renderBookPrintHtml(withoutQr).includes("QRコードは完成時に表示"));

const photoOnly = editionFromBookWork({
  title: "写真だけの本", includeWebBookQr: false,
  answers: [
    { id: "written", transcript_edited: "本文のある回答。" },
    { id: "photo-only", transcript_edited: "" },
    { id: "empty", transcript_edited: "" },
    { id: "excluded-photo", transcript_edited: "" },
  ],
  questionForAnswer: answer => ({ content: `${answer.id}の問い` }),
  mediaByAnswerId: {
    "photo-only": [{ id: "kept", asset_type: "photo", url: "https://example.com/kept.jpg" }],
    "excluded-photo": [{ id: "hidden", asset_type: "photo", url: "https://example.com/hidden.jpg",
      meta_json: { book_layout: { placement: "excluded" } } }],
  },
});
assert.deepEqual(photoOnly.stories.map(story => story.id), ["written", "photo-only"]);
const photoPage = buildBookPages(photoOnly).find(page => page.kind === "story-opener" && page.storyId === "photo-only");
assert.equal(photoPage.question, "photo-onlyの問い");
assert.ok(!buildBookPages(photoOnly).some(page => page.kind === "story-body" && page.storyId === "photo-only"),
  "写真だけの回答に空の本文ページを増やさない");
assert.equal(photoPage.photo.id, "kept");
assert.deepEqual(photoPage.paragraphs, []);
assert.match(renderBookPrintHtml(photoOnly), /photo-onlyの問い/);
assert.match(renderBookPrintHtml(photoOnly), /kept\.jpg/);
assert.throws(() => createBookEdition({ title: "空回答", stories: [{ question: "空の問い" }] }), /no printable content/);
console.log("book edition adapter: OK");

const familyQuestions = [
  { id: "question-one", sequence_order: 2, text: "初めての仕事は？", theme_code: "ty_theme_work" },
  { id: "question-two", sequence_order: 1, text: "休日の楽しみは？" }
];
const familyAnswers = [
  { id: "answer-one", user_question_id: "question-one", sequence_order: 1, transcript_edited: "修理工場で働きました。" },
  { id: "answer-two", user_question_id: "question-two", sequence_order: 2, transcript_edited: "釣りに出かけました。" },
  { id: "older", question_text_snapshot: "家族で過ごした日は？", transcript_edited: "家族で山へ行きました。" },
  { id: "no-question", user_question_id: "removed", sequence_order: 1, transcript_edited: "縁側で夕日を眺めました。続きを語ります。" },
];
const familyEdition = editionFromBookWork({
  title: "家族の本", answers: familyAnswers,
  questionForAnswer: answer => questionForStory(answer, familyQuestions),
});
const contents = buildBookPages(familyEdition).filter(page => page.kind === "contents").flatMap(page => page.entries);
assert.deepEqual(contents.map(row => row.question), [
  "初めての仕事は？", "休日の楽しみは？", "家族で過ごした日は？", "縁側で夕日を眺めました",
]);
assert.equal(questionForStory(familyAnswers[3], familyQuestions), null);
