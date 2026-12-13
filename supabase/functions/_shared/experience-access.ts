import { requireFamilyProjectAccess } from "./family-access.ts";
export async function requireExperienceProcessing(
  admin: any,
  projectId: string,
  actorId: string,
  answerId = "",
  userQuestionId = "",
  context: "default" | "publication" = "default",
  pendingAudioPaths: string[] = [],
) {
  if (!projectId) throw new Error("bookProjectId is required");
  let hasStoredAnswer = false;
  let storedQuestionId = "";
  // Never let a supplied active project mask an existing answer from a stopped project.
  if (/^[0-9a-f-]{36}$/i.test(answerId)) {
    const {data: answer,error} = await admin.from("answers").select("book_project_id,user_question_id").eq("id",answerId).maybeSingle();
    if (error) throw error;
    if (answer && answer.book_project_id !== projectId) throw new Error("Forbidden");
    hasStoredAnswer = Boolean(answer);
    storedQuestionId = answer?.user_question_id || "";
  }
  if (storedQuestionId && userQuestionId && storedQuestionId !== userQuestionId) throw new Error("Forbidden");
  const {data: unpaidTrial, error: trialError} = await admin.rpc("unpaid_trial_project", {input_project_id: projectId});
  if (trialError) throw trialError;
  if (unpaidTrial) {
    const questionId = storedQuestionId || userQuestionId;
    if (!/^[0-9a-f-]{36}$/i.test(questionId)) throw new Error("本編は購入後に利用できます");
    const {data: allowedQuestion, error: questionError} = await admin.rpc("unpaid_trial_question", {
      input_project_id: projectId, input_question_id: questionId
    });
    if (questionError) throw questionError;
    if (allowedQuestion !== true) throw new Error("本編は購入後に利用できます");
  }
  // A first recording is uploaded before the answer is inserted. Its upload
  // reservation binds the caller, project, question and future answer ID.
  let authorizationAnswerId = answerId;
  if (!hasStoredAnswer && pendingAudioPaths.length && /^[0-9a-f-]{36}$/i.test(answerId)
    && /^[0-9a-f-]{36}$/i.test(userQuestionId)) {
    const projectPrefix = `${actorId}/${projectId}/${answerId}/`;
    const legacyPrefix = `${actorId}/${answerId}/`;
    const pathsMatch = pendingAudioPaths.every(path => {
      const prefix = path.startsWith(projectPrefix) ? projectPrefix : legacyPrefix;
      return path.startsWith(prefix) && /^part-\d+(?:-[0-9a-f-]{36})?\.(?:mp4|aac|webm)$/i.test(path.slice(prefix.length));
    });
    if (pathsMatch) {
      const {data: permit, error} = await admin.from("trial_audio_upload_permits")
        .select("answer_id")
        .eq("project_id", projectId)
        .eq("answer_id", answerId)
        .eq("actor_id", actorId)
        .eq("question_id", userQuestionId)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      if (permit) authorizationAnswerId = "";
    }
  }
  if (await requireFamilyProjectAccess(admin, projectId, actorId, "process", authorizationAnswerId, context)) {
    const {data, error} = await admin.rpc("experience_data_allowed", {input_project_id: projectId, input_write: true});
    if (error || data !== true) throw new Error("Production access suspended");
    return;
  }
  const {error} = await admin.rpc("assert_experience_processing",{input_project_id:projectId,input_actor_id:actorId});
  if (error) throw new Error(error.message);
}
