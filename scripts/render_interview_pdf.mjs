import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { currentPaper, paperFields } from "../supabase/functions/_shared/bookPaper.js";
import { currentBookThemeLabel, sortCurriculumStories } from "../src/lib/bookCurriculum.js";
import { renderBookPdf } from "./render_book_pdf.mjs";

// Interview production is still editable. Archived editions use render_book_pdf directly.
export function interviewEdition(source) {
  if (source.confirmedAt || source.mode === "final") throw Error("確定版は保存済みの紙面設定を使用してください");
  return { ...source, ...paperFields(currentPaper()),
    stories: sortCurriculumStories(source.stories.map(row => ({
      ...row, themeLabel: currentBookThemeLabel(row.themeCode, row.themeLabel)
    }))) };
}
if (resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const [, , source, output] = process.argv;
  if (source === "--settings") console.log(JSON.stringify(paperFields(currentPaper())));
  else {
    const edition = interviewEdition(JSON.parse(readFileSync(source, "utf8")));
    console.log(JSON.stringify(renderBookPdf(edition, output, { localJpeg: true })));
  }
}
