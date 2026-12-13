export function requiresMainExperienceStart(question) {
  // The optional opening question is appended to the stored sequence even
  // though it belongs to the starting conversation.
  const openingFree = question?.onboarding_group === "starting_conversation"
    && question.question_id === "BOOK_OPTIONAL_OPENING_FREE";
  return Boolean(question) && question.onboarding_group !== "trial_experience" && !openingFree &&
    (question.sequence_order == null || Number(question.sequence_order) > 4);
}

export function needsMainExperienceIntroduction(project, question, requestedScene, access) {
  return project?.onboarding_status === "completed" &&
    requiresMainExperienceStart(question) &&
    ["theme_resume", "daily_mic_check", 1].includes(requestedScene) &&
    access?.policy_version === "2.0" && access.paid === true &&
    !access.main_started_at;
}
