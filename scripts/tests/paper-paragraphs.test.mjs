import test from "node:test";
import assert from "node:assert/strict";
import { paperParagraphs, replacePaperParagraph } from "../../src/lib/paperParagraphs.js";

test("editing one occurrence preserves the other paragraphs and their line endings", () => {
  const body = "　同じ。\r\n\r\n　同じ。\n最後。";
  const selected = paperParagraphs(body)[1];
  const cleared = replacePaperParagraph(body, selected, "");
  const typed = replacePaperParagraph(cleared.body, cleared.paragraph, "変更\n改行");
  const revised = replacePaperParagraph(typed.body, typed.paragraph, "訂正しました。");
  assert.equal(revised.body, "　同じ。\r\n\r\n訂正しました。\n最後。");
  assert.deepEqual(paperParagraphs(""), []);
});
