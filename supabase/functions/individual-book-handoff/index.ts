import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

import documents from "../../../legal/documents.json" with { type: "json" };

import purchaseConditions from "../_shared/purchase-conditions.json" with { type: "json" };
import { individualPurchaseAgreement, versionedPurchaseDocuments } from "../_shared/versioned-purchase-documents.js";

const testProject = "https://zpswxefgfabzvxdbtyvq.supabase.co";
const testApp = "https://tateyoko-book-test.vercel.app";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const capability = /^(?:[0-9a-f]{64}|mail-[0-9a-f-]{36}-[0-9a-f]{64})$/;

Deno.serve(async (request) => {
  const headers = {
    "Access-Control-Allow-Origin": testApp,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  };
  const reply = (body: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(body), { status, headers });
  const url = Deno.env.get("SUPABASE_URL");
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (url !== testProject || !secret) return reply({ error: "制作の準備中です。" }, 503);
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return reply({ error: "POST required" }, 405);
  const body = await request.json().catch(() => null);
  const client = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  if (body?.action === "issue_hp_offer") {
    if (request.headers.get("origin") !== testApp) return reply({ error: "TEST画面からお試しください。" }, 403);
    const encoder = new TextEncoder();
    const hex = (bytes: Uint8Array) => Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
    const offerToken = hex(crypto.getRandomValues(new Uint8Array(32)));
    const tokenHash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(offerToken))));
    const hashKey = await crypto.subtle.importKey("raw", encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const remoteAddress = request.headers.get("cf-connecting-ip") || "unknown";
    const fingerprint = hex(new Uint8Array(await crypto.subtle.sign("HMAC", hashKey, encoder.encode(remoteAddress))));
    const versioned = body.versionedConditionsTest === true
      || Deno.env.get("BOOK_PURCHASE_CONDITIONS_VERSION") === purchaseConditions.version;
    const shownDocuments = versioned ? versionedPurchaseDocuments(documents) : documents;
    const notice = shownDocuments.find(document => document.key === "privacy")?.applicationDataNotice;
    const { error } = await client.rpc(versioned ? "issue_versioned_test_hp_book_offer" : "issue_test_hp_book_offer", {
      input_offer_hash: tokenHash,
      input_fingerprint: fingerprint,
      input_edition: body.edition,
      ...(versioned ? { input_conditions: purchaseConditions } : {}),
      input_documents: shownDocuments,
      input_data_notice: versioned && notice ? { ...notice, agreement: individualPurchaseAgreement } : notice,
    });
    if (error) return reply({ error: "購入を準備できませんでした。時間をおいてお試しください。" }, error.code === "54000" ? 429 : 409);
    return reply({ applicationPath: "/?individual_application=1#offer=" + offerToken }, 201);
  }
  const bearer = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!bearer) return reply({ error: "先に本人確認を行ってください。" }, 401);
  try {
    const { data: auth, error: authError } = await client.auth.getUser(bearer);
    if (authError || !auth.user?.email_confirmed_at || auth.user.is_anonymous)
      return reply({ error: "お申し込みのメールアドレスで本人確認してください。" }, 401);
    if (typeof body?.receiptToken !== "string" || !capability.test(body.receiptToken) ||
        typeof body?.projectId !== "string" || !uuid.test(body.projectId))
      return reply({ error: "申込み控えとBOOKをご確認ください。" }, 400);

    // Use the same capability verification as the receipt view, including
    // replacement links created by the existing mail-resend operation.
    const lookup = await fetch(url + "/functions/v1/individual-application", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "receipt", token: body.receiptToken }),
    });
    if (lookup.status === 404) return reply({ error: "申込み控えをご確認ください。" }, 404);
    if (!lookup.ok) return reply({ error: "申込みの状況を確認できませんでした。" }, 503);
    const { receipt } = await lookup.json();
    if (!receipt?.paidAt || !uuid.test(receipt.id ?? ""))
      return reply({ error: "入金確認後に制作へ進めます。" }, 409);

    const hpCheckout = receipt.offer?.source === "hp_guest_checkout_test";
    const { data, error } = await client.rpc(
      hpCheckout ? "connect_test_hp_book" : "connect_individual_interview_book", {
        input_application_id: receipt.id,
        input_actor: auth.user.id,
        input_project_id: body.projectId,
        ...(!hpCheckout ? {
          input_availability: typeof body.availability === "string" ? body.availability.trim() : "",
        } : {}),
      });
    if (error?.code === "42501") return reply({ error: "申込み控えと本人確認をご確認ください。" }, 403);
    if (error?.code === "22023" || error?.code === "23505") return reply({ error: error.message }, 409);
    if (error) throw error;
    return reply(data);
  } catch {
    return reply({ error: "BOOKへの接続を完了できませんでした。時間をおいてお試しください。" }, 503);
  }
});
