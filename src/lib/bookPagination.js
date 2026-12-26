// A conservative screen-preview layout. The print renderer will consume the
// same page structure after its font metrics and printer profile are verified.
export const BOOK_PREVIEW_CHARS_PER_LINE = 18;
export const BOOK_PREVIEW_LINES_PER_PAGE = 12;

const japaneseGraphemeSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("ja", { granularity: "grapheme" })
  : null;

const graphemes = value => {
  const text = String(value ?? "");
  if (!japaneseGraphemeSegmenter) return Array.from(text);
  return Array.from(japaneseGraphemeSegmenter.segment(text), item => item.segment);
};

export function paginateBookBody(paragraphs, {
  charsPerLine = BOOK_PREVIEW_CHARS_PER_LINE,
  linesPerPage = BOOK_PREVIEW_LINES_PER_PAGE,
  firstPageLines = linesPerPage
} = {}) {
  if (!Number.isInteger(charsPerLine) || charsPerLine < 1) throw new RangeError("charsPerLine must be positive");
  if (!Number.isInteger(linesPerPage) || linesPerPage < 1) throw new RangeError("linesPerPage must be positive");
  if (!Number.isInteger(firstPageLines) || firstPageLines < 1) throw new RangeError("firstPageLines must be positive");

  const pages = [];
  let page = [];
  let usedLines = 0;
  const pageLimit = () => pages.length === 0 ? firstPageLines : linesPerPage;
  const finishPage = () => {
    pages.push(page);
    page = [];
    usedLines = 0;
  };

  for (const rawParagraph of paragraphs || []) {
    const characters = graphemes(rawParagraph);
    if (!characters.length) continue;
    let offset = 0;

    while (offset < characters.length) {
      const remaining = characters.length - offset;
      const needsGap = page.length > 0 && offset === 0;
      const availableLines = pageLimit() - usedLines - (needsGap ? 1 : 0);
      const requiredLines = Math.ceil(remaining / charsPerLine);
      if (requiredLines <= availableLines) {
        page.push(characters.slice(offset).join(""));
        usedLines += requiredLines + (needsGap ? 1 : 0);
        break;
      }

      // Keep a whole paragraph together whenever it fits on an ordinary
      // body page. In particular, never leave a sentence fragment at the top
      // of the next page merely to use the last few lines of this one.
      if (page.length || requiredLines <= linesPerPage) {
        finishPage();
        continue;
      }

      // A single unusually long paragraph cannot fit on one page. Prefer a
      // sentence boundary near the bottom; a punctuation-free transcript is
      // the only case that falls back to a fixed character boundary.
      const capacity = availableLines * charsPerLine;
      const minimum = Math.max(1, capacity - charsPerLine * 2);
      let take = capacity;
      for (let index = capacity; index >= minimum; index -= 1) {
        if (/[。！？!?]/u.test(characters[offset + index - 1] || "")) {
          take = index;
          break;
        }
      }
      page.push(characters.slice(offset, offset + take).join(""));
      offset += take;
      usedLines += Math.ceil(take / charsPerLine);
      finishPage();
    }
  }

  if (page.length || pages.length === 0) finishPage();
  return pages;
}

// Choose display-only line breaks at Japanese phrase boundaries. The stored
// question remains untouched, so the book and Web book share the same words.
export function bookQuestionLines(value, maxChars = 19) {
  const question = String(value || "この語り").replace(/\s+/g, " ").trim();
  const chars = Array.from(question);
  if (chars.length <= maxChars) return [question];
  const count = Math.ceil(chars.length / maxChars);
  const boundaries = new Set();
  let offset = 0;
  for (const part of new Intl.Segmenter("ja", { granularity: "word" }).segment(question)) {
    offset += Array.from(part.segment).length;
    boundaries.add(offset);
  }
  const lines = [];
  let start = 0;
  for (let remaining = count; remaining > 1; remaining -= 1) {
    const left = chars.length - start;
    const target = left / remaining;
    const min = Math.max(1, left - maxChars * (remaining - 1));
    const max = Math.min(maxChars, left - (remaining - 1));
    let best = -1;
    let bestScore = Infinity;
    for (let length = min; length <= max; length += 1) {
      const end = start + length;
      if (/[、。？！?！]/u.test(chars[end] || "")) continue;
      const last = chars[end - 1];
      const phraseEnd = /[、。？！?！:：；;はがをにでとも]/u.test(last || "");
      const continuation = last === "て" || (last === "で" && chars[end - 2] === "ん")
        || (/[いんしっま]/u.test(last || "") && /[たてでるし]/u.test(chars[end] || ""))
        || /^(?:いた|いる|いました|います|ている|ていた)/u.test(chars.slice(end, end + 4).join(""));
      const score = (length - target) ** 2 * 2 + (phraseEnd ? 0 : boundaries.has(end) ? 24 : 48)
        + (continuation ? 60 : 0);
      if (score < bestScore) { best = end; bestScore = score; }
    }
    if (best < 0) best = start + Math.round(target);
    lines.push(chars.slice(start, best).join("").trim());
    start = best;
  }
  lines.push(chars.slice(start).join("").trim());
  return lines;
}

// Estimate conservatively within the fixed print column. Keep the source runs
// intact so a page break never becomes a paragraph break or drops a character.
const printWordSegmenter = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("ja", { granularity: "word" })
  : null;

function preferPrintBreak(lines, end, earliest, charsPerLine, linesPerPage) {
  let row = end - 1;
  let offset = lines[row].text.length;
  // Look for a sentence end close to the foot of the page.
  for (let index = row; index >= Math.max(earliest - 1, end - 3); index -= 1) {
    const matches = [...lines[index].text.matchAll(/[。！？!?]+[」』）】]*/gu)];
    const last = matches.at(-1);
    if (last) {
      row = index;
      offset = last.index + last[0].length;
      break;
    }
  }
  if (row === end - 1 && offset === lines[row].text.length && printWordSegmenter) {
    const joined = lines[row].text + lines[end].text;
    for (const segment of printWordSegmenter.segment(joined)) {
      const boundary = segment.index + segment.segment.length;
      if (boundary === offset) break;
      if (boundary > offset) {
        if (segment.index > 0) offset = segment.index;
        break;
      }
    }
  }
  const continuationLimit = Math.ceil((lines.length - end) / linesPerPage) * linesPerPage;
  const suffix = lines[row].text.slice(offset);
  if (suffix) {
    let stop = row + 1;
    while (stop < lines.length && !lines[stop].starts && !lines[stop - 1].text.endsWith("\n")) {
      stop += 1;
    }
    const rest = graphemes(suffix + lines.slice(row + 1, stop).map(line => line.text).join(""));
    const rows = [];
    for (let index = 0; index < rest.length; index += charsPerLine) {
      rows.push({ text: rest.slice(index, index + charsPerLine).join(""), starts: false });
    }
    if (lines.length - stop + rows.length > continuationLimit) return end;
    lines[row].text = lines[row].text.slice(0, offset);
    lines.splice(row + 1, stop - row - 1, ...rows);
  } else if (lines.length - row - 1 > continuationLimit) {
    return end;
  }
  return row + 1;
}

export function paginatePrintBody(paragraphs, { charsPerLine, linesPerPage, firstPageLines, paragraphGap = .5, unindentedQuestions = false }) {
  const lines = paragraphs.flatMap((paragraph, paragraphIndex) => {
    const rows = [];
    const hardLines = paragraph.split("\n");
    for (const [index, hardLine] of hardLines.entries()) {
      const chars = graphemes(hardLine + (index < hardLines.length - 1 ? "\n" : ""));
      while (chars.length) {
        const starts = rows.length === 0;
        const hangingQuestion = unindentedQuestions && paragraph.startsWith("――");
        const limit = charsPerLine - (starts && !hangingQuestion ? 1 : 0);
        rows.push({ text: chars.splice(0, limit).join(""), paragraphIndex, starts });
      }
    }
    return rows;
  });

  const pages = [];
  let start = 0;
  while (start < lines.length) {
    const capacity = pages.length ? linesPerPage : firstPageLines;
    let end = start;
    let used = 0;
    while (end < lines.length) {
      const cost = 1 + (end > start && lines[end].starts ? paragraphGap : 0);
      if (used + cost > capacity) break;
      used += cost;
      end += 1;
    }
    if (end < lines.length) {
      // Avoid leaving one to three lines at the end of a story, and prefer
      // authored breaks (when available) near the foot of the page.
      const minTail = Math.min(6, linesPerPage);
      const latest = Math.min(end, lines.length - minTail);
      const earliest = Math.max(start + Math.min(4, capacity), end - 5);
      if (latest >= earliest) {
        end = latest;
        for (let cut = latest; cut >= earliest; cut -= 1) {
          if (lines[cut].starts) { end = cut; break; }
        }
      }
      if (!lines[end].starts) {
        end = preferPrintBreak(lines, end, Math.min(earliest, end), charsPerLine, linesPerPage);
      }
    }
    if (unindentedQuestions && end < lines.length && !lines[end].starts && /^[、。，．？！）」』】〉》〕］]/u.test(lines[end].text)) {
      // Keep the glyph before closing punctuation with its continuation.
      const previous = lines[end - 1];
      const glyphs = graphemes(previous.text);
      let carry = glyphs.pop();
      if (glyphs.length && carry !== "\n") {
        while (glyphs.length > 1 && /^[、。，．？！）」』】〉》〕］]/u.test(carry)) carry = glyphs.pop() + carry;
        previous.text = glyphs.join("");
        lines[end].text = carry + lines[end].text;
      }
    }
    const runs = [];
    for (const row of lines.slice(start, end)) {
      if (!runs.length || row.starts) runs.push(row.text);
      else runs[runs.length - 1] += row.text;
    }
    pages.push({ paragraphs: runs, continuesParagraph: !lines[start].starts });
    start = end;
  }
  return pages;
}
