import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { createPublicKey, verify } from "node:crypto";
import { mkdir, readFile, lstat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const room = dirname(fileURLToPath(import.meta.url));

export function validateTicket(ticket, key, mode, now) {
  if (typeof ticket !== "string" || ticket.length > 4096 || !/^[\w-]+\.[\w-]+$/.test(ticket)) return null;
  const [payload, signature] = ticket.split(".");
  if (!verify("sha256", Buffer.from(payload), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))) return null;
  try {
    const target = JSON.parse(Buffer.from(payload, "base64url"));
    if (target.audience !== "tateyoko-interview-mac-v1" || target.mode !== mode
      || !Number.isSafeInteger(target.expires) || target.expires <= now || target.expires > now + 90
      || ![target.nonce, target.orderId, target.bookId].every(id => typeof id === "string" && uuid.test(id))
      || ![target.subject, target.bookTitle].every(value => typeof value === "string" && value.trim() && value.length <= 300)) return null;
    return target;
  } catch {
    return null;
  }
}

export function consumeTicket(ticket, key, mode, used, now = Math.floor(Date.now() / 1000)) {
  const target = validateTicket(ticket, key, mode, now);
  for (const [nonce, expires] of used) if (expires <= now) used.delete(nonce);
  if (!target || used.has(target.nonce)) return null;
  used.set(target.nonce, target.expires);
  return target;
}

const landing = `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>インタビュー制作</title><main><h1>インタビュー制作</h1><p id="status" role="status">運営用Macで案件を開いています…</p></main>
<script src="/launch.js" defer></script></html>`;
const launch = `const status = document.getElementById("status");
const ticket = location.hash.slice(1);
history.replaceState(null, "", location.pathname);
async function openCase() {
  if (!ticket) throw new Error("管理画面の「インタビュー制作」から案件を開いてください。");
  const reply = await fetch("/open", { method: "POST", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket }) });
  const result = await reply.json();
  if (!reply.ok) throw new Error(result.error);
  const worker = new URL(result.worker);
  if (worker.protocol !== "http:" || worker.hostname !== "127.0.0.1" || !worker.port
    || !/^\\/[\\w-]+\\/$/.test(worker.pathname) || worker.search || worker.hash) throw new Error("処理端末を確認してください。");
  location.replace(worker.href);
}
openCase().catch(error => { status.textContent = error.message; });`;

async function privateDirectory(path) {
  await mkdir(path, { mode: 0o700 });
  return path;
}

async function ensurePrivate(path) {
  const info = await lstat(path);
  if (!info.isDirectory() || info.mode & 0o077) throw new Error("案件フォルダのアクセス権を確認してください。");
}

async function openWorker(caseDir, paths, editorialWorkflow) {
  return new Promise((resolveWorker, reject) => {
    const editor = !editorialWorkflow && paths.legacyEditor
      ? paths.legacyEditor : join(room, "interview_test_admin.py");
    const args = [editor, "--case", caseDir, "--models", paths.models];
    if (editorialWorkflow) args.push("--transcript-confirmation");
    const child = spawn(paths.python, args, { detached: true, stdio: ["ignore", "pipe", "ignore"], env: {
      PATH: process.env.PATH, LANG: "ja_JP.UTF-8", BOOK_CHROME_BINARY: process.env.BOOK_CHROME_BINARY,
    } });
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error("処理サービスを起動できませんでした。"));
    }, 8000);
    child.once("error", error => { clearTimeout(timeout); reject(error); });
    child.once("exit", () => { clearTimeout(timeout); reject(new Error("処理サービスが停止しました。")); });
    let out = "";
    child.stdout.on("data", chunk => {
      out += chunk;
      const first = out.split("\n")[0];
      if (!out.includes("\n")) return;
      clearTimeout(timeout);
      child.stdout.destroy();
      child.unref();
      if (/^http:\/\/127\.0\.0\.1:\d+\/[\w-]{32,}\/$/.test(first)) resolveWorker(first);
      else { child.kill(); reject(new Error("処理サービスの起動先を確認できません。")); }
    });
  });
}

// A registered editorial workspace is private to this Mac and is opened only
// after the existing production ticket has been validated.
export async function openRegisteredEditorialWorker(paths, target, caseKey, {
  fetchWorker = fetch, startWorker = promisify(execFile),
} = {}) {
  if (paths.mode !== "live") return null;
  const config = join(paths.root, "live", "editorial-workspaces.json");
  let records;
  try {
    const info = await lstat(config);
    if (!info.isFile() || info.mode & 0o077) throw new Error("案件接続ファイルのアクセス権を確認してください。");
    records = JSON.parse(await readFile(config, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
  if (!Object.hasOwn(records, caseKey)) return null;
  const record = records[caseKey];
  const worker = new URL(record.worker);
  if (record.bookId !== target.bookId || worker.protocol !== "http:" || worker.hostname !== "127.0.0.1"
      || !worker.port || !/^\/[\w-]{32,}\/$/.test(worker.pathname) || worker.search || worker.hash
      || worker.username || worker.password || typeof record.launcher !== "string"
      || !record.launcher.startsWith("/") || !record.launcher.endsWith(".py")) {
    throw new Error("保存済みの制作案件と一致しません。");
  }
  async function matches() {
    const response = await fetchWorker(new URL("identity", worker), { signal: AbortSignal.timeout(2500) })
      .catch(() => null);
    if (!response) return false;
    const identity = response.ok ? await response.json() : null;
    if (identity?.caseId !== target.orderId || identity?.bookId !== target.bookId) {
      throw new Error("保存済みの制作案件と一致しません。");
    }
    return true;
  }
  if (!await matches()) {
    await startWorker(paths.python, [record.launcher], { timeout: 20000 });
    if (!await matches()) throw new Error("保存済みの制作画面を起動できませんでした。");
  }
  return worker.href;
}

export async function start(paths) {
  const mode = paths.mode;
  if (!["test", "live"].includes(mode)) throw new Error("環境には test または live を指定してください。");
  const port = mode === "live" ? 5191 : 5192;
  await ensurePrivate(paths.root);
  const data = join(paths.root, mode, "cases");
  for (const dir of [dirname(data), data]) {
    await privateDirectory(dir).catch(error => { if (error.code !== "EEXIST") throw error; });
    await ensurePrivate(dir);
  }
  const key = createPublicKey({ format: "jwk", key: JSON.parse(await readFile(paths.publicKey, "utf8")) });
  const used = new Map();
  const workers = new Map();
  const creating = new Map();
  const origin = "http://127.0.0.1:" + port;
  async function caseWorker(target) {
    const caseKey = target.source === "cash" ? "cash-" + target.orderId : target.orderId;
    const prior = workers.get(caseKey);
    if (prior && prior.bookId !== target.bookId) throw new Error("保存済みのBOOKと一致しません。");
    if (prior && await fetch(prior.worker + "identity", { signal: AbortSignal.timeout(1000) })
      .then(r => r.ok).catch(() => false)) return prior.worker;
    if (creating.has(caseKey)) {
      const pending = creating.get(caseKey);
      if (pending.bookId !== target.bookId) throw new Error("保存済みのBOOKと一致しません。");
      return pending.task;
    }
    const task = (async () => {
      const editorial = await openRegisteredEditorialWorker(paths, target, caseKey);
      if (editorial) return editorial;
      const path = join(data, caseKey);
      await privateDirectory(path).catch(error => { if (error.code !== "EEXIST") throw error; });
      await ensurePrivate(path);
      const meta = join(path, "case.json");
      let editorialWorkflow = Boolean(paths.legacyEditor);
      try {
        await writeFile(meta, JSON.stringify({ editorialWorkflow, caseId: target.orderId, bookId: target.bookId, batch: "main",
          label: target.subject, bookTitle: target.bookTitle, curriculumVersion: target.curriculumVersion, targetLabel: "運営用Macの作業用BOOK" }),
        { mode: 0o600, flag: "wx" });
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
        const saved = JSON.parse(await readFile(meta, "utf8"));
        if (saved.caseId !== target.orderId || saved.bookId !== target.bookId) throw new Error("保存済みのBOOKと一致しません。");
        editorialWorkflow = saved.editorialWorkflow === true;
      }
      const worker = await openWorker(path, paths, editorialWorkflow);
      workers.set(caseKey, { bookId: target.bookId, worker });
      return worker;
    })();
    creating.set(caseKey, { bookId: target.bookId, task });
    try { return await task; } finally { creating.delete(caseKey); }
  }
  const server = createServer(async (request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    response.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    const send = (status, type, message) => {
      response.writeHead(status, { "Content-Type": type }); response.end(message);
    };
    const json = (status, value) => send(status, "application/json; charset=utf-8", JSON.stringify(value));
    if (request.headers.host !== "127.0.0.1:" + port) return json(404, {});
    if (request.method === "GET" && request.url === "/") return send(200, "text/html; charset=utf-8", landing);
    if (request.method === "GET" && request.url === "/launch.js") return send(200, "text/javascript; charset=utf-8", launch);
    if (request.method !== "POST" || request.url !== "/open" || request.headers.origin !== origin
      || request.headers["content-type"] !== "application/json") return json(404, {});
    let body = "";
    try {
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 4200) return json(413, { error: "案件の指定を確認してください。" });
      }
      const target = consumeTicket(JSON.parse(body).ticket, key, mode, used);
      if (!target) return json(403, { error: "管理画面から案件を開き直してください。" });
      return json(200, { worker: await caseWorker(target) });
    } catch {
      return json(503, { error: "作業用BOOKを開けませんでした。運営用Macの設定を確認してください。" });
    }
  });
  server.listen(port, "127.0.0.1");
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [mode, root, publicKey, python, models, legacyEditor] = process.argv.slice(2);
  if (!models) throw new Error("引数は環境、案件フォルダ、公開鍵JWK、Python、モデルフォルダの順です。");
  const result = await start({
    mode, root: resolve(root), publicKey: resolve(publicKey), python: resolve(python), models: resolve(models),
    legacyEditor: legacyEditor && resolve(legacyEditor),
  });
  result.on("listening", () => console.log("運営用Macの案件接続を開始しました。"));
}
