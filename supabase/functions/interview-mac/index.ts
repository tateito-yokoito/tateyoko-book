import { createClient } from "https://esm.sh/@supabase/supabase-js@2.50.0";

const projects = {
  "https://wquxjeqkumossjxehdop.supabase.co": "live",
  "https://zpswxefgfabzvxdbtyvq.supabase.co": "test",
} as const;
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const support = "interview_support_v1";
function database(url: string, key: string) {
  return createClient(url, key, { auth: { persistSession: false } });
}
type Client = ReturnType<typeof database>;
type Order = { id: string; book_project_id: string; consultation_id_v2: string | null;
  stripe_checkout_session_id: string | null; metadata: { application_id?: string } | null };
type Contract = { book_project_id: string; subject_person_id: string | null };

function unwrap<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw new Error("Case lookup failed");
  return result.data;
}

async function isSynthetic(db: Client, order: Order) {
  const applicationId = order.metadata?.application_id;
  if ((applicationId && uuid.test(applicationId)) || order.stripe_checkout_session_id) {
    const query = db.from("individual_web_applications").select("email:applicant->>email").limit(1);
    const result = await (applicationId && uuid.test(applicationId) ? query.eq("id", applicationId)
      : query.eq("stripe_session_id", order.stripe_checkout_session_id!)).maybeSingle();
    if (/@example\.(test|invalid)$/i.test(unwrap(result)?.email || "")) return true;
  }
  if (!order.consultation_id_v2) return false;
  const result = await db.from("commerce_v2_consultations").select("contact_email")
    .eq("id", order.consultation_id_v2).eq("order_id", order.id).maybeSingle();
  return /@example\.(test|invalid)$/i.test(unwrap(result)?.contact_email || "");
}

async function targets(db: Client, mode: string, orderId?: string, page = 0) {
  let query = db.from("commerce_orders")
    .select("id,book_project_id,consultation_id_v2,stripe_checkout_session_id,metadata,commerce_v2_order_items!inner(product_code)")
    .eq("commerce_v2_order_items.product_code", support).in("status", ["paid", "zero_paid"])
    .eq("stripe_mode", mode).not("book_project_id", "is", null);
  if (orderId) query = query.eq("id", orderId);
  const pageSize = 24;
  const rows = unwrap(await query.order("id").range(page * pageSize, (page + 1) * pageSize)) as Order[];
  const orders = await Promise.all(rows.slice(0, pageSize).map(async order => {
    if (mode === "test" && !await isSynthetic(db, order)) return null;
    const [projectResult, contractResult, finishedResult, refundResult] = await Promise.all([
      db.from("book_projects").select("id,title,subject_person_id,base_question_set_id").eq("id", order.book_project_id)
        .eq("status", "active").eq("access_status", "paid").maybeSingle(),
      db.from("experience_contracts").select("book_project_id,subject_person_id").eq("order_id", order.id)
        .not("payment_confirmed_at", "is", null).is("refund_confirmed_at", null).maybeSingle(),
      db.from("book_work_manifests").select("id").eq("book_project_id", order.book_project_id)
        .not("confirmed_at", "is", null).limit(1),
      db.from("experience_refund_requests").select("order_id").eq("order_id", order.id).limit(1),
    ]);
    const project = unwrap(projectResult);
    const contract = unwrap(contractResult) as Contract | null;
    if (!project?.subject_person_id || !contract || contract.book_project_id !== project.id
      || contract.subject_person_id !== project.subject_person_id || (unwrap(finishedResult)?.length ?? 0)
      || (unwrap(refundResult)?.length ?? 0)) return null;
    const person = unwrap(await db.from("persons").select("display_name")
      .eq("id", project.subject_person_id).maybeSingle());
    if (!person?.display_name || !project.title) return null;
    const curriculum = project.base_question_set_id ? unwrap(await db.from("question_sets").select("code")
      .eq("id", project.base_question_set_id).maybeSingle()) : null;
    return { orderId: order.id, bookId: project.id, subject: person.display_name, bookTitle: project.title,
      curriculumVersion: curriculum?.code || null };
  }));
  return { cases: orders.filter(row => row !== null), more: rows.length > pageSize };
}

function base64url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

Deno.serve(async request => {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const mode = projects[url as keyof typeof projects];
  const origin = request.headers.get("Origin") || "";
  const configuredTestOrigin = Deno.env.get("INTERVIEW_MAC_TEST_ORIGIN");
  const allowedOrigins = mode === "live" ? ["https://www.tateito-yokoito.jp", "https://tateito-yokoito.jp"]
    : ["https://tateyoko-book-test.vercel.app", configuredTestOrigin, Deno.env.get("INTERVIEW_HANDOFF_TEST_ORIGIN")];
  const cors: Record<string, string> = !origin || !allowedOrigins.includes(origin) ? {} : {
    "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "apikey,authorization,content-type,x-client-info",
    "Access-Control-Allow-Methods": "POST,OPTIONS", Vary: "Origin",
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
  if (origin && !allowedOrigins.includes(origin)) return json({ error: "この管理画面からは開けません。" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ error: "POST required" }, 405);
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const privateKey = Deno.env.get("INTERVIEW_MAC_SIGNING_JWK");
  if (!mode || !service || !privateKey) return json({ error: "制作端末との接続を準備しています。" }, 503);
  const jwt = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!jwt) return json({ error: "ログインしてください。" }, 401);
  try {
    const db = database(url, service);
    const { data: auth, error } = await db.auth.getUser(jwt);
    if (error || !auth.user) return json({ error: "ログインしてください。" }, 401);
    const staff = unwrap(await db.from("admin_users").select("role,is_active").eq("user_id", auth.user.id).maybeSingle());
    if (staff?.role !== "owner" || !staff.is_active) return json({ error: "運営責任者権限が必要です。" }, 403);
    const body = await request.json().catch(() => ({}));
    if (body.action === "progress") {
      const cases = new Map<string, Record<string, unknown>>();
      const pageSize = 250;
      for (let offset = 0; ; offset += pageSize) {
        const page = unwrap(await db.rpc("list_book_operations_progress", {
          input_test: mode === "test",
        }).range(offset, offset + pageSize - 1)) as Record<string, unknown>[];
        for (const row of page) cases.set(String(row.caseId), row);
        if (page.length < pageSize) break;
      }
      return json({ cases: [...cases.values()] });
    }
    if (body.action === "list" && Number.isSafeInteger(body.page) && body.page >= 0 && body.page <= 1000) {
      return json(await targets(db, mode, undefined, body.page));
    }
    let target;
    if (body.action === "openCash") {
      if (typeof body.id !== "string" || !uuid.test(body.id)) return json({ error: "受注番号を確認してください。" }, 400);
      const { data: row, error } = await db.rpc("cash_desk_v1", { who: auth.user.id, op: "get", cid: body.id, data: {} });
      if (error || row?.id !== body.id || row.stage !== "editing" || row.refunded_at || !row.started?.occurred ||
          !row.started?.consent?.trim() || !row.customer || !(row.amount > 0)) {
        return json({ error: "入金・制作開始済みで編集中の現金受注のみ開けます。" }, 409);
      }
      target = { source: "cash", orderId: row.id, bookId: row.id, subject: row.customer,
        bookTitle: row.customer + "さんのたて糸♾️よこ糸", curriculumVersion: "koebook_20261214" };
    } else {
      if (body.action !== "open" || !uuid.test(body.orderId || "") || !uuid.test(body.bookId || "")) {
        return json({ error: "対象案件とBOOKを確認してください。" }, 400);
      }
      [target] = (await targets(db, mode, body.orderId)).cases;
      if (!target || target.bookId !== body.bookId) return json({ error: "対象案件とBOOKの接続を確認できません。" }, 409);
    }
    const key = await crypto.subtle.importKey("jwk", JSON.parse(privateKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
    const expires = Math.floor(Date.now() / 1000) + 75;
    const payload = base64url(new TextEncoder().encode(JSON.stringify({
      ...target, expires, mode, audience: "tateyoko-interview-mac-v1", nonce: crypto.randomUUID(),
    })));
    const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(payload));
    if (mode === "test" && body.action === "openCash" && body.includeTestPublicKey === true) {
      const { kty, crv, x, y } = JSON.parse(privateKey);
      return json({ kty, crv, x, y });
    }
    return json({ ticket: payload + "." + base64url(new Uint8Array(signature)), expires });
  } catch {
    return json({ error: "案件を照合できませんでした。時間をおいてもう一度お試しください。" }, 503);
  }
});
