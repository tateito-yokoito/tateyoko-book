import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireResendReceipt } from "./resend-receipt.ts";

const localTime = (value: string) => new Date(value).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });

async function siteReachable(url: string, request: typeof fetch) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await request(url, {
        method: "GET", redirect: "follow", signal: AbortSignal.timeout(5_000),
      });
      void response.body?.cancel().catch(() => {});
      if (response.ok) return true;
    } catch {
      // Retry once before opening an incident.
    }
  }
  return false;
}

export async function checkPublicSite(
  client: SupabaseClient,
  options: { appUrl: string; alertEmail: string; alertFrom: string; resendKey: string; request?: typeof fetch },
) {
  const request = options.request ?? fetch;
  const checkedAt = new Date().toISOString();
  const reachable = await siteReachable(options.appUrl, request);
  const { error: recordError } = await client.rpc("record_ops_site_check", {
    input_checked_at: checkedAt, input_reachable: reachable,
  });
  if (recordError) throw Error("Site check record failed: " + recordError.code);

  let sent = 0;
  const since = new Date(Date.now() - 23 * 60 * 60_000).toISOString();
  for (const phase of ["detection", "recovery"] as const) {
    const recovery = phase === "recovery";
    const sentAt = recovery ? "recovery_email_at" : "detection_email_at";
    const timeColumn = recovery ? "recovered_at" : "detected_at";
    let query = client.from("ops_site_incidents").select("id,detected_at,recovered_at")
      .is(sentAt, null).gte(timeColumn, since).order(timeColumn).limit(10);
    if (recovery) query = query.not("detection_email_at", "is", null);
    const { data, error } = await query;
    if (error) throw Error("Site notification lookup failed: " + error.code);
    for (const incident of data || []) {
      const link = new URL("/", options.appUrl);
      link.searchParams.set("admin", "1");
      link.searchParams.set("site_incident", incident.id);
      const label = recovery ? "公開サイトの復旧を確認しました" : "公開サイトにアクセスできません";
      const body = [label, "検知 " + localTime(incident.detected_at) + " JST"];
      if (recovery && incident.recovered_at) body.push("復旧確認 " + localTime(incident.recovered_at) + " JST");
      body.push("", "このアラートの詳細", link.toString());
      const response = await request("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + options.resendKey,
          "Content-Type": "application/json",
          "Idempotency-Key": `ops-site/${incident.id}/${phase}`,
        },
        body: JSON.stringify({
          from: options.alertFrom, to: options.alertEmail,
          subject: `【たて糸♾️よこ糸・運営監視】${label}`, text: body.join("\n"),
        }),
      });
      await requireResendReceipt(response);
      const { error: markError } = await client.from("ops_site_incidents")
        .update({ [sentAt]: new Date().toISOString() }).eq("id", incident.id).is(sentAt, null);
      if (markError) throw Error("Site notification result record failed: " + markError.code);
      sent++;
    }
  }
  return sent;
}
