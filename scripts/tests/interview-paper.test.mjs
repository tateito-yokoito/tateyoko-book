import test from "node:test";
import assert from "node:assert/strict";
import { privateLayout, privateMedia, withPrivatePaper } from "../../src/admin/interviewPaper.js";
import { paperVoiceQueue } from "../../src/lib/paperVoiceQueue.js";
import { editionFromBookWork } from "../../src/lib/bookEditionAdapter.js";

for (const prefix of ["cash-work", "interview-work"]) {
  test(prefix + " keeps private paper settings across round trips", () => {
    const path = name => prefix + "/case/" + name;
    const photo = path("a.jpg");
    const old = { order:[photo], printSizes:{[photo]:"large"}, captions:{[photo]:"手動"} };
    const doc = { title:"表紙", ids:["a","b"], choices:{a:old}, coverSettings:{cloth_color:"green",
      paper_layout:{webBookQrChoice:false}}, stories:["a","b"].map(id=>({
        id,body:"元原稿",audio:[{path:path(id+".m4a")}],photos:id==="a"?[{path:photo}]:[]
      })) };
    const before = structuredClone(doc);
    const more = path("new.jpg");
    const layout = { ...privateLayout(doc), version:"photo-first-v1", photoBalance:"balanced-v4",
      storyEdits:{b:{question:"新しい見出し",body:"校正済み",includeAudio:true}},
      choices:{a:old,b:{captions:{[more]:"家族"},printSizes:{[more]:"auto"}}} };
    const saved = withPrivatePaper(doc,layout,[{storyId:"b",photo:{path:more,width:480,height:320}}]);
    assert.deepEqual(doc,before);
    const reopened = JSON.parse(JSON.stringify(saved));
    const paper = privateLayout(reopened);
    assert.deepEqual(paper,layout);
    assert.equal(reopened.coverSettings.cloth_color,"green");
    assert.deepEqual(reopened.stories[0],doc.stories[0]);
    const media = Object.fromEntries(reopened.stories.map(s=>[s.id,privateMedia(s,{[photo]:"https://example.org/a",[more]:"https://example.org/b"})]));
    const edition = editionFromBookWork({title:doc.title,paper,answers:reopened.stories.map(s=>({id:s.id,transcript_edited:s.body})),questionForAnswer:()=>({content:"語り"}),mediaByAnswerId:media});
    const story=edition.stories.find(s=>s.id==="b");
    assert.equal(story.body,"校正済み");
    assert.equal(story.photos[0].caption,"家族");
    assert.equal(paperVoiceQueue(edition.stories,media).length,2);
    assert.equal(JSON.stringify(reopened).includes("https://"),false);
    assert.throws(()=>withPrivatePaper(doc,layout,[{storyId:"other",photo:{path:more}}]));
  });
}
