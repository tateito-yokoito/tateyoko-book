import { withSupabase } from "npm:@supabase/server@1";

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

const backend = Deno.env.get("SUPABASE_URL") || "";
const testBackend = "https://zpswxefgfabzvxdbtyvq.supabase.co";
const app = backend === testBackend ? "https://tateyoko-book-test.vercel.app" : Deno.env.get("APP_URL");
const messages: Record<string,string> = {
  requested:"家族から、情報の更新リクエストが届いています。",
  applied:"情報の更新リクエストが承認され、反映されました。",
  denied:"情報の更新リクエストが承認されませんでした。",
  stale:"変更前の情報が更新されています。リクエストをご確認ください。",
  cancelled:"情報の更新リクエストが取り消されました。"
};

async function deliver(req:Request,client:SupabaseClient,scheduled:boolean) {
  if (req.method !== "POST") return new Response(null,{status:405});
  if (!app || !app.startsWith("https://")) return new Response(null,{status:503});

  const input=await req.json().catch(()=>null);
  if (scheduled && (!Number.isSafeInteger(input?.stamp) || !/^[0-9a-f]{64}$/.test(input?.signature ?? ""))) return new Response(null,{status:403});
  if (!scheduled && backend===testBackend && !input?.id) return new Response(null,{status:400});
  const {data:job,error}=scheduled
    ? await client.rpc("claim_family_clock_notification",{input_stamp:input.stamp,input_signature:input.signature})
    : backend===testBackend
    ? await client.rpc("claim_confirmed_test_family_notification",{input_id:input.id})
    : await client.rpc("claim_family_notification");
  if (error) return new Response(null,{status:error.code==="42501"?403:503});
  if (!job) return new Response(null,{status:204});
  const link=new URL("/",app);
  link.searchParams.set("app","family_place");
  link.searchParams.set("family_change",job.request);
  const text="【たて糸♾️よこ糸】\n"+messages[job.event]+"\n\n以下のリンクから変更内容をご確認ください。\n"+link;
  const token=Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN");
  const isolatedTest = backend === testBackend;
  const mailKey = Deno.env.get(isolatedTest ? "FAMILY_APPROVAL_RESEND_API_KEY" : "RESEND_API_KEY");
  // Route only explicitly approved synthetic TEST jobs to the opt-in mailbox.
  const mailbox = isolatedTest ? Deno.env.get("FAMILY_APPROVAL_TEST_MAILBOX")?.trim() : job.email;
  const canSendMail = mailbox && (!isolatedTest || (job.channel === "email" &&
    (job.email === mailbox || job.email?.endsWith("@example.invalid"))));
  let channel=job.channel || (job.line && token ? "line" : "email");
  let outcome="unavailable";
  let ref=null;
  try {
    if (channel==="line" && job.line && token) {
      const response=await fetch("https://api.line.me/v2/bot/message/push",{method:"POST",headers:{
        Authorization:"Bearer "+token,"Content-Type":"application/json","X-Line-Retry-Key":job.id
      },body:JSON.stringify({to:job.line,messages:[{type:"text",text}]}),signal:AbortSignal.timeout(10000)});
      ref=response.headers.get("x-line-accepted-request-id") || response.headers.get("x-line-request-id");
      if (response.ok || (response.status===409 && response.headers.has("x-line-accepted-request-id"))) outcome="sent";
      else if ([400,401,403,404].includes(response.status)) channel="email";
      else outcome="pending";
    }
    if (channel==="email" && canSendMail && mailKey) {
      const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{
        Authorization:"Bearer "+mailKey,"Content-Type":"application/json","Idempotency-Key":job.id
      },body:JSON.stringify({from:Deno.env.get("SUPPORTER_INVITE_FROM") || "たて糸♾️よこ糸 <hello@tateito-yokoito.jp>",
        to:mailbox,subject:(isolatedTest ? "【TEST】" : "")+"【たて糸♾️よこ糸】情報の更新リクエスト",
        text:isolatedTest ? "隔離TESTの配信確認です。受信後の操作は不要です。\n\n"+text : text}),signal:AbortSignal.timeout(10000)});
      if(response.ok) {outcome="sent";ref=(await response.json()).id;}
      else outcome=response.status===429 || response.status>=500 ? "pending" : "failed";
    }
  } catch {outcome="pending";}
  if(outcome==="pending" && job.attempt>=8) outcome="failed";
  const result=await client.rpc("finish_family_notification",{input_id:job.id,input_lease:job.lease,
    input_status:outcome,input_channel:channel,input_ref:ref});
  return Response.json({status:outcome},{status:result.error?503:200});
}

const manual=withSupabase({auth:"secret"},(req,ctx)=>deliver(req,ctx.supabaseAdmin,false));
Deno.serve(req=>{
  if (new URL(req.url).pathname.endsWith("/tick")) {
    const client=createClient(backend,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      {auth:{persistSession:false,autoRefreshToken:false}});
    return deliver(req,client,true);
  }
  return manual(req);
});
