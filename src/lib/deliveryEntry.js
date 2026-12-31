// A temporary refresh failure is not evidence that the user is signed out.
export async function readDeliverySession(getSession) {
  let result = await getSession();
  if (result.error?.name === "AuthRetryableFetchError") {
    result = await getSession();
  }
  return {
    session: result.data.session,
    unavailable: result.error?.name === "AuthRetryableFetchError",
  };
}

// Resolve the recipient before loading or creating any account-specific data.
// A valid link for another account requires verification, not an invalid-link error.
export async function resolveDeliveryEntry({ token, session, resolveToken }) {
  if (!token) return { kind: "none", tokenData: null };
  try {
    const tokenData = await resolveToken(token);
    if (!tokenData?.user_id) return { kind: "invalid", tokenData: null };
    return {
      kind: session?.user?.id === tokenData.user_id ? "resume" : "authenticate",
      accountMismatch: Boolean(session?.user?.id && session.user.id !== tokenData.user_id),
      tokenData
    };
  } catch {
    return { kind: "unavailable", tokenData: null };
  }
}

export function withoutDeliveryToken(href) {
  const url = new URL(href);
  url.searchParams.delete("token");
  url.searchParams.delete("journey_link");
  url.searchParams.set("entry", "login");
  return url.toString();
}

export function findNextDeliveryQuestionIndex(questionSet, currentIndex) {
  if (!questionSet?.length) return -1;
  const open = question => question && !["answered", "skipped"].includes(question.status);
  if (open(questionSet[currentIndex])) return currentIndex;
  const later = questionSet.findIndex((question, index) => index > currentIndex && open(question));
  return later >= 0 ? later : questionSet.findIndex(open);
}
