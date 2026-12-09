import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { finalizeExperienceCheckout, applyRefundObject, stripeRequest, requireEventMode } from "../_shared/experience-commerce.ts";
import { kickBookProduction } from "../_shared/book-production.ts";
import { shouldKickBookProduction } from "../_shared/commerce-v2-routing.ts";

function hex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let result = 0;
  for (let index = 0; index < left.length; index += 1) result |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return result === 0;
}

async function verifyStripeSignature(payload: string, signature: string, secret: string) {
  const parts = signature.split(",").map(item => item.trim());
  const timestamp = parts.find(item => item.startsWith("t="))?.slice(2) || "";
  const signatures = parts.filter(item => item.startsWith("v1=")).map(item => item.slice(3));
  if (!timestamp || signatures.length === 0) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${timestamp}.${payload}`));
  const expected = hex(digest);
  return signatures.some(candidate => constantTimeEqual(candidate, expected));
}

serve(async request => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!supabaseUrl || !serviceRoleKey || !webhookSecret) return new Response("Server configuration error", { status: 500 });

  const payload = await request.text();
  const signature = request.headers.get("stripe-signature") || "";
  if (!await verifyStripeSignature(payload, signature, webhookSecret)) return new Response("Invalid signature", { status: 400 });

  try {
    const event = JSON.parse(payload);
    requireEventMode(event.livemode);
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });

    const { data: existingReceipt, error: receiptLookupError } = await admin
      .from("stripe_event_receipts")
      .select("stripe_event_id")
      .eq("stripe_event_id", event.id)
      .maybeSingle();
    if (receiptLookupError) throw receiptLookupError;
    if (existingReceipt) {
      return new Response(JSON.stringify({ received: true, duplicate: true }), { headers: { "Content-Type": "application/json" } });
    }

    if (["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(event.type)) {
      const checkout = event.data.object;
      const orderId = String(checkout?.metadata?.order_id || "");
      if (orderId && ["paid", "no_payment_required"].includes(checkout.payment_status)) {
        if (["2.0", "2.1"].includes(checkout.metadata?.experience_policy_version)) {
          if (!Number.isFinite(event.created)) throw new Error("Payment event timestamp required");
          await finalizeExperienceCheckout(admin, checkout, new Date(event.created * 1000).toISOString(), event.livemode);
        } else {
        const { error } = await admin.rpc(
          checkout.metadata?.order_kind === "initial_completion"
            ? "finalize_commerce_v2_completion_order" : "finalize_commerce_order", {
          input_order_id: orderId,
          input_checkout_session_id: checkout.id,
          input_customer_id: typeof checkout.customer === "string" ? checkout.customer : "",
          input_payment_intent_id: typeof checkout.payment_intent === "string" ? checkout.payment_intent : "",
          input_payment_status: checkout.payment_status,
          input_amount_total: Number(checkout.amount_total || 0),
          input_stripe_mode: event.livemode ? "live" : "test",
          input_purchased_at: checkout.created ? new Date(checkout.created * 1000).toISOString() : new Date().toISOString()
        });
        if (error) throw error;
        }
        if (await shouldKickBookProduction(admin, orderId)) kickBookProduction(supabaseUrl, serviceRoleKey, orderId);

        const familyInvitationId = String(checkout?.metadata?.family_invitation_id || "");
        if (Deno.env.get("EXPERIENCE_NOTIFICATIONS_ENABLED") === "true" && familyInvitationId && !["2.0", "2.1"].includes(checkout.metadata?.experience_policy_version)) {
          const deliveryResponse = await fetch(`${supabaseUrl}/functions/v1/send-family-story-invite`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${serviceRoleKey}`,
              apikey: serviceRoleKey,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ invitationId: familyInvitationId })
          });
          if (!deliveryResponse.ok) {
            console.error("family invitation delivery failed", familyInvitationId, deliveryResponse.status);
          }
        }
      } else {
        // Compatibility for sessions created before commerce_orders existed.
        const projectId = String(checkout?.metadata?.project_id || checkout?.client_reference_id || "");
        const userId = String(checkout?.metadata?.user_id || "");
        if (projectId && userId && checkout.payment_status === "paid") {
          const { error } = await admin.from("book_projects").update({
            access_status: "paid",
            purchased_at: new Date().toISOString(),
            purchaser_user_id: userId,
            stripe_checkout_session_id: checkout.id,
            stripe_customer_id: typeof checkout.customer === "string" ? checkout.customer : null,
            stripe_payment_intent_id: typeof checkout.payment_intent === "string" ? checkout.payment_intent : null
          }).eq("id", projectId).eq("owner_user_id", userId);
          if (error) throw error;
        }
      }
    }

    if (event.type === "checkout.session.expired") {
      const checkout = event.data.object;
      const orderId = String(checkout?.metadata?.order_id || "");
      if (orderId) {
        const { error } = await admin.rpc("expire_commerce_order", { input_order_id: orderId });
        if (error) throw error;
      }
    }

    if (event.type === "charge.refunded") {
      const charge = event.data.object;
      const paymentIntentId = typeof charge.payment_intent === "string" ? charge.payment_intent : "";
      if (paymentIntentId) {
        const { data: matchedOrder, error: orderError } = await admin.from("commerce_orders").select("id")
          .eq("stripe_payment_intent_id", paymentIntentId).maybeSingle();
        if (orderError) throw orderError;
        const { data: contract, error: contractError } = matchedOrder
          ? await admin.from("experience_contracts").select("order_id").eq("order_id", matchedOrder.id).maybeSingle()
          : { data: null, error: null };
        if (contractError) throw contractError;
        // charge.refunded can include pending refunds. v2 only trusts a Refund status, below.
        if (!contract) {
        const { data, error } = await admin.rpc("record_commerce_refund", {
          input_payment_intent_id: paymentIntentId,
          input_refund_amount: Number(charge.amount_refunded || 0),
          input_is_full_refund: charge.refunded === true
        });
        if (error) throw error;
        if (!data?.found && charge.refunded === true) {
          const { error: legacyError } = await admin.from("book_projects").update({ access_status: "refunded" })
            .eq("stripe_payment_intent_id", paymentIntentId);
          if (legacyError) throw legacyError;
        }
        }
      }
    }

    if (["refund.created", "refund.updated", "refund.failed"].includes(event.type)
      && event.data.object.metadata?.experience_refund_request_id) {
      requireEventMode(event.livemode);
      // Fetch current status so an out-of-order webhook cannot roll back the processor state.
      const refund = await stripeRequest(Deno.env.get("STRIPE_SECRET_KEY") || "", `refunds/${encodeURIComponent(event.data.object.id)}`);
      await applyRefundObject(admin, refund, new Date().toISOString());
    }

    if (["refund.created", "refund.updated", "refund.failed"].includes(event.type)
      && event.data.object.metadata?.versioned_book_refund_review_id) {
      const refund = await stripeRequest(Deno.env.get("STRIPE_SECRET_KEY") || "",
        `refunds/${encodeURIComponent(event.data.object.id)}`);
      if (refund.currency !== "jpy" || refund.object !== "refund") throw new Error("Invalid refund object");
      const status = refund.status === "succeeded" ? "succeeded"
        : ["failed", "canceled"].includes(refund.status) ? "failed" : "pending";
      const { error } = await admin.rpc("confirm_versioned_book_refund", {
        input_review: refund.metadata.versioned_book_refund_review_id,
        input_processor_id: refund.id, input_status: status,
        input_amount: refund.amount, input_payment_intent: refund.payment_intent,
      });
      if (error) throw error;
    }

    const { error: receiptError } = await admin.from("stripe_event_receipts").insert({
      stripe_event_id: event.id,
      event_type: event.type,
      livemode: Boolean(event.livemode),
      object_id: event?.data?.object?.id || null,
      payload: { api_version: event.api_version || null, created: event.created || null }
    });
    if (receiptError && receiptError.code !== "23505") throw receiptError;

    return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
  } catch (error) {
    console.error("stripe webhook error", error);
    return new Response("Webhook handler failed", { status: 500 });
  }
});
