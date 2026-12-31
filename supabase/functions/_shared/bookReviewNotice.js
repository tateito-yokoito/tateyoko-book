// QA assignment is stored in Auth app_metadata by operations, outside customer control.
export function bookReviewNoticeDestination(owner, projectId, qaEmail) {
  const metadata = owner?.app_metadata;
  const isQa = metadata?.qa_scope === "print-flow" || metadata?.qa_book_review_project_id != null;
  if (!isQa) return { kind: "operations" };

  const to = qaEmail?.trim();
  if (metadata.qa_only !== true || metadata.qa_scope !== "print-flow" ||
      metadata.qa_book_review_project_id !== projectId ||
      !/^qa-print-flow-buyer-[0-9a-f]+@example\.invalid$/i.test(owner.email || "") ||
      !/^[^\s,@<>]+@[^\s,@<>]+\.[^\s,@<>]+$/.test(to || "")) {
    return { kind: "blocked" };
  }

  return { kind: "qa", to };
}
