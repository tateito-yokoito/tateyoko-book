import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { kickBookProduction } from "../_shared/book-production.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {requireFamilyRelease} from '../_shared/family-release.ts';
import { requireStripeEnvironment, commerceMode, requireCheckoutEnabled, requireEventMode, finalizeExperienceCheckout } from "../_shared/experience-commerce.ts";
import { assertLegacyCheckoutAllowedForProject } from "../_shared/commerce-v2.ts";

import purchaseConditions from "../_shared/purchase-conditions.json" with { type: "json" };

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}

function errorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = String((error as { message?: unknown }).message || "").trim();
    if (message) return message;
  }
  return fallback;
}

function appReturnUrl(params: Record<string, string>) {
  const configured = Deno.env.get("APP_URL") || "https://www.tateito-yokoito.jp/";
  const url = new URL(configured);
  url.search = "";
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  // Stripe substitutes this literal token, not URLSearchParams' encoded braces.
  return url.toString().replace(/%7BCHECKOUT_SESSION_ID%7D/g, "{CHECKOUT_SESSION_ID}");
}

function stripeMode(secret: string) {
  return secret.startsWith("sk_live_") || secret.startsWith("rk_live_") ? "live" : "test";
}

async function stripeRequest(secret: string, path: string, form?: URLSearchParams) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: form ? "POST" : "GET",
    headers: {
      Authorization: `Bearer ${secret}`,
      ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {})
    },
    ...(form ? { body: form } : {})
  });
  const data = await response.json();
  if (!response.ok) {
    console.error("stripe api error", path, data?.error?.type, data?.error?.code);
    throw new Error(data?.error?.message || "Stripeの処理を完了できませんでした");
  }
  return data;
}

async function ensureStripePrice(admin: any, secret: string, product: any) {
  const mode = stripeMode(secret);
  if (product?.stripe_mode === mode && product?.stripe_product_id && product?.stripe_price_id) {
    // Keep the existing Stripe product copy aligned when a cached price is reused.
    if (product.product_code === "self_book_v1" && product.description) {
      const productForm = new URLSearchParams();
      productForm.set("description", product.description);
      await stripeRequest(secret, `products/${encodeURIComponent(product.stripe_product_id)}`, productForm);
    }
    return { productId: product.stripe_product_id, priceId: product.stripe_price_id };
  }

  let stripeProductId = product?.stripe_mode === mode ? String(product?.stripe_product_id || "") : "";
  if (!stripeProductId) {
    const productForm = new URLSearchParams();
    productForm.set("name", product.display_name);
    if (product.description) productForm.set("description", product.description);
    productForm.set("metadata[product_code]", product.product_code);
    const stripeProduct = await stripeRequest(secret, "products", productForm);
    stripeProductId = stripeProduct.id;
  }

  const priceForm = new URLSearchParams();
  priceForm.set("product", stripeProductId);
  priceForm.set("currency", product.currency || "jpy");
  priceForm.set("unit_amount", String(product.amount_jpy));
  priceForm.set("tax_behavior", product.tax_included === false ? "unspecified" : "inclusive");
  priceForm.set("metadata[product_code]", product.product_code);
  const stripePrice = await stripeRequest(secret, "prices", priceForm);

  const { error } = await admin.from("commerce_products").update({
    stripe_product_id: stripeProductId,
    stripe_price_id: stripePrice.id,
    stripe_mode: mode
  }).eq("product_code", product.product_code);
  if (error) throw error;
  return { productId: stripeProductId, priceId: stripePrice.id };
}

async function ensureStripeCoupon(admin: any, secret: string, campaign: any, stripeProductId: string) {
  const mode = stripeMode(secret);
  if (campaign?.stripe_mode === mode && campaign?.stripe_coupon_id) return campaign.stripe_coupon_id;

  const form = new URLSearchParams();
  form.set("duration", "once");
  form.set("name", campaign.name);
  form.set("metadata[campaign_id]", campaign.id);
  form.set("metadata[campaign_type]", campaign.campaign_type);
  // Discounts apply to the book itself. The optional gift package is never discounted.
  form.set("applies_to[products][0]", stripeProductId);
  if (campaign.discount_type === "amount") {
    form.set("amount_off", String(Math.round(Number(campaign.discount_value))));
    form.set("currency", "jpy");
  } else {
    form.set("percent_off", campaign.discount_type === "full" ? "100" : String(campaign.discount_value));
  }
  const coupon = await stripeRequest(secret, "coupons", form);
  const { error } = await admin.from("discount_campaigns").update({
    stripe_coupon_id: coupon.id,
    stripe_mode: mode
  }).eq("id", campaign.id);
  if (error) throw error;
  return coupon.id;
}

async function getFamilyInviteDiscountPercent(admin: any) {
  const { data, error } = await admin.from("commerce_settings")
    .select("integer_value")
    .eq("setting_key", "family_invite_discount_percent")
    .maybeSingle();
  if (error) throw error;
  return Math.min(100, Math.max(0, Number(data?.integer_value || 0)));
}

async function ensureFamilyInviteStripeCoupon(
  admin: any,
  secret: string,
  discountPercent: number,
  stripeProductId: string
) {
  const mode = stripeMode(secret);
  const settingKey = `family_invite_coupon_${mode}_${discountPercent}_${stripeProductId}`;
  const { data: setting, error: settingError } = await admin.from("commerce_settings")
    .select("text_value")
    .eq("setting_key", settingKey)
    .maybeSingle();
  if (settingError) throw settingError;
  if (setting?.text_value) return setting.text_value;

  const form = new URLSearchParams();
  form.set("duration", "once");
  form.set("name", `家族招待 ${discountPercent}%割引`);
  form.set("percent_off", String(discountPercent));
  form.set("applies_to[products][0]", stripeProductId);
  form.set("metadata[discount_type]", "family_invite");
  form.set("metadata[discount_percent]", String(discountPercent));
  const coupon = await stripeRequest(secret, "coupons", form);

  const { error: saveError } = await admin.from("commerce_settings").upsert({
    setting_key: settingKey,
    integer_value: discountPercent,
    text_value: coupon.id,
    updated_at: new Date().toISOString()
  }, { onConflict: "setting_key" });
  if (saveError) throw saveError;
  return coupon.id;
}

async function createCombinedFamilyInviteStripeCoupon(
  secret: string,
  discountAmount: number,
  stripeProductId: string,
  orderId: string
) {
  const form = new URLSearchParams();
  form.set("duration", "once");
  form.set("name", "家族招待・割引コード併用");
  form.set("amount_off", String(Math.round(discountAmount)));
  form.set("currency", "jpy");
  form.set("max_redemptions", "1");
  form.set("applies_to[products][0]", stripeProductId);
  form.set("metadata[discount_type]", "family_invite_with_code");
  form.set("metadata[order_id]", orderId);
  const coupon = await stripeRequest(secret, "coupons", form);
  return coupon.id;
}

serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!supabaseUrl || !serviceRoleKey || !stripeSecretKey) {
    return json({ success: false, error: "決済の準備が完了していません" }, 503);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  let orderId = "";

  try {
    try {
      requireStripeEnvironment(stripeSecretKey);
      requireCheckoutEnabled();
      const {error:modeError}=await admin.rpc("require_commerce_mode",{input_mode:commerceMode()});
      if(modeError)throw modeError;
    } catch {
      return json({success:false,error:"ただいま新しいお申し込みを停止しています。"},503);
    }
    const bearer = (request.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
    if(!bearer) return json({success:false,error:'ログインが必要です'},401);
    const token = bearer[1];
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return json({ success: false, error: "ログインが必要です" }, 401);

    const body = await request.json().catch(() => ({}));
    // Never sell v2 UI terms through a legacy/40-day backend. Release requires
    // an explicit, separately approved backend rollout, not just a UI flag.
    if (body.expectedPolicyVersion != null &&
        (!["2.0", "2.1"].includes(body.expectedPolicyVersion))) {
      return json({success:false,error:"新しいお申し込み条件の公開準備中です。しばらくお待ちください。"},409);
    }
    const projectId = String(body.projectId || "").trim();
    const orderType = body.orderType === "gift"
      ? "gift"
      : body.orderType === "family_trial_package"
        ? "family_trial_package"
        : "self";
    const versionedSales = Deno.env.get("BOOK_PURCHASE_CONDITIONS_VERSION") === purchaseConditions.version
      || (supabaseUrl === "https://zpswxefgfabzvxdbtyvq.supabase.co"
        && request.headers.get("Origin") === "https://tateyoko-book-purchase-contracts.vercel.app");
    if (versionedSales && orderType === "gift") {
      return json({ success: false, error: "新しい購入画面から商品と購入条件をご確認ください。" }, 409);
    }
    const familyInvitationId = String(body.familyInvitationId || "").trim();
    let discountCode = String(body.discountCode || "").trim();
    const standardExtraCopyCount = orderType === "self"
      ? Number(String(body.standardExtraCopyCount ?? "0"))
      : 0;
    const premiumCopyCount = orderType === "self"
      ? Number.parseInt(String(body.premiumCopyCount ?? (body.includePremiumHardcover === true ? "1" : "0")), 10)
      : 0;
    const includeGiftPackage = orderType === "gift" || orderType === "family_trial_package"
      ? body.includeGiftPackage !== false
      : body.includeGiftPackage === true;
    const returnContext = body.returnContext === "book_builder" ? "book_builder"
      : body.returnContext === "family" ? "family"
      : body.returnContext === "trial" && orderType === "self" ? "trial" : "purchase";
    const bookProductionRequested = Deno.env.get("BOOK_PRODUCTION_V2_ENABLED") === "true"
      && orderType === "self" && returnContext === "book_builder"
      && body.bookProductionVersion === 2;
    if (bookProductionRequested && body.subjectConfirmed !== true) {
      return json({ success: false, error: "紙面の確認が必要です" }, 400);
    }
    const gift = typeof body.gift === "object" && body.gift ? body.gift : {};
    const shippingAddress = typeof body.shippingAddress === "object" && body.shippingAddress
      ? body.shippingAddress
      : {};

    let project: any = null;
    let familyInvitation: any = null;
    let managedFamily = false;
    if (familyInvitationId) {
      const invitationResult = await admin.from("family_story_invitations")
        .select("*").eq("id", familyInvitationId).maybeSingle();
      familyInvitation = invitationResult.data;
      const canUseFamilyInvitation = familyInvitation
        && (
          familyInvitation.inviter_user_id === authData.user.id
          || (orderType === "self" && familyInvitation.recipient_user_id === authData.user.id)
        );
      if (invitationResult.error || !canUseFamilyInvitation) {
        return json({ success: false, error: "この家族招待の手続きを開始できません" }, 403);
      }
      if (orderType !== "self" && familyInvitation.status !== "awaiting_payment" && familyInvitation.status !== "continuation_awaiting_payment") {
        return json({ success: false, error: "この家族招待はお支払い待ちではありません" }, 409);
      }
      // Family invitations always receive their special price. A supplied
      // discount code is applied to the remaining book price; the optional
      // gift package is never discounted.

      if (familyInvitation.commerce_order_id) {
        const { data: previousOrder, error: previousOrderError } = await admin.from("commerce_orders")
          .select("id, order_type, status, stripe_checkout_session_id")
          .eq("id", familyInvitation.commerce_order_id)
          .maybeSingle();
        if (previousOrderError) throw previousOrderError;
        const replacingCompletedTrialPackage = Boolean(
          familyInvitation.status === "continuation_awaiting_payment"
          && previousOrder?.order_type === "family_trial_package"
          && ["paid", "zero_paid"].includes(previousOrder?.status)
        );
        if (["paid", "zero_paid"].includes(previousOrder?.status) && !replacingCompletedTrialPackage) {
          return json({ success: false, error: "お支払いは完了しています。画面を再読み込みしてください" }, 409);
        }

        if (previousOrder?.status === "checkout_pending" && previousOrder.stripe_checkout_session_id) {
          const previousCheckout = await stripeRequest(
            stripeSecretKey,
            `checkout/sessions/${encodeURIComponent(previousOrder.stripe_checkout_session_id)}`
          );
          if (previousCheckout.status === "complete") {
            return json({ success: false, error: "お支払いを確認しています。少し待ってから画面を再読み込みしてください" }, 409);
          }
          if (previousCheckout.status === "open") {
            await stripeRequest(
              stripeSecretKey,
              `checkout/sessions/${encodeURIComponent(previousOrder.stripe_checkout_session_id)}/expire`,
              new URLSearchParams()
            );
          }
        }

        if (previousOrder?.id) {
          const { error: cancelOrderError } = await admin.from("commerce_orders")
            .update({ status: "cancelled" })
            .eq("id", previousOrder.id)
            .in("status", ["checkout_pending", "expired"]);
          if (cancelOrderError) throw cancelOrderError;
          const { error: releaseDiscountError } = await admin.from("discount_redemptions")
            .update({ status: "released" })
            .eq("commerce_order_id", previousOrder.id)
            .eq("status", "pending");
          if (releaseDiscountError) throw releaseDiscountError;
        }
        if (familyInvitation.gift_order_id && !replacingCompletedTrialPackage) {
          const { error: cancelGiftError } = await admin.from("gift_orders")
            .update({ package_status: "cancelled" })
            .eq("id", familyInvitation.gift_order_id)
            .eq("package_status", "pending");
          if (cancelGiftError) throw cancelGiftError;
        }
        const { error: unlinkPreviousOrderError } = await admin.from("family_story_invitations")
          .update({ commerce_order_id: null, gift_order_id: null })
          .eq("id", familyInvitation.id);
        if (unlinkPreviousOrderError) throw unlinkPreviousOrderError;
        familyInvitation.commerce_order_id = null;
        familyInvitation.gift_order_id = null;
      }
    }
    if (orderType === "self") {
      if (!projectId) return json({ success: false, error: "物語が見つかりません" }, 400);
      const {data: completionOnly, error: roleError} = await admin.rpc('book_completion_supporter_only', {
        input_project_id: projectId, input_actor_id: authData.user.id,
      });
      if (roleError) throw roleError;
      if (completionOnly) return json({ success: false, error: "追加決済は制作管理者か共同管理者が行ってください" }, 403);
      const result = await admin.from("book_projects")
        .select("id, owner_user_id, access_status, product_code, purchased_edition_v2, premium_hardcover_status, premium_hardcover_purchased_at")
        .eq("id", projectId).maybeSingle();
      project = result.data;
      const {data:managed,error:managedError}=await admin.rpc('family_managed',{p:projectId});
      if(managedError)throw managedError;
      managedFamily=managed===true;
      if(managedFamily)await requireFamilyRelease(admin,projectId,authData.user.id);
      if (result.error || !project || (!managedFamily && project.owner_user_id !== authData.user.id)) {
        return json({ success: false, error: "この物語の購入手続きを開始できません" }, 403);
      }
      // Existing Stripe sessions continue through the payment confirmation
      // endpoint. Stale screens cannot create new base orders under old terms.
      if (versionedSales && !["paid", "gifted", "legacy"].includes(project.access_status)) {
        return json({ success: false, error: "新しい購入画面から商品と購入条件をご確認ください。" }, 409);
      }
      try {
        assertLegacyCheckoutAllowedForProject(project);
      } catch (error) {
        return json({ success: false, error: errorMessage(error, "追加冊子の注文方法を確認してください") }, 409);
      }
      if(managedFamily && returnContext!=='family'){
        const {data:producer,error:producerError}=await admin.rpc('family_creator',{p:projectId,u:authData.user.id});
        if(producerError || !producer || returnContext!=='book_builder')return json({success:false,error:'制作権限を確認してください'},403);
      }
      if (returnContext === "family") {
        if(!managedFamily)return json({success:false,error:'Family project required'},403);
        const {data:permitted,error:permissionError}=await admin.rpc('family_supporter',{p:projectId,u:authData.user.id});
        if(permissionError || !permitted) return json({success:false,error:'この物語の購入手続きを開始できません'},403);
        if(standardExtraCopyCount!==0 || premiumCopyCount!==0 || includeGiftPackage) return json({success:false,error:'基本プランをご確認ください'},400);
      }
      let freeTrialRetentionEnabled = false;
      if (Deno.env.get("FREE_TRIAL_RETENTION_ENABLED") === "true") {
        const { data: allowed, error: rolloutError } = await admin.rpc(
          "free_trial_retention_enabled_for",
          { input_account_id: project.owner_user_id },
        );
        if (rolloutError) throw rolloutError;
        freeTrialRetentionEnabled = allowed === true;
      }
      if (freeTrialRetentionEnabled) {
        const { data: pendingTrialOrder, error: pendingTrialError } = await admin
          .from("commerce_orders")
          .select("id,stripe_checkout_session_id")
          .eq("book_project_id", projectId)
          .eq("purchaser_user_id", authData.user.id)
          .eq("order_type", "self")
          .eq("includes_base_book", true)
          .eq("status", "checkout_pending")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (pendingTrialError) throw pendingTrialError;
        if (pendingTrialOrder) {
          if (!pendingTrialOrder.stripe_checkout_session_id) {
            return json({ success: false, error: "前のお支払いを確認しています。少し待ってからお試しください" }, 409);
          }
          const previousCheckout = await stripeRequest(stripeSecretKey,
            `checkout/sessions/${encodeURIComponent(pendingTrialOrder.stripe_checkout_session_id)}`);
          requireEventMode(previousCheckout.livemode);
          if (previousCheckout.status === "complete") {
            return json({ success: false, error: "お支払いの完了を確認しています。画面を再読み込みしてください" }, 409);
          }
          if (previousCheckout.status === "open") {
            const expiredCheckout = await stripeRequest(stripeSecretKey,
              `checkout/sessions/${encodeURIComponent(pendingTrialOrder.stripe_checkout_session_id)}/expire`,
              new URLSearchParams());
            requireEventMode(expiredCheckout.livemode);
            if (expiredCheckout.status !== "expired") throw new Error("前のお支払いを終了できませんでした");
          } else if (previousCheckout.status !== "expired") {
            return json({ success: false, error: "前のお支払いを確認しています" }, 409);
          }
          const { error: releaseError } = await admin.rpc("expire_commerce_order", {
            input_order_id: pendingTrialOrder.id
          });
          if (releaseError) throw releaseError;
        }
      }
      if (!Number.isInteger(standardExtraCopyCount)
        || standardExtraCopyCount < 0 || standardExtraCopyCount > 30) {
        return json({ success: false, error: "スタンダード冊子の増刷は1冊から30冊で指定してください" }, 400);
      }
      if (!Number.isInteger(premiumCopyCount) || premiumCopyCount < 0 || premiumCopyCount > 30) {
        return json({ success: false, error: "プレミアム冊子は0冊から30冊で指定してください" }, 400);
      }
      // The initial purchase screen intentionally does not ask for a shipping
      // address. It is collected when the customer finishes the book, while
      // book-builder orders must already have a complete delivery address.
      if (returnContext === "book_builder"
        && ![shippingAddress.recipient_name, shippingAddress.postal_code, shippingAddress.prefecture, shippingAddress.city, shippingAddress.line1]
        .every(value => String(value || "").trim())) {
        return json({ success: false, error: "お届け先を入力してください" }, 400);
      }
    } else if (orderType === "gift") {
      if (!String(gift.recipient_name || "").trim()) {
        return json({ success: false, error: "贈る相手のお名前を入力してください" }, 400);
      }
      const address = gift.shipping_address || {};
      if (includeGiftPackage && ![address.postal_code, address.prefecture, address.city, address.line1].every(Boolean)) {
        return json({ success: false, error: "ギフトパッケージの配送先を入力してください" }, 400);
      }
    }

    if (orderType === "family_trial_package") {
      if (!familyInvitation || familyInvitation.offer_type !== "trial_gift" || familyInvitation.delivery_method !== "package") {
        return json({ success: false, error: "ギフトパッケージの内容を確認できません" }, 400);
      }
    }

    const createRequest = orderType === "self"
      ? admin.rpc("create_book_commerce_order", {
          input_purchaser_user_id: authData.user.id,
          input_book_project_id: projectId,
          input_discount_code: discountCode || null,
          input_standard_extra_copy_count: standardExtraCopyCount,
          input_premium_copy_count: premiumCopyCount,
          input_include_gift_package: includeGiftPackage,
          input_shipping_address: shippingAddress
        })
      : orderType === "gift"
        ? admin.rpc("create_commerce_order", {
          input_purchaser_user_id: authData.user.id,
          input_book_project_id: null,
          input_order_type: orderType,
          input_product_code: "self_book_v1",
          input_discount_code: discountCode || null,
          input_include_gift_package: includeGiftPackage,
          input_gift: gift
        })
        : (async () => {
          const { data: packageProduct, error: packageProductError } = await admin.from("commerce_products")
            .select("*").eq("product_code", "gift_package_v1").eq("is_active", true).maybeSingle();
          if (packageProductError || !packageProduct) throw new Error("ギフトパッケージが見つかりませんでした");
          const amount = Number(packageProduct.amount_jpy || 0);
          const { data: packageOrder, error: packageOrderError } = await admin.from("commerce_orders").insert({
            purchaser_user_id: authData.user.id,
            order_type: "family_trial_package",
            product_code: "gift_package_v1",
            amount_subtotal: 0,
            gift_package_amount: amount,
            discount_amount: 0,
            amount_total: amount,
            currency: "jpy",
            status: "checkout_pending",
            includes_base_book: false,
            gift_package_selected: true,
            shipping_address: familyInvitation.shipping_address || {},
            metadata: { family_invitation_id: familyInvitation.id }
          }).select().single();
          if (packageOrderError) throw packageOrderError;
          return {
            data: {
              order: packageOrder,
              quote: {
                amount_subtotal: 0,
                base_book_amount: 0,
                gift_package_amount: amount,
                discount_amount: 0,
                amount_total: amount,
                currency: "jpy"
              }
            },
            error: null
          };
        })();
    const { data: created, error: createError } = await createRequest;
    if (createError) throw createError;
    const order = created?.order;
    const quote = created?.quote;
    orderId = String(order?.id || "");
    if (!orderId || !quote) throw new Error("注文を作成できませんでした");
    if (bookProductionRequested) {
      const { error: prepareError } = await admin.rpc("prepare_book_order_work", { input_order_id: orderId });
      if (prepareError) throw prepareError;
    }

    let discountScope = "base_product";
    if (quote.campaign_id) {
      const { data: campaignPolicy, error: campaignPolicyError } = await admin.from("discount_campaigns")
        .select("discount_scope")
        .eq("id", quote.campaign_id)
        .single();
      if (campaignPolicyError) throw campaignPolicyError;
      discountScope = campaignPolicy?.discount_scope || "base_product";
    }

    if (discountScope === "entire_order") {
      const entireOrderDiscount = Number(order.amount_subtotal || 0) + Number(order.gift_package_amount || 0);
      const existingMetadata = order.metadata && typeof order.metadata === "object" ? order.metadata : {};
      const nextMetadata = {
        ...existingMetadata,
        discount_scope: "entire_order",
        internal_test_waiver: true
      };
      const { error: entireOrderDiscountError } = await admin.from("commerce_orders").update({
        discount_amount: entireOrderDiscount,
        amount_total: 0,
        metadata: nextMetadata
      }).eq("id", order.id);
      if (entireOrderDiscountError) throw entireOrderDiscountError;
      const { error: redemptionAmountError } = await admin.from("discount_redemptions").update({
        amount_discounted: entireOrderDiscount
      }).eq("commerce_order_id", order.id).eq("status", "pending");
      if (redemptionAmountError) throw redemptionAmountError;

      order.discount_amount = entireOrderDiscount;
      order.amount_total = 0;
      order.metadata = nextMetadata;
      quote.discount_amount = entireOrderDiscount;
      quote.amount_total = 0;
      quote.discount_scope = "entire_order";
    } else {
      quote.discount_scope = "base_product";
    }

    let familyInviteDiscountPercent = 0;
    let familyInviteDiscountAmount = 0;
    if (familyInvitation && orderType !== "family_trial_package") {
      if (familyInvitation.pricing_policy_version === "2.0") {
        const { data: percent, error: qualificationError } = await admin.rpc("get_conversion_invitation_discount", {
          input_invitation_id: familyInvitation.id
        });
        if (qualificationError) throw qualificationError;
        familyInviteDiscountPercent = Number(percent);
      } else {
        familyInviteDiscountPercent = await getFamilyInviteDiscountPercent(admin);
      }
      const baseBookAmount = Number(
        order.base_book_amount
        || quote.base_book_amount
        || order.amount_subtotal
        || quote.amount_subtotal
        || 0
      );
      const requestedFamilyInviteDiscount = Math.round(baseBookAmount * familyInviteDiscountPercent / 100);
      const currentDiscount = Number(order.discount_amount || quote.discount_amount || 0);
      familyInviteDiscountAmount = Math.min(
        requestedFamilyInviteDiscount,
        Math.max(0, baseBookAmount - currentDiscount)
      );

      if (familyInviteDiscountAmount > 0) {
        const nextDiscount = currentDiscount + familyInviteDiscountAmount;
        const nextTotal = Math.max(0, Number(order.amount_total ?? quote.amount_total ?? 0) - familyInviteDiscountAmount);
        const existingMetadata = order.metadata && typeof order.metadata === "object" ? order.metadata : {};
        const familyMetadata = {
          ...existingMetadata,
          family_invitation_id: familyInvitation.id,
          family_invite_discount_percent: familyInviteDiscountPercent,
          family_invite_discount_amount: familyInviteDiscountAmount
        };
        const { error: familyDiscountError } = await admin.from("commerce_orders").update({
          discount_amount: nextDiscount,
          amount_total: nextTotal,
          metadata: familyMetadata
        }).eq("id", order.id);
        if (familyDiscountError) throw familyDiscountError;

        order.discount_amount = nextDiscount;
        order.amount_total = nextTotal;
        order.metadata = familyMetadata;
        quote.discount_amount = nextDiscount;
        quote.amount_total = nextTotal;
        quote.campaign_name = "家族招待 特別価格";
        quote.family_invite_discount_percent = familyInviteDiscountPercent;
      }
    }

    if (body.expectedAmount != null && Number(body.expectedAmount) !== Number(quote.amount_total)) {
      // New confirmation UI: never open Stripe with a silently changed total.
      throw new Error("お申し込み金額が変更されました。内容・料金を再確認してください。");
    }

    if (familyInvitation) {
      const linkedGiftId = created?.gift?.id || null;
      const { error: invitationLinkError } = await admin.from("family_story_invitations").update({
        commerce_order_id: order.id,
        gift_order_id: linkedGiftId
      }).eq("id", familyInvitation.id);
      if (invitationLinkError) throw invitationLinkError;
    }

    const useV2 = order.includes_base_book;
    let experiencePolicyVersion = "";
    if (useV2) {
      requireStripeEnvironment(stripeSecretKey);
      const { data: contract, error } = await admin.rpc("register_experience_contract", { input_order_id: order.id });
      if (error) throw error;
      experiencePolicyVersion = String(contract?.policy_version || "");
      const validSelfContract = contract?.purchase_kind === "self"
        && ((experiencePolicyVersion === "2.0" && contract.guarantee_days === 30)
          || (experiencePolicyVersion === "2.1" && contract.guarantee_days === null));
      const validGiftContract = contract?.purchase_kind === "gift"
        && experiencePolicyVersion === "2.0" && contract.guarantee_days === 45;
      if ((!validSelfContract && !validGiftContract)
        || (body.expectedPolicyVersion != null && body.expectedPolicyVersion !== experiencePolicyVersion)) {
        throw new Error("購入条件が更新されました。内容・料金を再確認してください。");
      }
    }

    // A fully discounted order does not need Stripe products, coupons, or a
    // Checkout Session. Finalize it directly as a zero-yen purchase.
    if (Number(order.amount_total) === 0) {
      const completionId = `zero-${order.id}`;
      if (useV2) {
        await finalizeExperienceCheckout(admin, { id: completionId, metadata: { order_id: order.id },
          amount_total: 0, currency: "jpy", payment_status: "no_payment_required" }, new Date().toISOString(), commerceMode() === "live");
        kickBookProduction(supabaseUrl, serviceRoleKey, order.id);
        return json({ success: true, completed: true, orderId: order.id, quote });
      }
      const { error: finalizeError } = await admin.rpc("finalize_commerce_order", {
        input_order_id: order.id,
        input_checkout_session_id: completionId,
        input_customer_id: "",
        input_payment_intent_id: "",
        input_payment_status: "no_payment_required",
        input_amount_total: 0,
        input_stripe_mode: stripeMode(stripeSecretKey),
        input_purchased_at: new Date().toISOString()
      });
      if (finalizeError) throw finalizeError;
      kickBookProduction(supabaseUrl, serviceRoleKey, order.id);
      return json({ success: true, completed: true, orderId: order.id, quote });
    }

    const lineRequests = orderType === "self"
      ? [
          { code: "self_book_v1", quantity: Number(order.base_book_amount ?? quote.base_book_amount ?? 0) > 0 ? 1 : 0 },
          { code: "standard_reprint_pair_v1", quantity: Number(quote.standard_reprint_pair_quantity || 0) },
          { code: "standard_reprint_single_v1", quantity: Number(quote.standard_reprint_single_quantity || 0) },
          { code: "standard_reprint_additional_v1", quantity: Number(quote.standard_reprint_additional_quantity || 0) },
          { code: "premium_hardcover_v1", quantity: Number(quote.premium_copy_count_due || 0) },
          { code: "gift_package_v1", quantity: Number(quote.gift_package_amount || 0) > 0 ? 1 : 0 }
        ]
      : orderType === "family_trial_package"
        ? [{ code: "gift_package_v1", quantity: 1 }]
        : [
          {
            code: "self_book_v1",
            quantity: Number(
              order.base_book_amount
              || quote.base_book_amount
              || order.amount_subtotal
              || quote.amount_subtotal
              || 0
            ) > 0 ? 1 : 0
          },
          { code: "gift_package_v1", quantity: Number(quote.gift_package_amount || 0) > 0 ? 1 : 0 }
        ];
    const activeLineRequests = lineRequests.filter(item => item.quantity > 0);
    const requestedCodes = activeLineRequests.map(item => item.code);
    const productResult = requestedCodes.length
      ? await admin.from("commerce_products").select("*").in("product_code", requestedCodes)
      : { data: [], error: null };
    const products = productResult.data;
    if (productResult.error) throw productResult.error;
    const bookProduct = products?.find((item: any) => item.product_code === "self_book_v1");
    if (products?.length !== requestedCodes.length) throw new Error("商品が見つかりませんでした");

    const stripeLines = [];
    for (const line of activeLineRequests) {
      const product = products?.find((item: any) => item.product_code === line.code);
      const stripe = await ensureStripePrice(admin, stripeSecretKey, product);
      stripeLines.push({ ...line, ...stripe });
    }

    let couponId = "";
    const campaignDiscountAmount = Number(quote.discount_amount || 0) - familyInviteDiscountAmount;
    if (familyInviteDiscountAmount > 0 && campaignDiscountAmount > 0) {
      const bookStripe = stripeLines.find(item => item.code === "self_book_v1");
      if (!bookStripe) throw new Error("割引対象の商品が見つかりませんでした");
      couponId = await createCombinedFamilyInviteStripeCoupon(
        stripeSecretKey,
        Number(quote.discount_amount || 0),
        bookStripe.productId,
        order.id
      );
    } else if (familyInviteDiscountAmount > 0) {
      const bookStripe = stripeLines.find(item => item.code === "self_book_v1");
      if (!bookStripe) throw new Error("家族招待の割引対象が見つかりませんでした");
      couponId = await ensureFamilyInviteStripeCoupon(
        admin,
        stripeSecretKey,
        familyInviteDiscountPercent,
        bookStripe.productId
      );
    } else if (quote.campaign_id && Number(quote.discount_amount) > 0) {
      const { data: campaign, error: campaignError } = await admin.from("discount_campaigns").select("*").eq("id", quote.campaign_id).single();
      if (campaignError) throw campaignError;
      const bookStripe = stripeLines.find(item => item.code === "self_book_v1");
      if (!bookStripe) throw new Error("割引対象の商品が見つかりませんでした");
      couponId = await ensureStripeCoupon(admin, stripeSecretKey, campaign, bookStripe.productId);
    }

    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("locale", "ja");
    form.set("payment_method_types[0]", "card");
    if (useV2) form.set("payment_method_options[card][installments][enabled]", "true");
    form.set("customer_creation", "always");
    stripeLines.forEach((line, lineIndex) => {
      form.set(`line_items[${lineIndex}][price]`, line.priceId);
      form.set(`line_items[${lineIndex}][quantity]`, String(line.quantity));
    });
    if (couponId) form.set("discounts[0][coupon]", couponId);
    form.set("client_reference_id", order.id);
    // LINE-only accounts have no email. Let Checkout collect one instead of
    // sending an invalid empty customer_email parameter to Stripe.
    if (authData.user.email?.trim()) form.set("customer_email", authData.user.email.trim());
    form.set("metadata[order_id]", order.id);
    if (useV2) form.set("metadata[experience_policy_version]", experiencePolicyVersion);
    form.set("metadata[project_id]", projectId);
    form.set("metadata[user_id]", authData.user.id);
    form.set("metadata[order_type]", orderType);
    form.set("metadata[product_code]", order.product_code);
    form.set("metadata[return_context]", returnContext);
    form.set("metadata[includes_base_book]", String(Boolean(order.includes_base_book)));
    form.set("metadata[standard_extra_copy_count]", String(order.standard_extra_copy_count || 0));
    form.set("metadata[premium_copy_count]", String(order.premium_copy_count || 0));
    form.set("metadata[gift_package_selected]", String(Boolean(order.gift_package_selected)));
    if (familyInvitationId) form.set("metadata[family_invitation_id]", familyInvitationId);
    form.set("expires_at", String(Math.floor(Date.now() / 1000) + 60 * 60));
    const returnParams: Record<string, string> = { app: "1", entry: "purchase", purchase_for: orderType, checkout_context: returnContext, checkout: "success", session_id: "{CHECKOUT_SESSION_ID}" };
    const cancelParams: Record<string, string> = { app: "1", entry: "purchase", purchase_for: orderType, checkout_context: returnContext, checkout: "cancelled" };
    if (returnContext === "trial") cancelParams.entry = "trial";
    if (managedFamily) {
      Object.assign(returnParams,{family:'1',family_project:projectId});
      Object.assign(cancelParams,{family:'1',family_project:projectId});
      if(returnContext==='book_builder'){
        returnParams.family_scene='book';cancelParams.family_scene='book';
      }
    }
    if (familyInvitationId) {
      returnParams.family_invite_checkout = familyInvitationId;
      cancelParams.family_invite_checkout = familyInvitationId;
    }
    form.set("success_url", appReturnUrl(returnParams));
    form.set("cancel_url", appReturnUrl(cancelParams));

    const checkout = await stripeRequest(stripeSecretKey, "checkout/sessions", form);
    requireEventMode(checkout.livemode);
    if (!checkout?.id || !checkout?.url) throw new Error("購入画面を開けませんでした");

    const existingOrderMetadata = order.metadata && typeof order.metadata === "object" ? order.metadata : {};
    const { error: orderUpdateError } = await admin.from("commerce_orders").update({
      stripe_checkout_session_id: checkout.id,
      stripe_mode: stripeMode(stripeSecretKey),
      metadata: { ...existingOrderMetadata, stripe_amount_total: checkout.amount_total }
    }).eq("id", order.id);
    if (orderUpdateError) throw orderUpdateError;

    if (orderType === "self") {
      const projectUpdate: Record<string, unknown> = {};
      if (order.includes_base_book) {
        projectUpdate.access_status = "checkout_pending";
        projectUpdate.commerce_order_id = order.id;
        projectUpdate.stripe_checkout_session_id = checkout.id;
        projectUpdate.purchaser_user_id = authData.user.id;
      }
      if (Number(order.premium_copy_count || 0) > 0) {
        projectUpdate.premium_hardcover_status = "checkout_pending";
      }
      if (Object.keys(projectUpdate).length > 0) {
        let updateQuery = admin.from("book_projects").update(projectUpdate).eq("id", project.id);
        if(!managedFamily) updateQuery=updateQuery.eq("owner_user_id", authData.user.id);
        const { error: projectUpdateError } = await updateQuery;
        if (projectUpdateError) throw projectUpdateError;
      }
    }

    return json({ success: true, checkoutUrl: checkout.url, orderId: order.id, quote });
  } catch (error) {
    console.error("create checkout session error", error);
    if (orderId) {
      await admin.from("commerce_orders").update({ status: "cancelled" }).eq("id", orderId);
      await admin.from("discount_redemptions").update({ status: "released" }).eq("commerce_order_id", orderId).eq("status", "pending");
    }
    return json({ success: false, error: errorMessage(error, "購入手続きを開始できませんでした") }, 500);
  }
});
