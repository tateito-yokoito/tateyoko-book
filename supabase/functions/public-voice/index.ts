import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
};

const AUDIO_BUCKET = "audio";
const PHOTO_BUCKET = "photos";
const VIDEO_BUCKET = "videos";
const SIGNED_URL_LIFETIME_SECONDS = 15 * 60;
const ACCESS_SESSION_DAYS = 30;
const PUBLIC_ACTIONS = new Set(["metadata", "asset"]);

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) throw new HttpError("Server configuration is incomplete", 500);

    const requestUrl = new URL(req.url);
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const publicId = String(body.publicId || requestUrl.searchParams.get("voice") || "").trim().toLowerCase();
    const shelfPublicationId = /^family-shelf-([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/.exec(publicId)?.[1];
    if (!shelfPublicationId && !/^[a-f0-9]{48}$/.test(publicId)) throw new HttpError("Not found", 404);
    if (shelfPublicationId) {
      const authorization = req.headers.get("Authorization");
      if (!authorization) throw new HttpError("Not found", 404);
      const viewer = createClient(supabaseUrl, serviceRoleKey, {
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { data: allowed, error } = await viewer.rpc("completed_family_bookshelf_can_read", {
        input_publication: shelfPublicationId
      });
      if (error || allowed !== true) throw new HttpError("Not found", 404);
    }
    const action = String(body.action || "metadata").trim().toLowerCase();
    if (!PUBLIC_ACTIONS.has(action)) throw new HttpError("Unsupported action", 400);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const { data: publication, error: publicationError } = await admin
      .from("voice_publications")
      .select("id, book_project_id, book_title, book_subtitle, subject_name, snapshot_metadata, video_assets, published_at, access_mode")
      .eq(shelfPublicationId ? "id" : "public_id", shelfPublicationId || publicId)
      .eq("status", "published")
      .maybeSingle();
    if (publicationError) throw publicationError;
    if (!publication) throw new HttpError("Not found", 404);

    const clientHash = await requestClientHash(req, serviceRoleKey);
    const requestKind = action === "asset" && String(body.kind || "").toLowerCase().startsWith("video")
      ? "video_asset"
      : action;
    const { data: rateRows, error: rateError } = await admin.rpc("register_voice_publication_request", {
      input_publication_id: publication.id,
      input_client_hash: clientHash,
      input_request_kind: requestKind
    });
    if (rateError) throw rateError;
    const rate = Array.isArray(rateRows) ? rateRows[0] : rateRows;
    if (!rate?.allowed) {
      const retryAfter = Math.max(1, finiteInteger(rate?.retry_after_seconds) || 60);
      return jsonResponse({
        success: false,
        rateLimited: true,
        temporarilyUnavailable: Boolean(rate?.circuit_open),
        retryAfterSeconds: retryAfter
      }, 429, { "Retry-After": String(retryAfter) });
    }

    const accessResult = shelfPublicationId ? { authorized:true } : await authorizePublication({
      req,
      body,
      admin,
      publication
    });
    if (!accessResult.authorized) {
      return jsonResponse({
        success: false,
        codeRequired: true,
        invalidCode: accessResult.invalidCode
      });
    }

    if (action === "asset") {
      return await createAssetResponse({
        admin, body, publication, familyShelf: Boolean(shelfPublicationId),
        readPrivateAsset: (bucket: string, path: string) => readFamilyShelfAsset({
          supabaseUrl, serviceRoleKey, bucket, path, signal: req.signal,
        }),
      });
    }

    const { data: itemRows, error: itemsError } = await admin
      .from("voice_publication_items")
      .select("item_order, chapter_title, question_text, transcript_text, audio_assets, photo_assets, metadata")
      .eq("publication_id", publication.id)
      .order("item_order", { ascending: true });
    if (itemsError) throw itemsError;

    const items = [];
    for (const item of itemRows || []) {
      const audio = [];
      const photos = [];
      const assets = Array.isArray(item.audio_assets) ? item.audio_assets : [];
      for (let assetIndex = 0; assetIndex < assets.length; assetIndex += 1) {
        const asset = assets[assetIndex];
        const storagePath = String(asset?.storagePath || "").trim();
        if (!storagePath.startsWith(`published/${publication.id}/`)) continue;
        audio.push({
          assetIndex,
          part: finiteNumber(asset?.part),
          purpose: asset?.purpose === 'voice_only' ? 'voice_only'
            : asset?.purpose === 'append' ? 'append' : 'answer',
          durationSeconds: finiteNumber(asset?.durationSeconds)
        });
      }

      const photoAssets = Array.isArray(item.photo_assets) ? item.photo_assets : [];
      for (let assetIndex = 0; assetIndex < photoAssets.length; assetIndex += 1) {
        const asset = photoAssets[assetIndex];
        const storagePath = String(asset?.storagePath || "").trim();
        if (!storagePath.startsWith(`published/${publication.id}/`)) continue;
        photos.push({
          assetIndex,
          width: finiteNumber(asset?.width),
          height: finiteNumber(asset?.height),
          caption: String(asset?.caption || "").trim()
        });
      }

      items.push({
        order: item.item_order,
        chapterTitle: String(item.chapter_title || "").trim(),
        question: String(item.question_text || "").trim(),
        transcript: String(item.transcript_text || "").trim(),
        contributionId: item.metadata?.contributionId || null,
        contributorName: item.metadata?.contributorName || null,
        relationship: item.metadata?.relationship || null,
        themeCode: item.metadata?.themeCode || null,
        sourceUserQuestionId: item.metadata?.sourceUserQuestionId || null,
        audio,
        photos
      });
    }

    const videos = [];
    const videoAssets = Array.isArray(publication.video_assets) ? publication.video_assets : [];
    for (let videoIndex = 0; videoIndex < videoAssets.length; videoIndex += 1) {
      const video = videoAssets[videoIndex];
      const videoPath = String(video?.videoStoragePath || "").trim();
      if (!videoPath.startsWith(`published/${publication.id}/videos/`)) continue;
      videos.push({
        videoIndex,
        slotOrder: finiteInteger(video?.slotOrder) || videoIndex + 1,
        title: String(video?.title || "残したビデオ").trim(),
        prompt: String(video?.promptText || "").trim(),
        transcript: String(video?.transcriptText || "").trim(),
        durationSeconds: finiteNumber(video?.durationSeconds),
        brightnessPercent: normalizeBrightnessPercent(video?.brightnessPercent),
        hasAudioFallback: String(video?.audioStoragePath || "").startsWith(`published/${publication.id}/videos/`),
        hasPoster: String(video?.posterStoragePath || "").startsWith(`published/${publication.id}/videos/`)
      });
    }

    if (items.length === 0 && videos.length === 0) throw new HttpError("Not found", 404);

    const cover = publication.snapshot_metadata?.cover || {};
    const coverPath = String(cover.cover_photo_path || "").trim();
    const coverColor = String(cover.print_color || "").trim();
    return jsonResponse({
      success: true,
      publication: {
        title: String(publication.book_title || "").trim(),
        subtitle: String(publication.book_subtitle || "").trim(),
        subjectName: String(publication.subject_name || "").trim(),
        footerText: String(publication.snapshot_metadata?.footerText || "").trim(),
        hasCover: coverPath.startsWith(`published/${publication.id}/cover/`),
        coverColor: /^#[0-9a-fA-F]{6}$/.test(coverColor) ? coverColor : "#a9bcb6",
        coverTransform: cover.cover_photo_transform || null,
        publishedAt: publication.published_at,
        accessProtected: publication.access_mode === "code",
        items,
        videos
      },
      accessToken: accessResult.accessToken || null
    });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status >= 500) console.error("public-voice", error);
    return jsonResponse({ success: false, error: status === 404 ? "Not found" : "Playback unavailable" }, status);
  }
});

async function createAssetResponse({ admin, body, publication, familyShelf, readPrivateAsset }: any) {
  const signedLifetime = familyShelf ? 60 : SIGNED_URL_LIFETIME_SECONDS;
  const kind = String(body.kind || "").trim().toLowerCase();
  const videoKinds = new Set(["video", "video_audio", "video_poster"]);
  if (kind !== "audio" && kind !== "photo" && kind !== "cover" && !videoKinds.has(kind)) {
    throw new HttpError("Invalid asset", 400);
  }

  if (kind === "cover") {
    const storagePath = String(publication.snapshot_metadata?.cover?.cover_photo_path || "").trim();
    if (!storagePath.startsWith(`published/${publication.id}/cover/`)) throw new HttpError("Not found", 404);
    if (familyShelf) return readPrivateAsset(PHOTO_BUCKET, storagePath);
    const { data: signed, error: signedError } = await admin.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(storagePath, signedLifetime);
    if (signedError || !signed?.signedUrl) throw new HttpError("Playback unavailable", 503);
    return jsonResponse({ success: true, asset: {
      kind, url: signed.signedUrl, expiresInSeconds: signedLifetime
    } });
  }

  if (videoKinds.has(kind)) {
    const videoIndex = finiteInteger(body.videoIndex);
    if (videoIndex === null || videoIndex < 0) throw new HttpError("Invalid asset", 400);
    const videos = Array.isArray(publication.video_assets) ? publication.video_assets : [];
    const video = videos[videoIndex];
    const property = kind === "video"
      ? "videoStoragePath"
      : kind === "video_audio"
        ? "audioStoragePath"
        : "posterStoragePath";
    const storagePath = String(video?.[property] || "").trim();
    if (!storagePath.startsWith(`published/${publication.id}/videos/`)) {
      throw new HttpError("Not found", 404);
    }

    if (familyShelf && kind !== "video") return readPrivateAsset(VIDEO_BUCKET, storagePath);
    const lifetimeSeconds = kind === "video" && !familyShelf ? 10 * 60 : signedLifetime;
    const { data: signed, error: signedError } = await admin.storage
      .from(VIDEO_BUCKET)
      .createSignedUrl(storagePath, lifetimeSeconds);
    if (signedError || !signed?.signedUrl) {
      console.error("public-voice video signed URL", { kind, videoIndex, signedError });
      throw new HttpError("Playback unavailable", 503);
    }

    return jsonResponse({
      success: true,
      asset: {
        kind,
        videoIndex,
        url: signed.signedUrl,
        expiresInSeconds: lifetimeSeconds
      }
    });
  }

  const itemOrder = finiteInteger(body.itemOrder);
  const assetIndex = finiteInteger(body.assetIndex);
  if (!itemOrder || itemOrder < 1 || assetIndex === null || assetIndex < 0) {
    throw new HttpError("Invalid asset", 400);
  }

  const column = kind === "audio" ? "audio_assets" : "photo_assets";
  const { data: item, error: itemError } = await admin
    .from("voice_publication_items")
    .select(column)
    .eq("publication_id", publication.id)
    .eq("item_order", itemOrder)
    .maybeSingle();
  if (itemError) throw itemError;

  const assets = Array.isArray(item?.[column]) ? item[column] : [];
  const asset = assets[assetIndex];
  const storagePath = String(asset?.storagePath || "").trim();
  if (!storagePath.startsWith(`published/${publication.id}/`)) throw new HttpError("Not found", 404);

  const bucket = kind === "audio" ? AUDIO_BUCKET : PHOTO_BUCKET;
  if (familyShelf) return readPrivateAsset(bucket, storagePath);
  const { data: signed, error: signedError } = await admin.storage
    .from(bucket)
    .createSignedUrl(storagePath, signedLifetime);
  if (signedError || !signed?.signedUrl) {
    console.error("public-voice asset signed URL", { kind, itemOrder, assetIndex, signedError });
    throw new HttpError("Playback unavailable", 503);
  }

  return jsonResponse({
    success: true,
    asset: {
      kind,
      itemOrder,
      assetIndex,
      url: signed.signedUrl,
      expiresInSeconds: signedLifetime
    }
  });
}

async function readFamilyShelfAsset({ supabaseUrl, serviceRoleKey, bucket, path, signal }: {
  supabaseUrl: string;
  serviceRoleKey: string;
  bucket: string;
  path: string;
  signal: AbortSignal;
}) {
  const objectPath = [bucket, ...path.split("/")].map(encodeURIComponent).join("/");
  const object = await fetch(`${supabaseUrl}/storage/v1/object/authenticated/${objectPath}`, {
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
    signal,
  }).catch(() => null);
  if (!object) throw new HttpError("Playback unavailable", 503);
  if (!object.ok || !object.body) {
    await object.body?.cancel();
    if (object.status >= 500 || object.status === 429) throw new HttpError("Playback unavailable", 503);
    throw new HttpError("Not found", 404);
  }

  return new Response(object.body, {
    headers: {
      ...corsHeaders,
      "Cache-Control": "private, no-store",
      "Content-Type": "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "X-Media-Type": object.headers.get("Content-Type") || "",
      "Access-Control-Expose-Headers": "X-Media-Type",
    },
  });
}

async function authorizePublication({ req, body, admin, publication }: any) {
  if (publication.access_mode !== "code") return { authorized: true };

  const authHeader = req.headers.get("Authorization") || "";
  if (authHeader) {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const authClient = createClient(supabaseUrl, serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: { user } } = await authClient.auth.getUser();
    if (user) {
      const [{ data: canManage }, { data: canView }, { data: project }] = await Promise.all([
        authClient.rpc("can_manage_book_cover", { input_project_id: publication.book_project_id }),
        authClient.rpc("shared_story_recipient_can_view", { input_book_project_id: publication.book_project_id }),
        admin
          .from("book_projects")
          .select("owner_user_id, purchaser_user_id")
          .eq("id", publication.book_project_id)
          .maybeSingle()
      ]);
      const { data: managed, error: familyError } = await admin.rpc('family_managed', { p: publication.book_project_id });
      if (familyError) throw new Error('Family authorization unavailable');
      const isOwnerOrPurchaser = !managed && (project?.owner_user_id === user.id || project?.purchaser_user_id === user.id);
      if (canManage || canView || isOwnerOrPurchaser) return { authorized: true };
    }
  }

  const accessToken = String(body.accessToken || "").trim();
  if (accessToken) {
    const tokenHash = await sha256Hex(accessToken);
    const { data: session } = await admin
      .from("voice_publication_access_sessions")
      .select("id, expires_at")
      .eq("publication_id", publication.id)
      .eq("token_hash", tokenHash)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (session) {
      await admin
        .from("voice_publication_access_sessions")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", session.id);
      return { authorized: true, accessToken };
    }
  }

  const accessCode = String(body.accessCode || "").trim();
  if (!accessCode) return { authorized: false, invalidCode: false };
  if (!/^[0-9]{4,8}$/.test(accessCode)) return { authorized: false, invalidCode: true };

  const { data: codeIsValid, error: verifyError } = await admin.rpc("verify_voice_publication_access_code", {
    input_publication_id: publication.id,
    input_code: accessCode
  });
  if (verifyError) throw verifyError;
  if (!codeIsValid) return { authorized: false, invalidCode: true };

  const issuedToken = randomHex(32);
  const tokenHash = await sha256Hex(issuedToken);
  const expiresAt = new Date(Date.now() + ACCESS_SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { error: sessionError } = await admin
    .from("voice_publication_access_sessions")
    .insert({ publication_id: publication.id, token_hash: tokenHash, expires_at: expiresAt });
  if (sessionError) throw sessionError;

  return { authorized: true, accessToken: issuedToken };
}

class HttpError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function finiteNumber(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function normalizeBrightnessPercent(value: unknown) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(30, Math.max(-20, Math.round(parsed)));
}

function finiteInteger(value: unknown) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

async function requestClientHash(req: Request, secret: string) {
  const forwarded = String(req.headers.get("x-forwarded-for") || "")
    .split(",")[0]
    .trim();
  const address = forwarded
    || String(req.headers.get("cf-connecting-ip") || "").trim()
    || String(req.headers.get("x-real-ip") || "").trim()
    || "unknown";
  return sha256Hex(`public-voice:${address}:${secret}`);
}

function randomHex(byteLength: number) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function jsonResponse(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      ...extraHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0"
    }
  });
}
