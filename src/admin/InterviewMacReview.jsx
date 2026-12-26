import InterviewCustomerHandoff from "./InterviewCustomerHandoff.jsx";
import InterviewCaseMenu from "./InterviewCaseMenu.jsx";
import BookCustomerConfirmation from "./BookCustomerConfirmation.jsx";
import { lazy, Suspense, useEffect, useState } from "react";

import { requestCash } from "./CashDesk.jsx";
import { cashInterviews, loadInterviewProgress } from "./interviewProgress.mjs";
const InterviewDesk = lazy(() => import("./InterviewDesk.jsx"));

const test = import.meta.env.VITE_PUBLIC_TEST_MODE === "true";
const macPort = test ? 5192 : 5191;

async function invoke(client, body) {
  const { data, error } = await client.functions.invoke("interview-mac", { body });
  if (error) {
    const message = await error.context?.json?.().catch(() => null);
    throw new Error(message?.error || "インタビュー制作の案件を取得できませんでした。");
  }
  return data;
}

export default function InterviewMacReview({ client, projects, initialId, openProgress, openCompleted, openCustomer }) {
  const [stage, setStage] = useState("制作中");
  const [reload, setReload] = useState(0);
  const [catalog, setCatalog] = useState(null);
  const [selectedId, setSelectedId] = useState(initialId);
  const [cashCases, setCashCases] = useState([]);
  const [cashError, setCashError] = useState("");
  const rows = [...cashCases, ...(catalog || [])];
  const selected = rows.find(row => row.caseId === selectedId);

  useEffect(() => {
    let active = true;
    requestCash(client, "list").then(data => {
      if (!active) return;
      setCashCases(cashInterviews(data.rows));
      setCashError("");
    }).catch(() => {
      if (!active) return;
      setCashCases([]);
      setCashError("現金受注を取得できません。更新してください。");
    });
    return () => { active = false; };
  }, [client, reload]);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    let active = true;
    invoke(client, { action: "progress" }).then(async value => {
      if (!active) return;
      const cases = await loadInterviewProgress(client, value.cases, projects);
      if (!active) return;
      setCatalog(cases);

    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [client, reload, projects]);

  async function prepare() {
    setWorking(true);
    setError("");
    try {
      const grant = await invoke(client, selected.cash ? { action: "openCash", id: selected.cash.id } : { action: "open", orderId: selected.orderId, bookId: selected.bookId });
      if (!/^[\w-]+\.[\w-]+$/.test(grant?.ticket || "")) throw new Error("運営用Macへの接続を確認できませんでした。");
      setTicket(grant);
    } catch (err) { setError(err.message); }
    finally { setWorking(false); }
  }

  const control = "rounded-lg border border-[#a7bcb0] bg-white px-3 py-2 text-sm text-[#244a3b] disabled:opacity-50";
  function goStage(next) { setStage(next); setSelectedId(null); setTicket(null); setError(""); }
  const macControl = ticket ? <a className={control} href={`http://127.0.0.1:${macPort}/#${ticket.ticket}`}
        target="_blank" rel="noopener noreferrer"
        onClick={event => {
          setTicket(null);
          if (Date.now() >= ticket.expires * 1000) {
            event.preventDefault(); setError("接続の有効期限が切れました。もう一度確認してください。");
          }
        }}>運営用Macで案件を開く</a> :
        <button type="button" className={control} onClick={prepare} disabled={working}>{working ? "照合中…" : selected?.cash ? "音源取り込みの準備" : "対象者とBOOKを確認"}</button>;
  if (selected && (selected.cash || (!selected.isClosed && (selected.studio?.private || selected.interviewCanOpen)))) {
    return <InterviewCaseMenu key={selected.caseId} client={client} row={selected} macPort={macPort}
      openMacTicket={() => invoke(client, selected.cash ? { action: "openCash", id: selected.cash.id }
        : { action: "open", orderId: selected.orderId, bookId: selected.bookId })}
      onBack={() => { goStage(selected.stage); setReload(n => n + 1); }}
      onRelease={() => setReload(n => n + 1)}
      openProgress={() => openProgress(selected.caseId)}
      openCompleted={selected.completedOrderId ? () => openCompleted(selected.completedOrderId) : undefined}
      openCustomer={selected.bookId ? () => openCustomer(selected.bookId, selected.subject) : undefined}>
      {needsCustomerHandoff(selected) && <InterviewCustomerHandoff client={client} caseId={selected.caseId}
        applicant={selected.applicant || selected.subject} control={control} />}
      {!selected.studio?.private && !selected.studio?.unavailable && selected.bookId && selected.stage === "制作中" &&
        <BookCustomerConfirmation client={client} bookId={selected.bookId} />}
    </InterviewCaseMenu>;
  }
  if (selected) return <div className="space-y-4">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={control} disabled={working} onClick={() => { goStage(selected.stage); setReload(n => n + 1); }}>案件一覧へ戻る</button>
      <button type="button" className={control} disabled={working} onClick={() => { setTicket(null); setError(""); setReload(n => n + 1); }}>接続状況を更新</button>
    </div>
    <div className="rounded-xl border border-[#c5d1c8] bg-white p-4">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2">
        <dt>対象者</dt><dd className="font-semibold">{selected.subject}</dd>
        <dt>対象BOOK</dt><dd className="font-semibold">{selected.bookTitle}</dd>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={control} onClick={()=>openProgress(selected.caseId)}>BOOK進捗管理で開く</button>
        {!selected.studio && selected.connected && selected.bookId && <button type="button" className={control}
          onClick={() => openCustomer(selected.bookId, selected.subject)}>顧客画面を見る</button>}
        {selected.completedOrderId && <button type="button" className={control} onClick={()=>openCompleted(selected.completedOrderId)}>完成作品で開く</button>}
      </div>
      {needsCustomerHandoff(selected) && <InterviewCustomerHandoff key={selected.caseId}
        client={client} caseId={selected.caseId} applicant={selected.applicant || selected.subject} control={control} />}
      {selected.studio && <p className="mt-3 font-semibold">{selected.studio.label}</p>}
      {selected.studio?.private && selected.interviewCanOpen && <Suspense fallback="読み込み中…">
        <InterviewDesk key={selected.bookId} client={client} accountId={selected.studio.accountId}
          projectId={selected.bookId} onRelease={() => setReload(n => n + 1)} />
      </Suspense>}
      {selected.studio?.private && !selected.interviewCanOpen && <p>契約・制作権を確認してください</p>}
      {!selected.studio?.private && !selected.studio?.unavailable && selected.bookId && selected.stage === "制作中" && <BookCustomerConfirmation key={selected.bookId} client={client} bookId={selected.bookId}/>}
      {selected.studio ? null : selected.interviewCanOpen ? <><p className="my-4 text-sm text-slate-600">音源と原稿は運営用Macで扱います。反映先はMac内の作業用BOOKです。</p>
      {macControl}</> :
        <p className="mt-3 text-sm text-slate-600">{interviewStatus(selected)}</p>}
      {error && <p className="mt-2 text-sm text-rose-700" role="alert">{error}</p>}
    </div>
  </div>;

  const visible = rows.filter(row => row.stage === stage) || [];
  return <div className="space-y-4">
    <nav className="flex flex-wrap gap-2" aria-label="インタビュー制作の進捗">
      {["開始待ち","制作中","BOOK完成済み","終了"].map(label => <button key={label} type="button"
        aria-pressed={stage === label} className={stage === label ? "rounded-lg bg-[#24523f] px-3 py-2 text-sm text-white" : control}
        onClick={()=>goStage(label)}>{label} {rows.filter(row=>row.stage===label).length ?? ""}</button>)}
      <button type="button" className={control} onClick={()=>{setError("");setReload(n=>n+1);}}>更新</button>
    </nav>
    {cashError && <p role="alert" className="text-sm text-rose-700">{cashError}</p>}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {visible.length ? <ul className="divide-y overflow-hidden rounded-xl border border-[#c5d1c8] bg-white">
        {visible.map(row => <li key={row.caseId}>
          <button type="button" className="flex w-full flex-wrap justify-between gap-2 px-4 py-3 text-left hover:bg-[#f5f7f4]"
            onClick={() => { setSelectedId(row.caseId); setError(""); }}>
            <span className="font-semibold">{row.subject}</span><span className="text-sm text-slate-600">{row.cash ? row.label : interviewStatus(row)}</span>
          </button>
        </li>)}
      </ul> : !catalog ? (error ? null : <p role="status">案件を取得中…</p>) : <p>この段階の案件はありません。</p>}
  </div>;
}

function needsCustomerHandoff(row) {
  return row.isApplication && row.origin === "個別WEB" && row.method === "card"
    && row.paid && !row.connected && !row.isClosed;
}

function interviewStatus(row) {
  if (row.isClosed) return "申込み終了・返金状況はBOOK進捗管理で確認";
  if (row.bookCompleted) return "BOOK完成済み";
  if (!row.paid) return "入金待ち";
  if (!row.connected) {
    if (needsCustomerHandoff(row))
      return "入金済み・家族アプリで接続待ち";
    return "BOOK未接続";
  }
  if (row.studio) return row.studio.label;
  if (!row.interviewCanOpen) return "運営｜契約・制作権を確認";
  return row.interviewStarted ? "制作中" : "初回インタビュー待ち";
}
