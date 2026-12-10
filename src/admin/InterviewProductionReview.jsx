import React, { useCallback, useEffect, useState } from "react";

const primary = "rounded-lg bg-[#24523f] px-4 py-2 text-white disabled:opacity-50";
const secondary = "rounded-lg border border-[#b9c9bd] bg-white px-4 py-2 text-[#234537]";
const pending = {
  unpaid: "入金待ち",
  paid: "入金済み・BOOK未接続",
};

export default function InterviewProductionReview({ accessToken }) {
  const [cases, setCases] = useState(null);
  const [selected, setSelected] = useState(null);
  const [batches, setBatches] = useState(null);
  const [worker, setWorker] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadVersion, setLoadVersion] = useState(0);
  const request = useCallback(async (body, signal) => {
    const response = await fetch("/__interview_test_session", {
      method: "POST", headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      signal, body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data;
  }, [accessToken]);

  useEffect(() => {
    const controller = new AbortController();
    setWorker("");
    setError("");
    request({ action: "list" }, controller.signal).then(({ cases }) => {
      if (!controller.signal.aborted) setCases(cases);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [request, loadVersion]);

  useEffect(() => {
    if (!selected || !selected.bookId) return undefined;
    const controller = new AbortController();
    setBatches(null);
    request({ action: "batches", caseId: selected.caseId }, controller.signal).then(({ batches }) => {
      if (!controller.signal.aborted) setBatches(batches);
    }).catch((cause) => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [request, selected]);

  async function open(batch) {
    setBusy(true);
    setError("");
    try {
      const result = await request({
        action: "open", caseId: selected.caseId, bookId: selected.bookId, batch,
      });
      setWorker(result.worker);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  function backToList() {
    setLoadVersion(version => version + 1);
    setWorker("");
    setSelected(null);
    setError("");
  }

  if (!cases && !error) return <p role="status">TESTの申込み案件を読み込んでいます…</p>;
  return <section className="space-y-4" aria-label="インタビュー制作案件">
    {error && <p role="alert" className="text-rose-900">{error}</p>}
    {selected ? <>
      <button type="button" className={secondary} onClick={backToList} disabled={busy}>案件一覧へ戻る</button>
      <div className="rounded-xl border border-[#b9c9bd] bg-white p-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2">
          <dt>対象者</dt><dd className="font-semibold">{selected.subject}</dd>
          <dt>反映先</dt><dd className="font-semibold">{selected.bookTitle}</dd>
          <dt>BOOK ID</dt><dd className="break-all text-sm">{selected.bookId}</dd>
        </dl>
        <p className="mt-3 text-sm text-slate-600">反映はMac上の作業用TEST BOOKに行います。</p>
        {!worker && <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" className={primary} disabled={busy} onClick={() => open("main")}>確認して制作案件を開く</button>
            <button type="button" className={secondary} disabled={busy} onClick={() => open(crypto.randomUUID())}>同じBOOKに追加インタビューを作成</button>
          </div>
          {!!batches?.length && <ul className="mt-3 space-y-2" aria-label="追加インタビュー">
            {batches.map((batch, index) => <li key={batch.id}>
              <button className={secondary} type="button" disabled={busy} onClick={() => open(batch.id)}>
                追加インタビュー {index + 1} を開く
              </button>
            </li>)}
          </ul>}
        </>}
      </div>
      {worker && <iframe title="インタビュー制作 TEST" src={worker} referrerPolicy="no-referrer"
        className="w-full rounded-xl bg-white" style={{ minHeight: "calc(100vh - 160px)", border: 0 }} />}
    </> : cases && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">聞き取り・制作サポートの案件</h3>
        <button type="button" className={secondary} onClick={() => setLoadVersion(version => version + 1)}>共有TESTの申込みを更新</button>
      </div>
      {!cases.length && <p>対象のTEST申込みがありません。</p>}
      <ul className="divide-y rounded-xl border border-[#b9c9bd] bg-white">
        {cases.map(item => <li key={item.caseId} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="font-medium">{item.subject || `申込み ${item.receiptNumber || item.caseId.slice(0, 8)}`}</p>
            <p className="text-sm text-slate-600">{item.bookTitle || pending[item.status] || "BOOK未接続"}</p>
          </div>
          {item.status === "linked" && item.bookId && <button type="button" className={secondary} onClick={() => {
            setError("");
            setSelected(item);
          }}>対象者とBOOKを確認</button>}
        </li>)}
      </ul>
    </>}
  </section>;
}
