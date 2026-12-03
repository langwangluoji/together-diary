import { authMessage } from "../lib/auth-message";
import { useState } from "react";
import { cloud, throwError } from "../lib/cloud";
import { useDiary } from "../lib/store";
export function AccountPanel() {
  const d = useDiary();
  const [mode, setMode] = useState<"login" | "signup" | "reset">("login"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [otp, setOtp] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function act(fn: () => Promise<void>, success = "") {
    setBusy(true);
    setMessage("");
    try {
      await fn();
      setMessage(success);
    } catch (e) {
      setMessage(authMessage(e));
    } finally {
      setBusy(false);
      setPassword("");
    }
  }
  const redirect = location.origin + location.pathname;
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
                  } else {
                    const { error } = await cloud!.auth.resetPasswordForEmail(
                      email.trim(),
                      { redirectTo: redirect },
                    );
                    throwError(error);
                  }
                },
                mode === "signup"
                  ? "如果邮箱可以注册，验证邮件将发到你的邮箱；验证后再登录。"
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
          {mode === "signup" && (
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
                }, "验证邮件已重新发送")
              }
            >
              重新发送注册验证邮件
            </button>
          )}
          <details>
            <summary>使用邮件链接或验证码登录</summary>
            <button
              className="secondary"
              disabled={busy || !email}
              onClick={() =>
                void act(() => d.signIn(email.trim()), "登录邮件已发送，请查收")
              }
            >
              发送登录邮件
            </button>
            <label>
              邮件中的验证码
              <input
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
          </details>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
