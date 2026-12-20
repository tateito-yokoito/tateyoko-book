import { test } from "node:test";
import assert from "node:assert/strict";
import { loadInterviewProgress } from "./interviewProgress.mjs";

const row = { interview: true, paid: true, connected: true, bookId: "b", interviewStarted: false };
test("only the matching book advances, without contract start", async () => {
  for (const stage of ["editing", "ready", "released", "new"]) {
    const client = { rpc: async name => name === "get_admin_project_detail"
      ? { data: { project: { owner_user_id: "a" } } }
      : { data: [{ id: "other", stage: "released" }, { id: "b", stage }] } };
    const [item] = await loadInterviewProgress(client, [row]);
    assert.equal(item.stage, stage === "new" ? "開始待ち" : "制作中");
    assert.equal(item.interviewStarted, false);
    assert.equal(!!item.studio?.private, ["editing", "ready"].includes(stage));
  }
});
test("terminal or unconnected orders skip lookup, failures stay explicit", async () => {
  let calls = 0;
  const items = await loadInterviewProgress({ rpc: async () => { calls++; throw Error(); } },
    [{ isClosed:true }, { bookCompleted:true }, { paid:false }, { connected:false }, {}].map(x => ({ ...row,...x })));
  assert.equal(calls,1);
  assert.deepEqual(items.map(x=>x.stage),["終了","BOOK完成済み","開始待ち","開始待ち","制作中"]);
  assert.ok(items.at(-1).studio.unavailable);
});
