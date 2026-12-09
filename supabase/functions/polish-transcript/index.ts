import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { buildAnswerPrompt, buildCandidateRules, readStoryParagraphs, storyEditingRules } from "../_shared/story-ai-prompts.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireExperienceProcessing } from "../_shared/experience-access.ts";
import { requireFamilyProjectAccess, familyPendingVoiceScope } from "../_shared/family-access.ts";
import { assertHelperAnswerVisible } from "../_shared/helper-private-access.ts";
import { editableSeasonalMemory } from "../_shared/seasonal-memory-access.ts";
import { editableFreeStory } from "../_shared/free-story-access.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

type ProperNounCandidate = {
  term_type: "person" | "place" | "organization" | "school" | "other";
  canonical_value: string;
  reading: string;
  context_label: string;
  confidence: number;
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const openaiApiKey = Deno.env.get("OPENAI_API_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!openaiApiKey) throw new Error("OPENAI_API_KEY is not set");
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Supabase environment variables are not set");
    }

    const authHeader = req.headers.get("Authorization") || "";
    const authClient = createClient(supabaseUrl, serviceRoleKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const {
      data: { user },
      error: userError
    } = await authClient.auth.getUser();

    if (userError || !user) throw new Error("Unauthorized");

    const serviceClient = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json();
    const freeStoryId = String(body.freeStoryId || "").trim();
    const seasonalRecordId = String(body.seasonalRecordId || "").trim();
    if (freeStoryId && seasonalRecordId) throw new Error("Forbidden");
    const answerId = freeStoryId || seasonalRecordId || String(body.answerId || "").trim();
    const transcriptRaw = String(body.transcriptRaw || "").trim();
    const questionText = String(body.questionText || "").trim();
    const bookProjectId = String(body.bookProjectId || "").trim();
    const mode = body.mode === "life_outline" ? "life_outline" : "answer";

    if (!answerId) throw new Error("answerId is required");
    const pendingVoice = seasonalRecordId || freeStoryId ? null : await familyPendingVoiceScope(serviceClient, body, user.id);
    let processingAnswerId = answerId;
    const userQuestionId = String(body.userQuestionId || "").trim();
    if (freeStoryId) {
      await editableFreeStory(serviceClient, authClient, freeStoryId);
      const {data:reserved,error:rateError}=await serviceClient.rpc("reserve_family_story_ai",{input_actor:user.id});
      if (rateError) throw new Error("Service unavailable");
      if (!reserved) throw new Error("時間を置いてから、もう一度お試しください。");
    } else if (seasonalRecordId) {
      await editableSeasonalMemory(authClient, serviceClient, seasonalRecordId, bookProjectId);
    } else if (bookProjectId && !pendingVoice) {
      const familyProject = await requireProjectAccess(serviceClient, bookProjectId, user.id);
      if (familyProject && userQuestionId) {
        processingAnswerId = await resolveBookPolishAnswer(serviceClient, bookProjectId, userQuestionId, answerId);
      }
      if (processingAnswerId) {
        await assertHelperAnswerVisible(serviceClient, bookProjectId, user.id, processingAnswerId, true);
      }
    }

    if (!seasonalRecordId && !freeStoryId && !pendingVoice) {
      await requireExperienceProcessing(serviceClient, bookProjectId, user.id, processingAnswerId, userQuestionId);
    }

    if (!transcriptRaw) {
      return jsonResponse({
        success: true,
        answerId,
        transcript_clean: "",
        transcript_readable: "",
        transcript_essay: "",
        extracted_snippet: "「静かな時間が流れていました」",
        proper_noun_candidate_count: 0
      });
    }

    const prompt = mode === "life_outline"
      ? buildLifeOutlinePrompt(questionText, transcriptRaw)
      : buildAnswerPrompt(questionText, transcriptRaw);
    const requestController = new AbortController();
    const timeoutId = setTimeout(() => requestController.abort(), 25000);
    const openaiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      signal: requestController.signal,
      headers: {
        Authorization: `Bearer ${openaiApiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        input: [
          {
            role: "system",
            content: mode === "life_outline" ? "あなたは家族の語りを本にする日本語編集者です。必ずJSONのみを返してください。"
              : `必ずJSONのみを返してください。\n\n${storyEditingRules}`
          },
          { role: "user", content: prompt }
        ],
        temperature: mode === "life_outline" ? 0.4 : 0.2,
        max_output_tokens: mode === "life_outline" ? 2500 : 3300
      })
    }).finally(() => clearTimeout(timeoutId));

    if (!openaiRes.ok) {
      const errorText = await openaiRes.text();
      console.error("OpenAI polish error", errorText);
      throw new Error("文章整形に失敗しました");
    }

    const openaiJson = await openaiRes.json();
    const outputText = extractOutputText(openaiJson);
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(outputText);
    } catch (_error) {
      console.error("JSON parse failed", outputText);
    }

    const transcriptClean = mode === "life_outline"
      ? ""
      : String(parsed.transcript_clean || transcriptRaw).trim();
    const transcriptReadable = readStoryParagraphs(parsed.transcript_readable) || transcriptClean || transcriptRaw;
    const transcriptEssay = readStoryParagraphs(parsed.transcript_essay);
    const extractedSnippet = String(
      parsed.extracted_snippet || makeSnippet(transcriptRaw)
    ).trim();
    const candidates = sanitizeCandidates(parsed.proper_noun_candidates);

    let savedCandidateCount = 0;
    if (!seasonalRecordId && bookProjectId && candidates.length > 0 && (!pendingVoice || pendingVoice.subject)) {
      savedCandidateCount = await saveCandidates(
        serviceClient,
        bookProjectId,
        user.id,
        candidates
      );
    }

    return jsonResponse({
      success: true,
      answerId,
      transcript_clean: transcriptClean,
      transcript_readable: transcriptReadable,
      transcript_essay: transcriptEssay,
      extracted_snippet: extractedSnippet,
      proper_noun_candidate_count: savedCandidateCount
    });
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return jsonResponse(
      { success: false, error: message },
      message === "Unauthorized" ? 401 : message === "Forbidden" ? 403 : 500
    );
  }
});

function buildLifeOutlinePrompt(questionText: string, transcriptRaw: string) {
  return `
あなたは、家族の語りを本に残す日本語編集者です。

複数の語りを、後から読む人にその人の人生全体が伝わる人物紹介文へまとめてください。

【最重要ルール】
- 本人が話していない年代、地名、出来事、感情を足さない
- 現在から話し始めていても、生まれ育ちから現在へ自然に並べ替える
- 問いや見出しを本文に残さない
- 同じ内容を繰り返さない
- 各文章は1200字以内を目安にする
- 必ずJSONのみで返す

【編集の指示】
${questionText}

【複数の語り】
${transcriptRaw}

${buildCandidateRules()}

【返却形式】
{
  "transcript_readable": "本人の声を残した読みやすい人物紹介文",
  "transcript_essay": "事実を変えずに読み物として整えた人物紹介文",
  "extracted_snippet": "印象的な短い一文",
  "proper_noun_candidates": [
    {
      "term_type": "person|place|organization|school|other",
      "canonical_value": "語りから聞き取れた固有名詞",
      "reading": "分かる場合の読み",
      "context_label": "語り手との関係や意味",
      "confidence": 0.0
    }
  ]
}
`.trim();
}

// The text editor supplies a request UUID until an answer exists. Only fall
// back to a question scope for a real, available question in this BOOK.
async function resolveBookPolishAnswer(
  admin: ReturnType<typeof createClient>, projectId: string, questionId: string, answerId: string
) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(answerId) || !uuid.test(questionId)) return answerId;
  const { data: answer, error: answerError } = await admin.from("answers")
    .select("id").eq("id", answerId).maybeSingle();
  if (answerError) throw answerError;
  if (answer) return answerId;

  const { data: question, error: questionError } = await admin.from("user_questions")
    .select("id").eq("id", questionId).eq("book_project_id", projectId).eq("is_active", true).maybeSingle();
  if (questionError || !question) throw new Error("Forbidden");
  const { data: allowed, error: accessError } = await admin.rpc("family_question_allowed", { q: questionId });
  if (accessError || allowed !== true) throw new Error("Forbidden");

  const { data: existing, error: existingError } = await admin.from("answers")
    .select("id").eq("book_project_id", projectId).eq("user_question_id", questionId)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (existingError) throw existingError;
  return existing?.id || "";
}

async function requireProjectAccess(
  serviceClient: ReturnType<typeof createClient>,
  bookProjectId: string,
  userId: string
) {
  if (await requireFamilyProjectAccess(serviceClient, bookProjectId, userId)) return true;
  const { data: project, error: projectError } = await serviceClient
    .from("book_projects")
    .select("owner_user_id")
    .eq("id", bookProjectId)
    .maybeSingle();
  if (projectError) throw projectError;
  if (!project) throw new Error("Forbidden");
  if (project.owner_user_id === userId) return false;

  const { data: supporter, error: supporterError } = await serviceClient
    .from("project_supporters")
    .select("id")
    .eq("book_project_id", bookProjectId)
    .eq("supporter_user_id", userId)
    .eq("status", "active")
    .eq("can_operate_recording", true)
    .maybeSingle();
  if (supporterError) throw supporterError;
  if (!supporter) throw new Error("Forbidden");
  return false;
}

function sanitizeCandidates(value: unknown): ProperNounCandidate[] {
  if (!Array.isArray(value)) return [];
  const allowedTypes = new Set(["person", "place", "organization", "school", "other"]);
  const seen = new Set<string>();
  const candidates: ProperNounCandidate[] = [];

  for (const raw of value.slice(0, 8)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const canonicalValue = String(item.canonical_value || "").trim().slice(0, 80);
    const normalized = canonicalValue.toLocaleLowerCase("ja-JP");
    if (!canonicalValue || seen.has(normalized)) continue;
    seen.add(normalized);
    const requestedType = String(item.term_type || "other");
    const confidenceValue = Number(item.confidence);
    candidates.push({
      term_type: allowedTypes.has(requestedType)
        ? requestedType as ProperNounCandidate["term_type"]
        : "other",
      canonical_value: canonicalValue,
      reading: String(item.reading || "").trim().slice(0, 80),
      context_label: String(item.context_label || "").trim().slice(0, 120),
      confidence: Number.isFinite(confidenceValue)
        ? Math.min(1, Math.max(0, confidenceValue))
        : 0.4
    });
  }
  return candidates;
}

async function saveCandidates(
  serviceClient: ReturnType<typeof createClient>,
  bookProjectId: string,
  userId: string,
  candidates: ProperNounCandidate[]
) {
  let savedCount = 0;
  try {
    const { data: existingRows, error } = await serviceClient
      .from("story_context_terms")
      .select("id, canonical_value, reading, context_label, status, confidence, observation_count")
      .eq("book_project_id", bookProjectId);
    if (error) throw error;

    const existingByValue = new Map(
      (existingRows || []).map((row) => [
        String(row.canonical_value || "").trim().toLocaleLowerCase("ja-JP"),
        row
      ])
    );

    for (const candidate of candidates) {
      const key = candidate.canonical_value.toLocaleLowerCase("ja-JP");
      const existing = existingByValue.get(key);
      if (existing?.status === "confirmed" || existing?.status === "rejected") continue;

      if (existing) {
        const { error: updateError } = await serviceClient
          .from("story_context_terms")
          .update({
            term_type: candidate.term_type,
            reading: existing.reading || candidate.reading || null,
            context_label: existing.context_label || candidate.context_label || null,
            confidence: Math.max(Number(existing.confidence || 0), candidate.confidence),
            observation_count: Number(existing.observation_count || 1) + 1
          })
          .eq("id", existing.id);
        if (!updateError) savedCount += 1;
        else console.warn("proper noun candidate update skipped", updateError);
      } else {
        const { error: insertError } = await serviceClient
          .from("story_context_terms")
          .insert({
            book_project_id: bookProjectId,
            term_type: candidate.term_type,
            canonical_value: candidate.canonical_value,
            reading: candidate.reading || null,
            context_label: candidate.context_label || null,
            source: "transcript_candidate",
            status: "candidate",
            confidence: candidate.confidence,
            created_by_user_id: userId
          });
        if (!insertError) savedCount += 1;
        else console.warn("proper noun candidate insert skipped", insertError);
      }
    }
  } catch (error) {
    // Candidate collection is optional and must never make the polished text fail.
    console.warn("proper noun candidate storage skipped", error);
  }
  return savedCount;
}

function extractOutputText(openaiJson: any) {
  if (typeof openaiJson.output_text === "string") return openaiJson.output_text;
  const parts: string[] = [];
  for (const item of openaiJson.output || []) {
    for (const content of item.content || []) {
      if (content.type === "output_text" && content.text) parts.push(content.text);
    }
  }
  return parts.join("\n").trim();
}

function makeSnippet(text: string) {
  const cleanText = String(text || "").trim();
  if (!cleanText) return "「静かな時間が流れていました」";
  return `「${cleanText.slice(0, 45)}${cleanText.length > 45 ? "…" : ""}」`;
}

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}
