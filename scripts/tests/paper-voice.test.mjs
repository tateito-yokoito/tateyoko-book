import test from "node:test";
import assert from "node:assert/strict";
import { paperVoiceQueue } from "../../src/lib/paperVoiceQueue.js";

test("paper playback respects print order, opt-outs, missing recordings and original media order", () => {
  const stories = ["b","excluded","empty","a"].map(id => ({ id, question:id, hasAudio:id !== "excluded" }));
  const clip = (path,part) => ({ asset_type:"audio",storage_path:path,meta_json:{part} });
  const media = {
    a:[clip("last",1)], b:[clip("second",2),{asset_type:"photo",storage_path:"photo"},clip("first",1)],
    excluded:[clip("private",1)], empty:[clip("",1)]
  };
  const queue = paperVoiceQueue(stories, media);
  assert.deepEqual(queue.map(item => item.id), ["b","a"]);
  assert.deepEqual(queue.flatMap(item => item.audio.map(clip => clip.path)), ["first","second","last"]);
  assert.equal(media.b[0].storage_path,"second");
});
