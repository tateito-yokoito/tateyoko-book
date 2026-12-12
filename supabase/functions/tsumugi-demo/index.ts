import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { encodeBase64 } from "jsr:@std/encoding@1.0.10/base64";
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

class ReviewError extends Error {}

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
  async function dataUrl(bucket: string, path: string, type: RegExp) {
    const { data, error } = await client.storage.from(bucket).download(path);
    if (error || !data) throw new ReviewError("選んだファイルを取得できませんでした。");
    const mime = data.type.split(";")[0];
    if (!type.test(mime) || !data.size) throw new ReviewError("公開に対応していないファイル形式です。");
    bytes += data.size;
    if (bytes > 8_000_000) throw new ReviewError("公開するファイルの合計は8MBまでです。点数を減らすか、小さめの写真に差し替えてください。");
    return `data:${mime};base64,${encodeBase64(await data.arrayBuffer())}`;
  }

  const records = [];
  for (const row of content.records) {
    const variant = row.adjustment_id ? "adjusted-" + row.adjustment_id : "original";
    records.push({
      id: row.id, title: row.title, memo: row.caption, year: row.event_year, month: row.event_month,
      day: row.event_day, createdAt: row.created_at,
      personIds: row.family_record_people.map(person => ids[person.person_id]).sort(),
      sourceUrl: await dataUrl("family-record-media", `${ownerId}/${row.id}/${variant}`, photoType),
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
      clips.push(await dataUrl(clip.storage_bucket, clip.storage_path, audioType));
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
  return { records, stories };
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
      return send(published.data.snapshot);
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
      if (data.action === "review") return send({ selection, digest });
      if (data.digest !== digest) {
        return send({ error: "確認後に内容が変更されました。もう一度、公開する内容を確認してください。" }, 409);
      }
    }
    const updated = await client.from(table).update({
      snapshot: selection, revision: published.data.revision + 1, published_at: new Date().toISOString(),
    }).eq("singleton", true).eq("revision", published.data.revision).select("revision").maybeSingle();
    if (updated.error) throw updated.error;
    if (!updated.data) return send({ error: "公開デモが先に更新されました。もう一度お試しください。" }, 409);
    return send({ revision: updated.data.revision });
  } catch (error) {
    if (error instanceof ReviewError) return send({ error: error.message }, 400);
    return send({ error: "公開デモの内容を処理できませんでした。" }, 500);
  }
});
