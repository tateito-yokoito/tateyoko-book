import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const url = Deno.env.get("SUPABASE_URL")!;
const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

Deno.serve(async req => {
  const fail = (status: number) => new Response(null, { status, headers });
  if (req.method === "OPTIONS") return fail(204);
  if (req.method !== "POST") return fail(405);
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return fail(401);
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) return fail(400);
  const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } }, auth: { persistSession: false },
  });
  const resolver = body.kind === "timeline" ? "resolve_family_timeline_attachment" : "resolve_family_story_attachment";
  const { data, error } = await caller.rpc(resolver, { input_media: body.id }).maybeSingle();
  if (error || !data) return fail(404);
  const { data: blob, error: downloadError } = await service.storage.from(data.bucket).download(data.path);
  if (downloadError || !blob) return fail(404);
  return new Response(blob, { headers: { ...headers, "Content-Type": "application/octet-stream",
    "X-Media-Type": blob.type, "Access-Control-Expose-Headers": "X-Media-Type" } });
});
