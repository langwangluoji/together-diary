import { useEffect, useRef, useState, type FormEvent } from "react";
import { useDiary } from "../../lib/store";
import { requestWeChat, type WeChatAction, type WeChatStatus } from "./wechat-client";

export function WeChatSettings() {
  const { user, space } = useDiary();

  return <section className="settings-card wechat-settings" aria-labelledby="wechat-settings-heading">
    <h2 id="wechat-settings-heading">微信提醒</h2>
    <p>对方更新共享日记后，微信会收到通用提醒。连续自动保存会合并发送，提醒只包含通用提示和网站入口。</p>
    {user
      ? <AccountWeChatSettings key={user.id} ownerId={user.id} hasSpace={Boolean(space)} />
      : <p>登录两人日记后即可绑定微信。</p>}
  </section>;
}

function formatTime(value?: string) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? new Date(time).toLocaleString("zh-CN") : undefined;
}

function AccountWeChatSettings({ ownerId, hasSpace }: { ownerId: string; hasSpace: boolean }) {
  const [status, setStatus] = useState<WeChatStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [token, setToken] = useState("");
  const [code, setCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [restart, setRestart] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);

  async function run(body: WeChatAction) {
    if (activeRequest.current) return;
    const request = new AbortController();
    activeRequest.current = request;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await requestWeChat(ownerId, body, request.signal);
      if (request.signal.aborted) return;
      setStatus(result);
      if (body.action === "start") setRestart(false);
      if (body.action === "verify" && result.bound) setNotice("微信已绑定。");
      if (body.action === "unbind" && !result.bound) setNotice("微信已解绑，后续将停止发送微信提醒。");
    } catch (caught) {
      if (!request.signal.aborted) {
        setError(caught instanceof Error ? caught.message : "请求失败，请重试。");
        if (body.action === "start" || body.action === "test") {
          // A send can return an error after the backend has saved its latest state.
          const updated = await requestWeChat(ownerId, { action: "status" }, request.signal).catch(() => null);
          if (updated && !request.signal.aborted) setStatus(updated);
        }
      }
    } finally {
      if (!request.signal.aborted) {
        activeRequest.current = null;
        setBusy(false);
      }
    }
  }

  useEffect(() => {
    void run({ action: "status" });
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, [ownerId]);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !token.trim() || !consent) return;
    void run({ action: "start", token: token.trim(), consent: true });
    setToken("");
    setConsent(false);
  }

  function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !/^\d{6}$/.test(code)) return;
    void run({ action: "verify", code });
    setCode("");
  }

  const expires = formatTime(status?.pendingExpiresAt);
  const attempt = formatTime(status?.lastAttemptAt);

  return <>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!status && (busy
      ? <p role="status">正在查询微信绑定状态…</p>
      : <button className="secondary" onClick={() => void run({ action: "status" })}>重新查询</button>)}

    {status && <>
      <p>绑定状态：{status.bound ? "已绑定" : status.pending ? "待验证" : "未绑定"}</p>
      {!hasSpace && <p className="muted">加入两人空间后，即可接收对方的共享日记更新提醒。</p>}
      {status.bound && <>
        {status.lastStatus === "accepted" && <p role="status">推送服务已受理上次请求{attempt ? "（" + attempt + "）" : ""}。请在微信中查看。</p>}
        {status.lastStatus === "failed" && <p role="status">推送服务未受理上次请求{attempt ? "（" + attempt + "）" : ""}。</p>}
        <div className="track-actions">
          <button className="secondary" disabled={busy} onClick={() => void run({ action: "test" })}>发送测试通知</button>
          <button className="text-button" disabled={busy} onClick={() => void run({ action: "unbind" })}>解绑微信</button>
        </div>
        <p className="muted">测试通知只发给当前账号绑定的微信。解绑后停止接收后续微信提醒。</p>
      </>}

      {!status.bound && status.pending && !restart && <form onSubmit={verify}>
        {status.lastStatus === "accepted"
          ? <p>推送服务已受理验证码请求，请在微信的 ClawBot 聊天中查看。</p>
          : <p role="status">推送服务暂未确认发送验证码。已收到时可直接填写，未收到时请给 ClawBot 发一条消息，等待至少 60 秒后重新获取。</p>}
        {expires && <p>验证码有效期至 {expires}。</p>}
        <label>微信验证码
          <input value={code} onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
        </label>
        <div className="track-actions">
          <button className="primary" disabled={busy || code.length !== 6}>确认绑定</button>
          <button className="text-button" type="button" disabled={busy} onClick={() => { setRestart(true); setCode(""); setError(""); }}>重新获取验证码</button>
        </div>
      </form>}

      {!status.bound && (!status.pending || restart) && <>
        <ol>
          <li>在 <a href="https://www.pushplus.plus/" target="_blank" rel="noreferrer">PushPlus 官网</a>注册并登录。</li>
          <li>按照 <a href="https://www.pushplus.plus/doc/channel/clawbot.html" target="_blank" rel="noreferrer">ClawBot 绑定说明</a>扫码，并在微信中给 ClawBot 发一条消息。</li>
          <li>复制 PushPlus Token 粘贴到下方，再填写微信收到的验证码。</li>
        </ol>
        <form onSubmit={start}>
          <label>PushPlus Token
            <input value={token} onChange={event => setToken(event.target.value)} type="password" autoComplete="off" maxLength={64} required />
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
            允许两人日记保存 Token 并通过 PushPlus 发送验证码和日记提醒。
          </label>
          <div className="track-actions">
            <button className="primary" disabled={busy || !consent || !token.trim()}>发送验证码</button>
            {status.pending && <button className="text-button" type="button" disabled={busy} onClick={() => {
              setToken("");
              setConsent(false);
              setRestart(false);
            }}>填写已有验证码</button>}
          </div>
        </form>
      </>}

      <p className="muted">微信要求在最近 24 小时内与 ClawBot 互动，每收到 10 条消息也需要再次互动。同一微信只支持绑定一个 ClawBot，已有绑定时可能冲突。</p>
    </>}
  </>;
}
