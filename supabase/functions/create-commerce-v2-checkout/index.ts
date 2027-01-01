import { validateIntake } from "../_shared/bookIntake.js";
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  commerceMode, finalizeExperienceCheckout, requireCheckoutEnabled,
  requireStripeEnvironment, stripeRequest,
} from "../_shared/experience-commerce.ts";
import prices from "../_shared/book-product-prices.json" with { type: "json" };
import { purchaseConditionsForVersion, purchaseConditionsR2 } from "../_shared/purchase-conditions.js";
import { kickBookProduction } from "../_shared/book-production.ts";
import { requireCommerceV2CheckoutEnabled } from "../_shared/commerce-v2-checkout-gate.ts";
import {
  assertStripePriceMatchesLine, calculateCommerceV2Quote,
  checkoutSessionDisposition,
  type QuoteLineV2,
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
function returnUrl(parameters: Record<string, string>, appUrl: string) {
  const url = new URL(appUrl);
  url.search = "";
  for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
  return url.toString().replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
}
function integer(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) ? value : Number.NaN;
}

serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SERVICE_ROLE_KEY");
  const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!url || !key) return json({ success: false, error: "決済の準備が完了していません" }, 503);
  const testProject = url === "https://zpswxefgfabzvxdbtyvq.supabase.co";
  const origin = request.headers.get("Origin") || "";
  const versionedTest = testProject && origin === "https://tateyoko-book-purchase-contracts.vercel.app";
  const candidateTest = versionedTest || (testProject && origin === "https://tateyoko-book-purchase-rc.vercel.app");
  const configuredPurchaseConditions = purchaseConditionsForVersion(Deno.env.get("BOOK_PURCHASE_CONDITIONS_VERSION"));
  const purchaseConditions = configuredPurchaseConditions ?? purchaseConditionsR2;
  const conditionsEnabled = versionedTest || Boolean(configuredPurchaseConditions);
  const appUrl = candidateTest ? origin : Deno.env.get("APP_URL") || "https://www.tateito-yokoito.jp/";
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return json({ success: false, error: "入力内容を確認してください" }, 400); }

  // Public, read-only estimate. It cannot create an order or a Stripe session.
  // Account-specific coupon eligibility is checked again after sign-in.
  if (body.action === "public_quote") {
    const edition = body.edition;
    const standardCount = integer(body.standardExtraCount ?? 0);
    const premiumCount = integer(body.premiumExtraCount ?? 0);
    const discountCode = typeof body.discountCode === "string" ? body.discountCode.trim() : "";
    if (!["standard", "premium"].includes(String(edition))
      || !["self_or_family", "interview_staff"].includes(String(body.productionMethod))
      || (body.orderType && body.orderType !== "self")
      || !Number.isInteger(standardCount) || standardCount < 0 || standardCount > 30
      || !Number.isInteger(premiumCount) || premiumCount < 0 || premiumCount > 30
      || discountCode.length > 64) {
      return json({ success: false, error: "商品・割引コードを確認してください" }, 400);
    }
    const interviewEstimate = body.productionMethod === "interview_staff";
    const { data: estimate, error } = await admin.rpc("get_commerce_v2_quote", {
      input_edition: edition,
      input_production_method: body.productionMethod,
      input_standard_extra_count: standardCount,
      input_premium_extra_count: premiumCount,
      // An unowned sentinel only skips the per-account coupon check here.
      input_purchaser_user_id: "00000000-0000-0000-0000-000000000001",
      input_discount_code: discountCode || null,
      input_consultation_id: null,
    });
    if (error && discountCode) {
      return json({ success: false, error: "この割引コードは現在利用できません" });
    }
    if (error || !estimate || !Number.isInteger(estimate.amount_total)
      || estimate.currency !== "jpy" || estimate.tax_included !== true) {
      return json({ success: false, error: "割引コードまたは金額を確認できませんでした" }, 400);
    }
    if (interviewEstimate) {
      const { data: support, error: supportError } = await admin.from("commerce_products")
        .select("amount_jpy,is_active")
        .eq("product_code", "interview_support_v1").maybeSingle();
      if (supportError || !support?.is_active || !Number.isInteger(support.amount_jpy) ||
        support.amount_jpy !== prices.interviewSupport)
        return json({ success: false, error: "サポート料金を確認できませんでした" }, 503);
    }
    return json({ success: true, purchaseConditions: conditionsEnabled ? purchaseConditions : null, quote: {
      amount_subtotal: estimate.amount_subtotal,
      discount_amount: estimate.discount_amount,
      amount_total: estimate.amount_total,
      currency: "jpy", tax_included: true,
    } });
  }

  const familyCheckoutAction = body.action === "family_checkout_state" || body.action === "resume_family_checkout";
  const resolveFamilyCheckout = async (order: {
    id: string; amount_total: number; stripe_checkout_session_id: string; quote_snapshot_v2: unknown;
  }, key: string) => {
    const session = await stripeRequest(key, `checkout/sessions/${encodeURIComponent(order.stripe_checkout_session_id)}`);
    if (session.metadata?.order_id !== order.id || session.amount_total !== order.amount_total
      || session.currency !== "jpy" || session.metadata?.order_type !== "self") {
      throw new Error("Family Checkout does not match the pending order");
    }
    const disposition = checkoutSessionDisposition(session.status, Boolean(session.url));
    if (disposition === "resume") {
      return json({ success: true, url: session.url, orderId: order.id, quote: order.quote_snapshot_v2 });
    }
    if (disposition === "retire_and_retry") {
      const { error } = await admin.rpc("expire_commerce_order", { input_order_id: order.id });
      if (error) throw error;
      const { error: unlinkError } = await admin.from("family_story_invitations")
        .update({ commerce_order_id: null, updated_at: new Date().toISOString() }).eq("commerce_order_id", order.id);
      if (unlinkError) throw unlinkError;
      return json({ success: true, retryRequired: true,
        message: "前のお支払い期限が切れました。購入内容を確認してからお進みください" });
    }
    return json({ success: false, error: "前のお支払い状況を購入履歴でご確認ください" }, 409);
  };

  // An authenticated quote is read-only and remains available while new
  // Checkout sessions are stopped. The payment gate still runs before auth,
  // order creation or Stripe work for every checkout request.
  if (body.action !== "quote" && !familyCheckoutAction) {
    if (!stripeKey) return json({ success: false, error: "決済の準備が完了していません" }, 503);
    try {
      // The public BOOK application remains paused. A family-app request may
      // pass this one gate only after its JWT and person/project ownership are
      // checked below, before any order or Stripe call.
      if (!body.familyPersonId) requireCommerceV2CheckoutEnabled();
      requireStripeEnvironment(stripeKey);
      requireCheckoutEnabled();
      const { error: modeError } = await admin.rpc("require_commerce_mode", { input_mode: commerceMode() });
      if (modeError) throw modeError;
    } catch {
      return json({ success: false, error: "ただいま新しいお申し込みを停止しています" }, 503);
    }
  }
  const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
  if (!bearer) return json({ success: false, error: "ログインが必要です" }, 401);
  const { data: auth, error: authError } = await admin.auth.getUser(bearer[1]);
  if (authError || !auth.user) return json({ success: false, error: "ログインが必要です" }, 401);

  try {
    if (familyCheckoutAction) {
      if (typeof body.projectId !== "string" || typeof body.familyPersonId !== "string") {
        return json({ success: false, error: "主人公と作品の対応を確認できません" }, 400);
      }
      const { data, error } = await admin.rpc("get_family_place_pending_checkout", {
        input_actor: auth.user.id, input_person_id: body.familyPersonId, input_project_id: body.projectId,
      });
      if (error?.code === "42501") return json({ success: false, error: "主人公と作品の対応を確認できません" }, 403);
      if (error?.code === "P0001") return json({ success: false, error: error.message }, 409);
      if (error) throw error;
      const order = Array.isArray(data) ? data[0] : data;
      if (body.action === "family_checkout_state") {
        return json({ success: true, pending: order?.stripe_checkout_session_id
          ? { amount: order.amount_total, edition: order.edition_v2 } : null });
      }
      if (!order?.stripe_checkout_session_id || !stripeKey) {
        return json({ success: false, error: "再開できるお支払いが見つかりません" }, 409);
      }
      return await resolveFamilyCheckout(order, stripeKey);
    }

    const edition = body.edition;
    const method = body.productionMethod;
    const standardCount = integer(body.standardExtraCount ?? 0);
    const premiumCount = integer(body.premiumExtraCount ?? 0);
    const orderType = body.orderType === "gift" ? "gift" : "self";
    const giftMode = body.giftMode;
    const projectId = orderType === "self" ? String(body.projectId || "") : null;
    const familyPersonId = body.familyPersonId ? String(body.familyPersonId) : null;
    const consultationId = method === "interview_staff" && body.consultationId
      ? String(body.consultationId) : null;
    const familyInvitationId = body.familyInvitationId ? String(body.familyInvitationId) : null;
    if (body.includeGiftPackage === true
      || (body.action === "checkout" && orderType === "gift"
        && !["family_managed", "recipient_led"].includes(String(giftMode)))
      || !["standard", "premium"].includes(edition)
      || !["self_or_family", "interview_staff"].includes(method)
      || !Number.isInteger(standardCount) || !Number.isInteger(premiumCount)
      || standardCount < 0 || standardCount > 30 || premiumCount < 0 || premiumCount > 30
      || (method === "self_or_family" && body.consultationId)) {
      return json({ success: false, error: "商品・制作方法の選択を確認してください" }, 400);
    }
    if (orderType === "self") {
      const { data: project, error } = await admin.from("book_projects")
        .select("id,owner_user_id,access_status,subject_person_id,onboarding_preferences")
        .eq("id", projectId).maybeSingle();
      const { data: familyPayer, error: familyError } = project && project.owner_user_id !== auth.user.id
        ? await admin.rpc("family_supporter", { p: projectId, u: auth.user.id })
        : { data: false, error: null };
      if (error || !project || familyError || (project.owner_user_id !== auth.user.id && !familyPayer)
        || ["paid", "gifted", "legacy"].includes(project.access_status)) {
        return json({ success: false, error: "この物語の購入手続きを開始できません" }, 403);
      }
      const taggedPersonId = project.onboarding_preferences?.family_place_person_id;
      if (taggedPersonId && (familyPersonId !== taggedPersonId
        || project.subject_person_id !== taggedPersonId)) {
        return json({ success: false, error: "主人公と作品の対応を確認できません" }, 403);
      }
    }
    if (familyPersonId) {
      if (orderType !== "self" || !projectId) {
        return json({ success: false, error: "主人公と購入内容を確認してください" }, 400);
      }
      const { data: allowed, error: guardError } = await admin.rpc("family_place_checkout_guard_v2", {
        input_actor: auth.user.id, input_person_id: familyPersonId, input_project_id: projectId,
      });
      if (guardError || !allowed) {
        return json({ success: false, error: "主人公と作品の対応を確認できません" }, 403);
      }
    }
    if (consultationId) {
      const { data: consultation, error: consultationError } = await admin
        .from('commerce_v2_consultations')
        .select('family_place_person_id,family_place_project_id')
        .eq('id',consultationId).eq('requester_user_id',auth.user.id).maybeSingle();
      if (consultationError || !consultation
        || ((consultation.family_place_person_id || consultation.family_place_project_id)
          && (consultation.family_place_person_id !== familyPersonId
            || consultation.family_place_project_id !== projectId))
        || (familyPersonId && (!consultation.family_place_person_id
          || !consultation.family_place_project_id))) {
        return json({ success:false,error:'相談と作品の対応を確認できません' },403);
      }
    }

    const args = {
      input_edition: edition, input_production_method: method,
      input_standard_extra_count: standardCount,
      input_premium_extra_count: premiumCount,
      input_purchaser_user_id: auth.user.id,
      input_discount_code: String(body.discountCode || "").trim() || null,
      input_consultation_id: consultationId,
    };
    const { data: quote, error: quoteError } = await admin.rpc("get_commerce_v2_quote", args);
    if (quoteError) throw quoteError;
    const codes = quote.lines.map((line: QuoteLineV2 & { product_code: string }) => line.product_code);
    const { data: catalog, error: catalogError } = await admin.from("commerce_products")
      .select("product_code,amount_jpy,currency,tax_included,is_active,stripe_price_id,stripe_product_id,stripe_mode")
      .in("product_code", codes);
    if (catalogError) throw catalogError;
    if (method === "interview_staff" &&
      !catalog?.some(product => product.product_code === "interview_support_v1"
        && product.amount_jpy === prices.interviewSupport)) {
      return json({ success: false, error: "サポート料金を確認できませんでした" }, 503);
    }
    // Independently check the RPC's immutable quote against catalog prices.
    const calculated = calculateCommerceV2Quote({
      edition, productionMethod: method, standardExtraCount: standardCount,
      premiumExtraCount: premiumCount,
      discountAmount: Number(quote.discount_amount || 0),
      discountScope: quote.discount_scope,
      interviewSupportWaived: quote.interview_support_waived === true,
    }, catalog || []);
    if (calculated.totalJpy !== Number(quote.amount_total)
      || calculated.subtotalJpy !== Number(quote.amount_subtotal)
      || calculated.lines.length !== quote.lines.length
      || calculated.lines.some((line, index) =>
        line.productCode !== quote.lines[index].product_code
        || line.quantity !== quote.lines[index].quantity
        || line.unitAmountJpy !== quote.lines[index].unit_amount_jpy
        || line.lineAmountJpy !== quote.lines[index].line_amount_jpy)) {
      throw new Error("見積の整合性を確認できません");
    }
    if (body.action === "quote") return json({ success: true, quote,
      purchaseConditions: conditionsEnabled ? purchaseConditions : null });
    if (body.action !== "checkout") return json({ success: false, error: "操作が正しくありません" }, 400);
    const acceptedVersion = conditionsEnabled ? purchaseConditions.version : null;
    if ((body.acceptedPurchaseConditionsVersion ?? null) !== acceptedVersion) {
      return json({ success: false, error: "最新の購入条件を確認し、同意してからお進みください" }, 409);
    }
    const needsIntake = method === "interview_staff";
    const intake = needsIntake ? validateIntake(body.intake).data : null;
    if (needsIntake && !intake) return json({success:false,error:"おまかせプランの入力内容を確認してください"},400);
    const requestKey = String(body.requestKey || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
      return json({ success: false, error: "再試行キーが正しくありません" }, 400);
    }
    const gift = orderType === "gift" ? body.gift || {} : {};
    const recipientName = gift.recipient_name_parts;
    const nameFields = ["family_name", "given_name", "family_name_kana", "given_name_kana"] as const;
    if (recipientName !== undefined && (!recipientName
      || !nameFields.every(field => typeof recipientName[field] === "string"
        && recipientName[field].trim() && recipientName[field].length <= (field.endsWith("_kana") ? 100 : 80))
      || !nameFields.slice(2).every(field => /^[\u3041-\u3096ー・ ]+$/u.test(recipientName[field]))
      || String(gift.recipient_name || "").replace(/\s+/gu, "")
        !== (recipientName.family_name + recipientName.given_name).replace(/\s+/gu, ""))) {
      return json({ success: false, error: "贈る相手の姓名とふりがなを確認してください" }, 400);
    }
    const recipientNameParts = recipientName === undefined ? null
      : Object.fromEntries(nameFields.map(field => [field, recipientName[field]]));
    const orderInput = {
      input_edition: edition,
      input_production_method: method,
      input_standard_extra_count: standardCount,
      input_premium_extra_count: premiumCount,
      input_discount_code: args.input_discount_code,
      input_consultation_id: consultationId,
      input_request_key: requestKey,
      input_expected_quote: body.expectedQuote,
    };
    const { data: created, error: createError } = familyPersonId
      ? await admin.rpc("create_family_place_checkout_order", {
        ...orderInput, input_actor: auth.user.id, input_person_id: familyPersonId, input_project_id: projectId,
        input_family_invitation_id: familyInvitationId,
      })
      : await admin.rpc("create_commerce_v2_order", {
        ...orderInput, input_purchaser_user_id: auth.user.id, input_book_project_id: projectId,
        input_order_type: orderType, input_gift: gift, input_family_invitation_id: familyInvitationId,
      });
    if (familyPersonId && createError?.code === "42501") {
      return json({ success: false, error: "主人公と作品の対応を確認できません" }, 403);
    }
    if (familyPersonId && createError?.code === "P0001") return json({ success: false, error: createError.message }, 409);
    if (createError) throw createError;
    let order = created?.order;
    if (!order || order.purchaser_user_id !== auth.user.id
      || order.quote_snapshot_v2?.amount_total !== quote.amount_total
      || order.quote_snapshot_v2?.edition !== quote.edition
      || order.quote_snapshot_v2?.production_method !== quote.production_method
      || JSON.stringify(order.quote_snapshot_v2?.lines) !== JSON.stringify(quote.lines)) {
      throw new Error("注文内容を確認できません");
    }
    if (familyPersonId && order.status !== "checkout_pending") {
      return json({ success: true, retryRequired: true,
        message: "前のお支払いは終了しました。購入内容を確認してからお進みください" });
    }
    if (orderType === "gift") {
      const persistedMode = order.metadata?.gift_mode;
      const matchesRecipient = (savedName: typeof recipientNameParts) => !recipientNameParts
        || nameFields.every(field => savedName?.[field] === recipientNameParts[field]);
      if (persistedMode && (persistedMode !== giftMode || !matchesRecipient(order.metadata?.gift_recipient_name_parts))) {
        throw new Error("再試行のギフト情報が一致しません");
      }
      if (!persistedMode) {
        // Persist the mode before a zero-yen finalization or Stripe session is
        // possible. The conditional update prevents two concurrent retries
        // with the same request key from changing each other's choice.
        const { data: saved, error: saveError } = await admin.from("commerce_orders")
          .update({ metadata: { ...order.metadata, gift_mode: giftMode,
            ...(recipientNameParts ? { gift_recipient_name_parts: recipientNameParts } : {}) } })
          .eq("id", order.id).eq("purchaser_user_id", auth.user.id)
          .eq("order_type", "gift").eq("status", "checkout_pending")
          .is("metadata->>gift_mode", null).select("*").maybeSingle();
        if (saveError) throw saveError;
        if (saved) order = saved;
        else {
          const { data: current, error: readError } = await admin.from("commerce_orders")
            .select("*").eq("id", order.id).single();
          if (readError || current?.metadata?.gift_mode !== giftMode
            || !matchesRecipient(current.metadata?.gift_recipient_name_parts)) {
            throw new Error("ギフトの制作方法を確認できません");
          }
          order = current;
        }
      }
    }
    if (intake) {
      const {error: intakeError} = await admin.rpc("save_book_intake", {
        input_order: order.id, input_actor: auth.user.id, input_details: intake,
      });
      if (intakeError) return json({success:false,error:"お申し込み内容を保存できませんでした。もう一度ご確認ください。"},409);
    }
    const explicitSelfStart = orderType === "self" && method === "self_or_family" && !familyPersonId
      && (candidateTest || Deno.env.get("EXPERIENCE_EXPLICIT_SELF_START") === "true");
    const { data: contract, error: contractError } = await admin.rpc(
      conditionsEnabled ? "register_versioned_book_purchase"
        : explicitSelfStart ? "register_explicit_self_experience" : "register_experience_contract", {
        input_order_id: order.id,
        ...(conditionsEnabled ? { input_conditions: purchaseConditions } : {}),
      });
    if (contractError) throw contractError;
    if ((contract.accepted_purchase_conditions?.version ?? null) !== acceptedVersion) {
      return json({ success: false, retryRequired: true,
        message: "以前のお申し込みは元の契約条件で保持しています。新しく申し込む場合は、もう一度お支払いへお進みください。" });
    }
    const policy = String(contract.policy_version || "");
    if (!["2.0", "2.1"].includes(policy)) throw new Error("購入条件を確認できません");

    if (Number(order.amount_total) === 0) {
      const now = new Date().toISOString();
      const finalized = await finalizeExperienceCheckout(admin, {
        id: `zero-${order.id}`, metadata: { order_id: order.id },
        amount_total: 0, currency: "jpy", payment_status: "no_payment_required",
      }, now, commerceMode() === "live");
      if (method !== "interview_staff") kickBookProduction(url, key, order.id);
      return json({ success: true, completed: true, orderId: order.id, quote,
        order: finalized.order, gift: finalized.gift || null });
    }
    if (familyPersonId && order.stripe_checkout_session_id) {
      return await resolveFamilyCheckout(order, stripeKey!);
    }
    if (order.stripe_checkout_session_id) {
      const session = await stripeRequest(stripeKey,
        `checkout/sessions/${encodeURIComponent(order.stripe_checkout_session_id)}`);
      const disposition = checkoutSessionDisposition(session.status, Boolean(session.url));
      if (disposition === "resume") {
        return json({ success: true, url: session.url, orderId: order.id, quote });
      }
      if (disposition === "retire_and_retry") {
        const { error: expireError } = await admin.rpc("expire_commerce_order", {
          input_order_id: order.id,
        });
        if (expireError) throw expireError;
        if (familyInvitationId) {
          const { error: unlinkError } = await admin.from("family_story_invitations")
            .update({ commerce_order_id: null, updated_at: new Date().toISOString() })
            .eq("id", familyInvitationId).eq("commerce_order_id", order.id);
          if (unlinkError) throw unlinkError;
        }
        // The consultation remains open. The next click uses a fresh request
        // key and creates a new order; the expired order is never reused.
        return json({ success: true, retryRequired: true,
          message: "前の決済期限が切れました。内容を確認して、もう一度お進みください", quote });
      }
      return json({ success: false, error: "前の決済状況を確認してください" }, 409);
    }

    const stripeLines = [];
    for (const line of calculated.lines) {
      const product = catalog?.find((row: { product_code: string }) => row.product_code === line.productCode);
      if (!product?.stripe_price_id || !product?.stripe_product_id || product.stripe_mode !== commerceMode()) {
        throw new Error(`新商品のStripe価格が未設定です: ${line.productCode}`);
      }
      const price = await stripeRequest(stripeKey, `prices/${encodeURIComponent(product.stripe_price_id)}`);
      const waived = quote.interview_support_waived === true && line.productCode === "interview_support_v1";
      const catalogLine = waived ? { ...line, unitAmountJpy: product.amount_jpy } : line;
      assertStripePriceMatchesLine(catalogLine, price, commerceMode(), product.stripe_product_id);
      stripeLines.push({ priceId: product.stripe_price_id, productId: product.stripe_product_id,
        quantity: line.quantity, waived });
    }
    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("success_url", familyPersonId
      ? returnUrl({ app: "family_place", family_purchase_project: projectId!,
        checkout: "success", session_id: "{CHECKOUT_SESSION_ID}" }, appUrl)
      : returnUrl({ app: "1", entry: "purchase", purchase_for: orderType,
        checkout_context: "purchase", checkout: "success", session_id: "{CHECKOUT_SESSION_ID}" }, appUrl));
    form.set("cancel_url", familyPersonId
      ? returnUrl({ app: "family_place", family_purchase_project: projectId!, checkout: "cancelled" }, appUrl)
      : returnUrl({ app: "1", entry: "purchase", purchase_for: orderType,
        checkout_context: "purchase", checkout: "cancelled" }, appUrl));
    if (auth.user.email?.trim()) form.set("customer_email", auth.user.email.trim());
    // Cross-device retries share the order's Stripe idempotency key and expiry.
    const checkoutStartedAt = familyPersonId ? Date.parse(order.created_at) : Date.now();
    form.set("expires_at", String(Math.floor(checkoutStartedAt / 1000) + 60 * 60));
    form.set("client_reference_id", order.id);
    form.set("metadata[order_id]", order.id);
    form.set("metadata[user_id]", auth.user.id);
    form.set("metadata[order_type]", orderType);
    form.set("metadata[experience_policy_version]", policy);
    form.set("metadata[pricing_version]", "v2");
    for (const [index, line] of stripeLines.entries()) {
      if (line.waived) {
        form.set(`line_items[${index}][price_data][product]`, line.productId);
        form.set(`line_items[${index}][price_data][currency]`, "jpy");
        form.set(`line_items[${index}][price_data][tax_behavior]`, "inclusive");
        form.set(`line_items[${index}][price_data][unit_amount]`, "0");
      } else {
        form.set(`line_items[${index}][price]`, line.priceId);
      }
      form.set(`line_items[${index}][quantity]`, String(line.quantity));
    }
    if (Number(quote.discount_amount) > 0) {
      const coupon = new URLSearchParams();
      coupon.set("duration", "once");
      coupon.set("amount_off", String(quote.discount_amount));
      coupon.set("currency", "jpy");
      coupon.set("max_redemptions", "1");
      coupon.set("metadata[commerce_order_id]", order.id);
      const createdCoupon = await stripeRequest(stripeKey, "coupons", coupon,
        `commerce-v2-coupon-${order.id}`);
      form.set("discounts[0][coupon]", createdCoupon.id);
    }
    const session = await stripeRequest(stripeKey, "checkout/sessions", form,
      `commerce-v2-checkout-${order.id}`);
    if (session.amount_total !== order.amount_total || session.currency !== "jpy"
      || session.livemode !== (commerceMode() === "live")) {
      throw new Error("Stripe請求額と注文額が一致しません");
    }
    const { data: linked, error: linkError } = await admin.from("commerce_orders")
      .update({ stripe_checkout_session_id: session.id, stripe_mode: commerceMode() })
      .eq("id", order.id).eq("status", "checkout_pending")
      .is("stripe_checkout_session_id", null).select("id").maybeSingle();
    if (linkError) throw new Error("決済の紐付けを確認できません");
    if (!linked) {
      const { data: concurrent, error } = await admin.from("commerce_orders")
        .select("stripe_checkout_session_id,stripe_mode").eq("id", order.id).single();
      if (!familyPersonId || error || concurrent?.stripe_checkout_session_id !== session.id
        || concurrent.stripe_mode !== commerceMode()) throw new Error("決済の紐付けを確認できません");
    }
    return json({ success: true, url: session.url, orderId: order.id, quote });
  } catch (error) {
    console.error("create commerce v2 checkout error", error);
    return json({ success: false, error: "内容・料金を再確認してからお試しください" }, 409);
  }
});
