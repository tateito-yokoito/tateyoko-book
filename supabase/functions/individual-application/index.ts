import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { commerceMode, stripeRequest } from "../_shared/experience-commerce.ts";
import { individualApplicationDeadline } from "../_shared/individualApplicationDeadline.js";
import { confirmationEmail } from "./confirmation-email.ts";
import documents from "./documents.test.json" with { type: "json" };
import fixture from "./offer.test.json" with { type: "json" };
import liveOffer from "./offer.live.json" with { type: "json" };
import prices from "../_shared/book-product-prices.json" with { type: "json" };
import { assertStripePriceMatchesLine } from "../_shared/commerce-v2.ts";
import { purchaseConditionsForVersion, purchaseConditionsR2 } from "../_shared/purchase-conditions.js";
import { individualPaymentDeadline, individualPurchaseAgreement, versionedPurchaseDocuments } from "../_shared/versioned-purchase-documents.js";
import publishedDocuments from "../../../legal/documents.json" with { type: "json" };

const configuredPurchaseConditions = purchaseConditionsForVersion(Deno.env.get("BOOK_PURCHASE_CONDITIONS_VERSION"));
const purchaseConditions = configuredPurchaseConditions ?? purchaseConditionsR2;

const testApp = "https://tateyoko-book-test.vercel.app";
const testProject = "https://zpswxefgfabzvxdbtyvq.supabase.co";
const liveProject = "https://wquxjeqkumossjxehdop.supabase.co";
const liveApp = "https://www.tateito-yokoito.jp";
const operatorMailbox = "sugawara@saltlight.co.jp";
const customerMailFormat = "branded-v2";
const projectUrl = Deno.env.get("SUPABASE_URL");
const live = projectUrl === liveProject;
const app = live ? liveApp : testApp;
const liveRelease = live && Deno.env.get("INDIVIDUAL_APPLICATION_RELEASE_ENABLED") === "true";
const accepting = !live || Deno.env.get("INDIVIDUAL_APPLICATION_ACCEPTING") === "true";
const liveMailKey = Deno.env.get("INDIVIDUAL_APPLICATION_LIVE_MAIL_KEY") || Deno.env.get("RESEND_API_KEY");
const liveMailFrom = Deno.env.get("INDIVIDUAL_APPLICATION_LIVE_MAIL_FROM")
  || Deno.env.get("CONSULTATION_MAIL_FROM") || "たて糸♾️よこ糸 <hello@tateito-yokoito.jp>";
const dataNotice = documents.find(document => document.key === "privacy")!.applicationDataNotice!;
const consents = [
  { key: "agreement", text: dataNotice.agreement },
  { key: "recording", text: "制作に必要なインタビューの録音、文字起こし・文章編集、および制作スタッフによる情報の取り扱いに同意します。" },
];
const { bank: sampleBank, paymentTerms, ...sampleOffer } = fixture;
const tokenPattern = /^[0-9a-f]{64}$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const resentReceiptPattern = /^mail-([0-9a-f-]{36})-([0-9a-f]{64})$/;
function makeAdmin(url: string, key: string) {
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
type Admin = ReturnType<typeof makeAdmin>;
type Row = Record<string, any>;

const headers = {
  "Access-Control-Allow-Origin": app,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};
function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...headers, "Content-Type": "application/json" } });
}
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (token: string) => hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
const customerUrl = (kind: string, token: string, origin = app) => `${origin}/?individual_application=1#${kind}=${token}`;
const applications = (admin: Admin) => admin.from("individual_web_applications");

// Owner-initiated resends get a second, signed link without storing or replacing the original receipt token.
async function receiptSigningKey(secret: string) {
  return await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const signedReceiptMessage = (id: string) => new TextEncoder().encode(`individual-application-resend/v1:${id}`);

async function signedReceiptToken(id: string, secret: string) {
  const signature = await crypto.subtle.sign("HMAC", await receiptSigningKey(secret), signedReceiptMessage(id));
  return `mail-${id}-${hex(new Uint8Array(signature))}`;
}

async function resentReceiptId(token: string, secret: string) {
  const match = token.match(resentReceiptPattern);
  if (!match || !uuidPattern.test(match[1])) return null;
  const signature = Uint8Array.from(match[2].match(/../g)!, pair => parseInt(pair, 16));
  const valid = await crypto.subtle.verify("HMAC", await receiptSigningKey(secret), signature, signedReceiptMessage(match[1]));
  return valid ? match[1] : null;
}

const dateInJapan = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo", dateStyle: "short" });
function receivedDate(row: Row) {
  if (!row.paid_at) return null;
  return row.payment_method === "bank" ? row.bank_snapshot?.receivedOn ?? null : dateInJapan.format(new Date(row.paid_at));
}

function isReceivedDate(value: unknown, row: Row, latestDate: string) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
    && value >= dateInJapan.format(new Date(row.accepted_at)) && value <= latestDate;
}

const supportProductCode = "interview_support_v1";
const supportLabel = "聞き取り・制作サポート（交通費込み）";
const isSupportLabel = (label: string) => label.includes("聞き取り") && label.includes("サポート");

function issueSnapshot(deliveryCheck: boolean) {
  if (!live) {
    const items = sampleOffer.items.map(item => ({
      ...item,
      amount: item.label === supportLabel ? prices.interviewSupport : prices.premium,
    }));
    return { offer: { ...sampleOffer, items, total: items.reduce((sum, item) => sum + item.amount, 0) },
      documents, consents, paymentTerms, dataNotice, deliveryCheck, bank: sampleBank, customerMailFormat };
  }
  const effectiveOn = Deno.env.get("INDIVIDUAL_APPLICATION_EFFECTIVE_ON") || "";
  const effectiveDate = /^\d{4}-\d{2}-\d{2}$/.test(effectiveOn) ? new Date(`${effectiveOn}T00:00:00Z`) : null;
  const revision = Deno.env.get("INDIVIDUAL_APPLICATION_OFFER_REVISION");
  const bank = JSON.parse(Deno.env.get("INDIVIDUAL_APPLICATION_BANK_JSON") || "null");
  if (!effectiveDate || !Number.isFinite(effectiveDate.getTime()) ||
    effectiveDate.toISOString().slice(0, 10) !== effectiveOn || new Date().toLocaleDateString("sv-SE", {timeZone:"Asia/Tokyo"}) < effectiveOn ||
    !revision || !bank || !["name", "branch", "account", "holder"].every(key => typeof bank[key] === "string" && bank[key].trim()) ||
    !liveMailKey?.trim() || !["NOTICE_ADDRESS", "NOTICE_PHONE"].every(key =>
      Deno.env.get(`INDIVIDUAL_APPLICATION_${key}`)?.trim())) throw new Error("Incomplete individual application configuration");
  const configuredOffer = Deno.env.get("INDIVIDUAL_APPLICATION_OFFER_JSON");
  const offer = configuredOffer ? JSON.parse(configuredOffer) : liveOffer;
  if (!offer || !Array.isArray(offer.items) || offer.items.length === 0
    || offer.items.some((item: Row) => !item || typeof item.label !== "string" || !item.label.trim()
      || !Number.isSafeInteger(item.amount) || item.amount < 1 || "stripeSupportPrice" in item)
    || offer.items.reduce((sum: number, item: Row) => sum + item.amount, 0) !== offer.total
    || !Number.isSafeInteger(offer.total)
    || !offer.service || typeof offer.service.summary !== "string" || typeof offer.service.delivery !== "string") {
    throw new Error("Incomplete live quote configuration");
  }
  const support = offer.items.filter((item: Row) => isSupportLabel(item.label));
  if (support.length > 1 || support.some((item: Row) => item.amount !== prices.interviewSupport)) {
    throw new Error("Invalid live interview support price");
  }
  return { offer: { ...offer, revision }, documents: documents.map(document => ({
    ...document, enactedDate: document.enactedDate || effectiveOn, effectiveDate: effectiveOn,
  })), consents, paymentTerms, dataNotice, bank, customerMailFormat };
}

async function getRow(admin: Admin, column: string, value: string): Promise<Row | null> {
  const { data, error } = await applications(admin).select("*").eq(column, value).maybeSingle();
  if (error) throw error;
  return data;
}

const bankActions = ["confirm_bank", "cancel_bank", "accept_late_bank", "record_bank_refund"];

async function bankReviews(admin: Admin, ids: string[]): Promise<Record<string, Row>> {
  if (!ids.length) return {};
  const { data, error } = await admin.rpc("individual_bank_reviews", { input_ids: ids });
  if (error) throw error;
  return data;
}

function bankStatus(row: Row, review?: Row) {
  if (row.payment_method !== "bank" || row.paid_at) return null;
  return review?.status ?? (row.due_date < dateInJapan.format(new Date()) ? "overdue" : null);
}

function receipt(row: Row, bankReview?: Row) {
  const status = bankStatus(row, bankReview);
  return {
    id: row.id, receptionNumber: row.reception_number, offer: row.snapshot.offer, versions: row.snapshot.documents,
    accepted: row.snapshot.consents, paymentTerms: row.snapshot.paymentTerms, applicant: row.applicant,
    paymentKey: row.payment_method, acceptedAt: row.accepted_at, dueDate: row.due_date,
    paidAt: row.paid_at, bankStatus: status, bank: status ? null : row.bank_snapshot, dataNotice: row.snapshot.dataNotice,
    confirmationEmail: live ? row.applicant.email : row.snapshot.deliveryCheck ? operatorMailbox : null,
    confirmationEmailSent: Boolean(row.customer_mail_id),
  };
}

function parseApplicant(contact: Row) {
  if (contact?.company_name != null && typeof contact.company_name !== "string") return null;
  const { company_name, email, phone, family_name, given_name, family_name_kana, given_name_kana } = Object.fromEntries([
    "company_name", "email", "phone", "family_name", "given_name", "family_name_kana", "given_name_kana",
  ].map(key =>
    [key, typeof contact?.[key] === "string" ? contact[key].trim() : ""]));
  if ([family_name, given_name, family_name_kana, given_name_kana].some(value => !value || value.length > 100 || /[\r\n]/.test(value))
    || company_name.length > 200 || /[\r\n\t]/.test(company_name)
    || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    || phone.length > 32 || phone.replace(/\D/g, "").length < 7) return null;
  const name = `${family_name} ${given_name}`;
  return { name, email, phone, subject: name, family_name, given_name, family_name_kana, given_name_kana,
    ...(company_name ? { company_name, contract_name: company_name } : {}) };
}

async function sendReceipts(admin: Admin, row: Row, receiptToken: string, resendRequestKey?: string, origin = app) {
  const key = live ? liveMailKey
    : Deno.env.get("INDIVIDUAL_APPLICATION_TEST_MAIL_KEY") || Deno.env.get("FAMILY_APPROVAL_RESEND_API_KEY");
  const from = live ? liveMailFrom : Deno.env.get("INDIVIDUAL_APPLICATION_TEST_MAIL_FROM")
    || Deno.env.get("SUPPORTER_INVITE_FROM") || "たて糸♾️よこ糸 <hello@tateito-yokoito.jp>";
  // Only an owner can opt a TEST offer into real delivery to the fixed company mailbox.
  // Form inputs never determine a TEST recipient.
  if (!key || !from || (!resendRequestKey && Date.now() - Date.parse(row.accepted_at) > 23 * 60 * 60 * 1000)) return false;
  const deliveryCheck = origin === app && row.snapshot.deliveryCheck === true;
  const subjectPrefix = live ? "" : "【TEST】";
  const receiptUrl = customerUrl("receipt", receiptToken, origin);
  const companyName = row.applicant.company_name;
  const receptionNumber = resendRequestKey || row.snapshot.useShortReceiptNumberInMail ? row.reception_number : undefined;
  const organizationDetails = companyName ? [`契約名義 ${companyName}`, `ご担当者 ${row.applicant.name}`] : [];
  const details = [
    `受付番号 ${receptionNumber ?? row.id}`, `お支払い期限 ${row.due_date}`,
    `お支払い合計（税込） ${row.snapshot.offer.total.toLocaleString("ja-JP")}円`,
    row.payment_method === "bank" ? "銀行振込" : "クレジットカード",
  ];
  // Keep retries for existing applications on the originally selected format.
  const format = row.snapshot.customerMailFormat;
  const customerMessage = format === "branded-v1" || format === customerMailFormat
    ? confirmationEmail({
      format,
      name: row.applicant.name,
      companyName,
      receptionNumber,
      items: row.snapshot.offer.items,
      total: row.snapshot.offer.total,
      dueDate: row.due_date,
      bank: row.payment_method === "bank" ? row.bank_snapshot : null,
      receiptUrl,
      logoUrl: `${app}/pwa/icon-180.png`,
      contact: operatorMailbox,
      test: !live,
    })
    : {
      subject: `${subjectPrefix}たて糸♾️よこ糸 BOOK お申込みの承諾とお支払いのご案内`,
      text: ["当社は、以下の個別WEB申込みを承諾いたします。このメールがお客様に届いた時点で契約が成立します。",
        ...organizationDetails, ...details, "お支払いのご案内・お申込みの控え", receiptUrl].join("\n"),
    };
  const messages = [
    {
      column: "customer_mail_id", destination: live ? row.applicant.email : deliveryCheck ? operatorMailbox : "delivered+customer@resend.dev",
      ...customerMessage,
    },
    {
      column: "operator_mail_id", destination: live || deliveryCheck ? operatorMailbox : "delivered+operator@resend.dev",
      subject: `${subjectPrefix}たて糸♾️よこ糸 BOOK 個別WEB申込みの通知`,
      text: ["個別WEB申込みが登録されました。受付番号でお申込みと入金状況をご確認ください。",
        ...organizationDetails, ...details].join("\n"),
    },
  ];
  const results = await Promise.all(messages.map(async ({ column, destination, ...message }) => {
      if ((resendRequestKey && column !== "customer_mail_id") || (!resendRequestKey && row[column])) return false;
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST", signal: AbortSignal.timeout(5000),
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json",
            "Idempotency-Key": `individual-application/${row.id}/${column}${resendRequestKey ? `/resend/${resendRequestKey}` : ""}` },
          body: JSON.stringify({ from, to: [destination], ...message }),
        });
        if (!response.ok) throw new Error("Mail provider rejected request");
        const { id } = await response.json();
        if (typeof id !== "string" || !id) throw new Error("Mail provider returned no identifier");
        const { error } = await applications(admin).update({ [column]: id }).eq("id", row.id).is(column, null);
        if (error) throw error;
        return true;
      } catch {
        console.warn("Individual application mail pending", row.id, column);
        return false;
      }
    }));
  return results[0];
}

function verifyCheckout(row: Row, checkout: Row) {
  if (checkout.metadata?.individual_application_id !== row.id || checkout.currency !== "jpy" ||
    checkout.amount_total !== row.snapshot.offer.total || checkout.livemode !== live || checkout.mode !== "payment") {
    throw new Error("Checkout mismatch");
  }
}

async function refreshCardPayment(admin: Admin, row: Row, key: string) {
  if (!row.stripe_session_id || row.paid_at) return { row, checkout: null };
  const checkout = await stripeRequest(key, `checkout/sessions/${row.stripe_session_id}`);
  verifyCheckout(row, checkout);
  if (checkout.payment_status === "paid" && checkout.status === "complete" && typeof checkout.payment_intent === "string") {
    const intent = await stripeRequest(key, `payment_intents/${checkout.payment_intent}?expand[]=latest_charge`);
    if (intent.status !== "succeeded" || intent.amount_received !== row.snapshot.offer.total ||
      intent.currency !== "jpy" || intent.livemode !== live || !Number.isSafeInteger(intent.latest_charge?.created)) {
      throw new Error("Payment intent mismatch");
    }
    const { error } = await applications(admin).update({
      paid_at: new Date(intent.latest_charge.created * 1000).toISOString(), payment_reference: intent.id,
    }).eq("id", row.id).eq("stripe_session_id", checkout.id).is("paid_at", null);
    if (error) throw error;
    row = (await getRow(admin, "id", row.id))!;
  }
  return { row, checkout };
}

async function openCheckout(admin: Admin, row: Row, key: string, secret: string,
  returnOrigin: string): Promise<Response> {
  if (row.payment_method !== "card") return json({ error: "この申込みのお支払い方法は銀行振込です。" }, 409);
  const refreshed = await refreshCardPayment(admin, row, key);
  row = refreshed.row;
  const checkout = refreshed.checkout;
  if (row.paid_at) return json({ receipt: receipt(row) });
  if (checkout?.status === "open") return json({ checkoutUrl: checkout.url });
  if (checkout && checkout.status !== "expired") return json({ error: "決済結果を確認中です。" }, 409);
  if (!row.stripe_attempt_at || checkout?.status === "expired") {
    let query = applications(admin).update({
      stripe_attempt: row.stripe_attempt + 1, stripe_attempt_at: new Date().toISOString(), stripe_session_id: null,
    }).eq("id", row.id).eq("stripe_attempt", row.stripe_attempt).is("paid_at", null);
    query = checkout ? query.eq("stripe_session_id", checkout.id) : query.is("stripe_attempt_at", null);
    const { data, error } = await query.select().maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: "お支払いの準備中です。もう一度お試しください。" }, 409);
    row = data;
  }
  if (Date.now() - Date.parse(row.stripe_attempt_at) > 23 * 60 * 60 * 1000) {
    return json({ error: "過去の決済状況を確認するため、運営にお問い合わせください。" }, 409);
  }
  // Keep the Stripe request identical when the initial and resent receipt links are both used.
  const returnUrl = new URL("/?individual_application=1", returnOrigin);
  returnUrl.hash = "receipt=" + await signedReceiptToken(row.id, secret);
  const form = new URLSearchParams({
    mode: "payment", "payment_method_types[0]": "card", success_url: returnUrl.href, cancel_url: returnUrl.href,
    "metadata[individual_application_id]": row.id, client_reference_id: row.id,
  });
  const items = row.snapshot.offer.items;
  for (const [index, item] of items.entries()) {
    const { amount, label, stripeSupportPrice } = item;
    const prefix = `line_items[${index}]`;
    if (stripeSupportPrice) {
      const price = await stripeRequest(key, `prices/${encodeURIComponent(stripeSupportPrice.id)}`);
      const priceId = assertStripePriceMatchesLine(
        { productCode: supportProductCode, unitAmountJpy: amount, lineAmountJpy: amount, quantity: 1 },
        price, commerceMode(), stripeSupportPrice.product,
      );
      form.set(`${prefix}[price]`, priceId);
      form.set(`${prefix}[quantity]`, "1");
      continue;
    }
    form.set(`${prefix}[price_data][currency]`, "jpy");
    form.set(`${prefix}[price_data][unit_amount]`, String(amount));
    form.set(`${prefix}[price_data][product_data][name]`, label);
    form.set(`${prefix}[quantity]`, "1");
  }
  const created = await stripeRequest(key, "checkout/sessions", form, `individual-application-${row.id}-${row.stripe_attempt}`);
  verifyCheckout(row, created);
  const { data, error } = await applications(admin).update({ stripe_session_id: created.id })
    .eq("id", row.id).eq("stripe_attempt", row.stripe_attempt).or(`stripe_session_id.is.null,stripe_session_id.eq.${created.id}`)
    .select("id").maybeSingle();
  if (error || !data || !created.url) throw new Error("Checkout session could not be recorded");
  return json({ checkoutUrl: created.url });
}

async function sendBookSetupMail(row: Row, subject: string, message: string, requestKey: string) {
  const key = live ? liveMailKey
    : Deno.env.get("INDIVIDUAL_APPLICATION_TEST_MAIL_KEY") || Deno.env.get("FAMILY_APPROVAL_RESEND_API_KEY");
  const from = live ? liveMailFrom : "たて糸♾️よこ糸 <hello@tateito-yokoito.jp>";
  if (!key || !from) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST", signal: AbortSignal.timeout(5000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json",
      "Idempotency-Key": `individual-book-setup/${row.id}/${requestKey}` },
    body: JSON.stringify({ from, to: [live ? row.applicant.email : "delivered+customer@resend.dev"],
      subject: (live ? "" : "【TEST】") + subject, text: message }),
  });
  return response.ok;
}

async function receiptBookAction(admin: Admin, request: Request, body: Row, secret: string) {
  const jwt = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!jwt) return json({ error: "LINEまたはメールでログインしてください。" }, 401);
  const { data: auth, error: authError } = await admin.auth.getUser(jwt);
  if (authError || !auth.user || auth.user.is_anonymous) return json({ error: "ログインしてください。" }, 401);
  const token = body.receiptToken;
  if (typeof token !== "string" || !(tokenPattern.test(token) || resentReceiptPattern.test(token))) {
    return json({ error: "お申込みの控えをご確認ください。" }, 404);
  }
  const signedId = await resentReceiptId(token, secret);
  const row = signedId ? await getRow(admin, "id", signedId) : await getRow(admin, "receipt_hash", await digest(token));
  if (!row?.accepted_at || !row.paid_at || row.payment_method !== "card" ||
      (!live && !/@example\.(invalid|test)$/i.test(row.applicant?.email || ""))) {
    return json({ error: "入金済みのお申込みを確認できませんでした。" }, 404);
  }
  const action = body.step;
  if (!["status", "issue", "verify", "connect"].includes(action) ||
      (action === "verify" && !/^[0-9]{8}$/.test(String(body.code ?? ""))) ||
      (body.projectId != null && (typeof body.projectId !== "string" || !uuidPattern.test(body.projectId)))) {
    return json({ error: "本人確認と接続先をご確認ください。" }, 400);
  }
  const actor = auth.user.id;
  const randomCode = action === "issue"
    ? String(10000000 + Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296 * 90000000)) : null;
  const code = randomCode ?? (action === "verify" ? body.code : null);
  const codeHash = code
    ? hex(new Uint8Array(await crypto.subtle.sign("HMAC", await receiptSigningKey(secret),
      new TextEncoder().encode(`book-setup-v1:${row.id}:${actor}:${code}`)))) : null;
  if (action === "connect") {
    const { data: ready, error: readyError } = await admin.rpc("receipt_book_handoff", {
      input_mode: commerceMode(), input_application: row.id, input_actor: actor, input_action: "status",
    });
    if (readyError) return json({ error: "本人確認またはBOOKの接続を完了できませんでした。" }, 409);
    if (ready?.state !== "verified") return json(ready);
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
    const checkout = await stripeRequest(stripeKey, `checkout/sessions/${row.stripe_session_id}`);
    verifyCheckout(row, checkout);
    const intent = await stripeRequest(stripeKey, `payment_intents/${row.payment_reference}?expand[]=latest_charge`);
    if (checkout.payment_status !== "paid" || checkout.status !== "complete"
      || checkout.payment_intent !== row.payment_reference || intent.status !== "succeeded"
      || intent.amount_received !== row.snapshot.offer.total || intent.livemode !== live
      || !intent.latest_charge?.paid || intent.latest_charge.amount_refunded !== 0
      || intent.latest_charge.disputed !== false || intent.latest_charge.refunded !== false) {
      return json({ error: "現在のお支払い状況を運営にご確認ください。" }, 409);
    }
  }
  const { data, error } = await admin.rpc("receipt_book_handoff", {
    input_mode: commerceMode(), input_application: row.id, input_actor: actor, input_action: action,
    input_hash: codeHash, input_project: body.projectId ?? null,
  });
  if (error) return json({ error: error.code === "22023" ? "この申込みの明細・接続先を運営にご確認ください。"
    : "本人確認またはBOOKの接続を完了できませんでした。" }, 409);
  if (data?.state === "send") {
    if (!randomCode || !await sendBookSetupMail(row, "家族アプリへの接続確認コード",
      `確認コードは ${randomCode} です。10分以内に、操作中の画面へ入力してください。`,
      `code/${crypto.randomUUID()}`)) return json({ error: "確認コードを送れませんでした。時間をおいて再度お試しください。" }, 503);
    return json({ state: "code_sent" });
  }
  return json(data);
}

async function ownerAction(admin: Admin, request: Request, body: Row, secret: string, origin = app): Promise<Response> {
  const jwt = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!jwt) return json({ error: "ログインが必要です。" }, 401);
  const { data: auth, error } = await admin.auth.getUser(jwt);
  if (error || !auth.user) return json({ error: "ログインが必要です。" }, 401);
  const { data: staff } = await admin.from("admin_users").select("role,is_active")
    .eq("user_id", auth.user.id).maybeSingle();
  if (staff?.role !== "owner" || !staff.is_active) return json({ error: "管理権限がありません。" }, 403);

  if (body.action === "list") {
    const page = body.page ?? 0;
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000) return json({ error: "ページを確認してください。" }, 400);
    const size = 25;
    const { data, error } = await applications(admin).select(
      "id,reception_number,accepted_at,applicant,payment_method,due_date,paid_at,stripe_session_id,amount:snapshot->offer->total",
    ).not("accepted_at", "is", null).order("accepted_at", { ascending: false }).order("id", { ascending: false })
      .range(page * size, (page + 1) * size);
    if (error) throw error;
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
    const visible = (data || []).slice(0, size);
    const reviews = await bankReviews(admin, visible.filter((item: Row) => item.payment_method === "bank").map((item: Row) => item.id));
    const rows = await Promise.all(visible.map(async (item: Row) => {
      // The buyer normally confirms payment on returning from Stripe. Also reconcile cards that did not return.
      const current = item.payment_method === "card" && item.stripe_session_id && !item.paid_at
        ? await getRow(admin, "id", item.id).then(async row => row && (await refreshCardPayment(admin, row, stripeKey)).row).catch(() => null)
        : null;
      return {
        id: item.id, receptionNumber: item.reception_number, name: item.applicant.name, company: item.applicant.company_name ?? null,
        acceptedAt: item.accepted_at, amount: item.amount, paymentKey: item.payment_method, dueDate: item.due_date,
        paidAt: (current ?? item).paid_at, bankStatus: bankStatus(item, reviews[item.id]),
      };
    }));
    return json({ rows, hasMore: (data?.length ?? 0) > size });
  }

  if (body.action === "issue") {
    if (!accepting) return json({ error: "新しいお申込みの受付を停止しています。" }, 503);
    const validUntil = new Date(body.validUntil);
    if (!Number.isFinite(validUntil.getTime()) || validUntil.getTime() <= Date.now()) {
      return json({ error: "申込期限をご確認ください。" }, 400);
    }
    const candidate = origin !== app;
    if (live && !configuredPurchaseConditions) {
      return json({ error: "新しい申込みのご案内を準備しています。" }, 503);
    }
    const snapshot = issueSnapshot(!candidate && body.deliveryCheck === true);
    if (candidate || liveRelease) {
      const extras = [
        { productCode: "standard_extra_v2", label: "スタンダード追加冊子", quantity: body.standardExtraCount ?? 0, unit: prices.standardExtra },
        { productCode: "premium_extra_v2", label: "プレミアム追加冊子", quantity: body.premiumExtraCount ?? 0, unit: prices.premiumExtra },
      ];
      if (extras.some(extra => !Number.isInteger(extra.quantity) || extra.quantity < 0 || extra.quantity > 30)) {
        return json({ error: "追加冊子の冊数は0〜30冊でご入力ください。" }, 400);
      }
      const items = extras.filter(extra => extra.quantity > 0).map(({ unit, ...item }) => ({
        ...item, amount: unit * item.quantity,
      }));
      snapshot.offer = { ...snapshot.offer, items: [...snapshot.offer.items, ...items],
        total: snapshot.offer.total + items.reduce((total, item) => total + item.amount, 0) };
    }
    const versioned = (!live && candidate && body.versionedConditionsTest === true)
      || Boolean(configuredPurchaseConditions);
    if (versioned && snapshot.offer.items.some((item: Row) => isSupportLabel(item.label))) {
      const { data: product, error } = await admin.from("commerce_products")
        .select("amount_jpy,currency,tax_included,is_active,stripe_price_id,stripe_product_id,stripe_mode")
        .eq("product_code", supportProductCode).single();
      if (error || !product?.is_active || !product.tax_included || product.currency !== "jpy"
        || product.amount_jpy !== prices.interviewSupport || product.stripe_mode !== commerceMode()
        || !product.stripe_price_id || !product.stripe_product_id) {
        return json({ error: "聞き取り制作サポートの価格を確認できませんでした。" }, 503);
      }
      snapshot.offer = { ...snapshot.offer, items: snapshot.offer.items.map((item: Row) => isSupportLabel(item.label)
        ? { ...item, stripeSupportPrice: { id: product.stripe_price_id, product: product.stripe_product_id } } : item) };
    }
    if (versioned && snapshot.offer.items.some((item: Row) => isSupportLabel(item.label))) {
      snapshot.offer = { ...snapshot.offer, service: { ...snapshot.offer.service,
        cancellation: [{ title: "聞き取り・制作サポート", text: purchaseConditions.support }] } };
    }
    const token = newToken();
    const { data, error } = await applications(admin).insert({
      token_hash: await digest(token), valid_until: validUntil.toISOString(),
      snapshot: versioned ? { ...snapshot, documents: versionedPurchaseDocuments(publishedDocuments,
          Deno.env.get("INDIVIDUAL_APPLICATION_EFFECTIVE_ON"), purchaseConditions),
          consents: snapshot.consents.map(consent => consent.key === "agreement"
            ? { ...consent, text: individualPurchaseAgreement } : consent),
          dataNotice: publishedDocuments.find(document => document.key === "privacy")!.applicationDataNotice,
          paymentTerms: { ...snapshot.paymentTerms, deadline: individualPaymentDeadline, purchaseConditions } }
        : snapshot,
    }).select("id").single();
    if (error) throw error;
    return json({ id: data.id, applicationUrl: customerUrl("offer", token, origin) }, 201);
  }

  if (typeof body.id !== "string" || !uuidPattern.test(body.id)) return json({ error: "申込みが見つかりません。" }, 404);
  let row = await getRow(admin, "id", body.id);
  if (!row?.accepted_at) return json({ error: "確定済みの申込みが見つかりません。" }, 404);
  const bankReview = row.payment_method === "bank" ? (await bankReviews(admin, [row.id]))[row.id] : undefined;
  if (bankReview?.cancelledAt && ["resend_customer_mail", "retry_mail"].includes(body.action)) {
    return json({ error: "取消済みのため承諾メールは再送できません。" }, 409);
  }
  if (body.action === "status") {
    if (row.payment_method === "card" && row.stripe_session_id && !row.paid_at) {
      ({ row } = await refreshCardPayment(admin, row, Deno.env.get("STRIPE_SECRET_KEY") || ""));
    }
    let interview = null;
    if ((origin !== app || liveRelease) && row.paid_at) {
      const { data: order, error } = await admin.from("commerce_orders")
        .select("id,consultation_id_v2")
        .eq("status", "paid")
        .contains("metadata", { source: "individual_application", application_id: row.id })
        .not("consultation_id_v2", "is", null).maybeSingle();
      if (error) throw error;
      if (order) {
        const { data, error: interviewError } = await admin.from("commerce_v2_consultations")
          .select("id,status,production_consent_at").eq("id", order.consultation_id_v2)
          .eq("order_id", order.id).maybeSingle();
        if (interviewError) throw interviewError;
        interview = data;
      }
    }
    return json({ receipt: receipt(row, bankReview), receivedOn: receivedDate(row), bankReview,
      customerMailId: row.customer_mail_id, operatorMailId: row.operator_mail_id, interview });
  }
  if (body.action === "book_setup_link") {
    const items = row.snapshot?.offer?.items;
    const interview = Array.isArray(items) && items.some(item =>
      ["聞き取り・制作サポート", "聞き取り・制作サポート（交通費込み）"].includes(item?.label));
    if (!interview || !row.paid_at || row.payment_method !== "card" ||
      (!live && !/@example\.(invalid|test)$/i.test(row.applicant?.email || ""))) {
      return json({ error: "入金済みのインタビュー制作のお申込みをご確認ください。" }, 409);
    }
    const testOrigin = Deno.env.get("INTERVIEW_HANDOFF_TEST_ORIGIN");
    const linkOrigin = !live && testOrigin && request.headers.get("Origin") === testOrigin ? testOrigin : origin;
    return json({ receiptUrl: customerUrl("receipt", await signedReceiptToken(row.id, secret), linkOrigin) });
  }
  if (body.action === "send_book_setup") {
    if (!row.paid_at || row.payment_method !== "card" || typeof body.requestKey !== "string" || !uuidPattern.test(body.requestKey)) {
      return json({ error: "入金済みの案件をご確認ください。" }, 409);
    }
    const token = await signedReceiptToken(row.id, secret);
    const sent = await sendBookSetupMail(row, "たて糸♾️よこ糸 BOOK制作を始めるご案内",
      ["お支払いを確認しました。以下の控えから「LINEで家族アプリを開く」を選んでください。",
       "メールでも続けられます。初回のみ申込みとの照合をお願いします。", customerUrl("receipt", token, app)].join("\n"),
      body.requestKey);
    return sent ? json({ sent }) : json({ error: "ご案内を送信できませんでした。" }, 503);
  }
  if (body.action === "resend_customer_mail") {
    if (typeof body.requestKey !== "string" || !uuidPattern.test(body.requestKey)) {
      return json({ error: "再送情報を確認してください。" }, 400);
    }
    const token = await signedReceiptToken(row.id, secret);
    const sent = await sendReceipts(admin, row, token, body.requestKey, origin);
    if (!sent) return json({ error: "承諾メールの再送を確認できませんでした。もう一度お試しください。" }, 503);
    // The candidate sends to the TEST mailbox. A verified owner may open the
    // exact reissued link for a synthetic application without sharing a mailbox.
    const testReceiptUrl = origin !== app && /@example\.(invalid|test)$/i.test(row.applicant?.email ?? "")
      ? customerUrl("receipt", token, origin) : undefined;
    return json({ sent, testReceiptUrl });
  }
  if (body.action === "retry_mail") {
    if (typeof body.receiptToken !== "string" || !tokenPattern.test(body.receiptToken) ||
      row.receipt_hash !== await digest(body.receiptToken)) {
      return json({ error: "お申込みの控えをご確認ください。" }, 400);
    }
    if (Date.now() - Date.parse(row.accepted_at) > 23 * 60 * 60 * 1000) {
      return json({ error: "自動で再送できる期限を過ぎています。配信履歴を確認してください。" }, 409);
    }
    await sendReceipts(admin, row, body.receiptToken);
    const updated = (await getRow(admin, "id", row.id))!;
    return json({ customerMailId: updated.customer_mail_id, operatorMailId: updated.operator_mail_id });
  }
  if (body.action === "payment_notice") {
    if (row.payment_method === "card" && row.stripe_session_id && !row.paid_at) {
      ({ row } = await refreshCardPayment(admin, row, Deno.env.get("STRIPE_SECRET_KEY") || ""));
    }
    if (!row.paid_at) return json({ error: "入金確認後に通知書を発行できます。" }, 409);
    const confirmationDate = dateInJapan.format(new Date(row.paid_at));
    const receivedOn = receivedDate(row) ?? body.receivedOn;
    if (!isReceivedDate(receivedOn, row, confirmationDate)) {
      return json({ error: "振込明細の入金日をご確認ください。" }, 400);
    }
    if (body.acceptanceDelivered !== true) {
      return json({ error: "承諾通知が届いたことを確認してください。" }, 400);
    }
    const { offer } = row.snapshot;
    const address = live ? Deno.env.get("INDIVIDUAL_APPLICATION_NOTICE_ADDRESS") : "TEST見本（正式な所在地に差し替え）";
    const phone = live ? Deno.env.get("INDIVIDUAL_APPLICATION_NOTICE_PHONE") : "TEST見本（正式な電話番号に差し替え）";
    if (!address?.trim() || !phone?.trim()) return json({ error: "事業者の連絡先を確認してください。" }, 503);
    const addressee = row.applicant.company_name
      ? [`${row.applicant.company_name} 御中`, `ご担当者　${row.applicant.name} 様`]
      : [`${row.applicant.name} 様`];
    const payment = [
      `受領日 ${receivedOn}（日本時間）`, `受領額 ${offer.total.toLocaleString("ja-JP")}円（税込）`,
      `お支払い方法 ${row.payment_method === "bank" ? "銀行振込" : "クレジットカード"}`,
      ...offer.items.map(({ label, amount }: { label: string; amount: number }) =>
        `${label}　${amount.toLocaleString("ja-JP")}円（税込）`),
    ];
    const issuer = ["株式会社ＳａｌｔＬｉｇｈｔ", `事業所所在地　${address}`, `電話番号　${phone}`, operatorMailbox];
    const prefix = live ? "" : "【TEST見本】";
    return json({
      notice: [
        `${prefix}前払代金の受領通知書`, ...addressee, `受付番号 ${row.reception_number}`,
        "お申込みを承諾し、別途承諾通知をお届けしました。以下の代金を受領しました。",
        ...payment,
        `提供するサービス　${offer.service.summary}`,
        `納品・提供時期　${offer.service.delivery}`,
        ...issuer,
      ].join("\n"),
      receipt: [
        `${prefix}領収書`, ...addressee, `受付番号 ${row.reception_number}`, "以下の代金を領収しました。",
        ...payment, ...issuer,
      ].join("\n"),
    });
  }
  if (!bankActions.includes(body.action)) return json({ error: "管理操作をご確認ください。" }, 400);
  if ((body.receivedOn != null && !isReceivedDate(body.receivedOn, row, dateInJapan.format(new Date()))) ||
    (body.action === "confirm_bank" && (!Number.isSafeInteger(body.amount) || body.amount > 2147483647))) {
    return json({ error: "振込金額、入金日、入金照合番号をご確認ください。" }, 400);
  }
  const { error: bankError } = await admin.rpc("manage_individual_bank_payment", {
    input_actor: auth.user.id, input_id: row.id, input_action: body.action,
    input_amount: body.action === "confirm_bank" ? body.amount : null,
    input_day: body.receivedOn ?? null,
    input_reference: typeof body.reference === "string" ? body.reference : null,
    input_note: typeof body.note === "string" ? body.note : null,
  });
  if (bankError?.code === "22023") return json({ error: bankError.message }, 400);
  if (bankError?.code === "42501") return json({ error: bankError.message }, 403);
  if (bankError?.code === "23514") return json({ error: bankError.message }, 409);
  if (bankError?.code === "23505") return json({ error: "この照合番号は既に使用されています。" }, 409);
  if (bankError) throw bankError;
  row = (await getRow(admin, "id", row.id))!;
  return json({ receipt: receipt(row, (await bankReviews(admin, [row.id]))[row.id]) });
}

export async function handleIndividualApplication(request: Request, checkoutReturnOrigin = app) {
  if (projectUrl !== testProject && !liveRelease) return new Response(null, { status: 404 });
  if (live && checkoutReturnOrigin !== liveApp) return new Response(null, { status: 404 });
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "POST") return json({ error: "POST required" }, 405);
  const url = projectUrl;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!key || (url !== testProject && url !== liveProject) ||
    (live && Deno.env.get("INDIVIDUAL_APPLICATION_MODE") !== "live")) return json({ error: "お申込みの準備が完了していません。" }, 503);
  try {
    if (commerceMode() !== (live ? "live" : "test")) throw new Error("Individual application mode mismatch");
    const admin = makeAdmin(url, key);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return json({ error: "申込み情報をご確認ください。" }, 400);
    const { action, token, receiptToken } = body;
    const candidate = checkoutReturnOrigin !== app;
    if (candidate && !["checkout", "submit", "list", "issue", "status", ...bankActions, "resend_customer_mail", "send_book_setup", "book_setup_link", "receipt_book", "payment_notice"].includes(action))
      return json({ error: "このTEST経路は利用できません。" }, 404);

    if (action === "receipt_book") return await receiptBookAction(admin, request, body, key);
    if (["list", "issue", ...bankActions, "status", "retry_mail", "resend_customer_mail", "send_book_setup", "book_setup_link", "payment_notice"].includes(action)) {
      return await ownerAction(admin, request, body, key, checkoutReturnOrigin);
    }
    const receiptAction = action === "receipt" || action === "checkout";
    if (!["offer", "submit", "receipt", "checkout"].includes(action) || typeof token !== "string" ||
      !(tokenPattern.test(token) || (receiptAction && resentReceiptPattern.test(token)))) {
      return json({ error: "申込みリンクをご確認ください。" }, 404);
    }
    const resentId = receiptAction && await resentReceiptId(token, key);
    const row = resentId ? await getRow(admin, "id", resentId)
      : await getRow(admin, receiptAction ? "receipt_hash" : "token_hash", await digest(token));
    if (!row) return json({ error: "申込みリンクをご確認ください。" }, 404);

    if (receiptAction) {
      if (!row.accepted_at) return json({ error: "申込みリンクをご確認ください。" }, 404);
      const stripeKey = Deno.env.get("STRIPE_SECRET_KEY") || "";
      if (action === "checkout") return await openCheckout(admin, row, stripeKey, key, checkoutReturnOrigin);
      const current = row.payment_method === "card" && row.stripe_session_id && !row.paid_at
        ? (await refreshCardPayment(admin, row, stripeKey)).row : row;
      const review = current.payment_method === "bank" ? (await bankReviews(admin, [current.id]))[current.id] : undefined;
      return json({ receipt: receipt(current, review) });
    }

    const expired = Date.parse(row.valid_until) <= Date.now();
    if (action === "offer") {
      if (!accepting) return json({ error: "新しいお申込みの受付を停止しています。" }, 503);
      if (expired || row.accepted_at) return json({ error: "この申込みリンクの受付は終了しました。" }, 410);
      const { offer, documents, consents, paymentTerms, dataNotice: notice } = row.snapshot;
      return json({ offer, documents, consents, paymentTerms, dataNotice: notice, validUntil: row.valid_until });
    }

    if (typeof receiptToken !== "string" || !tokenPattern.test(receiptToken) || receiptToken === token) {
      return json({ error: "控え用の情報を確認できませんでした。" }, 400);
    }
    const receiptHash = await digest(receiptToken);
    let acceptedRow = row;
    if (!row.accepted_at) {
      if (!accepting) return json({ error: "新しいお申込みの受付を停止しています。" }, 503);
      if (expired) return json({ error: "この申込みリンクの受付は終了しました。" }, 410);
      const refundPolicy = row.snapshot.documents.find((document: Row) => document.key === "refund");
      const expectedConditions = row.snapshot.paymentTerms?.purchaseConditions;
      const requiresConditionsVersion = Boolean(expectedConditions?.documents);
      if ((requiresConditionsVersion && body.purchaseConditionsVersion !== expectedConditions.version) ||
        (live && !row.snapshot.dataNotice) ||
        (row.snapshot.dataNotice && body.dataNoticeVersion !== row.snapshot.dataNotice.version) ||
        (refundPolicy?.requireVersionOnSubmit && body.refundPolicyVersion !== refundPolicy.version)) {
        return json({ error: "ご案内が更新されました。申込画面を読み直し、同意事項をご確認ください。" }, 409);
      }
      const guestBook = ["hp_guest_checkout", "hp_guest_checkout_test"].includes(row.snapshot.source);
      if (guestBook && body.paymentKey !== "card") {
        return json({ error: "このお申し込みはカードでお支払いください。" }, 400);
      }
      const applicant = parseApplicant(body.contact);
      if (!applicant || !["bank", "card"].includes(body.paymentKey) ||
        !row.snapshot.consents.every(({ key }: { key: string }) => body.contact[key] === true)) {
        return json({ error: "入力内容・お支払い方法・同意事項をご確認ください。" }, 400);
      }
      const acceptedAt = new Date();
      let acceptance = applications(admin).update({
        applicant, receipt_hash: receiptHash, accepted_at: acceptedAt.toISOString(),
        due_date: individualApplicationDeadline(acceptedAt),
        payment_method: body.paymentKey, bank_snapshot: body.paymentKey === "bank" ? (row.snapshot.bank ?? (live ? null : sampleBank)) : null,
      }).eq("id", row.id).is("accepted_at", null).gt("valid_until", acceptedAt.toISOString());
      if (row.snapshot.dataNotice) {
        acceptance = acceptance.eq("snapshot->dataNotice->>version", body.dataNoticeVersion);
      }
      if (refundPolicy) {
        acceptance = acceptance.contains("snapshot", { documents: [{ key: "refund", version: refundPolicy.version }] });
      }
      const { data, error } = await acceptance.select().maybeSingle();
      if (error) throw error;
      acceptedRow = data || (await getRow(admin, "id", row.id))!;
      if (!acceptedRow.accepted_at) {
        return json({ error: "ご案内が更新されたか、申込みの受付が終了しました。申込画面を読み直してご確認ください。" }, 409);
      }
    }
    if (acceptedRow.receipt_hash !== receiptHash) {
      return json({ error: "この申込みリンクの受付は終了しました。申込みの控えをご確認ください。" }, 409);
    }
    const review = acceptedRow.payment_method === "bank" ? (await bankReviews(admin, [acceptedRow.id]))[acceptedRow.id] : undefined;
    if (review?.cancelledAt) return json({ receipt: receipt(acceptedRow, review) });
    await sendReceipts(admin, acceptedRow, receiptToken, undefined, checkoutReturnOrigin);
    const updated = await getRow(admin, "id", acceptedRow.id).catch(() => null);
    return json({ receipt: receipt(updated ?? acceptedRow, review) });
  } catch {
    return json({ error: "処理できませんでした。時間をおいて再度お試しください。" }, 503);
  }
}

if (import.meta.main) Deno.serve(async request => {
  const response = await handleIndividualApplication(request);
  const testOrigin = Deno.env.get("INTERVIEW_HANDOFF_TEST_ORIGIN");
  if (projectUrl === testProject && testOrigin && request.headers.get("Origin") === testOrigin) {
    const cors = new Headers(response.headers);
    cors.set("Access-Control-Allow-Origin", testOrigin);
    cors.append("Vary", "Origin");
    return new Response(response.body, { status: response.status, headers: cors });
  }
  return response;
});
