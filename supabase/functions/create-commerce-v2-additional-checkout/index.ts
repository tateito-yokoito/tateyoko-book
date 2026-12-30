import { validateIntake } from "../_shared/bookIntake.js";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  commerceMode, requireCheckoutEnabled, requireStripeEnvironment, stripeRequest,
} from "../_shared/experience-commerce.ts";
import { requireCommerceV2CheckoutEnabled } from "../_shared/commerce-v2-checkout-gate.ts";
import prices from "../_shared/book-product-prices.json" with { type: "json" };
import { purchaseConditionsForVersion, purchaseConditionsR2 } from "../_shared/purchase-conditions.js";
import { kickBookProduction } from "../_shared/book-production.ts";
import {
  assertStripePriceMatchesLine, calculateCommerceV2AdditionalCopyQuote,
  calculateCommerceV2CompletionQuote, calculateInterviewAddonQuote,
  checkoutSessionDisposition,
} from "../_shared/commerce-v2.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(value: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(value), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}
function returnUrl(state: "success" | "cancelled", projectId: string, supported = false, familyId?: string) {
  const url = new URL(Deno.env.get("APP_URL") || "https://www.tateito-yokoito.jp/");
  url.search = "";
  if (familyId) {
    url.pathname = "/app";
    url.searchParams.set("family_group", familyId);
    url.searchParams.set("reprint_project", projectId);
  } else {
    url.searchParams.set("app", "1");
    url.searchParams.set("entry", "purchase");
    url.searchParams.set("purchase_for", "self");
    url.searchParams.set("checkout_context", "book_builder");
    if (supported) url.searchParams.set("support_project", projectId);
  }
  url.searchParams.set("checkout", state);
  if (state === "success") url.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}");
  return url.toString().replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY");
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
  if (!url || !key) return json({ success: false, error: "制作の準備が完了していません" }, 503);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ success: false, error: "操作が正しくありません" }, 400);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    if (body.action !== "completion_without_payment") {
      requireCommerceV2CheckoutEnabled();
      requireStripeEnvironment(stripeKey);
      requireCheckoutEnabled();
    }
    const { error } = await admin.rpc("require_commerce_mode", { input_mode: commerceMode() });
    if (error) throw error;
  } catch {
    return json({ success: false, error: "ただいま新しいお申し込みを停止しています" }, 503);
  }
  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
  if (!bearer) return json({ success: false, error: "ログインが必要です" }, 401);
  const { data: auth, error: authError } = await admin.auth.getUser(bearer[1]);
  if (authError || !auth.user) return json({ success: false, error: "ログインが必要です" }, 401);

  try {
    const projectId = String(body.projectId || "");
    if (body.action === "completion_without_payment") {
      const requestKey = String(body.requestKey || "");
      if (!uuid.test(projectId) || !uuid.test(requestKey)
        || !Number.isInteger(body.expectedRevision) || body.expectedRevision < 0) {
        return json({ success: false, error: "収録内容を確認してください" }, 400);
      }
      const { data: orderId, error } = await admin.rpc("complete_book_without_additional_payment", {
        input_project_id: projectId, input_actor_id: auth.user.id,
        input_expected_revision: body.expectedRevision, input_request_key: requestKey,
        input_commerce_mode: commerceMode(),
      });
      if (error) return json({ success: false, error: error.message }, error.code === '42501' ? 403 : 409);
      kickBookProduction(url, key, orderId);
      return json({ success: true, completed: true, orderId });
    }
    if (body.action === "completion_release") {
      if (!uuid.test(projectId)) return json({ success: false, error: "作品を確認できません" }, 400);
      const { data: pending, error: pendingError } = await admin.from("commerce_orders")
        .select("id,stripe_checkout_session_id,metadata")
        .eq("book_project_id", projectId).eq("purchaser_user_id", auth.user.id)
        .eq("status", "checkout_pending").contains("metadata", { order_kind: "initial_completion" })
        .maybeSingle();
      if (pendingError) throw pendingError;
      if (!pending) return json({ success: true, released: true });
      if (pending.stripe_checkout_session_id) {
        const session = await stripeRequest(stripeKey,
          `checkout/sessions/${encodeURIComponent(pending.stripe_checkout_session_id)}`);
        if (session.status === "complete") return json({ success: false, error: "決済完了を確認してください" }, 409);
        if (session.status === "open") await stripeRequest(stripeKey,
          `checkout/sessions/${encodeURIComponent(pending.stripe_checkout_session_id)}/expire`, new URLSearchParams());
      }
      const { error: releaseError } = await admin.rpc("expire_commerce_order", { input_order_id: pending.id });
      if (releaseError) throw releaseError;
      return json({ success: true, released: true });
    }
    const interviewAddon = ["interview_quote", "interview_checkout"].includes(body.action);
    const code = typeof body.discountCode === "string" ? body.discountCode.trim() : "";
    const retest = interviewAddon && !!code;
    const interviewPreviewOrigin = "https://tateyoko-book-purchase-contracts.vercel.app";
    const testInterview = url === "https://zpswxefgfabzvxdbtyvq.supabase.co"
      && request.headers.get("Origin") === interviewPreviewOrigin;
    const configuredPurchaseConditions = purchaseConditionsForVersion(Deno.env.get("BOOK_PURCHASE_CONDITIONS_VERSION"));
    const purchaseConditions = configuredPurchaseConditions ?? purchaseConditionsR2;
    if (interviewAddon && !testInterview && !configuredPurchaseConditions) {
      return json({ success: false, error: "聞き取り制作サポートの追加受付を準備しています" }, 503);
    }
    const standardCount = Number(body.standardExtraCount ?? (interviewAddon ? 0 : NaN));
    const premiumCount = Number(body.premiumExtraCount ?? (interviewAddon ? 0 : NaN));
    const initialCompletion = ["completion_quote", "completion_checkout"].includes(body.action);
    if (!uuid.test(projectId) || !Number.isInteger(standardCount) || !Number.isInteger(premiumCount)
      || standardCount < 0 || premiumCount < 0 || standardCount > 30 || premiumCount > 30
      || (!initialCompletion && !interviewAddon && standardCount + premiumCount === 0)
      || (body.discountCode && !retest) || code.length > 64 || (retest && (standardCount || premiumCount)) || body.includeGiftPackage) {
      return json({ success: false, error: "追加冊子の選択を確認してください" }, 400);
    }
    const args = {
      input_project_id: projectId,
      input_standard_count: standardCount,
      input_premium_count: premiumCount,
    };
    const { data: quote, error: quoteError } = retest
      ? await admin.rpc("interview_addon_retest", {input_project:projectId,input_actor:auth.user.id,input_code:code})
      : interviewAddon
      ? await admin.rpc("get_book_interview_addon_quote", { input_project: projectId, input_actor: auth.user.id })
      : initialCompletion
      ? await admin.rpc("get_commerce_v2_completion_quote", { ...args, input_actor_id: auth.user.id })
      : await admin.rpc("get_commerce_v2_additional_quote", { ...args, input_purchaser_user_id: auth.user.id });
    if (retest && (quoteError || quote?.status !== "available" || quote.amount_total !== 1000
      || quote.amount_subtotal !== prices.interviewSupport || quote.discount_amount !== prices.interviewSupport - 1000))
      return json({success:false,error:"割引コードを確認してください"},409);
    if (quoteError) throw quoteError;
    if (interviewAddon && quote.status === "available" && !retest && quote.amount_total !== prices.interviewSupport) {
      return json({ success: false, error: "サポート料金を確認できませんでした" }, 503);
    }
    if (interviewAddon && (body.action === "interview_quote" || quote.status !== "available")) {
      return json({ success: true, quote, purchaseConditions });
    }
    const codes = quote.lines.map((line: { product_code: string }) => line.product_code);
    const { data: catalog, error: catalogError } = codes.length ? await admin.from("commerce_products")
      .select("product_code,amount_jpy,currency,tax_included,is_active,stripe_price_id,stripe_product_id,stripe_mode")
      .in("product_code", codes) : { data: [], error: null };
    if (catalogError) throw catalogError;
    const calculated = interviewAddon ? calculateInterviewAddonQuote(catalog || []) : initialCompletion
      ? calculateCommerceV2CompletionQuote(standardCount, premiumCount, catalog || [])
      : calculateCommerceV2AdditionalCopyQuote(standardCount, premiumCount, catalog || []);
    if (calculated.totalJpy !== quote.amount_total + (retest ? quote.discount_amount : 0) || calculated.subtotalJpy !== quote.amount_subtotal
      || (!retest && quote.discount_amount !== 0) || calculated.lines.length !== quote.lines.length
      || calculated.lines.some((line, index) =>
        line.productCode !== quote.lines[index].product_code
        || line.quantity !== quote.lines[index].quantity
        || line.unitAmountJpy !== quote.lines[index].unit_amount_jpy
        || line.lineAmountJpy !== quote.lines[index].line_amount_jpy)) {
      throw new Error("見積の整合性を確認できません");
    }
    if (["quote", "completion_quote"].includes(body.action)) return json({ success: true, quote });
    if (!["checkout", "completion_checkout", "interview_checkout"].includes(body.action)) return json({ success: false, error: "操作が正しくありません" }, 400);
    if (interviewAddon && body.acceptedPurchaseConditionsVersion !== purchaseConditions.version) {
      return json({ success: false, error: "購入条件を確認し、同意してからお進みください" }, 409);
    }
    const needsIntake = interviewAddon;
    const intake = needsIntake ? validateIntake(body.intake).data : null;
    if (needsIntake && !intake) return json({success:false,error:"おまかせプランの入力内容を確認してください"},400);
    const requestKey = String(body.requestKey || "");
    if (!interviewAddon && !uuid.test(requestKey)) return json({ success: false, error: "再試行キーが正しくありません" }, 400);
    if (JSON.stringify(body.expectedQuote) !== JSON.stringify(quote)) {
      return json({ success: false, error: "お申し込み内容・金額が変更されました。再確認してください" }, 409);
    }
    const shippingAddress = body.shippingAddress;
    const { data: created, error: createError } = retest
      ? await admin.rpc("interview_addon_retest", {input_project:projectId,input_actor:auth.user.id,input_code:code,
          input_expected:quote,input_conditions:purchaseConditions})
      : interviewAddon
      ? await admin.rpc("create_book_interview_addon_order", {
        input_project: projectId, input_actor: auth.user.id, input_quote: quote, input_conditions: purchaseConditions,
      })
      : initialCompletion
      ? await admin.rpc("create_commerce_v2_completion_order", {
        ...args, input_actor_id: auth.user.id, input_request_key: requestKey,
        input_expected_quote: quote, input_shipping_address: shippingAddress,
        input_design_snapshot: body.designSnapshot,
      })
      : await admin.rpc("create_commerce_v2_additional_order", {
        ...args, input_purchaser_user_id: auth.user.id, input_request_key: requestKey,
        input_expected_quote: quote, input_shipping_address: shippingAddress,
      });
    if (createError) throw createError;
    const order = interviewAddon ? created : created?.order;
    if (!order || order.purchaser_user_id !== auth.user.id
      || order.book_project_id !== projectId || order.includes_base_book
      || order.quote_snapshot_v2?.amount_total !== quote.amount_total
      || JSON.stringify(order.quote_snapshot_v2?.lines) !== JSON.stringify(quote.lines)) {
      throw new Error("注文内容を確認できません");
    }
    if (order.status !== "checkout_pending") {
      return json({ success: false, error: "この注文は既に終了しています。注文履歴を確認してください" }, 409);
    }
    if (intake) {
      const {error: intakeError} = await admin.rpc("save_book_intake", {
        input_order: order.id, input_actor: auth.user.id, input_details: intake,
      });
      if (intakeError) return json({success:false,error:"お申し込み内容を保存できませんでした。もう一度ご確認ください。"},409);
    }
    const { error: prepareError } = interviewAddon ? { error: null }
      : await admin.rpc("prepare_book_order_work", { input_order_id: order.id });
    if (prepareError) {
      if (initialCompletion && !order.stripe_checkout_session_id)
        await admin.rpc("expire_commerce_order", { input_order_id: order.id });
      throw prepareError;
    }
    if (initialCompletion && quote.amount_total === 0) {
      const { error: finalizeError } = await admin.rpc("finalize_commerce_v2_completion_order", {
        input_order_id: order.id, input_checkout_session_id: null,
        input_customer_id: "", input_payment_intent_id: "",
        input_payment_status: "no_payment_required", input_amount_total: 0,
        input_stripe_mode: commerceMode(),
      });
      if (finalizeError) throw finalizeError;
      kickBookProduction(url, key, order.id);
      return json({ success: true, completed: true, orderId: order.id, quote });
    }
    if (order.stripe_checkout_session_id) {
      const session = await stripeRequest(stripeKey,
        `checkout/sessions/${encodeURIComponent(order.stripe_checkout_session_id)}`);
      const disposition = checkoutSessionDisposition(session.status, Boolean(session.url));
      if (disposition === "resume") return json({ success: true, url: session.url, orderId: order.id, quote });
      if (disposition === "retire_and_retry") {
        const { error } = await admin.rpc("expire_commerce_order", { input_order_id: order.id });
        if (error) throw error;
        return json({ success: true, retryRequired: true,
          message: "前の決済期限が切れました。内容を確認して、もう一度お進みください", quote });
      }
      return json({ success: false, error: "前の決済状況を確認してください" }, 409);
    }
    const form = new URLSearchParams();
    form.set("mode", "payment");
    const { data: projectOwner, error: ownerError } = await admin.from("book_projects")
      .select("owner_user_id,family_id").eq("id", projectId).single();
    if (ownerError) throw ownerError;
    const supported = projectOwner.owner_user_id !== auth.user.id;
    const returnFamilyId = !initialCompletion && body.returnToFamilyApp === true ? projectOwner.family_id : undefined;
    if (interviewAddon) {
      const destination = new URL("/", testInterview ? interviewPreviewOrigin : Deno.env.get("APP_URL") || "https://www.tateito-yokoito.jp/");
      destination.searchParams.set("interview_addon_project", projectId);
      form.set("cancel_url", destination.toString());
      destination.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}");
      form.set("success_url", destination.toString().replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}"));
    } else {
      form.set("success_url", returnUrl("success", projectId, supported, returnFamilyId));
      form.set("cancel_url", returnUrl("cancelled", projectId, supported, returnFamilyId));
    }
    if (auth.user.email?.trim()) form.set("customer_email", auth.user.email.trim());
    form.set("expires_at", String(Math.floor(Date.now() / 1000) + 60 * 60));
    form.set("client_reference_id", order.id);
    form.set("metadata[order_id]", order.id);
    form.set("metadata[project_id]", projectId);
    form.set("metadata[user_id]", auth.user.id);
    form.set("metadata[order_type]", "self");
    form.set("metadata[pricing_version]", "v2");
    form.set("metadata[return_context]", "book_builder");
    form.set("metadata[includes_base_book]", "false");
    if (initialCompletion) form.set("metadata[order_kind]", "initial_completion");
    // No experience_policy_version: this is a copy-only payment, finalized by
    // finalize_commerce_order in both webhook and return synchronization.
    for (const [index, line] of calculated.lines.entries()) {
      const product = catalog?.find((row: { product_code: string }) => row.product_code === line.productCode);
      if (!product?.stripe_price_id || !product?.stripe_product_id || product.stripe_mode !== commerceMode()) {
        throw new Error(`新商品のStripe価格が未設定です: ${line.productCode}`);
      }
      const price = await stripeRequest(stripeKey, `prices/${encodeURIComponent(product.stripe_price_id)}`);
      assertStripePriceMatchesLine(line, price, commerceMode(), product.stripe_product_id);
      if (retest) {
        if (calculated.lines.length !== 1 || line.productCode !== "interview_support_v1" || line.quantity !== 1
          || order.amount_total !== quote.amount_total || order.discount_amount !== quote.discount_amount)
          throw new Error("割引後の金額を確認できません");
        form.set("line_items[0][price_data][currency]", "jpy");
        form.set("line_items[0][price_data][tax_behavior]", "inclusive");
        form.set("line_items[0][price_data][product]", product.stripe_product_id);
        form.set("line_items[0][price_data][unit_amount]", String(order.amount_total));
      } else form.set(`line_items[${index}][price]`, product.stripe_price_id);
      form.set(`line_items[${index}][quantity]`, String(line.quantity));
    }
    const session = await stripeRequest(stripeKey, "checkout/sessions", form,
      `${initialCompletion ? "commerce-v2-completion" : "commerce-v2-additional"}-${order.id}`);
    if (!session.id || !session.url || session.amount_total !== order.amount_total
      || session.currency !== "jpy" || session.livemode !== (commerceMode() === "live")) {
      if (session.id && session.status === "open") {
        try { await stripeRequest(stripeKey,
          `checkout/sessions/${encodeURIComponent(session.id)}/expire`, new URLSearchParams()); }
        catch (expireError) { console.error("unlinked checkout expiry error", expireError); }
      }
      throw new Error("Stripe請求額と注文額が一致しません");
    }
    const { data: linked, error: linkError } = await admin.from("commerce_orders")
      .update({ stripe_checkout_session_id: session.id, stripe_mode: commerceMode() })
      .eq("id", order.id).eq("status", "checkout_pending")
      .is("stripe_checkout_session_id", null).select("id").single();
    if (linkError || !linked) {
      // Two requests for the same order share Stripe's idempotency key. If
      // the other request attached this very session, it is safe to resume.
      const { data: current } = await admin.from("commerce_orders")
        .select("status,stripe_checkout_session_id").eq("id", order.id).maybeSingle();
      if (current?.status === "checkout_pending"
        && current.stripe_checkout_session_id === session.id) {
        return json({ success: true, url: session.url, orderId: order.id, quote });
      }
      try { await stripeRequest(stripeKey,
        `checkout/sessions/${encodeURIComponent(session.id)}/expire`, new URLSearchParams()); }
      catch (expireError) { console.error("unlinked checkout expiry error", expireError); }
      throw new Error("決済の紐付けを確認できません");
    }
    return json({ success: true, url: session.url, orderId: order.id, quote });
  } catch (error) {
    console.error("create commerce v2 additional checkout error", error);
    return json({ success: false, error: "内容・料金を再確認してからお試しください" }, 409);
  }
});
