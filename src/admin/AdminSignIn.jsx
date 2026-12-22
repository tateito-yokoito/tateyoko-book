import { useState } from "react";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import BrandLogo from "../BrandLogo.jsx";

export default function AdminSignIn({ supabaseClient, allowPasswordSetup = true, emailCodeEnabled = false }) {
  const [method, setMethod] = useState("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState("neutral");

  function adminRedirectUrl(extraParams = {}) {
    const url = new URL(window.location.href);
    const siteIncident = url.searchParams.get("site_incident");
    url.search = "";
    url.hash = "";
    url.searchParams.set("admin", "1");
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(siteIncident || "")) {
      url.searchParams.set("site_incident", siteIncident);
    }
    Object.entries(extraParams).forEach(([key, value]) => url.searchParams.set(key, value));
    return url.toString();
  }

  async function handlePasswordSignIn(event) {
    event.preventDefault();
    if (!email.trim() || !password) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabaseClient.auth.signInWithPassword({
      email: email.trim(),
      password
    });
    setBusy(false);
    if (error) {
      console.error("admin password sign in error", error);
      setMessageTone("error");
      setMessage("メールアドレスまたはパスワードを確認してください。");
    }
  }

  async function handleOtpSignIn(event) {
    event.preventDefault();
    if (busy || !email.trim() || (emailCodeEnabled && emailCode)) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabaseClient.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: adminRedirectUrl()
      }
    });
    setBusy(false);
    setMessageTone(error ? "error" : "success");
    setMessage(error?.status === 429 ? "再送が制限されています。最新のメールのコードを下に入力してログインしてください。"
      : error ? "認証メールを送信できませんでした。"
      : emailCodeEnabled ? "認証メールを送信しました。メールに記載された認証コードをこの画面に入力してください。"
        : "管理者用の認証メールを送信しました。");
  }

  async function handleVerifyCode(event) {
    event.preventDefault();
    if (!email.trim() || !/^\d{6,8}$/.test(emailCode)) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabaseClient.auth.verifyOtp({
        email: email.trim(), token: emailCode, type: "email",
      });
      if (error) throw error;
    } catch {
      setMessageTone("error");
      setMessage("認証コードを確認できませんでした。最新のメールの番号をご確認ください。");
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordReset() {
    if (!email.trim()) {
      setMessageTone("error");
      setMessage("先にメールアドレスを入力してください。");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: adminRedirectUrl({ reset_password: "1" })
    });
    setBusy(false);
    setMessageTone(error ? "error" : "success");
    setMessage(error
      ? "パスワード設定メールを送信できませんでした。"
      : "パスワードを設定・再設定するメールを送信しました。");
  }

  async function handlePasswordSetupWithOtp() {
    if (!email.trim()) {
      setMessageTone("error");
      setMessage("先にメールアドレスを入力してください。");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabaseClient.auth.signInWithOtp({
      email: email.trim(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: adminRedirectUrl({ set_password: "1" })
      }
    });
    setBusy(false);
    setMessageTone(error ? "error" : "success");
    setMessage(error
      ? "認証メールを送信できませんでした。"
      : "認証メールを送信しました。メール内のボタンからパスワードを設定できます。");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f3f1ec] px-6 text-slate-900">
      <section className="w-full max-w-md rounded-3xl border border-black/5 bg-white p-9 shadow-[0_24px_80px_rgba(15,23,42,0.08)]">
        <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#10203a] text-white">
          <ShieldCheck size={23} />
        </div>
        <p className="mb-2 text-xs tracking-[0.24em] text-slate-400"><BrandLogo>TATEITO YOKOITO</BrandLogo></p>
        <h1 className="text-2xl font-medium">運営管理画面</h1>
        <p className="mt-3 text-sm leading-7 text-slate-500">登録済みの管理者アカウントでログインします。</p>
        <div className="mt-7 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm">
          <button
            type="button"
            onClick={() => { setMethod("password"); setMessage(""); }}
            className={`rounded-lg px-3 py-2.5 transition ${method === "password" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
          >
            パスワード
          </button>
          <button
            type="button"
            onClick={() => { setMethod("email"); setMessage(""); }}
            className={`rounded-lg px-3 py-2.5 transition ${method === "email" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
          >
            認証メール
          </button>
        </div>
        <form onSubmit={method === "password" ? handlePasswordSignIn : handleOtpSignIn} className="mt-5 space-y-4">
          <input
            type="email"
            value={email}
            onChange={(event) => {setEmail(event.target.value); setEmailCode(""); setMessage("");}}
            placeholder="メールアドレス"
            autoComplete="email"
            className="w-full rounded-xl border border-slate-200 px-4 py-3.5 text-sm outline-none transition focus:border-slate-500"
          />
          {method === "password" && (
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="パスワード"
              autoComplete="current-password"
              className="w-full rounded-xl border border-slate-200 px-4 py-3.5 text-sm outline-none transition focus:border-slate-500"
            />
          )}
          <button
            type="submit"
            disabled={busy || !email.trim() || (method === "password" ? !password : emailCodeEnabled && !!emailCode)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#10203a] px-4 py-3.5 text-sm text-white disabled:opacity-40"
          >
            {busy && <LoaderCircle size={16} className="animate-spin" />}
            {method === "password" ? "ログイン" : "認証メールを送る"}
          </button>
        </form>
        {method === "email" && emailCodeEnabled && (
          <form onSubmit={handleVerifyCode} className="mt-5 space-y-3 border-t border-slate-200 pt-5 text-sm">
            <label className="block" htmlFor="admin-email-code">メールに記載された認証コード</label>
            <input id="admin-email-code" type="text" value={emailCode}
              onChange={event => {setMessage(""); setEmailCode(event.target.value.normalize("NFKC").replace(/\D/g, "").slice(0, 8));}}
              inputMode="numeric" autoComplete="one-time-code" maxLength={8}
              className="w-full rounded-xl border border-slate-200 px-4 py-3" />
            <button type="submit" disabled={busy || !email.trim() || !/^\d{6,8}$/.test(emailCode)}
              className="w-full rounded-xl bg-[#10203a] text-white px-4 py-3 disabled:opacity-40">
              認証コードでログイン
            </button>
          </form>
        )}
        {method === "password" && allowPasswordSetup && (
          <div className="mt-5 space-y-3 text-sm">
            <button
              type="button"
              onClick={handlePasswordReset}
              disabled={busy}
              className="block text-slate-500 underline underline-offset-4 disabled:opacity-40"
            >
              パスワードを設定・再設定
            </button>
            <button
              type="button"
              onClick={handlePasswordSetupWithOtp}
              disabled={busy}
              className="block text-slate-500 underline underline-offset-4 disabled:opacity-40"
            >
              設定メールが届かない場合
            </button>
          </div>
        )}
        {message && <p className={`mt-5 text-sm leading-6 ${messageTone === "error" ? "text-rose-600" : messageTone === "success" ? "text-emerald-700" : "text-slate-600"}`}>{message}</p>}
      </section>
    </main>
  );
}
