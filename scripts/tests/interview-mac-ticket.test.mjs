import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { test } from "node:test";
import { consumeTicket } from "../maintenance/book-interview/mac-handoff.mjs";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const now = 1700000000;
const claims = { audience: "tateyoko-interview-mac-v1", mode: "test", expires: now + 75,
  nonce: randomUUID(), orderId: randomUUID(), bookId: randomUUID(), subject: "架空の対象者", bookTitle: "架空BOOK" };
function ticket(changes = {}) {
  const payload = Buffer.from(JSON.stringify({ ...claims, ...changes })).toString("base64url");
  return payload + "." + sign("sha256", Buffer.from(payload), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url");
}

test("Macの案件許可は、指定環境で一度だけ開ける", () => {
  const used = new Map();
  const value = ticket();
  assert.equal(consumeTicket(value, publicKey, "live", used, now), null);
  assert.deepEqual(consumeTicket(value, publicKey, "test", used, now), claims);
  assert.equal(consumeTicket(value, publicKey, "test", used, now), null);
});
test("期限外・別の宛先・不正な案件ID・書き換えた許可を拒否する", () => {
  for (const value of [ticket({ expires: now }), ticket({ expires: now + 300 }), ticket({ audience: "other" }),
    ticket({ orderId: "../other" }), ticket({ bookId: "../other" }), "bad.ticket"]) {
    assert.equal(consumeTicket(value, publicKey, "test", new Map(), now), null);
  }
  const [payload, signature] = ticket().split(".");
  const altered = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
  assert.equal(consumeTicket(payload + "." + altered, publicKey, "test", new Map(), now), null);
});

test("registered production workspace restarts only the matched local case", async () => {
  const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { openRegisteredEditorialWorker } = await import("../maintenance/book-interview/mac-handoff.mjs");
  const root = await mkdtemp(join(tmpdir(), "interview-handoff-"));
  const target = { orderId: "order", bookId: "book" };
  const worker = "http://127.0.0.1:4999/" + "a".repeat(32) + "/";
  const paths = { mode: "live", root, python: "/test/python" };
  let ready = false;
  let starts = 0;
  const dependencies = {
    fetchWorker: async url => {
      assert.equal(url.href, worker + "identity");
      if (!ready) throw Error("Not running");
      return { ok: true, json: async () => ({ caseId: "order", bookId: "book" }) };
    },
    startWorker: async () => { starts++; ready = true; },
  };
  try {
    await mkdir(join(root, "live"));
    await writeFile(join(root, "live", "editorial-workspaces.json"),
      JSON.stringify({ "cash-order": { bookId: "book", worker, launcher: "/test/reopen.py" } }), { mode: 0o600 });
    assert.equal(await openRegisteredEditorialWorker({ ...paths, mode: "test" }, target, "cash-order", dependencies), null);
    assert.equal(await openRegisteredEditorialWorker(paths, target, "other", dependencies), null);
    assert.equal(await openRegisteredEditorialWorker(paths, target, "cash-order", dependencies), worker);
    assert.equal(starts, 1);
    await assert.rejects(openRegisteredEditorialWorker(paths, { ...target, bookId: "wrong" }, "cash-order", dependencies));
    await assert.rejects(openRegisteredEditorialWorker(paths, target, "cash-order", {
      ...dependencies, fetchWorker: async () => ({ ok: true, json: async () => ({ caseId: "wrong", bookId: "book" }) }),
    }));
    assert.equal(starts, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
