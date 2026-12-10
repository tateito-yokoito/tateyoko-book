import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const testRef = "zpswxefgfabzvxdbtyvq";
const identifier = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const workerScript = fileURLToPath(new URL("./maintenance/book-interview/interview_test_admin.py", import.meta.url));
const workers = new Map();

async function json(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

function workerURL(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port
      || !/^\/[\w-]{32,}\/$/.test(url.pathname) || url.search || url.hash || url.username || url.password) {
    throw new Error("処理サービスの設定が正しくありません。");
  }
  return url.href;
}

function pickEntry(row) {
  return {
    caseId: row.caseId, bookId: row.bookId, bookTitle: row.bookTitle,
    subject: row.subject, receiptNumber: row.receiptNumber, status: row.status,
    localFixture: row.localFixture === true,
  };
}

function writePrivate(path, value) {
  return writeFile(path, JSON.stringify(value), { mode: 0o600 });
}

async function workerFor(root, path, metadata) {
  if (!workers.has(path)) {
    const pending = (async () => {
      await mkdir(path, { recursive: true, mode: 0o700 });
      const binding = join(path, "case.json");
      let previous = null;
      try {
        previous = await json(binding);
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      if (previous?.bookId && (previous.bookId !== metadata.bookId || previous.caseId !== metadata.caseId)) {
        throw new Error("保存済みの反映先が異なるため、この案件を開けません。");
      }
      await writePrivate(binding, metadata);
      const tokenFile = join(path, "worker-endpoint");
      try {
        const cached = workerURL((await readFile(tokenFile, "utf8")).trim());
        const response = await fetch(cached + "identity", { signal: AbortSignal.timeout(1000) });
        const identity = response.ok ? await response.json() : null;
        if (identity?.caseId === metadata.caseId && identity.bookId === metadata.bookId
            && identity.batch === metadata.batch) return cached;
      } catch {
        // The Mac worker was stopped. Start it again using the saved case files.
      }
      const child = spawn(join(root, "venv", "bin", "python"), [
        workerScript, "--case", path, "--models", join(root, "models"),
      ], { env: { ...process.env, BOOK_CHROME_BINARY: join(root, "headless-chrome"), BOOK_IMAGE_WAIT_MS: "2000" },
        stdio: ["ignore", "pipe", "ignore"], detached: true });
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { child.kill(); reject(new Error("処理サービスの起動がタイムアウトしました。")); }, 8000);
        child.once("error", error => { clearTimeout(timeout); reject(error); });
        child.once("exit", () => {
          clearTimeout(timeout);
          workers.delete(path);
          reject(new Error("処理サービスを起動できませんでした。"));
        });
        let output = "";
        child.stdout.on("data", async chunk => {
          output += chunk;
          if (!output.includes("\n")) return;
          clearTimeout(timeout);
          try {
            const url = workerURL(output.split("\n")[0]);
            await writeFile(tokenFile, url + "\n", { mode: 0o600 });
            child.stdout.destroy();
            child.unref();
            resolve(url);
          } catch (error) {
            child.kill();
            reject(error);
          }
        });
      });
    })();
    workers.set(path, pending);
    pending.catch(() => workers.delete(path));
  }
  return workers.get(path);
}

async function readLiveCases(configFile) {
  const token = (await readFile(configFile + ".service-key", "utf8")).trim();
  const claims = JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString());
  if (claims.ref !== testRef || claims.role !== "service_role") {
    throw new Error("共有TEST専用のサーバー資格情報を確認してください。");
  }
  const response = await fetch(`https://${testRef}.supabase.co/rest/v1/rpc/list_interview_production_test_cases`, {
    method: "POST", body: "{}", signal: AbortSignal.timeout(12000),
    headers: { apikey: token, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error("共有TESTの申込み一覧を取得できませんでした。");
  return (await response.json()).map(pickEntry);
}

export async function interviewCases(configFile, request) {
  const root = dirname(configFile);
  const [live, catalog] = await Promise.all([
    readLiveCases(configFile),
    json(configFile + ".cases.json").catch(error => {
      if (error.code === "ENOENT") return { source: testRef, cases: [] };
      throw error;
    }),
  ]);
  if (catalog.source !== testRef) throw new Error("TEST案件一覧を確認してください。");
  const rows = [...catalog.cases.filter(row => row.localFixture === true).map(pickEntry),
    ...live.map(row => ({ ...row, localFixture: false }))];
  if (request.action === "list") return { cases: rows };
  const entry = rows.find(row => row.caseId === request.caseId);
  if (!entry || !identifier.test(entry.caseId)) throw new Error("申込みを選び直してください。");
  if (entry.status !== "linked" || !identifier.test(entry.bookId)) {
    throw new Error("BOOKが接続されてから音源を登録してください。");
  }
  const bookRoot = join(root, "interview-books", entry.bookId);
  const batchesRoot = join(bookRoot, "batches", entry.caseId);
  if (request.action === "batches") {
    const dirs = await readdir(batchesRoot).catch(error => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    const batches = await Promise.all(dirs.filter(name => identifier.test(name)).map(async id => {
      const meta = await json(join(batchesRoot, id, "case.json")).catch(() => null);
      return meta?.bookId === entry.bookId ? { id, created: meta.created } : null;
    }));
    return { batches: batches.filter(Boolean).sort((a, b) => a.created.localeCompare(b.created)) };
  }
  if (request.action !== "open" || request.bookId !== entry.bookId
      || (request.batch !== "main" && !identifier.test(request.batch))) {
    throw new Error("対象者と反映先のBOOKを確認してください。");
  }
  const path = entry.localFixture && request.batch === "main"
    ? join(root, "book-case") : join(batchesRoot, request.batch);
  await mkdir(bookRoot, { recursive: true, mode: 0o700 });
  if (entry.localFixture) {
    // The imported proof for the original father batch predates the shared index.
    const merged = join(bookRoot, "legacy-case");
    await writeFile(merged, join(root, "book-case"), { mode: 0o600 });
  }
  const metadata = {
    label: entry.subject, bookTitle: entry.bookTitle, bookId: entry.bookId,
    caseId: entry.caseId, batch: request.batch, bookRoot,
    created: new Date().toISOString(),
    targetLabel: entry.localFixture ? "Mac内の検証用BOOK" : "共有TESTのBOOKに紐づくMac内の作業用BOOK",
  };
  return { worker: await workerFor(root, path, metadata) };
}
