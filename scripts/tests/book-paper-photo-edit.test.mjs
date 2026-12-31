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

test("balanced-v1 keeps page breaks and saved photo/caption identity across PDF modes", () => {
  const input = structuredClone(source);
  const story = input.stories[0];
  story.photoLayout.captions = { a:"一緒に歩いた道", b:"非表示", c:"教室の窓から" };
  const original = createBookEdition(input);
  const oldPages = buildBookPages(original);
  const draft = createBookEdition({ ...input, photoBalance:"balanced-v1" });
  const pages = buildBookPages(draft);
  assert.deepEqual(pages.map(p => p.kind), oldPages.map(p => p.kind));
  assert.ok(!oldPages.some(p => p.photoPage?.balanced));
  const group = pages.find(p => p.photoPage?.direction === "one-plus-two").photoPage;
  assert.deepEqual(group.figures.map(f => f.lines.join("")), ["教室の窓から", "一緒に歩いた道", ""]);
  assert.equal(group.figures[2].captionMm, 0);
  assert.ok(Math.abs(group.top - 22 - (216 - group.height) * .45) < .01);
  assert.ok(group.bottom <= 238);
  for (const mode of ["proof","final"]) {
    const loaded = createBookEdition({ ...JSON.parse(JSON.stringify(draft)), mode, confirmedAt:"2026-12-29T00:00:00Z" });
    assert.deepEqual(buildBookPages(loaded).map(p => p.photoPage), pages.map(p => p.photoPage));
  }
  story.photos[0] = photo("replacement");
  const updated = createBookEdition(input);
  assert.equal(updated.stories[0].photos.find(p => p.id === "replacement").caption, "");
});

test("balanced rows share an image centre even with a caption only under one image", () => {
  const input = structuredClone(source);
  const story = input.stories[0];
  story.photos = [photo("a"), { ...photo("b"), width:2100, height:1400 }];
  story.photoLayout = { variant:"side_by_side", photoIds:["b","a"], order:["b","a"], captions:{a:"家族の写真です。".repeat(7)} };
  const pages = buildBookPages(createBookEdition({...input,photoBalance:"balanced-v1"}));
  const [a,b] = pages.find(p => p.photoPage?.direction === "row").photoPage.figures;
  assert.ok(Math.abs(a.y + a.height/2 - b.y - b.height/2) < .01);
  assert.ok(Math.abs(b.x - a.x - a.width - 7) < .01);
  assert.equal(b.lines.join(""),story.photoLayout.captions.a);
});

test("tighter titles apply only to one or two lines with an opening photo", () => {
  for (const [question, photos, drop] of [
    ["父の建てた家と裏山", [photo("a")], 7],
    ["父の仕事を見て育ったあの頃、家族みんなで過ごした懐かしい日曜日のこと", [photo("a")], 5],
    ["長い見出しです。".repeat(7), [photo("a")], 0],
    ["写真のない話", [], 0]
  ]) {
    const input = {...source, stories:[{id:"s",question,photos,body:"本文"}]};
    const previous = createBookEdition({...input,photoBalance:"balanced-v1"});
    const tighter = createBookEdition({...input,photoBalance:"balanced-v2"});
    assert.deepEqual(buildBookPages(previous),buildBookPages(tighter));
    assert.doesNotMatch(renderBookPrintHtml(previous), /--title-drop:/);
    const rule = renderBookPrintHtml(tighter).match(/--title-drop:(\d+)mm/);
    assert.equal(Number(rule?.[1] || 0),drop);
  }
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
  assert.deepEqual(paperPhotoQuality(frame), {width:132,height:132,ppi:197,low:false,minimum:180});
  shot.adjustment.zoom = 2;
  assert.deepEqual(paperPhotoQuality(frame), {width:132,height:132,ppi:99,low:true,minimum:180});
  assert.equal(paperPhotoQuality({...frame,width:66,height:66}).low,false);
  assert.equal(paperPhotoQuality({...frame,photo:{}}),null);
  for (const change of [{x:35},{y:60},{zoom:1.2},{angle:4}])
    assert.ok(paperPhotoAdjustmentStyle(change,400,300).printWarp);
});

test("v3 defaults follow aspect ratios and respect manual choices and earlier editions", () => {
  function layout(ratios, variant, photoBalance="balanced-v3") {
    const photos = ratios.map((r,i) => ({...photo(String(i)),width:Math.round(1600*r)}));
    const photoLayout = variant ? {variant,order:photos.map(p=>p.id),photoIds:photos.map(p=>p.id)} : null;
    const edition = createBookEdition({...source,photoBalance,stories:[{...source.stories[0],photos,photoLayout}]});
    return buildBookPages(edition).find(page=>page.photoPage).photoPage;
  }
  assert.equal(layout([.75,.8]).direction,"row");
  for(const pair of [[1.5,1.5],[1,1],[.75,1.5]]) assert.equal(layout(pair).direction,"column");
  assert.equal(layout([1.5,.75,1]).direction,"one-plus-two");
  assert.equal(layout([1.5,1.5],"side_by_side").direction,"row");
  assert.equal(layout([.75,.8],"stacked").direction,"column");
  assert.equal(layout([1.5,.75,1],"stacked").direction,"column");
  assert.equal(layout([1.5,1.5],null,"balanced-v2").figures.length,1);
});

test("v3 caption wrapping is left aligned for multiple lines only and retains the full text", () => {
  const caption = "春休みの朝、父と母と一緒に出かけた日のこと。久しぶりに家族みんながそろい、帰り道には桜の木の下で記念写真を撮りました。";
  const story=source.stories[0];
  const edition=createBookEdition({...source,photoBalance:"balanced-v3",stories:[{...story,
    photoLayout:{...story.photoLayout,captions:{c:"家族の写真",d:caption}}}]});
  const html=renderBookPrintHtml(edition);
  assert.match(html,/font-size:10pt;text-align:center">家族の写真/);
  assert.match(html,/font-size:10pt;text-align:left">春休み/);
  const lines=buildBookPages(edition).find(p=>p.photoPage).photoPage.figures[2].lines;
  assert.equal(lines.join(""),caption);
  assert.ok(lines.at(-1).length>3);
});

test("v4 shifts body-only pages and preserves manual arrangements through PDF normalization", () => {
  const layout = { ...source.stories[0].photoLayout, printSizes:{c:"max", a:"standard", d:"auto"} };
  const edition = createBookEdition({...source, photoBalance:"balanced-v4",
    stories:[{...source.stories[0],photoLayout:layout}]});
  for (const mode of ["draft","proof","final"]) {
    const copy=createBookEdition({...JSON.parse(JSON.stringify(edition)),mode,confirmedAt:"2026-12-01T00:00:00Z"});
    assert.deepEqual(copy.stories[0].photos.map(p=>p.printSize),["max","standard","auto"]);
    assert.equal(buildBookPages(copy).find(p=>p.photoPage)?.photoPage.direction,"one-plus-two");
    assert.match(renderBookPrintHtml(copy),/body-only-inset .body-copy \{ top: 38mm/);
  }
});
test("existing final v3 keeps automatic grouping and original text inset",()=>{
  const stories=[{...source.stories[0],photos:["a","b"].map(photo),photoLayout:null}];
  const frozen=createBookEdition({...source,stories,photoBalance:"balanced-v3",mode:"final",confirmedAt:"2026-12-01T00:00:00Z"});
  assert.match(renderBookPrintHtml(frozen),/body-only-inset .body-copy \{ top: 30mm/);
  assert.equal(buildBookPages(frozen).find(p=>p.photoPage)?.photoPage.direction,"row");
  const next=createBookEdition({...source,stories,photoBalance:"balanced-v4"});
  assert.equal(buildBookPages(next).find(p=>p.photoPage)?.photoPage.figures.length,1);
});
