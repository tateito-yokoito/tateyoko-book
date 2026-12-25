const labels = {
  editing: "運営制作中・本人未公開",
  ready: "引き渡し準備完了・本人未公開",
  released: "本人に公開済み",
};

// A private draft indicates editorial progress only. It never starts a contract.
export async function loadInterviewProgress(client, cases, projects = []) {
  const byBook = new Map();
  async function lookup(bookId) {
    const owner = projects.find(project => project.id === bookId)?.owner_user_id;
    const detail = owner ? null : await client.rpc("get_admin_project_detail", { input_project_id: bookId });
    const accountId = owner || detail?.data?.project?.owner_user_id;
    if (detail?.error || !accountId) throw Error("BOOKの所有者を確認できません。");
    const list = await client.rpc("studio_desk", { cmd: "list", account_id: accountId });
    if (list.error) throw Error("制作状況を取得できません。");
    const draft = list.data.find(item => item.id === bookId);
    if (!draft || draft.stage === "new") return null;
    if (!Object.hasOwn(labels, draft.stage)) throw Error("制作状況が不明です。");
    return { accountId, label: labels[draft.stage], private: draft.stage !== "released" };
  }
  return Promise.all(cases.filter(row => row.interview).map(async row => {
    if (row.isClosed) return { ...row, stage: "終了" };
    if (row.bookCompleted) return { ...row, stage: "BOOK完成済み" };
    let studio;
    if (row.paid && row.connected && row.bookId) {
      if (!byBook.has(row.bookId)) byBook.set(row.bookId, lookup(row.bookId));
      try {
        studio = await byBook.get(row.bookId);
      } catch {
        studio = { unavailable: true, label: "制作状況を取得できません。更新してください" };
      }
    }
    return { ...row, studio, stage: studio || row.interviewStarted ? "制作中" : "開始待ち" };
  }));
}

// The cash desk owns payment and consent. Only active manuscripts belong here.
export function cashInterviews(rows) {
  return rows.filter(r => !r.refund && ["editing", "ready"].includes(r.stage))
    .map(r => ({
      caseId: "cash:" + r.id,
      subject: r.customer,
      stage: "制作中",
      cash: { id: r.id, name: r.customer, stage: r.stage },
      label: "現金受注 C-" + r.number + "・" + labels[r.stage],
    }));
}
