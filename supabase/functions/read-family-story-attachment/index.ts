import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, range",
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const url = Deno.env.get("SUPABASE_URL")!;
const storageKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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
  const personRecord = body.kind === "person-record";
  if (personRecord && (typeof body.personId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.personId))) {
    return fail(400);
  }
  const ringRecord = body.kind === "ring-record-free" || body.kind === "ring-record-book";
  const resolver = personRecord ? "resolve_family_record_context" : ringRecord ? "resolve_family_ring_record"
    : body.kind === "timeline" ? "resolve_family_timeline_attachment" : "resolve_family_story_attachment";
  const args = personRecord ? { input_person: body.personId, input_asset: body.id }
    : ringRecord ? { input_kind: body.kind === "ring-record-book" ? "book" : "free", input_media: body.id }
    : { input_media: body.id };
  const { data, error } = await caller.rpc(resolver, args).maybeSingle();
  if (error || !data) return fail(404);
  const objectPath = [data.bucket, ...data.path.split("/")].map(encodeURIComponent).join("/");
  const range = req.headers.get("Range");
  if (range && (!/^(bytes=(?:\d{1,12}-\d{0,12}|-\d{1,12}))$/.test(range)
    || (!personRecord && body.kind !== "timeline"))) return fail(400);
  const object = await fetch(`${url}/storage/v1/object/authenticated/${objectPath}`, {
    headers: { apikey:storageKey, Authorization:`Bearer ${storageKey}`, ...(range ? { Range:range } : {}) },
    signal:req.signal,
  }).catch(() => null);
  if (!object) return fail(503);
  if (!object.ok || !object.body) {
    await object.body?.cancel();
    return fail(object.status >= 500 || object.status === 429 ? 503 : object.status === 416 ? 416 : 404);
  }
  const rangeHeaders: Record<string, string> = {};
  for (const name of ["Content-Range", "Content-Length", "Accept-Ranges"]) {
    const value = object.headers.get(name);
    if (value) rangeHeaders[name] = value;
  }
  return new Response(object.body, { status:object.status, headers: { ...headers, ...rangeHeaders, "Content-Type": "application/octet-stream",
    "X-Media-Type": object.headers.get("Content-Type") || "", "Access-Control-Expose-Headers": "X-Media-Type, Content-Range, Content-Length, Accept-Ranges" } });
});
