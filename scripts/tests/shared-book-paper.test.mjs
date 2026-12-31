import test from "node:test";
import assert from "node:assert/strict";
import { currentPaper, paperFields } from "../../supabase/functions/_shared/bookPaper.js";
import { interviewEdition } from "../render_interview_pdf.mjs";
import { createBookEdition, buildBookPages } from "../../src/lib/bookEdition.js";
import { renderBookPrintHtml } from "../../src/lib/bookPrintHtml.js";
import { editionFromBookWork } from "../../src/lib/bookEditionAdapter.js";

const story = {id:"a",question:"ふるさと",body:"思い出の場所です。".repeat(120),themeCode:"chapter-1",themeLabel:"幼少期",themeOrder:1};
const base = {mode:"draft",title:"検証",includeWebBookQr:false,stories:[story]};
test("Mac and builder use the same paper including old object-shaped draft input",()=>{
  const mac=createBookEdition(interviewEdition({...base,paperLayout:{version:"photo-first-v1"}}));
  const web=editionFromBookWork({...base,answers:[{id:"a",transcript_edited:story.body}],
    questionForAnswer:()=>({content:story.question,theme_label:story.themeLabel,theme_code:story.themeCode,theme_order:1}),paper:currentPaper()});
  assert.deepEqual(buildBookPages(mac),buildBookPages(web));
  for(const [k,v] of Object.entries(paperFields(currentPaper())))assert.equal(mac[k],v);
  assert.throws(()=>interviewEdition({...base,confirmedAt:"2026-01-01"}));
  assert.throws(()=>interviewEdition({...base,mode:"final"}));
});
test("frozen layouts retain their own version and manual overrides",()=>{
  const old={version:"photo-first-v1",photoBalance:"balanced-v2",choices:{a:{order:["p"],printSizes:{p:"large"},captions:{p:"写真"}}}};
  assert.equal(paperFields(null).paperLayout,"legacy-v1");
  assert.equal(paperFields(old).photoBalance,"balanced-v2");
  assert.equal(paperFields(old).typography,null);
  assert.deepEqual(currentPaper(old).choices,old.choices);
  assert.equal(old.photoBalance,"balanced-v2");
});
test("Mac preview retains manual photo configuration and uses local JPEG only when enabled",()=>{
  const embedded = "data:image/jpeg;base64,YQ==";
  const photoLayout={order:["p"],printSizes:{p:"large"},captions:{p:"旅行"}};
  const local=createBookEdition(interviewEdition({...base,stories:[{...story,photoLayout,photos:[{id:"p",url:embedded,width:640,height:480}]}]}));
  assert.deepEqual(local.stories[0].photoLayout,photoLayout);
  assert.ok(!renderBookPrintHtml(local).includes(embedded));
  assert.ok(renderBookPrintHtml(local,{localJpeg:true}).includes(embedded));
});
