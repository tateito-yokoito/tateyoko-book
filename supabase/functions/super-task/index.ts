import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { sendLineQuestion } from '../_shared/lineDelivery.js';

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const cronSecret = Deno.env.get("SUPER_TASK_CRON_SECRET")?.trim();

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Supabase configuration is not set");
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")?.trim();
const APP_URL = Deno.env.get("APP_URL")?.trim() || "https://www.tateito-yokoito.jp";
const DELIVERY_BRAND = "たて糸♾️よこ糸";
const configuredDeliveryFrom = Deno.env.get("QUESTION_DELIVERY_FROM")?.trim() || "hello@tateito-yokoito.jp";
const deliveryFromAddress = (configuredDeliveryFrom.match(/<([^<>]+)>$/)?.[1] || configuredDeliveryFrom).trim();
const DELIVERY_FROM = `${DELIVERY_BRAND} <${deliveryFromAddress}>`;

const TWILIO_ACCOUNT_SID = Deno.env.get("TWILIO_ACCOUNT_SID")?.trim();
const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN")?.trim();
const TWILIO_MESSAGING_SERVICE_SID = Deno.env.get("TWILIO_MESSAGING_SERVICE_SID")?.trim();

type DeliveryChannel = "email" | "sms" | "line";
const LINE_DELIVERY_ENABLED = Deno.env.get('LINE_DELIVERY_ENABLED') === 'true';

async function lineDestination(userId: string) {
  if (!LINE_DELIVERY_ENABLED) return null;
  const [{data: preference, error: prefError}, {data: connection, error: connectionError}] = await Promise.all([
    supabase.from('notification_preferences').select('line_enabled').eq('user_id',userId).maybeSingle(),
    supabase.from('line_notification_connections').select('line_user_id,status').eq('user_id',userId).maybeSingle(),
  ]);
  if (prefError || connectionError) throw new Error('LINE destination lookup failed');
  return preference?.line_enabled && connection?.status === 'active' ? connection.line_user_id : null;
}

async function sendLine(delivery: DueDelivery, questionUrl: string, recipient: string, retryKey: string): Promise<ProviderResult> {
  return sendLineQuestion({token:Deno.env.get('LINE_CHANNEL_ACCESS_TOKEN') || '',recipient,question:delivery.question_text,questionUrl,retryKey});
}

type DueDelivery = {
  notification_schedule_id: string | null;
  user_id: string;
  book_project_id: string;
  email: string | null;
  phone_number: string | null;
  user_name: string | null;
  subject_name: string | null;
  delivery_role: string | null;
  user_question_id: string;
  question_id: string | null;
  sequence_order: number | null;
  question_text: string;
  scheduled_for: string;
  email_enabled: boolean;
  sms_enabled: boolean;
  delivery_channel: string | null;
  line_recipient?: string;
  line_original_attempted_at?: string;
};

type ProviderResult = {
  providerMessageId: string | null;
  providerStatus?: string | null;
};

type ChannelResult = {
  sent: boolean;
  skipped: boolean;
  provider?: ProviderResult;
  error?: string;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function createDeliveryToken() {
  // 128-bit opaque token: short enough for a single Japanese SMS segment.
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function buildQuestionUrl(token: string) {
  const url = new URL(APP_URL);
  url.searchParams.set("token", token);
  return url.toString();
}

function displayUserName(name: unknown) {
  const text = String(name || "").trim();

  if (!text || text === "あなた") return "あなた";
  return text.endsWith("さん") ? text : `${text}さん`;
}

function escapeHtml(value: unknown) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function deliveryDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "numeric", day: "numeric",
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const year = value("year");
  const month = value("month");
  const day = value("day");
  return { date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`, month, day };
}

async function dailySkyImageUrl(day: string, questionUrl: string) {
  const { data, error } = await supabase.from("daily_sky_schedule")
    .select("sky_snapshot")
    .eq("day", day)
    .maybeSingle();
  if (error) throw new Error(`daily sky lookup failed: ${error.message}`);
  let snapshot = data?.sky_snapshot;
  if (!data) {
    // Only the existing RPC may assign a day: it holds the schedule advisory lock.
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")?.trim();
    const token = new URL(questionUrl).searchParams.get("token");
    if (!anonKey || !token) throw new Error("daily sky token lookup is unavailable");
    const anonClient = createClient(supabaseUrl, anonKey);
    const { data: shared, error: sharedError } = await anonClient.rpc("get_daily_sky", {
      p_delivery_token: token,
    });
    if (sharedError || shared?.day !== day) {
      throw new Error(`daily sky selection failed: ${sharedError?.message || "day mismatch"}`);
    }
    snapshot = shared.sky;
  }
  if (!snapshot?.src) {
    throw new Error("daily sky lookup failed: image unavailable");
  }

  const src = String(snapshot.src);
  if (src.startsWith("/storage/v1/object/public/daily-skies/")) {
    return new URL(src, supabaseUrl).toString();
  }
  if (src.startsWith("/site/approved-skies/")) {
    return new URL(src, APP_URL).toString();
  }
  throw new Error("daily sky image path is not approved");
}

function compactSmsQuestionUrl(questionUrl: string) {
  const input = new URL(questionUrl);
  const token = input.searchParams.get("token");
  if (!token) throw new Error("question token is missing");
  if (input.hostname === "www.tateito-yokoito.jp") input.hostname = "tateito-yokoito.jp";
  input.search = "";
  input.hash = "";
  input.searchParams.set("token", token);
  return input.toString();
}

function errorDetails(error: unknown) {
  if (error instanceof Error) {
    return { code: error.name || "delivery_error", message: error.message };
  }

  return { code: "delivery_error", message: String(error) };
}

async function sendEmail(delivery: DueDelivery, questionUrl: string): Promise<ProviderResult> {
  if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
  if (!delivery.email) throw new Error("email is empty");

  const day = deliveryDay();
  const skyUrl = escapeHtml(await dailySkyImageUrl(day.date, questionUrl));
  const subjectName = escapeHtml(displayUserName(delivery.subject_name));
  const questionText = escapeHtml(delivery.question_text);
  const safeQuestionUrl = escapeHtml(questionUrl);
  const isFacilitator = delivery.delivery_role === "facilitator";
  const mailSubject = isFacilitator
    ? `【${DELIVERY_BRAND}】${displayUserName(delivery.subject_name)}の物語｜${day.month}月${day.day}日の問い`
    : `【${DELIVERY_BRAND}】${day.month}月${day.day}日の問い`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: DELIVERY_FROM,
      to: delivery.email,
      subject: mailSubject,
      html: `
        <div style="max-width:560px;margin:0 auto;padding:24px 16px;font-family:serif;color:#101a31;line-height:1.7;">
          <p style="margin:0 0 20px;font-size:20px;letter-spacing:.14em;">${DELIVERY_BRAND}</p>
          <img src="${skyUrl}" alt="今日の空" width="560" style="display:block;width:100%;height:auto;border:0;" />
          <p style="margin:24px 0 8px;font-size:16px;">${day.month}月${day.day}日の問い</p>
          ${isFacilitator ? `<p style="margin:0 0 8px;color:#60708a;font-size:14px;">${subjectName}の物語</p>` : ""}
          <p style="margin:0 0 28px;font-size:22px;line-height:1.8;">${questionText}</p>
          <a href="${safeQuestionUrl}" style="display:inline-block;padding:12px 28px;border-radius:4px;background:#101a31;color:#ffffff;text-decoration:none;">問いを開く</a>
          <p style="margin:24px 0 0;color:#60708a;font-size:12px;">ボタンが開けない場合：<a href="${safeQuestionUrl}">${safeQuestionUrl}</a></p>
        </div>
      `,
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(JSON.stringify(data));
  }

  return { providerMessageId: String(data?.id || "") || null };
}

async function sendSms(delivery: DueDelivery, questionUrl: string): Promise<ProviderResult> {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_MESSAGING_SERVICE_SID) {
    throw new Error("Twilio secrets are not set");
  }

  if (!delivery.phone_number) throw new Error("phone_number is empty");

  const smsBody = `たて糸♾️よこ糸 今日の問い\n${compactSmsQuestionUrl(questionUrl)}`;
  // Japanese text uses UCS-2. Never submit a multi-segment SMS to Twilio.
  if (smsBody.length > 70) {
    throw new Error(`SMS exceeds one UCS-2 segment (${smsBody.length}/70)`);
  }

  const endpoint =
    `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`;
  const body = new URLSearchParams();
  body.set("MessagingServiceSid", TWILIO_MESSAGING_SERVICE_SID);
  body.set("To", delivery.phone_number);
  body.set("Body", smsBody);
  body.set("StatusCallback", `${supabaseUrl}/functions/v1/twilio-status-webhook`);

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(JSON.stringify(data));
  }

  return {
    providerMessageId: String(data?.sid || "") || null,
    providerStatus: String(data?.status || "") || null,
  };
}

async function claimQuestionAccess(delivery: DueDelivery, token: string, lineRecipient: string | null) {
  const questionUrl = buildQuestionUrl(token);
  const tokenExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const channels: DeliveryChannel[] = [
    ...(delivery.email_enabled && delivery.email ? ['email' as const] : []),
    ...(delivery.sms_enabled && delivery.phone_number ? ['sms' as const] : []),
    ...(lineRecipient ? ['line' as const] : []),
  ];
  const primaryChannel = channels[0];
  if (!primaryChannel) throw new Error('No delivery channel is available');

  const { data: legacy, error: legacyError } = await supabase
    .from("notification_deliveries")
    .insert({
      user_id: delivery.user_id,
      user_question_id: delivery.user_question_id,
      question_id: delivery.user_question_id,
      book_project_id: delivery.book_project_id,
      email: delivery.email,
      sequence_order: delivery.sequence_order,
      user_name: delivery.user_name,
      channel: primaryChannel,
      delivery_channel: primaryChannel,
      status: "sending",
      sent_at: null,
      scheduled_for: delivery.scheduled_for,
      delivery_token: token,
      token_expires_at: tokenExpiresAt,
      meta_json: {
        brand: "たて糸♾️よこ糸ブック",
        access_mode: "delivery_token",
        question_url: questionUrl,
        question_id: delivery.question_id,
        channels,
      },
    })
    .select("id")
    .single();

  if (legacyError) {
    if (legacyError.code === "23505") return null;
    throw new Error(`legacy delivery claim failed: ${legacyError.message}`);
  }

  return {
    legacyId: legacy.id as string,
    questionUrl,
  };
}

async function claimDeliveryChannel(
  delivery: DueDelivery,
  channel: DeliveryChannel,
  questionUrl: string,
  retryOfDeliveryId: string | null = null,
  lineRecipient: string | null = null,
) {
  const { data: log, error: logError } = await supabase
    .from("question_delivery_logs")
    .insert({
      book_project_id: delivery.book_project_id,
      recipient_user_id: delivery.user_id,
      recipient_email: delivery.email,
      recipient_phone: channel === "sms" ? delivery.phone_number : null,
      user_question_id: delivery.user_question_id,
      notification_schedule_id: delivery.notification_schedule_id,
      retry_of_delivery_id: retryOfDeliveryId,
      delivery_channel: channel,
      delivery_status: "sending",
      scheduled_for: delivery.scheduled_for,
      attempted_at: new Date().toISOString(),
      metadata: {
        ...(Deno.env.get('SUPPORT_JOURNEY_ENABLED') === 'true' ? {support_link_id: new URL(questionUrl).searchParams.get('journey_link')} : {}),
        brand: "たて糸♾️よこ糸ブック",
        access_mode: "delivery_token",
        question_url: questionUrl,
        question_id: delivery.question_id,
        ...(channel === 'line' ? { line_question_text: delivery.question_text, line_recipient: lineRecipient } : {}),
      },
    })
    .select("id")
    .single();

  if (logError) {
    if (logError.code === "23505") return null;
    throw new Error(`question delivery claim failed: ${logError.message}`);
  }

  return { logId: log.id as string };
}

async function markDeliverySent(
  claim: { logId: string },
  provider: ProviderResult,
) {
  const sentAt = new Date().toISOString();

  const { error: logError } = await supabase
    .from("question_delivery_logs")
    .update({
      delivery_status: "sent",
      sent_at: sentAt,
      provider_message_id: provider.providerMessageId,
      error_code: null,
      error_message: null,
    })
    .eq("id", claim.logId);

  if (logError) throw new Error(`question delivery update failed: ${logError.message}`);
}

async function markDeliveryFailed(
  claim: { logId: string },
  error: unknown,
) {
  const failedAt = new Date().toISOString();
  const details = errorDetails(error);

  await supabase
    .from("question_delivery_logs")
    .update({
      delivery_status: "failed",
      failed_at: failedAt,
      error_code: details.code,
      error_message: details.message,
    })
    .eq("id", claim.logId);
}

async function markQuestionAccess(
  legacyId: string,
  results: ChannelResult[],
) {
  const successful = results.find((result) => result.sent);
  const sentAt = new Date().toISOString();
  const errorMessage = results.map((result) => result.error).filter(Boolean).join(" | ") || null;

  const { error } = await supabase
    .from("notification_deliveries")
    .update(successful ? {
      status: "sent",
      sent_at: sentAt,
      provider_message_id: successful.provider?.providerMessageId || null,
      resend_id: successful.provider?.providerMessageId || null,
      error_message: errorMessage,
    } : {
      status: "failed",
      sent_at: null,
      error_message: errorMessage || "No delivery channel was available",
    })
    .eq("id", legacyId);

  if (error) throw new Error(`legacy delivery update failed: ${error.message}`);
}

async function deliverChannel(
  delivery: DueDelivery,
  channel: DeliveryChannel,
  questionUrl: string,
  retryOfDeliveryId: string | null = null,
): Promise<ChannelResult> {
  if (channel === 'line' && !LINE_DELIVERY_ENABLED) return {sent:false,skipped:true,error:'LINE delivery is disabled'};
  if (channel === 'line' && retryOfDeliveryId) {
    const age = Date.now() - new Date(delivery.line_original_attempted_at || '').getTime();
    if (!Number.isFinite(age) || age < 0 || age >= 23 * 60 * 60 * 1000) return {sent:false,skipped:true,error:'LINE retry window has expired'};
  }
  const recipient = channel === 'line' ? await lineDestination(delivery.user_id) : null;
  if (channel === 'line' && (!recipient || (retryOfDeliveryId && recipient !== delivery.line_recipient)))
    return {sent:false,skipped:true,error:'LINE recipient is no longer available'};
  if (channel !== 'line' && Deno.env.get('SUPPORT_JOURNEY_ENABLED') === 'true') {
    const tracked = new URL(questionUrl);
    tracked.searchParams.set('journey_link', crypto.randomUUID());
    questionUrl = tracked.toString();
  }
  const claim = await claimDeliveryChannel(delivery, channel, questionUrl, retryOfDeliveryId, recipient);

  if (!claim) return { sent: false, skipped: true };

  try {
    const provider = channel === "email"
      ? await sendEmail(delivery, questionUrl)
      : channel === 'line' ? await sendLine(delivery, questionUrl, recipient!, retryOfDeliveryId || claim.logId) : await sendSms(delivery, questionUrl);

    await markDeliverySent(claim, provider);
    return { sent: true, skipped: false, provider };
  } catch (error) {
    console.error(`${channel} delivery failed`, {
      userQuestionId: delivery.user_question_id,
      error: errorDetails(error).message,
    });
    await markDeliveryFailed(claim, error);
    return { sent: false, skipped: false, error: errorDetails(error).message };
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const body = await request.json().catch(() => ({}));

    if (body?.action === "retry") {
      const authorization = request.headers.get("Authorization") || "";
      const token = authorization.replace(/^Bearer\s+/i, "").trim();
      const deliveryId = String(body?.delivery_id || "").trim();

      if (!token || !deliveryId) {
        return jsonResponse({ success: false, error: "Admin authentication and delivery_id are required" }, 400);
      }

      const { data: authData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authData?.user) {
        return jsonResponse({ success: false, error: "Admin authentication is required" }, 401);
      }

      const { data: adminRow, error: adminError } = await supabase
        .from("admin_users")
        .select("user_id")
        .eq("user_id", authData.user.id)
        .maybeSingle();

      if (adminError || !adminRow) {
        return jsonResponse({ success: false, error: "Admin access is required" }, 403);
      }

      const { data: retryRows, error: retryError } = await supabase.rpc(
        "get_admin_retry_question_delivery_for_worker",
        { input_delivery_id: deliveryId },
      );

      if (retryError) {
        console.error("admin delivery retry fetch failed", retryError);
        return jsonResponse({ success: false, error: "Retry target could not be loaded" }, 500);
      }

      const retryDelivery = (Array.isArray(retryRows) ? retryRows[0] : retryRows) as
        | (DueDelivery & { question_url: string | null })
        | undefined;

      if (!retryDelivery) {
        return jsonResponse({ success: false, error: "Failed delivery was not found" }, 404);
      }

      if (!retryDelivery.question_url) {
        return jsonResponse({ success: false, error: "The original question URL is unavailable" }, 409);
      }

      const channel = retryDelivery.delivery_channel as DeliveryChannel;
      if (channel === 'line') {
        const { data: original, error: sourceError } = await supabase.from('question_delivery_logs')
          .select('attempted_at, metadata').eq('id', deliveryId).single();
        if (sourceError || !original?.attempted_at ||
            typeof original.metadata?.line_question_text !== 'string' ||
            !/^U[0-9a-f]{32}$/.test(original.metadata?.line_recipient || '') ||
            original.metadata?.question_url !== retryDelivery.question_url) {
          return jsonResponse({success:false,error:'Original LINE delivery details are unavailable'},409);
        }
        retryDelivery.question_text = original.metadata.line_question_text;
        retryDelivery.line_recipient = original.metadata.line_recipient;
        retryDelivery.line_original_attempted_at = original.attempted_at;
      }
      const result = await deliverChannel(
        retryDelivery,
        channel,
        retryDelivery.question_url,
        deliveryId,
      );

      await supabase.from("admin_audit_logs").insert({
        admin_user_id: authData.user.id,
        action: "retry_question_delivery",
        entity_type: "question_delivery_log",
        entity_id: deliveryId,
        metadata: {
          channel,
          success: result.sent,
          error: result.error || null,
        },
      });

      if (!result.sent) {
        return jsonResponse({ success: false, error: result.error || "Retry failed" }, 502);
      }

      return jsonResponse({ success: true, delivery_id: deliveryId, channel });
    }

    // A due-delivery invocation sends on behalf of every account. Never allow
    // a browser user's JWT or an unauthenticated caller to trigger that job.
    const serviceRoleAuthorized = request.headers.get('Authorization') === `Bearer ${serviceRoleKey}`;
    const cronAuthorized = Boolean(cronSecret && cronSecret.length >= 32 &&
      request.headers.get('x-super-task-cron-secret') === cronSecret);
    if (!serviceRoleAuthorized && !cronAuthorized) {
      return jsonResponse({success:false,error:'Worker authentication is required'},401);
    }

    const { data, error } = await supabase.rpc("get_due_question_deliveries_v2");

    if (error) {
      console.error("delivery fetch error", error);
      return jsonResponse({ success: false, error: "delivery fetch error" }, 500);
    }

    const deliveries = (Array.isArray(data) ? data : []) as DueDelivery[];
    let sentCount = 0;
    let failedCount = 0;
    let skippedCount = 0;

    for (const delivery of deliveries) {
      const lineRecipient = await lineDestination(delivery.user_id);
      // Do not claim a LINE-only question while the rollout switch is off.
      if (!lineRecipient && !(delivery.email_enabled && delivery.email) && !(delivery.sms_enabled && delivery.phone_number)) { skippedCount += 1; continue; }
      const token = createDeliveryToken();
      let access;

      try {
        access = await claimQuestionAccess(delivery, token, lineRecipient);
      } catch (claimError) {
        console.error("question delivery access claim failed", {
          userQuestionId: delivery.user_question_id,
          error: errorDetails(claimError).message,
        });
        failedCount += 1;
        continue;
      }

      if (!access) {
        skippedCount += 1;
        continue;
      }

      const results: ChannelResult[] = [];

      if (delivery.email_enabled && delivery.email) {
        results.push(await deliverChannel(delivery, "email", access.questionUrl));
      }

      if (delivery.sms_enabled && delivery.phone_number) {
        results.push(await deliverChannel(delivery, "sms", access.questionUrl));
      }
      if (lineRecipient) results.push(await deliverChannel(delivery, 'line', access.questionUrl));

      try {
        await markQuestionAccess(access.legacyId, results);
      } catch (accessError) {
        console.error("question access status update failed", accessError);
      }

      const delivered = results.some((result) => result.sent);
      sentCount += results.filter((result) => result.sent).length;
      failedCount += results.filter((result) => !result.sent && !result.skipped).length;
      skippedCount += results.filter((result) => result.skipped).length;

      if (delivered) {
        const deliveredAt = new Date().toISOString();

        const { error: questionError } = await supabase
          .from("user_questions")
          .update({ delivered_at: deliveredAt })
          .eq("id", delivery.user_question_id);

        if (questionError) console.error("question delivered_at update failed", questionError);

        const { error: preferenceError } = await supabase
          .from("notification_preferences")
          .update({ last_sent_at: deliveredAt })
          .eq("user_id", delivery.user_id);

        if (preferenceError) console.error("preference last_sent_at update failed", preferenceError);
      }
    }

    return jsonResponse({
      success: failedCount === 0,
      dueCount: deliveries.length,
      sentCount,
      failedCount,
      skippedCount,
    }, failedCount === 0 ? 200 : 207);
  } catch (error) {
    console.error("delivery worker error", error);
    return jsonResponse({ success: false, error: "delivery worker error" }, 500);
  }
});
