import { authorizedPhotoPaths, signedPhotoPath } from "./photo-access.mjs";

export const draftPdfCors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

export const draftPdfError = (status: number, error: string) => new Response(JSON.stringify({ error }), {
  status, headers: { ...draftPdfCors, "Content-Type": "application/json", "Cache-Control": "no-store" }
});

export const uuid = (value: unknown) => typeof value === "string"
  && /^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value);

type PhotoRow = { id: string; answer_id: string; asset_type: string; storage_path: string };
type DraftProof = {
  supabaseUrl: string;
  admin: any;
  actorId: string;
  projectId: string;
  work: any;
  edition: any;
  studioPhotoRows?: PhotoRow[];
  resolveRecordPhoto?: (referenceId: string, answerId: string) => Promise<string | null>;
};

// Callers authorize project access before entering the shared proof pipeline.
export async function renderDraftBookProof({
  supabaseUrl, admin, actorId, projectId, work, edition, studioPhotoRows, resolveRecordPhoto
}: DraftProof) {
  const rendererUrl = Deno.env.get("BOOK_RENDER_URL") || "";
  const rendererSecret = Deno.env.get("BOOK_RENDER_SECRET") || "";
  if (!rendererUrl || !rendererSecret) return draftPdfError(503, "PDF renderer is not configured");
  if (!edition || edition.schemaVersion !== 1 || edition.mode !== "draft"
    || !Array.isArray(edition.stories) || edition.stories.length < 1 || edition.stories.length > 150
    || JSON.stringify(edition).length > 1_000_000) return draftPdfError(400, "Invalid draft edition");
  // Drafts may contain unsaved text, but never claim a permanent QR or a final print approval.
  edition.webBookUrl = null;
  edition.editionId = null;
  if (work.confirmed_at) {
    edition.paperLayout = work.snapshot?.cover?.paper_layout?.version === "photo-first-v1"
      ? "photo-first-v1" : "legacy-v1";
    edition.typography = work.snapshot?.cover?.paper_layout?.typography === "editorial-b5-v1"
      ? "editorial-b5-v1" : null;
  } else if (edition.paperLayout !== "photo-first-v1") {
    // Cached pre-release clients request proofs without a layout version.
    edition.paperLayout = "legacy-v1";
  }
  const allowedIds = new Set(work.answer_ids || []);
  if (edition.stories.some((story: { id: string; body: string; photos?: { id: string; url: string }[] }) =>
    !story || !allowedIds.has(story.id) || typeof story.body !== "string" || story.body.length > 250_000
    || !Array.isArray(story.photos || [])
    || (story.photos || []).some(photo => !photo || (!signedPhotoPath(photo.url, supabaseUrl)
      && (!resolveRecordPhoto || work.confirmed_at || !uuid(photo.id) || typeof photo.url !== "string"
        || !photo.url.startsWith("blob:")))))) {
    return draftPdfError(400, "Draft content is not part of the selected work");
  }

  // A caller may edit the owner's draft copy, but must not invent or alter
  // another person's reviewed contribution in a downloadable proof.
  const requestedContributions = Array.isArray(edition.contributions) ? edition.contributions : [];
  if (requestedContributions.length > 100) return draftPdfError(400, "Too many contributions");
  let included: any[] = [];
  const relationshipByRequest = new Map<string, string>();
  if (work.confirmed_at) {
    // A confirmed edition is checked against its paid snapshot, never against
    // later review edits or a subsequently revoked request link.
    included = (work.snapshot?.contributions || []).map((item: any) => ({
      id: item.id, request_id: item.request_id,
      source_question_id: item.source_question_id,
      prompt_snapshot: item.question, current_text: item.body,
      responder_name: item.responder_name, photo_paths: item.photo_paths || []
    }));
    for (const item of work.snapshot?.contributions || [])
      relationshipByRequest.set(item.request_id, item.relationship || "");
  } else {
    const { data: requestRows, error: requestError } = await admin.from("theme_memory_requests")
      .select("id,relationship_label")
      .eq("book_project_id", projectId).not("link_token_hash", "is", null);
    if (requestError) throw requestError;
    const requestIds = (requestRows || []).map((row: { id: string }) => row.id);
    if (requestIds.length) {
      const { data, error } = await admin.from("theme_memory_answer_records")
        .select("id,request_id,source_question_id,prompt_snapshot,current_text,responder_name,photo_paths")
        .in("request_id", requestIds).eq("publication_status", "included")
        .not("consent_at", "is", null);
      if (error) throw error;
      included = data || [];
    }
    for (const row of requestRows || [])
      relationshipByRequest.set(row.id, row.relationship_label || "");
  }
  const approved = new Map(included.map((row: any) => [row.id, row]));
  if (requestedContributions.length !== approved.size || requestedContributions.some((item: any) => {
    const row: any = approved.get(item?.id);
    return !row || item.responderName !== row.responder_name
      || item.relationship !== relationshipByRequest.get(row.request_id)
      || (item.sourceUserQuestionId || "") !== (row.source_question_id || "")
      || item.question !== row.prompt_snapshot || item.body !== row.current_text;
  })) return draftPdfError(400, "Contributions differ from the reviewed work");
  for (const item of requestedContributions) {
    const row: any = approved.get(item.id);
    item.photos = [];
    for (const path of (row.photo_paths || []).slice(0, 10)) {
      if (typeof path !== "string" || !path.startsWith(`${row.request_id}/`))
        return draftPdfError(400, "Invalid contribution photo");
      const { data: signed, error } = await admin.storage.from("memory-contributions")
        .createSignedUrl(path, 600);
      if (error || !signed?.signedUrl) throw error || new Error("Photo signing failed");
      item.photos.push({ url: signed.signedUrl });
    }
  }

  // Browser previews can stay open longer than their signed Storage URLs.
  // Authorize each photo against this work, then sign it again immediately
  // before rendering. Never trust a client-supplied URL as proof of access.
  const entries = edition.stories.flatMap((story: { id: string; photos?: { id: string; url: string }[] }) =>
    (story.photos || []).map(photo => ({ photo, path: signedPhotoPath(photo.url, supabaseUrl) || "", answerId: story.id })));
  if (entries.length > 300) return draftPdfError(400, "Too many draft photos");
  const requestedPhotos = entries.filter(({path})=>path);
  const recordPhotos = entries.filter(({path})=>!path);
  for (const {photo,answerId} of recordPhotos) {
    const path = await resolveRecordPhoto?.(photo.id, answerId);
    if (!path) return draftPdfError(403, "Draft photo is not part of the selected work");
    const {data,error:signError}=await admin.storage.from("family-record-media").createSignedUrl(path,60);
    if(signError || !data?.signedUrl) return draftPdfError(503,"Draft photo is unavailable");
    photo.url=data.signedUrl;
  }
  let photoRows = studioPhotoRows ?? [];
  if (!studioPhotoRows && !work.confirmed_at && requestedPhotos.length) {
    const { data, error } = await admin.from("media_assets")
      .select("id, answer_id, asset_type, storage_path")
      .eq("book_project_id", projectId).eq("asset_type", "photo")
      .in("answer_id", [...new Set(requestedPhotos.map(({ answerId }) => answerId))])
      .in("storage_path", [...new Set(requestedPhotos.map(({ path }) => path))]);
    if (error) throw error;
    photoRows = data || [];
  }
  const photoPaths = authorizedPhotoPaths(work, photoRows);
  if (requestedPhotos.some(({ path, answerId }) =>
    !path || !photoPaths.get(answerId)?.has(path))) {
    return draftPdfError(400, "Draft photo is not part of the selected work");
  }
  const { data: quota, error: quotaError } = await admin.rpc("claim_book_pdf_generation", {
    input_user_id: actorId, input_project_id: projectId
  });
  if (quotaError) {
    console.error("book-pdf quota", quotaError);
    return draftPdfError(503, "PDF generation is temporarily unavailable");
  }
  if (!quota?.allowed) return new Response(JSON.stringify({
    error: "校正用PDFの生成回数が上限に達しました。しばらくしてからお試しください。",
    retryAfterSeconds: Number(quota?.retry_after_seconds) || 3600
  }), { status: 429, headers: { ...draftPdfCors, "Content-Type": "application/json",
    "Retry-After": String(Number(quota?.retry_after_seconds) || 3600) } });

  const freshUrls = await Promise.all([...new Set(requestedPhotos.map(({ path }) => path))]
    .map(async path => {
      const { data, error } = await admin.storage.from("photos").createSignedUrl(path, 600);
      if (error || !data?.signedUrl) throw error || new Error("Photo URL signing failed");
      return [path, data.signedUrl] as const;
    }));
  const signedByPath = new Map(freshUrls);
  for (const { photo, path } of requestedPhotos) photo.url = signedByPath.get(path) || photo.url;

  const response = await fetch(`${rendererUrl.replace(/\/$/, "")}/render`, {
    method: "POST",
    headers: { Authorization: `Bearer ${rendererSecret}`, "Content-Type": "application/json" },
    body: JSON.stringify(edition),
    signal: AbortSignal.timeout(120_000)
  });
  if (!response.ok) {
    console.error("book renderer", response.status, await response.text());
    return draftPdfError(502, "PDF generation failed");
  }
  return new Response(response.body, {
    headers: {
      ...draftPdfCors,
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="tateyoko-book-draft.pdf"',
      "Cache-Control": "private, no-store",
      "X-Book-Page-Count": response.headers.get("X-Book-Page-Count") || ""
    }
  });
}
