import { useCallback, useEffect, useRef, useState } from "react";

const when = (value) => value ? new Date(value).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) : "—";
const fields = { cause: "原因", user_impact: "利用者影響", action_taken: "対応" };
const empty = { cause: "", user_impact: "", action_taken: "" };
const labels = { failed: "疎通失敗", healthy: "正常応答・復旧確認中", recovered: "監視で復旧を確認" };
const style = "rounded-xl border border-slate-200 bg-white px-3 py-2";
const incidentLink = (id) => "/?admin=1&site_incident=" + id;
const status = (row) => row.recovered_at ? "監視で復旧を確認"
  : Date.now() - Date.parse(row.last_checked_at) > 150_000 ? "監視結果を確認できていない"
  : row.healthy_since ? "正常応答・復旧確認中" : "疎通異常";

const orderLabels = {
  newest: "検知日時が新しい順", oldest: "検知日時が古い順",
  priority: "重要度が高い順", unread: "未確認を優先",
};
const urgency = (row) => row.recovered_at ? "通常" : "至急";
const pageSize = 25;

export default function SiteIncidentHistory({ client, incidentId, onViewed }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [order, setOrder] = useState("newest");
  const [page, setPage] = useState(0);
  const requestNumber = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestNumber.current;
    const query = client.from("ops_site_incidents").select(
      "id,detected_at,last_failure_at,last_checked_at,failure_count,healthy_since,recovered_at,first_viewed_at"
    );
    if (order === "priority") query.order("recovered_at", { ascending: false, nullsFirst: true });
    if (order === "unread") query.order("first_viewed_at", { ascending: false, nullsFirst: true });
    query.order("detected_at", { ascending: order === "oldest" }).order("id");
    const [incidents, events] = await Promise.all([
      incidentId ? query.eq("id", incidentId).limit(1) : query.range(page * pageSize, (page + 1) * pageSize),
      incidentId ? client.from("ops_site_incident_events").select("id,occurred_at,kind,cause,user_impact,action_taken")
        .eq("incident_id", incidentId).order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(50)
        : Promise.resolve({ data: [] }),
    ]);
    if (request !== requestNumber.current) return;
    if (incidents.error || events.error) {
      setError("公開サイトの監視記録を読み込めませんでした。");
      return;
    }
    setData({ incidents: incidents.data, events: events.data });
    const incident = incidentId && incidents.data[0];
    if (incident && !incident.first_viewed_at) {
      const { error: markError } = await client.rpc("mark_ops_site_incident_seen", { input_incident_id: incident.id });
      if (markError) setError("アラートを確認済みにできませんでした。再読み込みしてください。");
      else onViewed?.();
    }
  }, [client, incidentId, onViewed, order, page]);

  useEffect(() => { void load(); }, [load]);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { error: failure } = await client.rpc("add_ops_site_incident_note", {
        input_incident_id: incidentId,
        input_cause: draft.cause, input_user_impact: draft.user_impact, input_action_taken: draft.action_taken,
      });
      if (failure) throw failure;
      setDraft(empty);
      await load();
    } catch {
      setError("調査メモを保存できませんでした。");
    } finally {
      setSaving(false);
    }
  }

  const row = incidentId && data?.incidents[0];
  const rows = data?.incidents.slice(0, pageSize) || [];
  const nextPage = (data?.incidents.length || 0) > pageSize;
  function showPage(value) {
    setError("");
    setData(null);
    setPage(value);
  }
  return <section className="mb-4 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{incidentId ? "公開サイトの疎通アラート" : "公開サイトの監視履歴"}</h2>
      <div className="flex gap-2">
        {incidentId && <a href="/?admin=1&site_monitor=1" className={style}>監視履歴へ</a>}
        <button type="button" className={style} onClick={() => { setError(""); void load(); }}>再読み込み</button>
      </div>
    </div>
    {error && <p role="alert" className="text-rose-800">{error}</p>}
    {!incidentId && (!data || rows.length > 0) &&
      <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
        <span>{data && `${page * pageSize + 1}〜${page * pageSize + rows.length}件目`}</span>
        <div className="flex items-center gap-2">
          <label htmlFor="site-incident-order">並べ替え</label>
          <select id="site-incident-order" className={style} value={order} onChange={(event) => { setOrder(event.target.value); showPage(0); }}>
            {Object.entries(orderLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
        </div>
      </div>}
    {!data && !error && <p role="status">読み込み中…</p>}
    {data && !incidentId && (rows.length ? <>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>{["検知日時（JST）", "重要度", "状態", "復旧確認（JST）", "確認状況"].map((label) =>
              <th key={label} scope="col" className="px-3 py-2.5 font-medium">{label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((item) => <tr key={item.id} className={item.first_viewed_at ? "" : "bg-rose-50/50"}>
              <th scope="row" className="whitespace-nowrap px-3 py-3 font-medium">
                <a className="text-sky-800 underline underline-offset-2" href={incidentLink(item.id)}>
                  <time dateTime={item.detected_at}>{when(item.detected_at)}</time>
                </a>
              </th>
              <td className="whitespace-nowrap px-3 py-3">
                <span className={item.recovered_at ? "text-slate-600" : "font-semibold text-rose-700"}>{urgency(item)}</span>
              </td>
              <td className="px-3 py-3">{status(item)}</td>
              <td className="whitespace-nowrap px-3 py-3">{when(item.recovered_at)}</td>
              <td className="whitespace-nowrap px-3 py-3">{item.first_viewed_at ? <span className="text-slate-500">確認済み</span> :
                <span className="rounded-full bg-rose-100 px-2 py-1 text-xs font-semibold text-rose-800">未確認</span>}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      {(page > 0 || nextPage) && <div className="flex justify-end gap-2">
        <button type="button" className={style} disabled={page === 0} onClick={() => showPage(page - 1)}>前へ</button>
        <button type="button" className={style} disabled={!nextPage} onClick={() => showPage(page + 1)}>次へ</button>
      </div>}
    </> : <p>公開サイトの疎通アラートはありません。</p>)}
    {data && incidentId && !row && <p>指定されたアラートは見つかりませんでした。</p>}
    {row && <>
      <p className="font-medium">{status(row)}</p>
      <dl className="grid gap-2 sm:grid-cols-2">
        <div><dt>検知</dt><dd>{when(row.detected_at)}</dd></div>
        <div><dt>最後の疎通失敗</dt><dd>{when(row.last_failure_at)}</dd></div>
        <div><dt>復旧確認</dt><dd>{when(row.recovered_at)}</dd></div>
        <div><dt>失敗回数</dt><dd>{row.failure_count}回</dd></div>
      </dl>
      <h3 className="font-semibold">経過と調査メモ（最新50件）</h3>
      <ol className="space-y-2">
        {data.events.map((item) => <li key={item.id} className="rounded-lg bg-slate-50 p-3">
          <time dateTime={item.occurred_at}>{when(item.occurred_at)}</time>
          {" ・ "}{item.kind === "note" ? "調査メモ" : labels[item.kind]}
          {item.kind === "note" && <dl className="mt-2">
            {Object.entries(fields).map(([key, label]) => <div key={key} className="flex gap-2">
              <dt className="shrink-0 font-medium">{label}</dt>
              <dd className="min-w-0 whitespace-pre-wrap break-words">{item[key] || "未確認"}</dd>
            </div>)}
          </dl>}
        </li>)}
      </ol>
      <form onSubmit={save} className="space-y-2 border-t border-slate-200 pt-4">
        <h3 className="font-semibold">調査メモを追加</h3>
        {Object.entries(fields).map(([key, label]) => <label key={key} className="block">
          {label}
          <textarea className={style + " mt-1 block w-full"} rows={2} maxLength={1000} value={draft[key]}
            onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}/>
        </label>)}
        <button type="submit" className={style} disabled={saving || Object.values(draft).every((value) => !value.trim())}>
          {saving ? "保存中…" : "調査メモを保存"}
        </button>
      </form>
    </>}
  </section>;
}
