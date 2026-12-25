import React, { useState, useEffect, useRef } from "react";
const InterviewDesk = React.lazy(() => import("./InterviewDesk.jsx"));
import "./cashDesk.css";
const test = import.meta.env.VITE_PUBLIC_TEST_MODE === "true";
const yen = (n) => Number(n).toLocaleString("ja-JP") + "円";
const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Tokyo" }).format(
    new Date(),
  );
const labels = {
  waiting: "開始待ち",
  editing: "制作中",
  ready: "準備完了",
  create: "受領登録",
  issue: "領収書発行",
  start: "制作開始",
  save: "原稿保存",
  shared: "共有操作（到達未確認）",
  mail_request: "送信依頼",
  mail_ok: "メール受付済み",
  mail_test: "TEST送信確認（外部送信なし）",
  mail_failed: "送信失敗",
  reissue: "再発行",
  refund: "全額返金記録",
  edit: "編集再開",
};
const values = (e) => Object.fromEntries(new FormData(e.currentTarget));
function Intake({ rates, onSave }) {
  const [v, set] = useState({
    edition: "premium",
    standard: 0,
    premium: 0,
    discount: 0,
  });
  const price =
    rates[v.edition + "_bundle_v2"] +
    rates.interview_support_v1 +
    rates.standard_extra_v2 * v.standard +
    rates.premium_extra_v2 * v.premium;
  const amount = price - v.discount;
  const bind = (k) => ({
    value: v[k],
    onChange: (e) => set({ ...v, [k]: e.target.value }),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = values(e);
        if (
          confirm(
            data.name +
              " 様　" +
              yen(amount) +
              " の現金受領を登録しますか？\n請求・通知・解禁は行いません。",
          )
        )
          onSave({ ...data, ...v, amount });
      }}
    >
      <h3>現金受領済みの直接受注</h3>
      <label>
        お名前
        <input name="name" autoComplete="off" required maxLength={60} />
      </label>
      <details>
        <summary>ふりがな・連絡先・メモ（任意）</summary>
        <label>
          ふりがな
          <input name="kana" maxLength={80} />
        </label>
        <label>
          メールアドレス
          <input name="email" type="email" maxLength={254} />
        </label>
        <label>
          電話番号
          <input name="phone" type="tel" maxLength={32} />
        </label>
        <label>
          管理用メモ
          <input name="memo" maxLength={500} />
        </label>
      </details>
      <label>
        おまかせプラン・BOOK１冊
        <select {...bind("edition")}>
          <option value="premium">プレミアム</option>
          <option value="standard">スタンダード</option>
        </select>
      </label>
      <details>
        <summary>追加冊子・値引き</summary>
        {["standard", "premium", "discount"].map((k, i) => (
          <label key={k}>
            {
              [
                "スタンダード追加（冊）",
                "プレミアム追加（冊）",
                "値引き（円）",
              ][i]
            }
            <input
              type="number"
              inputMode="numeric"
              required
              min={0}
              max={i === 2 ? price - 1 : 30}
              {...bind(k)}
            />
          </label>
        ))}
      </details>
      <label>
        現金受領日（日本時間）
        <input
          type="date"
          name="date"
          required
          defaultValue={today()}
          max={today()}
        />
      </label>
      <label>
        <input type="checkbox" name="paper" value="yes" /> 紙の領収書を発行済み
      </label>
      <section>
        税込 {yen(price)}　値引き {yen(v.discount)}
        <h3>現金受領額　{yen(amount)}</h3>
        本人・家族には非公開です。請求や通知は行いません。
      </section>
      <button className="primary">受領を登録する</button>
    </form>
  );
}
function Receipt({ row, act, request }) {
  const [file, setFile] = useState(null),
    [url, setUrl] = useState(""),
    [err, setErr] = useState("");
  const mailKey = useRef(null);
  async function load(action = "pdf") {
    const data = await request(action);
    setFile(
      new File(
        [Uint8Array.from(atob(data.file), (c) => c.charCodeAt(0))],
        data.filename,
        { type: "application/pdf" },
      ),
    );
  }
  useEffect(() => {
    if (row.receipt) load().catch((e) => setErr(e.message));
  }, [row.id, row.receipt?.number]);
  useEffect(() => {
    if (file) {
      const u = URL.createObjectURL(file);
      setUrl(u);
      return () => URL.revokeObjectURL(u);
    }
  }, [file]);
  if (row.details.paper === "yes") return <p>紙の領収書を発行済み</p>;
  if (!row.receipt)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = values(e);
          if (
            confirm(
              data.name +
                " 様宛に" +
                yen(row.amount) +
                "の領収書を発行しますか？ 発行後は宛名・但し書きを変更できません。",
            )
          )
            act("issue", data);
        }}
      >
        <h3>領収書の発行</h3>
        <label>
          宛名（様を除く）
          <input
            name="name"
            required
            maxLength={60}
            defaultValue={row.customer}
          />
        </label>
        <label>
          但し書き
          <input
            name="reason"
            required
            maxLength={55}
            defaultValue="自分史BOOK制作代として"
          />
        </label>
        <button className="primary">領収書を発行する</button>
      </form>
    );
  const r = row.receipt;
  const canShare =
    file && navigator.share && navigator.canShare?.({ files: [file] });
  return (
    <div>
      <h3>発行済み　{r.number}</h3>
      <p>
        {r.name} 様　／　{r.reason}
      </p>
      {err && <p role="alert">{err}</p>}
      {url ? (
        <>
          <div className="links">
            <a href={url} target="_blank" rel="noreferrer">
              PDFを表示・印刷
            </a>
            <a download={file.name} href={url}>
              PDFを保存
            </a>
          </div>
          {canShare ? (
            <button
              className="primary"
              type="button"
              onClick={async () => {
                try {
                  await navigator.share({ files: [file] });
                  act("shared");
                } catch (e) {
                  if (e.name !== "AbortError")
                    setErr("PDFを保存し、LINEに添付してください");
                }
              }}
            >
              LINEなどで共有する
            </button>
          ) : (
            <p>LINEで送る場合はPDFを保存して添付してください。</p>
          )}
          <button
            type="button"
            onClick={async () => {
              if (!confirm("再発行と明記した控えを表示しますか？")) return;
              try {
                await load("reissue");
                act("get");
              } catch (e) {
                setErr(e.message);
              }
            }}
          >
            再発行の控えを表示
          </button>
          <p>表示中　{file.name}　／　メールには発行時の原本を添付</p>
          <details>
            <summary>メールで送る</summary>
            <form
              onChange={() => (mailKey.current = null)}
              onSubmit={(e) => {
                e.preventDefault();
                const data = values(e);
                if (
                  confirm(
                    data.to +
                      " に " +
                      r.number +
                      ".pdf を添付して" +
                      (test
                        ? "送信テストしますか？（外部送信なし）"
                        : "送信しますか？"),
                  )
                ) {
                  mailKey.current ??= crypto.randomUUID();
                  act("mail", { ...data, request: mailKey.current });
                }
              }}
            >
              <label>
                送信先
                <input
                  name="to"
                  required
                  type="email"
                  defaultValue={row.details.email}
                />
              </label>
              <p>件名　【たて糸∞よこ糸】領収書をお送りします</p>
              <label>
                本文
                <textarea
                  name="body"
                  required
                  rows={7}
                  maxLength={2000}
                  defaultValue={
                    row.customer +
                    " 様\n\nこのたびはお申込みいただき、ありがとうございます。\nご入金いただいた代金の領収書をPDFにてお送りいたします。\n\nたて糸∞よこ糸"
                  }
                />
              </label>
              <button className="primary">
                {test ? "送信テスト（外部送信なし）" : "領収書を送信する"}
              </button>
            </form>
          </details>
        </>
      ) : (
        !err && "PDFを準備中…"
      )}
    </div>
  );
}
export async function requestCash(client, action, input = {}, id) {
    const { data, error } = await client.functions.invoke("cash-desk", {
      body: { action, input, id },
    });
    if (error) {
      const result = await error.context?.json?.().catch(() => null);
      throw Error(result?.error || "処理結果を一覧で確認してください");
    }
    return data;
  }

export default function CashDesk({ client }) {
  const [page, setPage] = useState("closed"),
    [list, setList] = useState(),
    [row, setRow] = useState(),
    [message, notice] = useState(""),
    [busy, wait] = useState(false);
  const key = useRef(null),
    pending = useRef(false);
  const request = (action, input, id = row?.id) => requestCash(client, action, input, id);
  async function act(action, input, id) {
    if (pending.current) return;
    pending.current = true;
    wait(true);
    notice("");
    try {
      const result = await request(action, input, id);
      if (action === "list") {
        setList(result);
        setPage("list");
        setRow(null);
      } else {
        setRow(result);
        setPage("detail");
        notice(
          {
            create: "現金受領を登録しました",
            issue: "領収書を発行しました",
            start: "非公開で制作を開始しました",
            shared: "共有操作が完了しました。送付先での受信は未確認です。",
            mail: test
              ? "送信テスト完了（外部送信なし）"
              : "メールの送信を受け付けました",
          }[action] || "",
        );
      }
    } catch (e) {
      notice(e.message);
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  if (page === "closed")
    return (
      <div>
        <button
          className="rounded-xl bg-emerald-900 px-4 py-3 text-white"
          disabled={busy}
          onClick={() => act("list")}
        >
          ＋ 現金受注の登録・一覧
        </button>
        {message && <p role="alert">{message}</p>}
      </div>
    );
  return (
    <div className="cashDesk">
      <fieldset disabled={busy}>
        <div className="links">
          <button
            onClick={() => {
              notice("");
              if (page === "list") setPage("closed");
              else act("list");
            }}
          >
            {page === "list" ? "閉じる" : "‹ 現金受注一覧"}
          </button>
          <span>おまかせ・本人に非公開</span>
        </div>
        <div role="status">{busy ? "処理中…" : message}</div>
        {page === "list" ? (
          <>
            <button
              className="primary"
              onClick={() => {
                key.current = crypto.randomUUID();
                setPage("new");
              }}
            >
              ＋ 受注を登録
            </button>
            <p>
              現金売上（返金分を除く）　
              {yen(
                list.rows.reduce((a, b) => a + (b.refund ? 0 : b.amount), 0),
              )}
            </p>
            {list.rows.map((r) => (
              <button
                className="row"
                key={r.id}
                onClick={() => act("get", {}, r.id)}
              >
                C-{r.number}　{r.customer}　{yen(r.amount)}
                <br />
                {r.paid_on}　
                {r.refund
                  ? "返金済み"
                  : labels[r.stage] +
                    "・" +
                    (r.issued || r.paper === "yes" ? "発行済み" : "未発行")}
              </button>
            ))}
          </>
        ) : page === "new" ? (
          <Intake
            rates={list.rates}
            onSave={(input) => act("create", input, key.current)}
          />
        ) : (
          <>
            <h3>
              C-{row.number}　{row.customer} 様
            </h3>
            <p>
              {row.paid_on}　現金 {yen(row.amount)} ・
              {row.refunded_at ? "返金済み" : labels[row.stage]}
            </p>
            <details>
              <summary>受注内容・連絡先</summary>
              <p>
                {row.details.edition === "premium"
                  ? "プレミアム"
                  : "スタンダード"}
                　追加（標準 {row.details.standard}冊・プレミアム{" "}
                {row.details.premium}冊）　値引 {yen(row.details.discount)}
              </p>
              <p>
                {row.details.kana}　{row.details.phone}　{row.details.email}
              </p>
              <p>{row.details.memo}</p>
              {row.started && (
                <p>
                  初回インタビュー　{row.started.occurred.length === 10
                    ? row.started.occurred.replaceAll("-", "/") + "（時刻未登録）"
                    : new Date(row.started.occurred).toLocaleString("ja-JP", {
                        timeZone: "Asia/Tokyo",
                      })}
                  　{row.started.consent}
                </p>
              )}
            </details>
            {!row.refunded_at && (
              <>
                <section>
                  <Receipt key={row.id} row={row} act={act} request={request} />
                </section>
                {row.stage === "waiting" ? (
                  <details>
                    <summary>非公開で制作を開始</summary>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const data = values(e);
                        act("start", {
                          consent: data.consent,
                          occurred: data.time
                            ? data.occurred + "T" + data.time + ":00+09:00"
                            : data.occurred,
                        });
                      }}
                    >
                      <label>
                        初回インタビュー実施日（必須・日本時間）
                        <input required name="occurred" type="date" max={today()} />
                      </label>
                      <label>
                        開始時刻（任意・日本時間）
                        <input name="time" type="time" />
                      </label>
                      <label>
                        本人承諾の確認記録（10文字以上）
                        <input
                          required
                          name="consent"
                          minLength={10}
                          maxLength={500}
                        />
                      </label>
                      <button className="primary">
                        非公開で制作を開始する
                      </button>
                    </form>
                  </details>
                ) : (
                  <React.Suspense fallback={<p>制作画面を準備中…</p>}>
                    <InterviewDesk
                      key={row.id}
                      client={client}
                      projectId={row.id}
                      accountId={row.id}
                      cash={{
                        row: {
                          id: row.id,
                          name: row.customer,
                          stage: row.stage,
                        },
                        request,
                        refresh: () => act("get"),
                      }}
                    />
                  </React.Suspense>
                )}
                <details>
                  <summary>全額返金を記録</summary>
                  <button
                    onClick={() => {
                      const reason = prompt(
                        "現金で全額返金済みの場合のみ、理由を入力してください。制作・発行は停止します。",
                      );
                      if (
                        reason?.trim() &&
                        confirm("全額返金済みとして記録しますか？")
                      )
                        act("refund", { reason });
                    }}
                  >
                    返金済みとして記録
                  </button>
                </details>
              </>
            )}
            <details>
              <summary>操作履歴</summary>
              {row.history.map((h) => (
                <p key={h.seq}>
                  {new Date(h.at).toLocaleString("ja-JP")}　{labels[h.action]}{" "}
                  {h.info.to}
                  {h.info.reason}
                </p>
              ))}
            </details>
          </>
        )}
      </fieldset>
    </div>
  );
}
