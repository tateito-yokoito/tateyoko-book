import { useCallback, useEffect, useMemo, useState } from "react";

const dateTime = (value) => value
  ? new Date(value).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })
  : "—";

function receiptNumber(item) {
  const date = new Date(item.created_at);
  const day = Number.isNaN(date.getTime()) ? "00000000" : new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date).replaceAll("-", "");
  return `SC-${day}-${item.id.replaceAll("-", "").slice(0, 12).toUpperCase()}`;
}

const statusLabel = {
  submitted: "受付済み",
  in_review: "確認中",
  agreed: "内容合意",
  paid: "決済済み",
  in_production: "制作中",
  cancelled: "取消",
};

export default function ConsultationReview({ client }) {
  const [items, setItems] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [orderNumber, setOrderNumber] = useState("");
  const [linking, setLinking] = useState(false);
  const [evidence, setEvidence] = useState("");
  const [interviewAt, setInterviewAt] = useState("");
  const [savingInterview, setSavingInterview] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: requestError } = await client.functions.invoke("admin-commerce-v2-consultations", {
      body: { action: "list" },
    });
    if (requestError || !data?.success || !Array.isArray(data.consultations)) {
      setError(data?.error || "事前相談を読み込めませんでした。管理者権限と接続先を確認してください。");
    } else {
      setItems(data.consultations);
      setError("");
    }
    setLoading(false);
  }, [client]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return items;
    return items.filter(item => [receiptNumber(item), item.contact_name, item.contact_email,
      item.contact_phone].some(value => String(value || "").toLocaleLowerCase().includes(needle)));
  }, [items, query]);
  const selected = items.find(item => item.id === selectedId);

  const linkPaidOrder = async () => {
    if (!selected || linking || !/^TY-[0-9]{4}-[0-9]{6}$/.test(orderNumber.trim())) {
      setError("決済済みの注文番号を確認してください。");
      return;
    }
    if (!window.confirm(`相談 ${receiptNumber(selected)} と注文 ${orderNumber.trim()} を照合しましたか？`)) return;
    setLinking(true);
    setError("");
    const { data, error: requestError } = await client.functions.invoke("admin-commerce-v2-consultations", {
      body: { action: "link_paid_order", consultationId: selected.id, orderNumber: orderNumber.trim() },
    });
    if (requestError || !data?.success) setError(data?.error || "相談と注文を紐付けできませんでした。");
    else { setOrderNumber(""); await load(); }
    setLinking(false);
  };

  const recordInterview = async () => {
    if (!selected || savingInterview) return;
    setSavingInterview(true);
    setError("");
    try {
      const { error: requestError } = selected.production_consent_at
        ? await client.rpc("record_individual_interview_started", {
          input_consultation_id: selected.id,
          input_occurred_at: new Date(interviewAt + "+09:00").toISOString(),
        })
        : await client.functions.invoke("admin-commerce-v2-consultations", {
          body: { action: "record_production_consent", consultationId: selected.id, consentEvidence: evidence.trim() },
        });
      if (requestError) throw requestError;
      setEvidence("");
      setInterviewAt("");
      await load();
    } catch (cause) {
      setError(cause.message || "聞き取り制作の開始を確認できませんでした。");
    } finally {
      setSavingInterview(false);
    }
  };

  return <div className="space-y-4">
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-600">聞き取り制作サポートの事前相談です。最新100件を表示します。相談内容は管理者のみ閲覧できます。</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <input aria-label="事前相談を検索" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="受付番号・氏名・連絡先" className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
        <button type="button" onClick={load} disabled={loading} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm disabled:opacity-50">再読み込み</button>
      </div>
    </div>
    {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
    {loading ? <p role="status" className="text-sm text-slate-600">読み込み中…</p>
      : filtered.length === 0 ? <p className="rounded-2xl bg-white p-5 text-sm text-slate-600">該当する相談はありません。</p>
      : <div className="space-y-2">{filtered.map(item => <div key={item.id} className="rounded-2xl border border-slate-200 bg-white">
        <button type="button"
          onClick={() => { setSelectedId(current => current === item.id ? "" : item.id); setOrderNumber(""); setEvidence(""); setInterviewAt(""); }}
          aria-expanded={selectedId === item.id} aria-controls={selectedId === item.id ? `consultation-detail-${item.id}` : undefined}
          className="block w-full rounded-2xl p-4 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700">
          <span className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-slate-900">{item.contact_name || "お名前なし"}</span><span className="text-sm text-slate-600">{statusLabel[item.status] || item.status || "状態不明"}</span></span>
          <span className="mt-2 block break-all text-sm text-slate-700">{receiptNumber(item)}</span>
          <span className="mt-1 block text-sm text-slate-600">受付：{dateTime(item.created_at)}{item.admin_notification_status === "failed" ? "　運営通知：未送信" : ""}</span>
        </button>
        {selectedId === item.id && <section id={`consultation-detail-${item.id}`} aria-label="事前相談の詳細" className="border-t border-slate-200 p-5">
      <div className="flex items-start justify-between gap-4"><h3 className="text-lg font-medium">相談内容</h3><button type="button" onClick={() => setSelectedId("")} className="rounded-lg border border-slate-200 px-3 py-1 text-sm">閉じる</button></div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-600">受付番号</dt><dd className="break-all font-medium">{receiptNumber(selected)}</dd></div>
        <div><dt className="text-slate-600">受付日時</dt><dd>{dateTime(selected.created_at)}</dd></div>
        <div><dt className="text-slate-600">お名前</dt><dd>{selected.contact_name || "—"}</dd></div>
        <div><dt className="text-slate-600">メール</dt><dd className="break-all">{selected.contact_email || "—"}</dd></div>
        <div><dt className="text-slate-600">電話番号</dt><dd>{selected.contact_phone || "—"}</dd></div>
        {selected.admin_notification_status && <div><dt className="text-slate-600">運営通知</dt><dd>{selected.admin_notification_status === "sent" ? "送信済み" : selected.admin_notification_status === "failed" ? "未送信・確認が必要" : "処理中／未確認"}</dd></div>}
      </dl>
      <div className="mt-5 border-t border-slate-200 pt-4"><h4 className="font-medium">質問と回答</h4><pre className="mt-3 whitespace-pre-wrap break-words font-sans text-sm leading-7 text-slate-800">{selected.consultation_text || "記録なし"}</pre></div>
      {selected.order_id ? <>
        <p className="mt-4 text-sm text-slate-600">決済済み注文に紐付け済みです。</p>
        {selected.status === "paid" && selected.usesVersionedStart && <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
          {selected.production_consent_at
            ? <label className="block text-sm">初回の聞き取り実施日時（日本時間）
                <input className="ml-2 rounded border p-2" type="datetime-local" value={interviewAt}
                  onChange={event => setInterviewAt(event.target.value)} />
              </label>
            : <label className="block text-sm">本人同意の確認記録
                <textarea className="mt-2 block w-full rounded border p-2" value={evidence}
                  maxLength={1000} onChange={event => setEvidence(event.target.value)} />
              </label>}
          <button type="button" onClick={recordInterview}
            disabled={savingInterview || (selected.production_consent_at ? !interviewAt : evidence.trim().length < 10)}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm disabled:opacity-50">
            {selected.production_consent_at ? "初回の聞き取り実施を記録する" : "本人同意を記録する"}
          </button>
        </div>}
      </>
        : ["submitted", "in_review"].includes(selected.status) && <div className="mt-5 border-t border-slate-200 pt-4">
          <p className="text-sm font-medium">先に決済した注文との紐付け</p>
          <p className="mt-1 text-sm text-slate-600">購入者・商品・受付内容を照合してから注文番号を入力してください。</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input aria-label="決済済みの注文番号" placeholder="TY-2026-000000" value={orderNumber} onChange={event => setOrderNumber(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
            <button type="button" disabled={linking} onClick={linkPaidOrder} className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm disabled:opacity-50">注文を紐付ける</button>
          </div>
        </div>}
    </section>}
      </div>)}</div>}
  </div>;
}
