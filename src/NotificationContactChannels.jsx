import React, { useEffect, useId, useState } from "react";
import LineNotificationConnection from "./LineNotificationConnection.jsx";
import { hasLineIdentity } from "./lib/lineAuth.js";
import { normalizeSupporterPhone } from "./lib/supporterSms.js";
import "./notification-contact-channels.css";

function phoneAuthError(problem, verifying) {
  if (problem?.message === "携帯電話番号を確認してください。") return problem.message;
  switch (problem?.code) {
    case "phone_exists":
    case "user_already_exists":
      return "この電話番号は別のアカウントに登録されています。登録済みのアカウントをご確認ください。";
    case "over_sms_send_rate_limit":
    case "over_request_rate_limit":
      return "認証の試行が続いています。少し時間をおいてから、もう一度お試しください。";
    case "otp_expired":
      return "認証コードが違うか、有効期限が切れています。コードを確認するか、電話番号を入力し直して再送してください。";
    case "session_expired":
    case "session_not_found":
      return "ログインし直してから、もう一度お試しください。";
    default:
      if (problem?.name === "AuthSessionMissingError") return "ログインし直してから、もう一度お試しください。";
      return verifying
        ? "認証できませんでした。認証コードを確認して、もう一度お試しください。"
        : "認証コードを送信できませんでした。少し時間をおいてから、もう一度お試しください。";
  }
}

export function DeliveryContactRow({ name, checked, disabled, onToggle, status, value, children }) {
  return (
    <div className="delivery-contact-row">
      <label className="delivery-contact-checkbox">
        <input type="checkbox" aria-label={`${name}で問いを受け取る`}
          checked={Boolean(checked)} disabled={disabled} onChange={event => onToggle(event.target.checked)} />
      </label>
      <div className="delivery-contact-registration">
        <strong>{name}</strong>
        <span>{status}</span>
        {value && <span className="delivery-contact-address">{value}</span>}
      </div>
      {children && <div className="delivery-contact-actions">{children}</div>}
    </div>
  );
}

export default function NotificationContactChannels({
  client, accountId, safeDelivery, preference, readyForLine, onBeforeLineOauth, readOnly, onSave, onChanged,
}) {
  const inputId = useId();
  const [account, setAccount] = useState(null);
  const [editor, setEditor] = useState("");
  const [value, setValue] = useState("");
  const [pendingPhone, setPendingPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!accountId || readOnly) return;
    let active = true;
    const capture = user => { if (active) setAccount(user?.id === accountId ? user : null); };
    const refresh = () => client.auth.getUser().then(({ data, error: authError }) => {
      if (!authError) capture(data.user);
    }).catch(() => {});
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event !== "INITIAL_SESSION") capture(session?.user);
    });
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      data.subscription.unsubscribe();
    };
  }, [client, accountId, readOnly]);

  const email = account?.email_confirmed_at ? account.email : "";
  const phone = account?.phone_confirmed_at ? account.phone : "";
  const oldPhone = !phone && preference?.phone_verified_at && preference?.phone_number;
  const registeredPhone = phone ? "+" + phone.replace(/^\+/, "") : "";

  async function run(action, messageForError = () => "設定を変更できませんでした。入力内容を確認して、もう一度お試しください。") {
    setBusy(true);
    setError("");
    setFeedback("");
    try { await action(); }
    catch (problem) {
      setError(messageForError(problem));
    } finally { setBusy(false); }
  }

  function open(kind) {
    setEditor(kind);
    setValue("");
    setPendingPhone("");
    setCode("");
    setFeedback("");
    setError("");
  }

  function changeChannel(channel, enabled) {
    return run(() => onSave(channel, enabled));
  }

  function submitContact(event) {
    event.preventDefault();
    return run(async () => {
      if (pendingPhone) {
        const { data, error: authError } = await client.auth.verifyOtp({
          type: "phone_change", phone: pendingPhone, token: code,
        });
        if (authError || data.user?.id !== accountId || !data.user.phone_confirmed_at) {
          throw authError || new Error("Phone confirmation not completed");
        }
        setAccount(data.user);
        setPendingPhone("");
        setEditor("");
        setFeedback("電話番号を認証しました。");
      } else if (editor === "phone") {
        const normalized = normalizeSupporterPhone(value);
        const { error: authError } = await client.auth.updateUser({ phone: normalized });
        if (authError) throw authError;
        setPendingPhone(normalized);
        setFeedback("SMSで認証コードを送りました。");
      } else {
        const redirect = new URL(window.location.href);
        redirect.hash = "";
        for (const param of ["code", "token_hash", "error", "error_code", "error_description"]) {
          redirect.searchParams.delete(param);
        }
        const { error: authError } = await client.auth.updateUser(
          { email: value.trim().toLowerCase() }, { emailRedirectTo: redirect.toString() },
        );
        if (authError) throw authError;
        setEditor("");
        setFeedback("確認メールを送りました。メールに記載された手順を完了すると、新しいアドレスに切り替わります。");
      }
    }, editor === "phone" ? problem => phoneAuthError(problem, Boolean(pendingPhone)) : undefined);
  }

  return (
    <>
      <p className="delivery-contact-help">チェックした方法で問いを受け取ります。</p>
      <div className="delivery-contact-list">
        {import.meta.env.VITE_LINE_AUTH_ENABLED === "true" && !readOnly && !safeDelivery
          ? <LineNotificationConnection client={client} initialEnabled={preference?.line_enabled}
              ready={readyForLine} onChanged={onChanged} onBeforeOauth={onBeforeLineOauth} Row={DeliveryContactRow} />
          : <DeliveryContactRow name="LINE" checked={false} disabled
              status={hasLineIdentity(account) ? "連携済み" : "未設定"} />}
        <DeliveryContactRow name="メール" value={email}
          status={!account && !readOnly ? "確認中" : email ? "登録済み" : "未設定"}
          checked={email && preference?.email_enabled !== false && !safeDelivery}
          disabled={busy || readOnly || !email || safeDelivery} onToggle={enabled => changeChannel("email", enabled)}>
          {!readOnly && account && <button type="button" disabled={busy} onClick={() => open("email")}>{email ? "変更" : "登録"}</button>}
        </DeliveryContactRow>
        <DeliveryContactRow name="SMS" value={registeredPhone || oldPhone}
          status={!account && !readOnly ? "確認中" : phone ? "登録済み" : oldPhone ? "ログイン用の認証が必要" : "未設定"}
          checked={(phone || oldPhone) && preference?.sms_enabled}
          disabled={busy || readOnly || (!phone && !(oldPhone && preference?.sms_enabled))}
          onToggle={enabled => changeChannel("sms", enabled)}>
          {!readOnly && account && <button type="button" disabled={busy} onClick={() => open("phone")}>{phone ? "変更" : "登録"}</button>}
        </DeliveryContactRow>
      </div>
      {editor && <form className="delivery-contact-editor" onSubmit={submitContact}>
        <label htmlFor={inputId}>{pendingPhone ? "SMS認証コード" : editor === "phone" ? "新しい電話番号" : "新しいメールアドレス"}</label>
        <input key={pendingPhone ? "code" : editor} id={inputId} required
          type={pendingPhone ? "text" : editor === "phone" ? "tel" : "email"}
          autoComplete={pendingPhone ? "one-time-code" : editor === "phone" ? "tel" : "email"}
          inputMode={pendingPhone ? "numeric" : undefined} pattern={pendingPhone ? "[0-9]{6}" : undefined}
          value={pendingPhone ? code : value}
          onChange={event => pendingPhone ? setCode(event.target.value.replace(/\D/g, "").slice(0, 6)) : setValue(event.target.value)} />
        <div>
          <button type="button" disabled={busy} onClick={() => { setEditor(""); setError(""); }}>キャンセル</button>
          <button type="submit" disabled={busy}>{pendingPhone ? "認証する" : editor === "phone" ? "認証コードを送る" : "確認メールを送る"}</button>
        </div>
      </form>}
      {feedback && <p className="delivery-contact-feedback" role="status">{feedback}</p>}
      {error && <p className="delivery-contact-feedback" role="alert">{error}</p>}
    </>
  );
}
