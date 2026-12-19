import { useEffect, useState } from "react";
import { individualPurchaseEndpoint } from "../lib/individualPurchaseEndpoint.js";

async function request(client, caseId, action, fields = {}, signal) {
  const { data: { session } } = await client.auth.getSession();
  if (!session) throw new Error("ログインしてください。");
  const response = await fetch(individualPurchaseEndpoint("individual-application"), {
    method: "POST",
    headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ action, id: caseId, ...fields }),
    signal
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "案内を準備できませんでした。");
  return data;
}

export default function InterviewCustomerHandoff({ client, caseId, applicant, control }) {
  const [message, setMessage] = useState(() => `${applicant}様、先日はインタビューのお時間をいただき、ありがとうございました。

お話しいただいた内容を後日ご確認いただけるよう、下のリンクから家族アプリへの接続をお願いします。
画面に沿ってLINEまたはメールで認証し、「購入済みの制作権利を引き継ぐ」を押すと完了です。

お手続きが済みましたら、このLINEに一言お知らせください。`);
  const [receiptUrl, setReceiptUrl] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    request(client, caseId, "book_setup_link", {}, controller.signal)
      .then(({ receiptUrl: url }) => { if (!controller.signal.aborted) setReceiptUrl(url); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [client, caseId, retry]);

  async function copy(value, success) {
    setNotice("");
    setError("");
    try {
      await navigator.clipboard.writeText(value);
      setNotice(success);
    } catch {
      setError("コピーできませんでした。リンクを開いて、アドレスバーからコピーしてください。");
    }
  }

  async function sendEmail() {
    if (!window.confirm("申込み時のメールアドレスへ、家族アプリとBOOK制作の案内を送りますか？")) return;
    setSending(true);
    setNotice("");
    setError("");
    try {
      await request(client, caseId, "send_book_setup", { requestKey: crypto.randomUUID() });
      setNotice("BOOK制作の案内を送信しました。");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setSending(false);
    }
  }

  return <section className="mt-5 space-y-3 border-t border-[#dce5dd] pt-4" aria-labelledby="interview-handoff">
    <h3 id="interview-handoff" className="font-semibold">ご本人へのご案内</h3>
    <p className="text-sm text-slate-600">購入済みのBOOKを家族アプリに引き継いでいただきます。</p>
    <label className="block text-sm">
      LINE用の案内文
      <textarea className="mt-1 block w-full rounded-lg border border-[#a7bcb0] p-3" rows={8} value={message}
        onChange={event => { setMessage(event.target.value); setNotice(""); }} />
    </label>
    <p className="text-sm text-slate-600">コピーする案内文の末尾に、ご本人専用リンクが付きます。</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="rounded-lg bg-[#24523f] px-3 py-2 text-sm text-white disabled:opacity-50"
        disabled={!receiptUrl || !message.trim()} onClick={() => copy(`${message.trim()}\n\n${receiptUrl}`, "リンク付きの案内文をコピーしました。")}>
        LINE用の案内文をコピー
      </button>
      <button type="button" className={control} disabled={!receiptUrl}
        onClick={() => copy(receiptUrl, "ご本人専用リンクをコピーしました。")}>リンクだけコピー</button>
      <button type="button" className={control} disabled={sending}
        onClick={sendEmail}>{sending ? "送信中…" : "メールで案内する"}</button>
      {receiptUrl && <a className={control} href={receiptUrl} target="_blank" rel="noopener noreferrer">ご本人用の申込控えを開く</a>}
      {!loading && !receiptUrl && <button type="button" className={control} onClick={() => {
        setLoading(true);
        setError("");
        setRetry(count => count + 1);
      }}>リンクを読み直す</button>}
    </div>
    {loading && <p role="status" className="text-sm text-slate-600">ご本人専用リンクを準備しています…</p>}
    {notice && <p role="status" className="text-sm text-[#24523f]">{notice}</p>}
    {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
  </section>;
}
