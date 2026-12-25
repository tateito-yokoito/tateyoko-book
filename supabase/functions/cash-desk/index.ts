import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { receiptPdf } from "./receipt.js";
const env = (key: string) => Deno.env.get(key) || "";
const url = env("SUPABASE_URL");
const live = url === "https://wquxjeqkumossjxehdop.supabase.co";
const test = url === "https://zpswxefgfabzvxdbtyvq.supabase.co";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "no-store",
};
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers });
const email = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
function field(value: unknown, max: number, min = 0) {
  if (
    typeof value !== "string" ||
    value.trim().length < min ||
    value.length > max ||
    /[\u0000-\u001f\u007f]/u.test(value)
  )
    throw Error("入力内容・文字数を確認してください");
  return value.trim();
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST" || (!live && !test))
    return json({ error: "利用できません" }, 403);
  const admin = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return json({ error: "ログインしてください" }, 401);
  const {
    data: { user },
  } = await admin.auth.getUser(token);
  if (!user) return json({ error: "再ログインしてください" }, 401);
  try {
    const { action, id = null, input = {} } = await req.json();
    const call = async (op: string, data: object = {}) => {
      const result = await admin.rpc("cash_desk_v1", {
        who: user.id,
        op,
        cid: id,
        data,
      });
      if (result.error)
        throw Error(
          /^[ぁ-龠ァ-ン]/.test(result.error.message)
            ? result.error.message
            : "権限または案件を確認してください",
        );
      return result.data;
    };
    if (["list", "get", "open", "shared"].includes(action))
      return json(await call(action));
    if (action === "create") {
      const mail = field(input.email, 254);
      if (mail && !email.test(mail))
        throw Error("メールアドレスを確認してください");
      return json(
        await call(action, {
          name: field(input.name, 60, 1),
          kana: field(input.kana, 80),
          email: mail,
          phone: field(input.phone, 32),
          memo: field(input.memo, 500),
          date: field(input.date, 10, 10),
          edition: field(input.edition, 10, 1),
          standard: Number(input.standard),
          premium: Number(input.premium),
          discount: Number(input.discount),
          amount: Number(input.amount),
          paper: input.paper === "yes" ? "yes" : "no",
        }),
      );
    }
    if (action === "start")
      return json(
        await call(action, {
          consent: field(input.consent, 500, 10),
          occurred: field(input.occurred, 40, 10),
        }),
      );
    if (action === "refund")
      return json(await call(action, { reason: field(input.reason, 200, 1) }));
    if (["save", "edit", "ready"].includes(action)) {
      if (action === "save") {
        const paths = [
          input.doc.coverPath,
          ...input.doc.stories.flatMap((s: any) =>
            [...s.audio, ...s.photos].map((f) => f.path),
          ),
        ];
        if (
          paths.some(
            (x) =>
              x &&
              (!x.startsWith("cash-work/" + id + "/") ||
                !/^cash-work\/[a-f0-9-]+\/[a-f0-9-]+\.(jpg|m4a)$/.test(x)),
          )
        )
          throw Error("素材の案件を確認してください");
      }
      return json(await call(action, { rev: input.rev, doc: input.doc }));
    }
    if (action === "issue") {
      const address = test
        ? "TEST用見本・架空の所在地"
        : env("INDIVIDUAL_APPLICATION_NOTICE_ADDRESS");
      const phone = test
        ? "000-0000-0000"
        : env("INDIVIDUAL_APPLICATION_NOTICE_PHONE");
      const registration = test ? "" : env("CASH_INVOICE_NUMBER");
      if (
        !address ||
        !phone ||
        (registration && !/^T\d{13}$/.test(registration))
      )
        throw Error("発行者設定を確認してください");
      return json(
        await call(action, {
          address,
          phone,
          registration,
          name: field(input.name, 60, 1),
          reason: field(input.reason, 55, 1),
        }),
      );
    }
    if (["pdf", "reissue", "mail"].includes(action)) {
      const row = await call("get");
      if (!row.receipt || row.refunded_at)
        throw Error("領収書の状態を確認してください");
      const pdf = receiptPdf(row, test, action === "reissue");
      const filename =
        row.receipt.number + (action === "reissue" ? "-copy" : "") + ".pdf";
      if (action !== "mail") {
        if (action === "reissue") await call("reissue");
        return json({ file: btoa(pdf), filename });
      }
      const to = field(input.to, 254, 5),
        body = String(input.body || "").trim();
      if (!email.test(to) || !body || body.length > 2000)
        throw Error("宛先・本文を確認してください");
      const key =
        env("INDIVIDUAL_APPLICATION_LIVE_MAIL_KEY") || env("RESEND_API_KEY");
      const from =
        env("INDIVIDUAL_APPLICATION_LIVE_MAIL_FROM") ||
        env("CONSULTATION_MAIL_FROM") ||
        "たて糸♾️よこ糸 <hello@tateito-yokoito.jp>";
      const message = {
        from,
        to: [to],
        subject: "【たて糸∞よこ糸】領収書をお送りします",
        text: body,
        attachments: [{ filename, content: btoa(pdf) }],
      };
      const request = field(input.request, 36, 36);
      if (!/^[a-f0-9-]{36}$/.test(request))
        throw Error("送信番号を確認してください");
      if (test) return json(await call("mail_test", { to, request, filename }));
      if (!key) throw Error("メール設定を確認してください");
      await call("mail_request", { to, request });
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          "Idempotency-Key": "receipt/" + row.receipt.number + "/" + request,
        },
        body: JSON.stringify(message),
      });
      if (!response.ok) {
        await call("mail_failed", { to, request });
        throw Error("メールの送信受付に失敗しました");
      }
      return json(
        await call("mail_ok", {
          to,
          request,
          provider: (await response.json()).id,
        }),
      );
    }
    return json({ error: "操作を確認してください" }, 400);
  } catch (e) {
    return json(
      {
        error:
          e instanceof Error && /[ぁ-龠]/.test(e.message)
            ? e.message
            : "処理結果を履歴で確認してください",
      },
      400,
    );
  }
});
