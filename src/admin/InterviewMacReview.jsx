import { useEffect, useState } from "react";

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

export default function InterviewMacReview({ client }) {
  const [page, setPage] = useState(0);
  const [catalog, setCatalog] = useState(null);
  const [selected, setSelected] = useState(null);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    let active = true;
    invoke(client, { action: "list", page }).then(value => {
      if (active) setCatalog(value);
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [client, page]);

  function changePage(next) {
    setError("");
    setCatalog(null);
    setPage(next);
  }

  async function prepare() {
    setWorking(true);
    setError("");
    try {
      const grant = await invoke(client, { action: "open", orderId: selected.orderId, bookId: selected.bookId });
      if (!/^[\w-]+\.[\w-]+$/.test(grant?.ticket || "")) throw new Error("運営用Macへの接続を確認できませんでした。");
      setTicket(grant);
    } catch (err) { setError(err.message); }
    finally { setWorking(false); }
  }

  const control = "rounded-lg border border-[#a7bcb0] bg-white px-3 py-2 text-sm text-[#244a3b] disabled:opacity-50";
  if (selected) return <div className="space-y-4">
    <button type="button" className={control} disabled={working} onClick={() => { setSelected(null); setTicket(null); setError(""); }}>案件一覧へ戻る</button>
    <div className="rounded-xl border border-[#c5d1c8] bg-white p-4">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2">
        <dt>対象者</dt><dd className="font-semibold">{selected.subject}</dd>
        <dt>対象BOOK</dt><dd className="font-semibold">{selected.bookTitle}</dd>
      </dl>
      <p className="my-4 text-sm text-slate-600">音源と原稿は運営用Macで扱います。反映先はMac内の作業用BOOKです。</p>
      {ticket ? <a className={control} href={`http://127.0.0.1:${macPort}/#${ticket.ticket}`}
        target="_blank" rel="noopener noreferrer"
        onClick={event => {
          setTicket(null);
          if (Date.now() >= ticket.expires * 1000) {
            event.preventDefault(); setError("接続の有効期限が切れました。もう一度確認してください。");
          }
        }}>運営用Macで案件を開く</a> :
        <button type="button" className={control} onClick={prepare} disabled={working}>{working ? "照合中…" : "対象者とBOOKを確認"}</button>}
      {error && <p className="mt-2 text-sm text-rose-700" role="alert">{error}</p>}
    </div>
  </div>;

  return <div className="space-y-4">
    {error ? <p role="alert" className="text-sm text-rose-700">{error}</p> : !catalog ? <p role="status">案件を取得中…</p> :
      catalog.cases.length ? <ul className="divide-y overflow-hidden rounded-xl border border-[#c5d1c8] bg-white">
        {catalog.cases.map(row => <li key={row.orderId}>
          <button type="button" className="flex w-full flex-wrap justify-between gap-2 px-4 py-3 text-left hover:bg-[#f5f7f4]"
            onClick={() => setSelected(row)}>
            <span className="font-semibold">{row.subject}</span><span className="text-sm text-slate-600">{row.bookTitle}</span>
          </button>
        </li>)}
      </ul> : <p>このページに作業を開ける案件はありません。</p>}
    <nav className="flex gap-2" aria-label="案件一覧ページ">
      {page > 0 && <button type="button" className={control} onClick={() => changePage(page - 1)}>前のページ</button>}
      {catalog?.more && <button type="button" className={control} onClick={() => changePage(page + 1)}>次のページ</button>}
    </nav>
  </div>;
}
