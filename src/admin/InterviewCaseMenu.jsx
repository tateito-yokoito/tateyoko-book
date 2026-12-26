import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { requestCash } from "./CashDesk.jsx";
import OperatorEntry, { sharedOperator } from "./OperatorEntry.jsx";

const InterviewDesk = lazy(() => import("./InterviewDesk.jsx"));
const secondary = "rounded-lg border border-[#a7bcb0] bg-white px-3 py-2 text-sm text-[#244a3b]";
const primary = "rounded-lg bg-[#214e3b] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60";

export default function InterviewCaseMenu({
  client, row, macPort, openMacTicket, onBack, onRelease, openProgress, openCompleted, openCustomer, children,
}) {
  const [work, setWork] = useState(null);
  const [request, setRequest] = useState(null);
  const [connecting, setConnecting] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [problem, setProblem] = useState("");
  const [version, setVersion] = useState(0);
  const pending = useRef(null);
  const cash = row.cash;
  const released = row.studio && !row.studio.private && !row.studio.unavailable;
  const canOpenDraft = !!(cash || (row.studio?.private && row.interviewCanOpen));
  const canOpenMac = !row.bookCompleted && !released && (cash ? (work?.stage || cash.stage) === "editing" : row.interviewCanOpen);

  useEffect(() => {
    if (!canOpenDraft) return;
    let active = true;
    const open = cash
      ? requestCash(client, "open", {}, cash.id)
      : client.rpc("studio_desk", { cmd: "open", account_id: row.studio.accountId, pid: row.bookId }).then(({ data, error }) => {
          if (error) throw Error(error.message);
          return data;
        });
    open.then(value => {
      if (!active) return;
      if (!value?.doc) throw Error("非公開BOOKの状態を確認できませんでした。");
      setWork(value);
    }).catch(error => { if (active) setProblem(error.message); });
    return () => { active = false; };
  }, [client, cash?.id, cash?.stage, row.bookId, row.studio?.accountId, canOpenDraft, version]);

  useEffect(() => () => {
    pending.current?.tab?.close();
    pending.current = null;
  }, []);

  async function openMac() {
    if (pending.current) return;
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;
    const attempt = { tab };
    pending.current = attempt;
    setConnecting(true);
    setTicket(null);
    setProblem("");
    try {
      const grant = await openMacTicket();
      if (pending.current !== attempt) return;
      if (!/^[\w-]+\.[\w-]+$/.test(grant?.ticket || "") || !Number.isFinite(grant.expires)
          || Date.now() >= grant.expires * 1000) throw Error("Macへの接続を確認できませんでした。もう一度お試しください。");
      const href = `http://127.0.0.1:${macPort}/#${grant.ticket}`;
      if (tab && !tab.closed) tab.location.replace(href);
      else setTicket({ href, expires: grant.expires });
    } catch (error) {
      tab?.close();
      if (pending.current === attempt) setProblem(error.message);
    } finally {
      if (pending.current === attempt) {
        pending.current = null;
        setConnecting(false);
      }
    }
  }

  function openDesk(destination) {
    setRequest({ work, destination });
  }

  let phase;
  if (row.bookCompleted || released) {
    phase = { label: released ? "本人への引き渡し済み" : "BOOK完成済み", place: "管理画面",
      action: openCompleted ? "完成作品を確認する" : "BOOKを見る", click: openCompleted || openCustomer };
  } else if (work?.stage === "ready") {
    phase = { label: "引き渡し内容の確認待ち", place: "管理画面", action: "引き渡し内容を確認する", click: () => openDesk("handoff") };
  } else if (work?.doc?.stories?.length) {
    phase = { label: "非公開BOOKの確認待ち", place: "管理画面", action: "非公開BOOKを確認する", click: () => openDesk("review") };
  } else if (canOpenDraft && !work) {
    phase = problem ? { label: "非公開BOOKの状況を確認できませんでした", place: "管理画面",
      action: "もう一度確認する", click: () => { setProblem("");setVersion(n => n + 1); } }
      : { label: "非公開BOOKの状況を確認中", place: "管理画面" };
  } else if (canOpenMac) {
    phase = { label: "音源登録・文字起こし・原稿制作", place: "運営用Mac",
      detail: "Macを開くと、保存済みの工程と次の操作が表示されます。", action: "Macで制作を開く", click: openMac };
  } else {
    phase = { label: "契約・制作権の確認待ち", place: "管理画面", action: "BOOK進捗管理で確認する", click: openProgress };
  }

  const actionIsMac = phase.click === openMac;
  return <div className="space-y-4">
    <button type="button" className={secondary} onClick={onBack}>案件一覧へ戻る</button>
    <section className="rounded-xl border border-[#c5d1c8] bg-white p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold">{row.subject}</h3>
        <span className="text-sm text-[#244a3b]">{released ? "本人に公開済み" : cash || row.studio?.private ? "本人未公開" : ""}</span>
      </div>
      {row.bookTitle && <p className="mt-1 text-sm text-slate-600">{row.bookTitle}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#c5d1c8] p-4">
        <div>
          <p className="text-sm text-slate-600">{phase.place}</p>
          <h4 className="font-semibold">{phase.label}</h4>
          {phase.detail && <p className="mt-1 text-sm text-slate-600">{phase.detail}</p>}
        </div>
        {phase.click && <button type="button" className={primary} disabled={connecting}
          onClick={phase.click}>{actionIsMac && connecting ? "Macへの接続を確認中…" : phase.action}</button>}
      </div>
      {connecting && !actionIsMac && <p role="status">Macへの接続を確認中…</p>}
      {ticket && <p className="mt-2 text-sm">ブラウザーで別タブが開かなかった場合は
        <a className="ml-2 underline" href={ticket.href} target="_blank" rel="noopener noreferrer" onClick={event => {
          if (Date.now() >= ticket.expires * 1000) {
            event.preventDefault();
            setProblem("接続の有効期限が切れました。もう一度Macを開いてください。");
          }
          setTicket(null);
        }}>Macで制作を開く</a>
      </p>}
      {problem && <p className="mt-2 text-sm text-rose-700" role="alert">{problem}</p>}
      <details className="mt-3">
        <summary className="text-sm text-[#244a3b]">その他の操作</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {!cash && phase.click !== openProgress && <button type="button" className={secondary} onClick={openProgress}>BOOK進捗管理で開く</button>}
          {canOpenMac && !actionIsMac && <button type="button" className={secondary} disabled={connecting} onClick={openMac}>Macで制作を開く</button>}
          {work?.stage === "editing" && !work.doc.stories?.length && <button type="button" className={secondary}
            onClick={() => openDesk("import")}>非公開BOOKを開く・ZIPを取り込む</button>}
          {work?.stage === "ready" && <button type="button" className={secondary}
            onClick={() => openDesk("review")}>非公開BOOKを確認する</button>}
          {sharedOperator && !cash && work && <OperatorEntry client={client} account={row.studio.accountId}
            name={work.name} project={work.id} editing={work.stage === "editing"} onClose={() => setVersion(n => n + 1)} />}
        </div>
        {children}
      </details>
    </section>
    {request && <Suspense fallback={<p role="status">非公開BOOKを開いています…</p>}>
      <InterviewDesk client={client} projectId={request.work.id} accountId={cash?.id || row.studio.accountId}
        menuRequest={request} onRelease={onRelease} onMenuBack={() => { setRequest(null); setVersion(n => n + 1); }}
        cash={cash ? { row: cash, request: (operation, input) => requestCash(client, operation, input, cash.id) } : undefined} />
    </Suspense>}
  </div>;
}
