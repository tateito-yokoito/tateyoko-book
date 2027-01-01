import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { requireStripeEnvironment, stripeRequest } from "../_shared/experience-commerce.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (value: unknown, status = 200) => Response.json(value, {
  status, headers: { ...cors, "Cache-Control": "no-store" },
});

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  if (request.method !== "POST") return json({ error: "POST required" }, 405);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
  const body = await request.json().catch(() => null);
  const subjectAction = body && ["lookup_subject", "confirm_subject"].includes(body.action);
  if (!url || !secret || !stripeKey || !body || (!["quote", "refund", "record_intake"].includes(body.action) && !subjectAction)) {
    return json({ error: "返金手続きの内容を確認してください" }, 400);
  }
  try {
    const mode = requireStripeEnvironment(stripeKey);
    const candidateTest = url === "https://zpswxefgfabzvxdbtyvq.supabase.co" && mode === "test";
    if (!candidateTest && Deno.env.get("BOOK_VERSIONED_REFUNDS_ENABLED") !== "true") {
      return json({ error: "返金受付の準備中です" }, 503);
    }
    const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const jwt = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!jwt) return json({ error: "ログインが必要です" }, 401);
    const { data: auth, error: authError } = await admin.auth.getUser(jwt);
    if (authError || !auth.user || auth.user.is_anonymous) return json({ error: "ログインを確認してください" }, 401);
    const saveIntake = body.action === "record_intake";
    if ((subjectAction || saveIntake) && (body.scope !== "book" || body.evidence?.delivered_at)) {
      return json({ error: "この画面から照合できるのは未贈呈ギフトのBOOK代金です" }, 400);
    }
    if (body.action === "refund" && (!Number.isInteger(body.amount) || body.amount < 1)) {
      return json({ error: "返金する金額を確認してください" }, 400);
    }
    let intake = null;
    if (body.scope === "book") {
      const { data, error } = await admin.rpc("versioned_book_refund_intake", {
        input_actor: auth.user.id, input_order_number: body.orderNumber || "",
        input_requested_at: saveIntake ? body.requestedAt || null : null,
      });
      if (error) return json({ error: error.message }, error.code === "42501" ? 403 : 409);
      intake = data;
      if (saveIntake) {
        if (!intake) return json({ error: "お申し出日時を入力してください" }, 400);
        return json({ intake });
      }
    }
    const { data: review, error: reviewError } = await admin.rpc("review_versioned_book_refund", {
      input_actor: auth.user.id, input_order_number: body.orderNumber || "",
      input_scope: body.scope, input_requested_at: intake?.requestedAt || body.requestedAt || null,
      input_evidence: body.evidence || {}, input_approve_amount: body.action === "refund" ? body.amount : null,
    });
    if (reviewError) return json({ error: reviewError.message, intake }, reviewError.code === "42501" ? 403 : 409);
    const { payment_intent_id: paymentIntent, stripe_refund_id: priorRefund, ...display } = review;
    if (subjectAction || (body.action === "quote" && body.scope === "book" && review.status === "eligible")) {
      if (review.status !== "eligible") return json({ error: "返金審査が開始済みです。同じ注文から処理状況をご確認ください" }, 409);
      const action = body.action === "lookup_subject" ? "lookup" : body.action === "confirm_subject" ? "confirm" : "state";
      const { data: subject, error } = await admin.rpc("versioned_book_refund_subject_v2", {
        input_actor: auth.user.id, input_order_number: body.orderNumber || "", input_action: action,
        input_email: body.subjectEmail || null, input_subject: body.subjectId || null,
        input_note: body.subjectNote || null, input_birth_date: body.subjectBirthDate || null,
      });
      if (error) return json({ error: error.message }, error.code === "42501" ? 403 : 409);
      const quoteSubject = subject?.status === "required" && body.evidence?.delivered_at
        ? { status: "unavailable" } : subject;
      return json(subjectAction ? { subject, intake } : { ...display, subject: quoteSubject, intake });
    }
    if (body.action === "quote" || ["succeeded", "failed"].includes(review.status)) return json({ ...display, intake });

    // Look up an existing refund before writing. This also recovers a Stripe
    // success whose response was lost after the original request completed.
    let refund;
    if (priorRefund) refund = await stripeRequest(stripeKey, "refunds/" + encodeURIComponent(priorRefund));
    else {
      const params = new URLSearchParams({ payment_intent: paymentIntent, limit: "100" });
      const prior = await stripeRequest(stripeKey, "refunds?" + params.toString());
      refund = prior.data.find((item: { metadata?: Record<string, string> }) =>
        item.metadata?.versioned_book_refund_review_id === review.id);
      if (!refund && (prior.has_more || prior.data.some((item: { status: string; metadata?: Record<string,string> }) =>
        ["succeeded","pending"].includes(item.status) && !item.metadata?.versioned_book_refund_review_id))) {
        return json({ error: "Stripeに別経路の返金があります。先に照合してください" }, 409);
      }
      if (!refund) refund = await stripeRequest(stripeKey, "refunds", new URLSearchParams({
        payment_intent: paymentIntent, amount: String(review.amount),
        "metadata[versioned_book_refund_review_id]": review.id,
      }), "book-versioned-refund-" + review.id);
    }
    if (refund.object !== "refund" || refund.currency !== "jpy"
      || refund.metadata?.versioned_book_refund_review_id !== review.id) {
      return json({ error: "Stripeの返金記録を確認してください" }, 409);
    }
    const status = refund.status === "succeeded" ? "succeeded"
      : ["failed", "canceled"].includes(refund.status) ? "failed" : "pending";
    const { data: confirmed, error: applyError } = await admin.rpc("confirm_versioned_book_refund", {
      input_review: review.id, input_processor_id: refund.id, input_status: status,
      input_amount: refund.amount, input_payment_intent: refund.payment_intent,
    });
    if (applyError) throw applyError;
    return json({ ...display, ...confirmed });
  } catch (error) {
    console.error("book refund processing error", error);
    return json({ error: "処理結果を確認できませんでした。同じ注文番号から再確認できます" }, 502);
  }
});
