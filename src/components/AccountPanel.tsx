import { publicSite } from "../lib/site-url";
import { authMessage } from "../lib/auth-message";
import { useEffect, useState } from "react";
import { cloud, throwError, authReturn } from "../lib/cloud";
import { useDiary } from "../lib/store";
export function AccountPanel() {
  const d = useDiary();
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [otp, setOtp] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(authReturn),
    [pendingEmail, setPendingEmail] = useState(() => localStorage.getItem('td-pending-email') || '');
  useEffect(() => {
    if (d.user) { localStorage.removeItem('td-pending-email'); setPendingEmail(''); }
  }, [d.user]);
  async function act(fn: () => Promise<void>, success = "") {
    setBusy(true);
    setMessage("");
    try {
      await fn();
      setMessage(success);
    } catch (e) {
      setMessage(authMessage(e));
      if (e instanceof Error && /Email not confirmed/i.test(e.message)) {
        localStorage.setItem('td-pending-email', email.trim().toLowerCase());
        setPendingEmail(email.trim().toLowerCase());
      }
    } finally {
      setBusy(false);
      setPassword("");
    }
  }
  const redirect = publicSite();
  return (
    <section className="settings-card">
      <h2>账号与同步</h2>
      {!d.configured ? (
        <p>当前为本地模式。云端接入后可注册账号并自动同步。</p>
      ) : d.user ? (
        <>
          <p>{d.user.email}</p>
          <p className="muted">内容先保存在此设备，再同步到你的私有账号。</p>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void act(d.sync)}
          >
            立即同步
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => void act(() => d.signOut(true))}
          >
            退出并清除此账号设备缓存
          </button>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => {
              if (confirm("将本地模式内容复制到账号，均设为仅自己可见？"))
                void act(async () => {
                  await d.importLocal();
                }, "已导入私有副本");
            }}
          >
            导入本地模式内容
          </button>
          <details open={d.recovery}>
            <summary>
              {d.recovery ? "设置找回后的新密码" : "设置或更新登录密码"}
            </summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  if (newPassword.length < 12)
                    throw new Error("密码至少 12 位");
                  const { error } = await cloud!.auth.updateUser({
                    password: newPassword,
                  });
                  throwError(error);
                  setNewPassword("");
                  d.finishRecovery();
                }, "密码已更新");
              }}
            >
              <label>
                新密码
                <input
                  type="password"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
              <button className="secondary" disabled={busy}>
                保存新密码
              </button>
            </form>
          </details>
        </>
      ) : (
        <>
          <div className="tabs">
            {(
              [
                ["login", "登录"],
                ["signup", "注册"],
                ["reset", "找回密码"],
              ] as const
            ).map(([v, n]) => (
              <button
                key={v}
                disabled={busy}
                className={mode === v ? "active" : ""}
                onClick={() => {
                  setMode(v);
                  setMessage("");
                }}
              >
                {n}
              </button>
            ))}
          </div>
          <p className="muted">注册后，请点击最新邮件正文中的 <strong>Confirm your mail</strong> 验证按钮。邮件底部的网站地址只会打开首页。若在微信内打不开验证按钮，可用手机浏览器打开邮件中的验证链接。</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(
                async () => {
                  if (mode === "login") await d.passwordSignIn(email, password);
                  else if (mode === "signup") {
                    if (password.length < 12) throw new Error("密码至少 12 位");
                    const { error } = await cloud!.auth.signUp({
                      email: email.trim(),
                      password,
                      options: { emailRedirectTo: redirect },
                    });
                    throwError(error);
                    localStorage.setItem('td-pending-email', email.trim().toLowerCase());
                    setPendingEmail(email.trim().toLowerCase());
                  } else {
                    const { error } = await cloud!.auth.resetPasswordForEmail(
                      email.trim(),
                      { redirectTo: redirect },
                    );
                    throwError(error);
                  }
                },
                mode === "signup"
                  ? "注册请求已提交。请查收最新邮件，点击正文里的 Confirm your mail 按钮完成验证，再返回这里登录。"
                  : mode === "reset"
                    ? "若该邮箱对应账号，重置邮件将发出，请查看邮箱。"
                    : "登录成功",
              );
            }}
          >
            <label>
              邮箱
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {mode !== "reset" && (
              <label>
                密码
                <input
                  required
                  type="password"
                  minLength={mode === "signup" ? 12 : 1}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <button className="primary" disabled={busy}>
              {busy
                ? "处理中…"
                : mode === "login"
                  ? "登录账号"
                  : mode === "signup"
                    ? "注册并发送验证邮件"
                    : "发送重置邮件"}
            </button>
          </form>
          {mode !== "reset" && (
            <button
              className="text-button"
              disabled={busy || !email}
              onClick={() =>
                void act(async () => {
                  const { error } = await cloud!.auth.resend({
                    type: "signup",
                    email: email.trim(),
                    options: { emailRedirectTo: redirect },
                  });
                  throwError(error);
                }, "验证邮件已重新发送，请点击最新邮件正文中的 Confirm your mail 按钮。")
              }
            >
              重新发送注册验证邮件
            </button>
          )}
          <details>
            <summary>使用邮件链接或验证码登录</summary>
            <p className="muted">已验证的账号可以使用此方式。尚未完成注册验证时，请使用上方“重新发送注册验证邮件”。邮件登录成功后，可设置自己的登录密码。</p>
            {pendingEmail === email.trim().toLowerCase() && pendingEmail && <button className="text-button" onClick={()=>{
              localStorage.removeItem('td-pending-email');setPendingEmail('');
            }}>已在其他设备完成验证</button>}
            <button
              className="secondary"
              disabled={busy || !email || pendingEmail === email.trim().toLowerCase()}
              onClick={() =>
                void act(() => d.signIn(email.trim()), "登录邮件已发送，请查收")
              }
            >
              发送登录邮件
            </button>
            <label>
              邮件中的验证码
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
              />
            </label>
            <button
              className="secondary"
              disabled={busy || !email || !otp}
              onClick={() => void act(() => d.verify(email.trim(), otp.trim()))}
            >
              验证登录
            </button>
            <p className="muted">注册验证邮件中的验证码也可在这里使用。请输入最新邮件的验证码；验证成功后，可在“设置或更新登录密码”中设置密码。</p>
          </details>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
