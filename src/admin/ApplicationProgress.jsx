import BookCustomerConfirmation from "./BookCustomerConfirmation.jsx";
import { useEffect, useState } from "react";

const stages = ["入金待ち", "制作開始待ち", "制作中", "BOOK確認", "印刷・発送", "納品完了", "終了", "すべて"];
const closed = new Set(["cancelled", "expired", "refunded", "refund_pending"]);
const formatDay = new Intl.DateTimeFormat("ja-JP", { dateStyle: "short", timeZone: "Asia/Tokyo" });
const button = "rounded-lg border border-[#b9c9bd] bg-white px-3 py-2 text-sm text-[#234537]";

export function describeApplication(row) {
  if (closed.has(row.orderStatus) || ["cancelled", "closed", "declined"].includes(row.consultationStatus)) {
    const refund = row.orderStatus === "refund_pending";
    const label = { refunded: "返金済み", expired: "期限切れ", cancelled: "取消済み", refund_pending: "返金手続き中" };
    return ["終了", label[row.orderStatus] || "相談終了", refund ? "運営｜返金状況を確認" : "対応なし"];
  }
  if (!row.paid) {
    if (row.consultationStatus && !row.orderId && row.consultationStatus !== "agreed") {
      return ["入金待ち", "事前相談", "運営｜相談内容を確認"];
    }
    const overdue = row.dueDate && row.dueDate < new Intl.DateTimeFormat("sv-SE", {timeZone: "Asia/Tokyo"}).format(new Date());
    return ["入金待ち", row.method === "bank" ? "振込待ち" : "決済待ち",
      row.method === "bank" ? (overdue ? "運営｜着金状況を確認" : "お客様｜振り込む") : "お客様｜支払いを完了"];
  }
  const release = {
    generating: ["BOOK確認", "校正データ生成中", "見守り"],
    generation_error: ["BOOK確認", "校正データ生成エラー", "運営｜生成状況を確認"],
    pending_review: ["BOOK確認", "仕上がり確認待ち", "運営｜校正を確認"],
    awaiting_customer: ["BOOK確認", "顧客確認待ち", "お客様｜校正を確認"],
    approved: ["印刷・発送", "最終承認済み", "運営｜入稿を準備"],
    print_ready: ["印刷・発送", "入稿準備完了", "運営｜印刷を発注"],
    ordered: ["印刷・発送", "印刷発注済み", "運営｜印刷状況を確認"],
    printing: ["印刷・発送", "印刷中", "運営｜発送状況を確認"],
    shipped: ["印刷・発送", "発送済み", "運営｜着荷を確認"],
    delivered: ["納品完了", "納品完了", "対応なし"],
  }[row.bookOpsStatus];
  if (release) return release;
  if (row.bookCompleted) return ["BOOK確認", "BOOK完成確定済み", "運営｜完成作品の登録を確認"];
  if (!row.connected) {
    if (row.isApplication && row.origin === "個別WEB" && row.method === "card" && row.interview)
      return ["制作開始待ち", "入金済み・BOOK未接続", "お客様｜家族アプリで申込みを照合"];
    return ["制作開始待ち", row.gift ? "ギフト未受取" : "BOOK未接続",
      row.gift ? "購入者・受取人｜贈呈・受取りを確認" : row.approvalNeeded ? "運営｜BOOK接続を許可" : "お客様｜本人確認・BOOK接続"];
  }
  if (!row.started) return ["制作開始待ち", "BOOK接続済み", row.interview ? "制作担当｜初回インタビューを実施" : "お客様｜BOOK制作を開始"];
  return ["制作中", "制作開始済み", "見守り"];
}

function ProductionProgress({ row, detail = false }) {
  const progress = row.productionProgress;
  if (!progress) return <span>進み具合を取得できません</span>;

  const date = progress.lastSavedAt && formatDay.format(new Date(progress.lastSavedAt));
  const stage = progress.selectedStories > 0 ? "紙面プレビュー準備中"
    : row.interview ? "聞き取り制作中" : "語りを収録中";
  const count = progress.selectedStories > 0 ? `収録予定 ${progress.selectedStories}話`
    : row.interview ? `BOOK反映済み ${progress.savedStories}話`
    : `本編 ${progress.mainAnswered}${progress.mainTotal ? ` / ${progress.mainTotal}` : ""}問に回答`;

  return <div className="space-y-0.5">
    <div className="font-semibold">{stage}</div>
    <div>{count} · 写真 {progress.photoCount}枚</div>
    {date && <small className="block text-slate-600">最終保存 {date}</small>}
    {detail && <small className="block text-slate-600">
      無料3問 {progress.trialAnswered}問 · 追加の語り {progress.extraStories}話
      {progress.selectedPhotos != null && ` · 収録予定の写真 ${progress.selectedPhotos}枚`}
    </small>}
  </div>;
}

export default function ApplicationProgress({ client, initialId, openInterview, openIndividual, openCompleted }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [stage, setStage] = useState("入金待ち");
  const [selected, setSelected] = useState(initialId);
  const [origin, setOrigin] = useState("");
  const [search, setSearch] = useState("");
  const [ascending, setAscending] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    client.functions.invoke("interview-mac", { body: { action: "progress" }, signal: controller.signal }).then(({data, error}) => {
      if (error || !data?.cases) throw new Error("進捗を取得できませんでした。");
      if (controller.signal.aborted) return;
      const cases = data.cases.map(row => {
        const [stage, status, next] = describeApplication(row);
        return { ...row, stage, status, next };
      });
      setRows(cases);
      if (initialId) setStage(cases.find(row => row.caseId === initialId)?.stage || "すべて");
    }).catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [client, initialId, reload]);
  const key = search.toLowerCase().replace(/\s/g,"");
  const matching = rows?.filter(row => (!origin || row.origin === origin)
    && [row.applicant, row.subject, row.receiptNumber].some(value => String(value || "").toLowerCase().replace(/\s/g,"").includes(key))) || [];
  const visible = matching.filter(row => stage === "すべて" || row.stage === stage);
  if (ascending) visible.sort((left, right) =>
    (left.appliedAt ?? "\uffff").localeCompare(right.appliedAt ?? "\uffff"));
  const showProgress = stage === "制作中";
  const detail = rows?.find(row => row.caseId === selected);
  return <section className="space-y-4">
    <nav className="flex flex-wrap gap-2" aria-label="申込みの進捗">
      {stages.map(label => <button key={label} type="button" aria-pressed={stage === label}
        className={stage === label ? "rounded-lg bg-[#24523f] px-3 py-2 text-sm text-white" : button}
        onClick={() => {setStage(label); setSelected(null);}}>
        {label} {matching.filter(row => label === "すべて" || row.stage === label).length}
      </button>)}
    </nav>
    <div className="flex flex-wrap gap-2">
      <input className={button} aria-label="氏名・受付番号" placeholder="氏名・受付番号" value={search} onChange={event => setSearch(event.target.value)}/>
      <select className={button} aria-label="申込みの入口" value={origin} onChange={event => setOrigin(event.target.value)}>
        <option value="">入口すべて</option>{["HP","家族アプリ","個別WEB"].map(label => <option key={label}>{label}</option>)}
      </select>
      <button type="button" className={button} onClick={() => setReload(value => value + 1)}>更新</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!rows && !error && <p role="status">申込みを読み込んでいます…</p>}
    {rows && (!visible.length ? <p>該当する案件はありません。</p> : <div className="overflow-x-auto rounded-xl border border-[#b9c9bd] bg-white">
      <table className={`w-full text-left text-sm ${showProgress ? "min-w-[820px]" : "min-w-[650px]"}`}>
        <thead className="bg-[#eef3eb]"><tr>
          <th className="p-3" scope="col" aria-sort={ascending ? "ascending" : "descending"}><button type="button" onClick={() => setAscending(!ascending)}>申込日 {ascending ? "↑" : "↓"}</button></th>
          {["申込者", "入口・申込み内容", "状態", ...(showProgress ? ["制作の進み具合"] : []), "次の対応"].map(label => <th className="p-3" key={label} scope="col">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y">{visible.map(row => <tr key={row.caseId}>
          <td className="whitespace-nowrap p-3">{row.appliedAt ? formatDay.format(new Date(row.appliedAt)) : "—"}</td>
          <td className="p-3"><button type="button" className="font-semibold underline" onClick={() => setSelected(row.caseId)}>{row.applicant}</button><small className="block">{row.receiptNumber}</small></td>
          <td className="p-3">{row.origin}<small className="block">{row.gift ? "ギフト" : "本人用"}{row.interview ? "・聞き取り付き" : ""}</small></td>
          <td className="p-3">{row.status}{row.paid && <small className="block">{row.orderStatus === "zero_paid" ? "支払い不要" : "入金済み"}</small>}</td>
          {showProgress && <td className="p-3"><ProductionProgress row={row}/></td>}
          <td className="p-3">{row.next}</td>
        </tr>)}</tbody>
      </table>
    </div>)}
    {detail && <section className="space-y-3 rounded-xl border border-[#b9c9bd] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">{detail.applicant} ／ {detail.status}</h3>
        <button className={button} type="button" onClick={() => setSelected(null)}>閉じる</button>
      </div>
      <p>{detail.receiptNumber}　{detail.amount != null ? `税込 ${Number(detail.amount).toLocaleString("ja-JP")}円` : ""}</p>
      <p>対象者　{detail.subject}　決済日　{detail.paidAt ? formatDay.format(new Date(detail.paidAt)) : "—"}</p>
      {detail.stage === "制作中" && <ProductionProgress row={detail} detail/>}
      {detail.bookId && detail.stage === "制作中" && <BookCustomerConfirmation key={detail.bookId} client={client} bookId={detail.bookId}/>}
      <div className="flex flex-wrap gap-2">
        {detail.interview && <button className={button} type="button" onClick={() => openInterview(detail.caseId)}>インタビュー制作を開く</button>}
        {detail.isApplication && openIndividual && <button className={button} type="button" onClick={() => openIndividual(detail.caseId)}>申込み・決済の操作を開く</button>}
        {detail.completedOrderId && <button className={button} type="button" onClick={() => openCompleted(detail.completedOrderId)}>完成作品で開く</button>}
      </div>
    </section>}
  </section>;
}
