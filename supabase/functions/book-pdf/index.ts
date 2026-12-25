import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { draftPdfCors, draftPdfError, renderDraftBookProof, uuid } from "./draft-proof.ts";

serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: draftPdfCors });
  if (request.method !== "POST") return draftPdfError(405, "Method not allowed");
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!supabaseUrl || !serviceKey) return draftPdfError(503, "PDF renderer is not configured");
    const auth = request.headers.get("authorization") || "";
    const client = createClient(supabaseUrl, serviceKey, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: userError } = await client.auth.getUser();
    if (userError || !user) return draftPdfError(401, "Unauthorized");

    const body = await request.json();
    if (!uuid(body?.projectId)) return draftPdfError(400, "Invalid project");
    const projectId = body.projectId;
    const { data: work, error } = await client.rpc("get_book_work", { input_project_id: projectId });
    if (error || !work) return draftPdfError(403, "Project access denied");
    return await renderDraftBookProof({
      supabaseUrl, admin: createClient(supabaseUrl, serviceKey), actorId: user.id,
      projectId, work, edition: body.edition,
      resolveRecordPhoto: async (referenceId, answerId) => {
        const { data: path, error } = await client.rpc("resolve_book_record_photo", {
          input_reference: referenceId, input_project: projectId, input_answer: answerId
        });
        return error ? null : path;
      }
    });
  } catch (error) {
    console.error("book-pdf", error);
    return draftPdfError(500, "PDF generation failed");
  }
});
