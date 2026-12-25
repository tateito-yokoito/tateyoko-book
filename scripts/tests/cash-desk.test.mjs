import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { receiptPdf } from "../../supabase/functions/cash-desk/receipt.js";
import { readFileSync } from "node:fs";
const row = {
  amount: 95000,
  number: 1,
  paid_on: "2026-12-11",
  details: { rates: JSON.parse("{}"), edition: "premium" },
  receipt: {
    number: "RC-1",
    issued: "2026-12-11",
    name: "髙嶋 見本",
    reason: "自分史BOOK制作代として",
    address: "テスト",
    phone: "0000",
  },
};
row.details.rates = { premium_bundle_v2: 65000, interview_support_v1: 30000 };
test("receipt: deterministic A4 original, separate test and reissue, safe text", () => {
  const pdf = receiptPdf(row, false);
  assert.ok(pdf.includes("/MediaBox [0 0 595 842]"));
  assert.ok(pdf.includes("9ad9"));
  assert.equal(pdf, receiptPdf(row, false));
  assert.notEqual(pdf, receiptPdf(row, true));
  assert.notEqual(pdf, receiptPdf(row, false, true));
  assert.ok(
    pdf
      .slice(Number(pdf.split("startxref\n")[1].split("\n")[0]))
      .startsWith("xref"),
  );
  assert.ok(
    !receiptPdf(
      { ...row, receipt: { ...row.receipt, name: ">> endstream (INJECT)" } },
      true,
    ).includes("INJECT"),
  );
});
// Stub transport, identity and RPC. Never send a real message or touch a project.
async function handler(live, success = true) {
  const src = readFileSync(
    "supabase/functions/cash-desk/index.ts",
    "utf8",
  ).replace(/^import .*https:.*$/m, "");
  const result = await build({
    stdin: {
      contents: src,
      loader: "ts",
      resolveDir: process.cwd() + "/supabase/functions/cash-desk",
    },
    bundle: true,
    write: false,
  });
  let serve;
  const events = [],
    mail = [];
  const stub = {
    auth: { getUser: async () => ({ data: { user: { id: "test" } } }) },
    rpc: async (_, q) => {
      events.push(q.op);
      return { data: row };
    },
  };
  new Function("Deno", "createClient", "fetch", result.outputFiles[0].text)(
    {
      serve: (f) => (serve = f),
      env: {
        get: (k) =>
          k === "SUPABASE_URL"
            ? "https://" +
              (live ? "wquxjeqkumossjxehdop" : "zpswxefgfabzvxdbtyvq") +
              ".supabase.co"
            : "stub",
      },
    },
    () => stub,
    async (_, options) => {
      mail.push(options);
      return Response.json({ id: "fake" }, { status: success ? 200 : 422 });
    },
  );
  const call = (to = "sample@example.com") =>
    serve(
      new Request("https://example.com", {
        method: "POST",
        headers: { authorization: "Bearer mock" },
        body: JSON.stringify({
          action: "mail",
          input: { request: "0".repeat(36), to, body: "テスト" },
        }),
      }),
    );
  return { call, events, mail };
}
test("TEST never sends", async () => {
  const h = await handler(false);
  assert.equal((await h.call()).status, 200);
  assert.deepEqual(h.events, ["get", "mail_test"]);
  assert.equal(h.mail.length, 0);
});
test("receipt mail: one recipient, same PDF, idempotent retry key", async () => {
  const h = await handler(true);
  assert.equal((await h.call("a@example.com,b@example.com")).status, 400);
  assert.equal(h.mail.length, 0);
  assert.equal((await h.call()).status, 200);
  const msg = JSON.parse(h.mail[0].body);
  assert.deepEqual(msg.to, ["sample@example.com"]);
  assert.equal(atob(msg.attachments[0].content), receiptPdf(row, false));
  assert.equal(
    h.mail[0].headers["Idempotency-Key"],
    "receipt/RC-1/" + "0".repeat(36),
  );
  assert.equal(h.events.at(-1), "mail_ok");
});
test("provider failure does not report success", async () => {
  const h = await handler(true, false);
  assert.equal((await h.call()).status, 400);
  assert.equal(h.events.at(-1), "mail_failed");
});
