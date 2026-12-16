import { useCallback, useEffect, useState } from "react";

const when = (value) => value ? new Date(value).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }) : "—";
const fields = { cause: "原因", user_impact: "利用者影響", action_taken: "対応" };
const empty = { cause: "", user_impact: "", action_taken: "" };
const labels = { failed: "疎通失敗", healthy: "正常応答・復旧確認中", recovered: "監視で復旧を確認" };
const style = "rounded-xl border border-slate-200 bg-white px-3 py-2";
const incidentLink = (id) => "/?admin=1&site_incident=" + id;
const status = (row) => row.recovered_at ? "監視で復旧を確認"
  : Date.now() - Date.parse(row.last_checked_at) > 150_000 ? "監視結果を確認できていない"
  : row.healthy_since ? "正常応答・復旧確認中" : "疎通異常";

export default function SiteIncidentHistory({ client, incidentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState(empty);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const query = client.from("ops_site_incidents").select(
      "id,detected_at,last_failure_at,last_checked_at,failure_count,healthy_since,recovered_at"
    );
    const [incidents, events] = await Promise.all([
      incidentId ? query.eq("id", incidentId).limit(1) : query.order("detected_at", { ascending: false }).limit(25),
      incidentId ? client.from("ops_site_incident_events").select("id,occurred_at,kind,cause,user_impact,action_taken")
        .eq("incident_id", incidentId).order("occurred_at", { ascending: false }).order("id", { ascending: false }).limit(50)
        : Promise.resolve({ data: [] }),
    ]);
    if (incidents.error || events.error) {
      setError("公開サイトの監視記録を読み込めませんでした。");
      return;
    }
    setData({ incidents: incidents.data, events: events.data });
  }, [client, incidentId]);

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
  return <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{incidentId ? "公開サイトの疎通アラート" : "公開サイトの監視履歴"}</h2>
      <div className="flex gap-2">
        {incidentId && <a href="/?admin=1&site_monitor=1" className={style}>監視履歴へ</a>}
        <button type="button" className={style} onClick={() => { setError(""); void load(); }}>再読み込み</button>
      </div>
    </div>
    {error && <p role="alert" className="text-rose-800">{error}</p>}
    {!data && !error && <p>読み込み中…</p>}
    {data && !incidentId && (data.incidents.length ? <ul className="space-y-2">
      {data.incidents.map((item) => <li key={item.id}>
        <a className="text-sky-800 underline" href={incidentLink(item.id)}>{when(item.detected_at)} のアラート</a>
        {" ・ "}{status(item)}
      </li>)}
    </ul> : <p>公開サイトの疎通アラートはありません。</p>)}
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
