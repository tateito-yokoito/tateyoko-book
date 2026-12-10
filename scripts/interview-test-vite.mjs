import { readFile } from "node:fs/promises";
import { interviewCases } from "./interview-test-cases.mjs";

const testOrigin = "https://zpswxefgfabzvxdbtyvq.supabase.co";
const endpoint = "/__interview_test_session";

export function interviewTestServer() {
  return {
    name: "interview-test-session",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url !== endpoint) return next();
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        const send = (status, data) => {
          res.statusCode = status;
          res.end(JSON.stringify(data));
        };
        const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key,
          INTERVIEW_TEST_WORKER_URL_FILE: file } = process.env;
        if (req.method !== "POST" || url !== testOrigin || !key || !file) {
          return send(404, { error: "TESTの処理端末が設定されていません。" });
        }
        const authorization = req.headers.authorization || "";
        if (!/^Bearer [A-Za-z0-9_.-]+$/.test(authorization)) {
          return send(401, { error: "管理画面にログインしてください。" });
        }
        try {
          const headers = { apikey: key, authorization, "Content-Type": "application/json" };
          const check = (name) => fetch(testOrigin + "/rest/v1/rpc/" + name, {
            method: "POST", headers, body: "{}", signal: AbortSignal.timeout(8000),
          });
          const [admin, role] = await Promise.all([check("is_tateyoko_admin"), check("get_admin_current_role")]);
          if (!admin.ok || !role.ok || await admin.json() !== true) {
            return send(403, { error: "このTESTの制作画面を開く権限がありません。" });
          }
          const roleName = await role.json();
          if (roleName !== "owner") {
            const allowedEmail = (await readFile(file + ".operator-email", "utf8")
              .catch(error => {
                if (error.code === "ENOENT") return "";
                throw error;
              })).trim().toLowerCase();
            if (roleName !== "operator" || !allowedEmail) {
              return send(403, { error: "このTESTの制作画面を開く権限がありません。" });
            }
            const userResponse = await fetch(testOrigin + "/auth/v1/user", {
              headers, signal: AbortSignal.timeout(8000),
            });
            const user = userResponse.ok ? await userResponse.json() : null;
            if (!user?.email_confirmed_at || user.email?.trim().toLowerCase() !== allowedEmail) {
              return send(403, { error: "このTESTの制作画面を開く権限がありません。" });
            }
          }
          const chunks = [];
          let bytes = 0;
          for await (const chunk of req) {
            bytes += chunk.length;
            if (bytes > 4096) return send(413, { error: "案件の指定を確認してください。" });
            chunks.push(chunk);
          }
          const request = bytes ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : { action: "list" };
          try {
            return send(200, await interviewCases(file, request));
          } catch (error) {
            if (error.code === "ENOENT") return send(503, { error: "TEST申込みの一覧を準備してください。" });
            return send(400, { error: error.message ?? "案件を開けませんでした。" });
          }

        } catch {
          return send(503, { error: "TESTの認証か処理端末に接続できませんでした。" });
        }
      });
    },
  };
}
