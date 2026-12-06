import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

import { hasMediaHeader } from "../_shared/family-media-header.js";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "private, no-store",
};
const url = Deno.env.get("SUPABASE_URL")!;
const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const auth = { persistSession:false, autoRefreshToken:false };
const admin = createClient(url, secret, { auth });

Deno.serve(async request => {
  const reply = (status: number, body = {}) => Response.json(body, { status, headers });
  if (request.method === "OPTIONS") return new Response(null, { status:204, headers });
  if (request.method !== "POST") return reply(405);
  const bearer = request.headers.get("Authorization");
  const input = await request.json().catch(() => null);
  if (!bearer || !input) return reply(400);
  if (!["verify","discard-record"].includes(input.action)) return reply(400);
  const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth, global: { headers:{ Authorization:bearer } },
  });
  const { data:{user}, error: authError } = await client.auth.getUser();
  if (authError || !user) return reply(401);
  if (input.action === "verify") {
    if (!["family-record-media","family-timeline-photos"].includes(input.bucket) ||
      typeof input.path !== "string" || !input.path.startsWith(`${user.id}/`) || input.path.length > 180)
      return reply(400);
    const { data:object, error } = await admin.rpc("family_storage_unverified_upload", {
      input_bucket:input.bucket, input_path:input.path, input_actor:user.id,
    });
    if (error || !object) return reply(404);
    if (object.verified) return reply(200, { verified:true });
    const storagePath = [input.bucket, ...input.path.split("/")].map(encodeURIComponent).join("/");
    const response = await fetch(`${url}/storage/v1/object/authenticated/${storagePath}`, {
      headers: { apikey:secret, Authorization:`Bearer ${secret}`, Range:"bytes=0-31" },
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return reply(503);
    }
    const reader = response.body.getReader();
    const prefix = new Uint8Array(32);
    let length = 0;
    try {
      while (length < prefix.length) {
        const { value, done } = await reader.read();
        if (done) break;
        const part = value.subarray(0,prefix.length-length);
        prefix.set(part,length);
        length += part.length;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    if (!hasMediaHeader(prefix.subarray(0,length),object.mime))
      return reply(422, { error:"ファイルの形式を確認できませんでした。" });
    const { data:verified, error:saveError } = await admin.rpc("family_storage_confirm_upload_inspection", {
      input_object:object.id, input_version:object.version,
    });
    return saveError || !verified ? reply(409) : reply(200, { verified:true });
  }
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.assetId)) return reply(400);
  const { data:paths, error } = await admin.rpc("family_storage_retired_record_paths", { input_asset:input.assetId, input_actor:user.id });
  if (error) return reply(503);
  if (!paths?.length) return reply(200, { removed:0 });
  const { data, error: removeError } = await admin.storage.from("family-record-media").remove(paths);
  if (removeError) return reply(503);
  return reply(200, { removed:data?.length || 0 });
});
