import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { addMediaSize, demoMediaBucket, mapPublicationMedia, publicationPaths, ReviewError } from "./media.js";
import fixture from "./people.json" with { type: "json" };

const url = Deno.env.get("SUPABASE_URL")!;
const client = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const editor = "sugawara@saltlight.co.jp";
const table = "tsumugi_demo_publication";
const ids: Record<string, string> = fixture.people;
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const photoType = /^image\/(jpeg|png|webp)$/;
const audioType = /^audio\/(mp4|mpeg|webm|ogg|wav|wave|aac|x-m4a|x-wav)$/;

type SourceMedia = { bucket: string; path: string; size: number; mime: string; version: string };
const publicationMedia = client.storage.from(demoMediaBucket);

function validateSelection(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 20 ||
      value.some(id => typeof id !== "string" || !uuid.test(id)) ||
      new Set(value).size !== value.length) throw new ReviewError("公開する項目を選び直してください。");
  return value.sort();
}

async function enumerate(ownerId: string) {
  const [records, stories] = await Promise.all([
    client.from("family_record_assets")
      .select("id,title,caption,event_year,event_month,event_day,adjustment_id,created_at,family_record_people(person_id)")
      .eq("family_id", fixture.familyId).eq("owner_user_id", ownerId).eq("asset_type", "photo")
      .eq("ready", true).is("removed_at", null).order("id"),
    client.from("family_free_stories").select("id,person_id,question_slot,question_key,question_text,body,transcript_readable,updated_at")
      .eq("family_id", fixture.familyId).eq("created_by", ownerId).eq("visibility", "family")
      .in("person_id", Object.keys(ids)).order("id"),
  ]);
  if (records.error || stories.error) throw records.error || stories.error;
  return {
    records: records.data.filter(record => record.family_record_people.length &&
      record.family_record_people.every(person => Object.hasOwn(ids, person.person_id))),
    stories: stories.data,
  };
}

async function snapshot(ownerId: string, content: Awaited<ReturnType<typeof enumerate>>, skipEmptyStories = false) {
  let bytes = 0;
  const media: SourceMedia[] = [];
  async function mediaReference(bucket: string, path: string, type: RegExp) {
    const { data, error } = await client.storage.from(bucket).info(path);
    if (error || !data) throw new ReviewError("選んだファイルを取得できませんでした。");
    const mime = data.contentType?.split(";")[0] || "";
    if (!type.test(mime)) throw new ReviewError("公開に対応していないファイル形式です。");
    const size = data.size ?? 0;
    bytes = addMediaSize(bytes, size);
    return String(media.push({ bucket, path, size, mime, version: data.version }) - 1);
  }

  const records = [];
  for (const row of content.records) {
    const variant = row.adjustment_id ? "adjusted-" + row.adjustment_id : "original";
    records.push({
      id: row.id, title: row.title, memo: row.caption, year: row.event_year, month: row.event_month,
      day: row.event_day, createdAt: row.created_at,
      personIds: row.family_record_people.map(person => ids[person.person_id]).sort(),
      sourceUrl: await mediaReference("family-record-media", `${ownerId}/${row.id}/${variant}`, photoType),
    });
  }
  const stories = [];
  for (const row of content.stories) {
    const audio = await client.from("family_free_story_media").select("id,storage_bucket,storage_path")
      .eq("story_id", row.id).eq("uploaded_by", ownerId).eq("asset_type", "audio")
      .is("record_asset_id", null).order("id");
    if (audio.error) throw audio.error;
    const clips = [];
    for (const clip of audio.data) {
      if (!["family-free-media", "audio"].includes(clip.storage_bucket) ||
          !clip.storage_path.startsWith(ownerId + "/")) throw new ReviewError("語りの音声を確認できませんでした。");
      clips.push(await mediaReference(clip.storage_bucket, clip.storage_path, audioType));
    }
    const body = row.body || row.transcript_readable || "";
    if (!body.trim() && !clips.length) {
      if (skipEmptyStories) continue;
      throw new ReviewError("内容のない語りが選ばれています。");
    }
    stories.push({
      id: row.id, personId: ids[row.person_id], slot: row.question_slot, key: row.question_key,
      question: row.question_text, body, updatedAt: row.updated_at, clips,
    });
  }
  return { snapshot: { records, stories }, media };
}

type Publication = Awaited<ReturnType<typeof snapshot>>["snapshot"];

async function signPublishedMedia(snapshot: Publication) {
  const paths = publicationPaths(snapshot);
  const signed = new Map<string, string>();
  for (let i = 0; i < paths.length; i += 100) {
    const { data, error } = await publicationMedia.createSignedUrls(paths.slice(i, i + 100), 86_400);
    if (error) throw error;
    for (const item of data) {
      if (item.path && item.signedUrl) signed.set(item.path, item.signedUrl);
    }
  }
  if (signed.size !== paths.length) throw new Error("Published media could not be signed");
  return mapPublicationMedia(snapshot, (path: string) => signed.get(path) ?? path);
}

async function previewMedia({ snapshot, media }: Awaited<ReturnType<typeof snapshot>>) {
  const urls = await Promise.all(media.map(async ({ bucket, path }) => {
    const { data, error } = await client.storage.from(bucket).createSignedUrl(path, 600);
    if (error) throw error;
    return data.signedUrl;
  }));
  return mapPublicationMedia(snapshot, (index: string) => urls[Number(index)]);
}

async function removePublishedMedia(paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    try {
      const { error } = await publicationMedia.remove(paths.slice(i, i + 100));
      if (error) console.error("Tsumugi demo media cleanup failed", error.name);
    } catch {
      console.error("Tsumugi demo media cleanup failed");
    }
  }
}

async function copyPublication(selection: Awaited<ReturnType<typeof snapshot>>) {
  const prefix = "published/" + crypto.randomUUID();
  const paths = selection.media.map((_, index) => prefix + "/" + index);
  for (let i = 0; i < paths.length; i += 4) {
    const copied = await Promise.allSettled(selection.media.slice(i, i + 4).map(async (source, index) => {
      const target = paths[i + index];
      const { error } = await client.storage.from(source.bucket).copy(source.path, target, {
        destinationBucket: demoMediaBucket,
      });
      if (error) throw error;
      const result = await publicationMedia.info(target);
      if (result.error || result.data.size !== source.size ||
          result.data.contentType?.split(";")[0] !== source.mime) {
        throw new Error("Published media does not match the reviewed file");
      }
    }));
    if (copied.some(result => result.status === "rejected")) {
      await removePublishedMedia(paths.slice(0, i + 4));
      throw new ReviewError("公開するファイルを保存できませんでした。少し待ってから、もう一度お試しください。");
    }
  }
  return mapPublicationMedia(selection.snapshot, (index: string) => paths[Number(index)]);
}

async function fingerprint(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async request => {
  const send = (data: unknown, status = 200) => Response.json(data, { status, headers });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return send({}, 405);
  try {
    const data = await request.json().catch(() => null);
    if (data?.action === "read") {
      const published = await client.from(table).select("snapshot").eq("singleton", true).single();
      if (published.error) throw published.error;
      return send(await signPublishedMedia(published.data.snapshot));
    }
    const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return send({ error: "ログインしてください。" }, 401);
    const { data: { user } } = await client.auth.getUser(token);
    if (!user || user.email?.toLowerCase() !== editor || !user.email_confirmed_at) return send({}, 403);
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
    });
    const homes = await caller.rpc("list_family_place_households");
    if (homes.error || !homes.data?.some((home: {id: string; can_manage: boolean}) =>
      home.id === fixture.familyId && home.can_manage)) return send({}, 403);

    const published = await client.from(table).select("revision,snapshot,published_at").eq("singleton", true).single();
    if (published.error) throw published.error;
    if (data?.action === "list") {
      const { records, stories } = await enumerate(user.id);
      return send({
        revision: published.data.revision, publishedAt: published.data.published_at,
        recordIds: published.data.snapshot.records.map((item: {id: string}) => item.id),
        storyIds: published.data.snapshot.stories.map((item: {id: string}) => item.id),
        records: records.map(row => ({id: row.id, title: row.title, personIds: row.family_record_people.map(p => ids[p.person_id])})),
        stories: stories.map(row => ({id: row.id, title: row.question_text, personIds: [ids[row.person_id]]})),
      });
    }
    if (!["refresh", "review", "publish"].includes(data?.action)) return send({}, 400);
    let selection: Awaited<ReturnType<typeof snapshot>>;
    if (data.action === "refresh") {
      selection = await snapshot(user.id, await enumerate(user.id), true);
    } else {
      // Keep the previous flow working for tabs that were opened before the update.
      if (data.revision !== published.data.revision) {
        return send({ error: "公開内容が先に更新されました。一覧を開き直してください。" }, 409);
      }
      const recordIds = validateSelection(data.recordIds);
      const storyIds = validateSelection(data.storyIds);
      const content = await enumerate(user.id);
      const records = content.records.filter(item => recordIds.includes(item.id));
      const stories = content.stories.filter(item => storyIds.includes(item.id));
      if (records.length !== recordIds.length || stories.length !== storyIds.length) {
        throw new ReviewError("選んだ項目の一部が変わりました。一覧を更新して選び直してください。");
      }
      selection = await snapshot(user.id, { records, stories });
      const digest = await fingerprint(selection);
      if (data.action === "review") return send({ selection: await previewMedia(selection), digest });
      if (data.digest !== digest) {
        return send({ error: "確認後に内容が変更されました。もう一度、公開する内容を確認してください。" }, 409);
      }
    }
    const nextSnapshot = await copyPublication(selection);
    const updated = await client.from(table).update({
      snapshot: nextSnapshot, revision: published.data.revision + 1, published_at: new Date().toISOString(),
    }).eq("singleton", true).eq("revision", published.data.revision).select("revision").maybeSingle();
    if (updated.error) throw updated.error;
    if (!updated.data) {
      await removePublishedMedia(publicationPaths(nextSnapshot));
      return send({ error: "公開デモが先に更新されました。もう一度お試しください。" }, 409);
    }
    await removePublishedMedia(publicationPaths(published.data.snapshot));
    return send({ revision: updated.data.revision });
  } catch (error) {
    if (error instanceof ReviewError) return send({ error: error.message }, 400);
    return send({ error: "公開デモの内容を処理できませんでした。" }, 500);
  }
});
