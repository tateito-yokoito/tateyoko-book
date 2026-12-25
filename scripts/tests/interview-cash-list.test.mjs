import test from "node:test";
import assert from "node:assert/strict";
import { cashInterviews } from "../../src/admin/interviewProgress.mjs";
test("未開始と返金を除外し、同姓同名でも原稿IDを分離する", () => {
  const rows = ["waiting","editing","ready","editing","released"].map((stage,i)=>({
    stage, id:String(i), number:i, customer:"見本", refund:i===3, amount:95000
  }));
  const cases = cashInterviews(rows);
  assert.deepEqual(cases.map(c=>[c.caseId,c.cash.id,c.stage]),[["cash:1","1","制作中"],["cash:2","2","制作中"]]);
  assert.ok(cases.every(c=>c.label.includes("本人未公開") && !("amount" in c.cash)));
});
