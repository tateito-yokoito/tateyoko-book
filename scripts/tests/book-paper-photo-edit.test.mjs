import assert from "node:assert/strict";
import { test } from "node:test";
import { BOOK_EDITORIAL_TYPOGRAPHY, buildBookPages, createBookEdition } from "../../src/lib/bookEdition.js";
import { normalizePaperPhotoAdjustment, paperPhotoAdjustmentStyle, paperPhotoQuality, paperPhotoDimensions } from "../../src/lib/bookPhotoLayout.js";
import { renderBookPrintHtml } from "../../src/lib/bookPrintHtml.js";

const photo = id => ({ id, url:`https://example.test/${id}.jpg`, width:1200, height:1600 });
const framing = { x:64, y:45, zoom:1.2, angle:-4, corners:[[3,8],[96,1],[100,95],[6,100]] };
const source = {
  title:"写真を添える", includeWebBookQr:false, paperLayout:"photo-first-v1", typography:BOOK_EDITORIAL_TYPOGRAPHY,
  stories:[{
    id:"a", question:"出かけた日", body:"写真といっしょに残す思い出です。".repeat(60), photos:["a","b","c","d"].map(photo),
    photoLayout:{ variant:"one_plus_two", photoIds:["c","a","d"], order:["c","a","d"], hiddenIds:["b"],
      adjustments:{a:framing} }
  }]
};

test("saved exclusions, order, layout and photo framing survive renderer normalization", () => {
  const edition = createBookEdition(source);
  const final = createBookEdition({...source, mode:"final", confirmedAt:"2026-12-26T00:00:00Z"});
  const pdf = createBookEdition(JSON.parse(JSON.stringify(edition)));
  for (const candidate of [edition, final, pdf]) {
    assert.deepEqual(candidate.stories[0].photos.map(photo => photo.id),["c","a","d"]);
    assert.deepEqual(candidate.stories[0].photos[1].adjustment,framing);
    const pages = buildBookPages(candidate);
    const gallery = pages.find(page => page.photoPage?.direction === "one-plus-two");
    assert.deepEqual(gallery.photoPage.figures.map(figure => figure.photo.id),["c","a","d"]);
    const html = renderBookPrintHtml(candidate);
    assert.match(html,/matrix3d\(/);
    assert.match(html,/rotate\(-4deg\)/);
    assert.doesNotMatch(html,/example\.test\/b\.jpg/);
    assert.equal(pages.find(page => page.kind === "contents").entries[0].pageNumber,
      pages.find(page => page.storyId === "a").pageNumber);
  }
  assert.equal(source.stories[0].photos.length,4);
});

test("malformed values are normalized before entering the print stylesheet", () => {
  const adjustment = normalizePaperPhotoAdjustment({ angle:"bad", zoom:Infinity, corners:[[999,-10]] });
  const style = paperPhotoAdjustmentStyle(adjustment, 400, 500);
  assert.equal(adjustment.angle,0);
  assert.deepEqual(adjustment.corners[0],[40,0]);
  assert.doesNotMatch(style.perspective,/NaN|Infinity/);
  assert.match(paperPhotoAdjustmentStyle(undefined,400,500).perspective,/matrix3d\(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1\)/);
});

test("a landscape selection from a portrait source keeps its ratio on the page and in print", () => {
  const original = photo("scan");
  const adjustment = { corners: [[10,25],[90,25],[90,70],[10,70]] };
  const edition = createBookEdition({
    title:"写真の縦横比", includeWebBookQr:false, paperLayout:"photo-first-v1",
    stories:[{
      id:"a", question:"写真の思い出", body:"昔の写真です。", photos:[original],
      photoLayout:{ variant:"standard", photoIds:["scan"], adjustments:{ scan:adjustment } }
    }]
  });
  const edited = edition.stories[0].photos[0];
  assert.deepEqual([edited.width,edited.height],[1200,1600]);
  assert.deepEqual(paperPhotoDimensions(edited),{ width:960, height:720 });
  const reopened = createBookEdition(JSON.parse(JSON.stringify(edition)));
  const figure = buildBookPages(reopened).find(page=>page.photoPage).photoPage.figures[0];
  assert.ok(Math.abs(figure.width / figure.height - 4 / 3) < 1e-12);
  assert.match(renderBookPrintHtml(reopened),/\.paper-photos \.paper-photo-frame img \{[^}]*object-fit: fill/);
  assert.deepEqual(paperPhotoDimensions(original),{ width:1200, height:1600 });
});

test("all non-identity frames are baked for print, including rectangular crops", () => {
  const crop = { corners:[[100/6,0],[500/6,0],[500/6,100],[100/6,100]] };
  const style = paperPhotoAdjustmentStyle(crop, 499, 499);
  assert.equal(style.printWarp.matrix.length, 8);
  assert.equal(paperPhotoAdjustmentStyle({},499,499).printWarp,null);
  const matrix = style.perspective.slice(9,-1).split(",").map(Number);
  assert.equal(matrix[3], 0);
  assert.equal(matrix[7], 0);
  assert.equal(paperPhotoAdjustmentStyle(framing, 500, 400).printWarp.matrix.length, 8);
  const edition = createBookEdition(source);
  assert.doesNotMatch(renderBookPrintHtml(edition), /data-print-warp=/);
  const print = renderBookPrintHtml(edition, { eagerImages:true });
  assert.match(print, /hidden crossorigin="anonymous" data-print-warp=/);
  assert.ok(print.includes("body:has(img[data-print-warp]) { display:none !important; }"));
});

test("print resolution follows the actual photo box and zoom, without changing the layout", () => {
  const shot = {width:1536, height:1024, adjustment:{corners:[[100/6,0],[500/6,0],[500/6,100],[100/6,100]]}};
  const frame = {photo:shot, width:132, height:132};
  assert.deepEqual(paperPhotoQuality(frame), {ppi:197,low:false,minimum:180});
  shot.adjustment.zoom = 2;
  assert.deepEqual(paperPhotoQuality(frame), {ppi:99,low:true,minimum:180});
  assert.equal(paperPhotoQuality({...frame,width:66,height:66}).low,false);
  assert.equal(paperPhotoQuality({...frame,photo:{}}),null);
  for (const change of [{x:35},{y:60},{zoom:1.2},{angle:4}])
    assert.ok(paperPhotoAdjustmentStyle(change,400,300).printWarp);
});
