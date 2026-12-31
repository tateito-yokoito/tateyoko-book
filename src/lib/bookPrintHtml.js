import { renderBookPrintHtml as renderLegacyPrintHtml } from "./bookPrintHtmlLegacy.js";
import { LEGACY_PAPER_LAYOUT, PHOTO_FIRST_PAPER_LAYOUT, paperFramePixels, paperPhotoAdjustmentStyle } from "./bookPhotoLayout.js";
import { bookPrintProfile, buildBookPages } from "./bookEdition.js";

import { bookQuestionLines } from "./bookPagination.js";
export { bookQuestionLines } from "./bookPagination.js";

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

const imageTag = (photo, className = "story-photo", eagerImages = false, pageNumber = 1) => {
  if (!photo?.url || !/^https:\/\//i.test(photo.url)) return "";
  const fit = photo.bookLayout?.fit === "cover" ? "cover" : "contain";
  // Contained portraits have spare horizontal space inside their figure. Put
  // that space on the gutter side, not evenly on both sides of the picture.
  const x = fit === "contain" ? (pageNumber % 2 ? 100 : 0)
    : Math.min(100, Math.max(0, Number(photo.bookLayout?.positionX ?? 50) || 0));
  const y = Math.min(100, Math.max(0, Number(photo.bookLayout?.positionY ?? 50) || 0));
  return `<figure class="${className}"><img src="${escapeHtml(photo.url)}" alt="" loading="${eagerImages ? "eager" : "lazy"}" style="object-fit:${fit};object-position:${x}% ${y}%" />${photo.caption
    ? `<figcaption>${escapeHtml(photo.caption)}</figcaption>` : ""}</figure>`;
};
const bodyMarkup = ({ paragraphs, continuesParagraph }, editorial) => `<div class="body-copy">${paragraphs.map((paragraph, index) =>
  `<p${index === 0 && continuesParagraph ? ' class="continued"' : editorial && paragraph.startsWith("――") ? ' class="interview-question"' : ""}>${escapeHtml(paragraph)}</p>`).join("")}</div>`;

// Runs inside the isolated Chromium print document. A projective CSS transform
// makes Chromium flatten the layer at 72 dpi. Rectify in source pixels instead;
// Sample only the final visible window. Never print an underlying clipped image.
function rectifyPrintPhotos(framePixels) {
  for (const img of document.querySelectorAll("img[data-print-warp]")) {
    const {matrix:[a,b,c,d,e,f,g,h], x:panX,y:panY,angle,zoom,ratio} = JSON.parse(img.dataset.printWarp);
    const cos=Math.cos(angle*Math.PI/180)/zoom, sin=Math.sin(angle*Math.PI/180)/zoom;
    const sw = img.naturalWidth, sh = img.naturalHeight;
    if (!sw || !sh) throw new Error("Could not load print photo");
    const point = (u,v) => [(a*u+b*v+c)*sw/(g*u+h*v+1), (d*u+e*v+f)*sh/(g*u+h*v+1)];
    const length = (p,q) => Math.hypot(p[0]-q[0],p[1]-q[1]);
    const tl=point(0,0), tr=point(1,0), bl=point(0,1), br=point(1,1);
    const {width:w,height}=framePixels((length(tl,tr)+length(bl,br))/2,
      (length(tl,bl)+length(tr,br))/2,zoom);
    if (!(w>0 && height>0 && sw*sh<=48000000 && w*height<=48000000))
      throw new Error("Invalid print photo dimensions");
    const src = document.createElement("canvas");
    src.width=sw; src.height=sh;
    const read = src.getContext("2d", {willReadFrequently:true});
    read.drawImage(img,0,0);
    const pixels = read.getImageData(0,0,sw,sh).data;
    src.width=src.height=0;
    const output = document.createElement("canvas");
    output.width=w; output.height=height;
    const ctx=output.getContext("2d");
    const strip=ctx.createImageData(w,32);
    for (let row=0;row<height;row+=32) {
      let offset=0;
      for (let y=row;y<Math.min(row+32,height);y++) {
        const dyFrame=(y+.5)/height-.5-(panY-50)/200;
        for (let x=0;x<w;x++) {
          const dxFrame=(x+.5)/w-.5-(panX-50)/200;
          // Invert translation, rotation about the frame centre, and zoom.
          const u=.5+cos*dxFrame+sin*dyFrame/ratio;
          const v=.5-sin*dxFrame*ratio+cos*dyFrame;
          if (u<0 || v<0 || u>1 || v>1) {
            strip.data.fill(0,offset,offset+4);
            offset+=4;
            continue;
          }
          const z=1+g*u+h*v;
          const sx=Math.max(0,Math.min(sw-1,(a*u+b*v+c)*sw/z-.5));
          const sy=Math.max(0,Math.min(sh-1,(d*u+e*v+f)*sh/z-.5));
          const ix=Math.floor(sx), iy=Math.floor(sy), dx=sx-ix, dy=sy-iy;
          const left=4*(iy*sw+ix), right=ix+1<sw?4:0, below=iy+1<sh?4*sw:0;
          for (let ch=0;ch<4;ch++) {
            const i=left+ch,j=i+below;
            strip.data[offset++]=(1-dy)*((1-dx)*pixels[i]+dx*pixels[i+right])+
              dy*((1-dx)*pixels[j]+dx*pixels[j+right]);
          }
        }
      }
      ctx.putImageData(strip,0,row);
    }
    output.style.cssText="display:block;width:100%;height:100%";
    img.parentElement.replaceWith(output);
  }
}

function paperPhotoMarkup(page, eagerImages, allowPreviewImages, localJpeg) {
  const pixelsPerMm = 96 / 25.4;
  const imageSource = url => /^https:\/\//i.test(url) || (localJpeg && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(url)) || (allowPreviewImages && /^blob:/i.test(url));
  return `<div class="paper-photos ${page.direction}${page.alignedGroup ? " aligned-group" : ""}${page.balanced ? " balanced" : ""}" style="top:${page.top}mm${page.balanced ? `;height:${page.height}mm` : ""}">${page.figures.map(({ photo, width, height, x, y, lines, captionWidth }) => {
    if (!imageSource(photo.url)) return "";
    const attributes = `src="${escapeHtml(photo.url)}" alt="" loading="${eagerImages ? "eager" : "lazy"}"`;
    const adjustment = photo.adjustment && paperPhotoAdjustmentStyle(photo.adjustment, width * pixelsPerMm, height * pixelsPerMm);
    const warp = eagerImages && adjustment?.printWarp
      ? ` hidden crossorigin="anonymous" data-print-warp="${escapeHtml(JSON.stringify(adjustment.printWarp))}"` : "";
    const image = adjustment
      ? `<div class="paper-photo-window" style="height:${height}mm"><div class="paper-photo-frame" style="transform:${adjustment.framing}"><img ${attributes}${warp} style="height:100%;transform:${adjustment.perspective}"></div></div>`
      : `<img ${attributes} style="height:${height}mm">`;
    if (page.balanced) {
      const captionStyle = page.largeCaptions ? ` style="font-size:10pt;text-align:${lines.length > 1 ? "left" : "center"}"` : "";
      const caption = lines.length ? `<figcaption${captionStyle}>${lines.map(escapeHtml).join("<br>")}</figcaption>` : "";
      if(lines.length && captionWidth>width){
        const pad=(captionWidth-width)/2;
        return `<figure style="box-sizing:border-box;position:absolute;left:${x-pad}mm;top:${y}mm;width:${captionWidth}mm"><div style="width:${width}mm;margin:auto">${image}</div>${caption}</figure>`;
      }
      return `<figure style="position:absolute;left:${x}mm;top:${y}mm;width:${width}mm">${image}${caption}</figure>`;
    }
    return `<figure style="width:${width}mm">${image}${photo.caption ? `<figcaption>${escapeHtml(photo.caption)}</figcaption>` : ""}</figure>`;
  }).join("")}</div>`;
}

export const BOOK_BRAND_LOGO_PATH = "/site/hp-renewal/tateito-yokoito-wordmark.png";
const READER_MESSAGE = [
  "家族でも知らない、人生がある。",
  "それぞれの歩み。\n大切にしてきたもの。喜びも、苦しみも。",
  "どの一つが欠けても、今の私ではない。\n誰か一人が欠けても、今の私はいない。",
  "ときに繊細で、むずかしい。\nでも温かくて、力強い。",
  "幾百、幾千の命のつながり。\n家族のチカラ。",
  "受け取り、手渡し、\n世代を超えて受け継がれていく。",
  "家族のチカラは、\n人生を照らし、日本を照らす。",
  "この一冊も、その灯となりますように。"
];

const questionMarkup = (question, charsPerLine) => bookQuestionLines(question, charsPerLine)
  .map(line => `<span class="question-line">${escapeHtml(line)}</span>`).join("");

export function renderBookPrintHtml(edition, { qrSvg = "", profile,
  eagerImages = false, allowPreviewImages = false, localJpeg = false, bleedMm = 0, cmykProfileUrl = "", brandLogoUrl = BOOK_BRAND_LOGO_PATH } = {}) {
  if (edition.paperLayout === LEGACY_PAPER_LAYOUT) {
    return renderLegacyPrintHtml(edition, { qrSvg, profile, eagerImages, bleedMm, cmykProfileUrl });
  }
  profile ??= bookPrintProfile(edition);
  const editorial = Boolean(profile.editorial);
  if (!Number.isFinite(bleedMm) || bleedMm < 0 || bleedMm > 10) {
    throw new RangeError("Bleed must be between 0 and 10 mm");
  }
  if (cmykProfileUrl && !/^file:\/\/\/[^"'<>\s]+\.icc$/i.test(cmykProfileUrl)) {
    throw new Error("CMYK output profile must be a local ICC file URL");
  }
  // WeasyPrint writes MediaBox/TrimBox/BleedBox itself when CSS page bleed is
  // specified. Chromium does not, so its separate candidate keeps the larger
  // media page and adds the boxes afterwards.
  const cssPageBleed = Boolean(cmykProfileUrl);
  const mediaWidthMm = profile.widthMm + (cssPageBleed ? 0 : 2 * bleedMm);
  const mediaHeightMm = profile.heightMm + (cssPageBleed ? 0 : 2 * bleedMm);
  const trimOffsetMm = cssPageBleed ? 0 : bleedMm;
  const pageBleedRule = cssPageBleed ? ` bleed: ${bleedMm}mm;` : "";
  const cmykCss = cmykProfileUrl ? `
    @color-profile device-cmyk {
      components: cyan, magenta, yellow, black;
      src: url("${cmykProfileUrl}");
    }
    @media print {
      html, body, .book-page, .trim-area { background: device-cmyk(0% 0% 0% 0%); color: device-cmyk(0% 0% 0% 88%); }
      .theme-heading, .page-number, .draft-mark, .qr-placeholder { color: device-cmyk(0% 0% 0% 52%); }
      .theme-index-mark { background: device-cmyk(0% 0% 0% 52%); }
      .rule, .story-divider, .qr-placeholder, .colophon-logo { border-color: device-cmyk(0% 0% 0% 45%); }
    }
  ` : "";
  const pages = buildBookPages(edition, profile);
  const brandLogo = className => `<img class="${className}" src="${escapeHtml(brandLogoUrl)}" alt="たて糸♾️よこ糸" width="362" height="104">`;
  const markup = pages.map(page => {
    let content = "";
    if (page.kind === "title") {
      content = `<div class="title-block"><h1>${escapeHtml(page.title)}</h1>${page.subtitle
        ? `<p class="subtitle">${escapeHtml(page.subtitle)}</p>` : ""}${page.footerText
        ? `<p class="title-footer">${escapeHtml(page.footerText)}</p>` : ""}</div>`;
    } else if (page.kind === "brand-front") {
      content = brandLogo("brand-front-logo");
    } else if (page.kind === "web-entry") {
      content = `<div class="entry-block">${brandLogo("entry-logo")}<div class="rule" aria-hidden="true"></div><div class="entry-copy">この物語を<br><span class="entry-copy-ending">${page.hasAudio ? "声と共に。" : "いつでも。"}</span></div><div class="qr">${page.webBookUrl && qrSvg
        ? qrSvg : '<span class="qr-placeholder">QRコードは完成時に表示</span>'}</div><div class="entry-label">Web BOOK</div></div>`;
    } else if (page.kind === "reader-message") {
      content = `<div class="reader-message">${READER_MESSAGE.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}</div>`;
    } else if (page.kind === "contents") {
      content = `<div class="contents-block">${page.showHeading ? "<h2>目次</h2>" : '<div class="contents-heading-space" aria-hidden="true"></div>'}<ol class="contents-list">${page.entries.map(entry =>
        `${entry.startsTheme ? `<li class="contents-theme">${escapeHtml(entry.themeLabel)}</li>` : ""}
         <li class="contents-row${entry.themeLabel ? " themed" : ""}"><span class="contents-question">${escapeHtml(entry.question || "この語り")}</span><span class="contents-page">${entry.pageNumber}</span></li>`
      ).join("")}</ol></div>`;
    } else if (page.photoFirst) {
      content = `<div class="story-heading"><h2>${questionMarkup(page.question, profile.questionCharsPerLine)}</h2></div><div class="story-divider" aria-hidden="true"></div>${page.photoPage
        ? paperPhotoMarkup(page.photoPage, eagerImages, allowPreviewImages, localJpeg) : (page.paragraphs?.length ? bodyMarkup(page, editorial) : "")}`;
    } else if (page.kind === "story-photos") {
      content = `<span class="photo-running-title">${escapeHtml(page.question)}</span>${paperPhotoMarkup(page.photoPage, eagerImages, allowPreviewImages, localJpeg)}${page.paragraphs?.length ? bodyMarkup(page, editorial) : ""}`;
    } else if (page.kind === "story-opener") {
      content = `<div class="story-heading"><h2>${questionMarkup(page.question, profile.questionCharsPerLine)}</h2></div>${page.photo ? "" : '<div class="story-divider" aria-hidden="true"></div>'}${imageTag(page.photo, "story-photo", eagerImages, page.pageNumber)}${page.paragraphs?.length ? bodyMarkup(page, editorial) : ""}`;
    } else if (page.kind === "contribution-divider") {
      content = `<div class="contributor-divider">大切な人たちの語り</div>`;
    } else if (page.kind === "contributor-title") {
      content = `<div class="contributor-title"><span>大切な人たちの語り</span><h2>${escapeHtml(page.responderName)}</h2>${page.relationship ? `<p>${escapeHtml(page.relationship)}</p>` : ""}</div>`;
    } else if (page.kind === "contribution-opener") {
      content = `<div class="story-heading"><h2>${questionMarkup(page.question, profile.questionCharsPerLine)}</h2></div><div class="story-divider" aria-hidden="true"></div>${page.paragraphs?.length ? bodyMarkup(page, editorial) : ""}`;
    } else if (page.kind === "contribution-body") {
      content = bodyMarkup(page, editorial);
    } else if (page.kind === "story-body") {
      content = bodyMarkup(page, editorial);
    } else if (page.kind === "photo") {
      content = imageTag(page.photo, "full-photo", eagerImages, page.pageNumber);
    } else if (page.kind === "photo-half") {
      content = `<div class="half-photo-stack">${page.photos.map(photo => imageTag(photo, "half-photo", eagerImages, page.pageNumber)).join("")}</div>`;
    } else if (page.kind === "colophon") {
      content = `<div class="colophon"><h2>${escapeHtml(page.title)}</h2>
        <dl><dt>著　者</dt><dd>${escapeHtml(page.author)}</dd>
        <dt>発行日</dt><dd>${escapeHtml(page.issueDate)}</dd>
        <dt>制　作</dt><dd>株式会社ソルトライト</dd></dl>
        <div class="colophon-logo">${brandLogo("colophon-wordmark")}</div></div>`;
    }
    const crossReferences = page.crossReferences?.length ? `<div class="cross-references">${page.crossReferences.map(item => `<p>${escapeHtml(item)}</p>`).join("")}</div>` : "";
    const pageNumber = ["blank", "title", "brand-front", "web-entry", "reader-message", "colophon"].includes(page.kind)
      ? "" : `<span class="page-number">${page.pageNumber}</span>`;
    const themeHeading = page.themeLabel && page.kind !== "story-photos"
      ? `<span class="theme-heading">${escapeHtml(page.themeLabel)}</span>` : "";
    // One independent fore-edge mark per theme; keep it removable without
    // changing story pagination or the theme heading.
    const themeIndexMark = Number.isInteger(page.themeOrder) && page.themeOrder >= 0 && page.themeOrder <= 9
      ? `<span class="theme-index-mark" style="top:${38 + (page.themeOrder - 1) * 14}mm" aria-hidden="true"></span>` : "";
    // Only move short titles over a photo. Keep the divider and image fixed.
    const refined = edition.photoBalance === "balanced-v3";
    const lines = (refined || edition.photoBalance === "balanced-v2") && page.photoFirst && page.photoPage?.balanced
      ? bookQuestionLines(page.question, profile.questionCharsPerLine).length : 0;
    const titleDrop = lines === 1 ? (refined ? 11 : 7) : lines === 2 ? (refined ? 8 : 5) : 0;
    const openerStyle = page.bodyTopMm && !page.photo
      ? ` style="${titleDrop ? `--title-drop:${titleDrop}mm;` : ""}--opener-body-top:${page.bodyTopMm}mm;--opener-body-bottom:${page.bodyBottomMm}mm;${page.dividerTopMm ? "--story-divider-top:" + page.dividerTopMm + "mm" : ""}"` : "";
    const bodyOnly = edition.paperLayout === PHOTO_FIRST_PAPER_LAYOUT
      && (page.kind === "story-body" || page.kind === "contribution-body");
    return `<section class="book-page page-${page.pageNumber % 2 === 1 ? "odd" : "even"} kind-${page.kind}${page.photoPage?.balanced && page.photoFirst ? " balanced-opener" : ""}${page.photoFirst ? " story-title-centered" : ""}${bodyOnly ? " body-only-inset" : ""}" data-page="${page.pageNumber}" data-kind="${page.kind}"${openerStyle}><div class="trim-area">${content}${crossReferences}${themeHeading}${themeIndexMark}${pageNumber}${edition.mode !== "final"
      ? `<span class="draft-mark">校正用・入稿不可</span>` : ""}</div></section>`;
  }).join("\n");

  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(edition.title)} — 紙面</title><style>
    @page { size: ${mediaWidthMm}mm ${mediaHeightMm}mm; margin: 0;${pageBleedRule} }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #e7e7e4; color: #26352f; }
    body { font-family: "Noto Serif JP", "Hiragino Mincho ProN", "Yu Mincho", serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .book-page { position: relative; width: ${mediaWidthMm}mm; height: ${mediaHeightMm}mm; overflow: hidden; background: #fff; break-after: page; page-break-after: always; margin: 0 auto 12px; }
    .trim-area { position: absolute; left: ${trimOffsetMm}mm; top: ${trimOffsetMm}mm; width: ${profile.widthMm}mm; height: ${profile.heightMm}mm; overflow: hidden; }
    .title-block { position: absolute; inset: 0; text-align: center; }
    .title-block h1 { position: absolute; top: 43mm; left: 19mm; right: 19mm; font-size: ${editorial ? 24 : 20}pt; font-weight: 400; letter-spacing: ${editorial ? ".12em" : ".2em"}; line-height: 1.7; margin: 0; }
    .subtitle { position: absolute; top: 73mm; left: 19mm; right: 19mm; font-size: ${editorial ? 13 : 11}pt; line-height: 1.8; margin: 0; }
    .title-footer { position: absolute; top: 81%; left: 19mm; right: 19mm; transform: translateY(-50%); font-size: 12pt; letter-spacing: .18em; margin: 0; }
    .brand-front-logo { position: absolute; left: 50%; top: 34%; transform: translate(-50%, -50%); display: block; width: 53mm; height: auto; }
    .entry-block { position: absolute; top: 60mm; left: 18mm; right: 30mm; text-align: center; }
    .entry-logo { display: block; width: 53mm; height: auto; margin: 0 auto; }
    .entry-copy { font-size: 14pt; letter-spacing: .12em; line-height: 2; }
    /* A Japanese full stop occupies a full character cell but leaves its right side empty. */
    .entry-copy-ending { position: relative; left: .4em; }
    .rule { width: 14mm; border-top: .35pt solid #81918a; margin: 12mm auto 17mm; }
    .qr { width: 30mm; height: 30mm; margin: 7mm auto 0; }
    .qr svg { display: block; width: 100%; height: 100%; }
    .qr-placeholder { display: grid; place-items: center; width: 100%; height: 100%; border: .4pt solid #b1bbb5; font-size: 6.5pt; color: #6e8176; }
    .entry-label { margin-top: 3mm; font: 9pt/1.5 sans-serif; letter-spacing: .12em; }
    .reader-message { position: absolute; top: 46.5mm; left: 50%; transform: translateX(-50%); width: max-content; max-width: calc(100% - 40mm); font-size: ${editorial ? 13 : 12}pt; line-height: 1.9; text-align: left; white-space: pre-line; }
    .reader-message p { margin: 0; }
    .reader-message p + p { margin-top: 5mm; }
    .reader-message p:last-child { margin-top: 8mm; }
    .page-odd .entry-block { left: 30mm; right: 18mm; }
    .contents-block { position: absolute; inset: 0 0 22mm; padding: 24mm 20mm 0; overflow: hidden; }
    .book-page.page-odd .contents-block { padding-left: 30mm; padding-right: 18mm; }
    .book-page.page-even .contents-block { padding-left: 18mm; padding-right: 30mm; }
    .contents-block h2 { margin: 0; font-size: 15pt; line-height: 1.3; font-weight: 400; letter-spacing: .25em; text-align: center; }
    .contents-heading-space { height: 19.5pt; }
    .contents-list { margin: 11mm 0 0; padding: 0; list-style: none; }
    .contents-theme { padding: 4mm 0 1.7mm; font-size: 11pt; font-weight: 600; line-height: 1.4; color: #4c6256; }
    .contents-row { display: grid; grid-template-columns: minmax(0, 1fr) 9mm; column-gap: 3mm; align-items: start; border-bottom: .3pt solid #d5ddd7; padding: 1.45mm 0; }
    .contents-row.themed { padding-left: 4mm; }
    .contents-page { text-align: right; font: 10pt/1.55 sans-serif; color: #6e8176; }
    .contents-question { min-width: 0; font-size: 11pt; line-height: 1.55; overflow-wrap: anywhere; }
    .story-heading { position: absolute; inset: 0; text-align: center; }
    .theme-heading { position: absolute; top: 13mm; font-size: ${editorial ? 9 : 10}pt; letter-spacing: .08em; color: #6e8176; }
    .book-page.page-odd .theme-heading { right: 20mm; }
    .book-page.page-even .theme-heading { left: 20mm; }
    .theme-index-mark { position: absolute; width: 2mm; height: 11mm; background: #81918a; }
    .book-page.page-odd .theme-index-mark { right: 6mm; }
    .book-page.page-even .theme-index-mark { left: 6mm; }
    .story-heading h2 { position: absolute; top: 62mm; left: 29mm; right: 29mm; transform: translateY(-50%); font-size: ${editorial ? 16 : 17}pt; font-weight: 400; line-height: 1.75; margin: 0; }
    .book-page.page-odd .story-heading h2 { left: 39mm; right: 23mm; }
    .book-page.page-even .story-heading h2 { left: 23mm; right: 39mm; }
    .question-line { display: block; white-space: nowrap; }
    .story-divider { position: absolute; top: 116mm; left: 36mm; width: 110mm; border-top: .4pt solid #b7c0ba; }
    .book-page.page-odd .story-divider { left: 45mm; }
    .book-page.page-even .story-divider { left: 27mm; }
    figure { margin: 0; }
    .story-photo { position: absolute; left: 20mm; top: 116mm; width: 142mm; height: 100mm; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .book-page.page-odd .story-photo { left: 30mm; width: 134mm; }
    .book-page.page-even .story-photo { left: 18mm; width: 134mm; }
    .story-photo img, .half-photo img { width: 100%; flex: 1; min-height: 0; object-fit: contain; }
    figcaption { font-size: ${editorial ? 9 : 8}pt; line-height: 1.6; margin-top: 3mm; align-self: center; text-align: center; max-width: 100%; }
    .body-copy { position: absolute; top: 25mm; left: 20mm; right: 20mm; bottom: 24mm; overflow: hidden; font-size: ${editorial ? 12 : 16}pt; line-height: ${editorial ? "20pt" : "1.65"}; overflow-wrap: anywhere;${editorial ? " line-break: strict;" : ""} }
    .book-page.body-only-inset .body-copy { top: ${edition.photoBalance === "balanced-v4" ? 38 : 30}mm; }
    .book-page.page-odd .body-copy { left: 30mm; right: 18mm; }
    .book-page.page-even .body-copy { left: 18mm; right: 30mm; }
    .kind-story-opener .body-copy, .kind-contribution-opener .body-copy { top: var(--opener-body-top); bottom: var(--opener-body-bottom); }
    .kind-story-opener[style] .story-heading h2, .kind-contribution-opener .story-heading h2 { top: 23mm; transform: none; }
    .kind-story-opener[style] .story-divider, .kind-contribution-opener .story-divider { top: calc(var(--opener-body-top) - 5mm); }
    .book-page.story-title-centered .story-heading h2 {
      /* Center the full title between the theme band and the existing divider,
         then lift its visual center by 5 mm. */
      top: calc((22mm + var(--opener-body-top) - 5mm) / 2 - 5mm);
      transform: translateY(-50%);
    }
    .body-copy p { white-space: pre-wrap; text-indent: 1em; margin: 0; }
    .body-copy p + p { margin-top: ${editorial ? "6pt" : "4mm"}; }
    .body-copy p.continued { text-indent: 0; }
    ${editorial ? ".body-copy p.interview-question { text-indent: 0; }" : ""}
    .full-photo { position: absolute; left: 20mm; right: 20mm; top: 29mm; bottom: 28mm; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .book-page.page-odd .full-photo { left: 30mm; right: 18mm; }
    .book-page.page-even .full-photo { left: 18mm; right: 30mm; }
    .full-photo img { width: 100%; flex: 1; min-height: 0; object-fit: contain; }
    .half-photo-stack { position: absolute; top: 25mm; left: 20mm; width: 142mm; display: flex; flex-direction: column; gap: 8mm; }
    .book-page.page-odd .half-photo-stack { left: 30mm; width: 134mm; }
    .book-page.page-even .half-photo-stack { left: 18mm; width: 134mm; }
    .half-photo { width: 100%; height: 100mm; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .book-page.photo-first-opener .story-heading h2 { top: 33mm; transform: none; line-height: 1.6; text-align: center; }
    .book-page.photo-first-opener .story-divider { top: var(--story-divider-top, 80mm); }
    .kind-story-photos .body-copy { top: var(--opener-body-top); bottom: var(--opener-body-bottom); }
    .paper-photos { position: absolute; left: 20mm; right: 12mm; display: flex; flex-direction: column; align-items: center; gap: 10mm; }
    .page-even .paper-photos { left: 12mm; right: 20mm; }
    .page-odd .paper-photos.aligned-group { left:23mm; right:9mm }
    .page-even .paper-photos.aligned-group { left:9mm; right:23mm }
    .paper-photos.row { flex-direction: row; justify-content: center; align-items: flex-start; }
    .paper-photos figure { flex: none; }
    .paper-photos.one-plus-two { display: grid; grid-template-columns: 1fr 1fr; justify-items: center; align-items: start; }
    .paper-photos.one-plus-two figure:first-child { grid-column: 1 / -1; }
    .paper-photo-window { overflow: hidden; }
    .paper-photo-frame { width: 100%; height: 100%; }
    .paper-photos img { display: block; width: 100%; object-fit: contain; }
    .paper-photos .paper-photo-frame img { transform-origin: top left; object-fit: fill; }
    .paper-photos figcaption { margin: 2mm 0 0; color: #536259; line-height: 1.45; overflow-wrap: anywhere; }
    .book-page.balanced-opener .story-heading h2 {
      top: calc((22mm + var(--opener-body-top) - 5mm) / 2 + 2mm + var(--title-drop, 0mm));
    }
    ${edition.photoBalance === "balanced-v4" ? `
    .book-page.story-title-centered .story-heading h2 {
      top: calc(59mm + (var(--story-divider-top) - 80mm) / 2);
    }
    .book-page.page-odd.story-title-centered .story-heading h2 { left:38mm;right:24mm }
    .book-page.page-even.story-title-centered .story-heading h2 { left:24mm;right:38mm }
    .book-page.page-odd.story-title-centered .story-divider { left:43mm }
    .book-page.page-even.story-title-centered .story-divider { left:29mm }
    .book-page.page-odd.story-title-centered .paper-photos { left:23mm;right:9mm }
    .book-page.page-even.story-title-centered .paper-photos { left:9mm;right:23mm }
    ` : ""}
    .paper-photos.balanced { display: block; }
    .paper-photos.balanced figcaption { width: 100%; margin: 3mm 0 0; font-size: 9.5pt; line-height: 5mm; white-space: nowrap; }
    .photo-running-title { position: absolute; top: 11mm; left: 20mm; right: 20mm; font-size: 9pt; color: #536259; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .page-odd .photo-running-title { text-align: right; }
    .contributor-divider { position: absolute; top: 105mm; left: 18mm; right: 18mm; text-align: center; font-size: 18pt; letter-spacing: .12em; }
    .contributor-title { position: absolute; top: 78mm; left: 22mm; right: 22mm; text-align: center; }
    .contributor-title span { font: 9pt sans-serif; color: #6e8176; letter-spacing: .12em; }
    .contributor-title h2 { margin: 14mm 0 5mm; font-size: 18pt; font-weight: 400; }
    .contributor-title p { font: 9pt sans-serif; color: #6e8176; }
    .cross-references { position: absolute; bottom: 22mm; left: 20mm; right: 20mm; border-top: .35pt solid #b7c0ba; padding-top: 2mm; font: 8pt/1.5 sans-serif; color: #6e8176; }
    .book-page.page-odd .cross-references { left: 30mm; right: 18mm; }
    .book-page.page-even .cross-references { left: 18mm; right: 30mm; }
    .cross-references p { margin: 0; }
    .colophon { position: absolute; left: 22mm; width: 68mm; bottom: 29mm; font-size: 9pt; line-height: 1.75; text-align: left; }
    .page-odd .colophon { left: 30mm; }
    .colophon h2 { font-size: 11pt; font-weight: 400; margin: 0 0 5mm; }
    .colophon dl { display: grid; grid-template-columns: 13mm 1fr; column-gap: 4mm; margin: 0; font-size: 9.9pt; }
    .colophon dd { margin: 0; }
    .colophon-logo { border-top: .35pt solid #b7c0ba; margin-top: 5mm; padding-top: 4mm; }
    .colophon-wordmark { display: block; width: 36mm; height: auto; margin-left: -3mm; }
    .page-number { position: absolute; bottom: 12mm; font: ${editorial ? 8 : 11}pt sans-serif; color: #83908a; }
    .book-page.page-odd .page-number { right: 18mm; }
    .book-page.page-even .page-number { left: 18mm; }
    .draft-mark { position: absolute; bottom: 3mm; right: 6mm; font: 7pt sans-serif; color: #a1aaa5; }
    @media screen { body { padding: 16px 0; } .book-page { box-shadow: 0 6px 25px #0002; } }
    @media screen and (max-width: 720px) { .book-page { zoom: calc((100vw - 32px) / 688px); } }
    @media print { body:has(img[data-print-warp]) { display:none !important; } html, body { background: white; } body { padding: 0; } .book-page { margin: 0; box-shadow: none; } }
    ${cmykCss}
  </style></head><body>${markup}<script>
    window.addEventListener('load', () => {
      ${eagerImages ? `(${rectifyPrintPhotos.toString()})(${paperFramePixels.toString()});` : ""}
      const overflows = [...document.querySelectorAll('.body-copy, .contents-block, .paper-photos')].filter(el => {
        if (!el.matches('.paper-photos')) return el.scrollHeight > el.clientHeight + 2;
        if (el.classList.contains('balanced') && [...el.querySelectorAll('figure')].some(f =>
          f.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom + 2 ||
          f.scrollWidth > f.clientWidth + 2)) return true;
        const trim = el.closest('.trim-area');
        const after = trim.querySelector('.body-copy, .cross-references, .page-number');
        return el.getBoundingClientRect().bottom > (after || trim).getBoundingClientRect()[after ? 'top' : 'bottom'] + 2;
      }).map(el => el.closest('.book-page').dataset.page);
      document.body.dataset.overflowPages = overflows.join(',');
      document.body.dataset.imagesLoaded = [...document.images].every(image => image.complete && image.naturalWidth > 0) ? 'true' : 'false';
    });
  </script></body></html>`;
}
