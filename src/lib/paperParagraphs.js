// Keep original separators, blank lines and repeated paragraphs intact.
export function paperParagraphs(body) {
  return Array.from(body.matchAll(/[^\r\n]+/g), (match,index) => ({
    index, start: match.index, text: match[0]
  }));
}

export function replacePaperParagraph(body, paragraph, text) {
  const {start} = paragraph;
  return {
    body: body.slice(0, start) + text + body.slice(start + paragraph.text.length),
    paragraph: {...paragraph, text}
  };
}
