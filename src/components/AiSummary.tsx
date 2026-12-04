import { useEffect, useState } from "react";
import { safeMarkdown } from "../lib/markdown";

import { Sparkles } from "lucide-react";
import { cloud, call } from "../lib/cloud";
import { useDiary } from "../lib/store";
import { today } from "../lib/model";
export function AiSettings() {
  const d = useDiary();
  const [key, setKey] = useState(""),
    [info, setInfo] = useState<{
      configured: boolean;
      used: number;
      limit: number;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const refresh = () =>
    call<{ configured: boolean; used: number; limit: number }>(
      "ai_status",
    ).then(setInfo);
  useEffect(() => {
    if (d.user) void refresh().catch(() => {});
  }, [d.uid]);
  async function configure(value: string) {
    setBusy(true);
    setMessage("");
    try {
      await call("configure_ai", { p_key: value });
      await refresh();
      setMessage(value ? "Key 已加密保存" : "Key 已移除");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setKey("");
      setBusy(false);
    }
  }
  return (
    <section className="settings-card">
      <h2>
        <Sparkles size={18} /> DeepSeek 总结
      </h2>
      <p>
        使用你自己的 DeepSeek 账户额度。Key
        加密保存在服务器，不保存在浏览器或公开代码中。
      </p>
      {d.user ? (
        <>
          <p>
            {info?.configured ? "已配置 Key" : "尚未配置 Key"}
            {info ? ` · 今日请求 ${info.used}/${info.limit}` : ""}
          </p>
          <label>
            DeepSeek API Key
            <input
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder="sk-…"
            />
          </label>
          <button
            className="primary"
            disabled={busy || !key}
            onClick={() => void configure(key.trim())}
          >
            {busy ? "保存中…" : "加密保存 Key"}
          </button>
          {info?.configured && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                if (
                  confirm("移除此账号保存的 DeepSeek Key？之后可以重新填写。")
                )
                  void configure("");
              }}
            >
              移除 Key
            </button>
          )}
          <p role="status">{message}</p>
        </>
      ) : (
        <p>登录并验证邮箱后，可配置自己的 Key。</p>
      )}
      <p className="muted">
        在日记页点击“AI
        总结”整理全部已同步日记，包括伴侣共享的日记；照片不会发送。长内容会分段调用
        DeepSeek，按实际用量计费。每日最多 10 次总结；失败请求也计入限额。
      </p>
    </section>
  );
}
export function AiSummary({ close }: { close: () => void }) {
  const d = useDiary();
  const rows = d.records
    .filter(
      (r) =>
        r.kind === "diary" &&
        !r.deleted_at &&
        !r.pending &&
        r.conflict === undefined,
    )
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const [agree, setAgree] = useState(false),
    [busy, setBusy] = useState(false),
    [summary, setSummary] = useState(""),
    [error, setError] = useState("");
  async function generate() {
    if (!cloud) return;
    setBusy(true);
    setError("");
    setSummary("");
    try {
      const result = await cloud.functions.invoke("diary-summary", {
        body: { scope: "all", acknowledged: agree },
      });
      if (result.error) {
        const context = (result.error as { context?: Response }).context;
        let msg = result.error.message;
        if (context) {
          try {
            msg = (await context.json()).error || msg;
          } catch {}
        }
        throw new Error(msg);
      }
      if (typeof result.data?.summary !== "string")
        throw new Error("未收到有效总结");
      setSummary(result.data.summary);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setAgree(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="AI 日记总结"
      >
        <div className="section-heading">
          <h2>整理这一段日子</h2>
          <button className="small" disabled={busy} onClick={close}>
            关闭
          </button>
        </div>
        <p>
          自动总结全部已同步、当前账号可读取的日记，包括伴侣共享内容。当前设备可见{" "}
          {rows.length} 篇。
        </p>
        <p className="muted">
          长内容会分段整理后汇总，可能需要一至两分钟。单次处理上限为 120000
          字符，超出会明确提示，不截取部分日记冒充全部。
        </p>
        {d.records.some(
          (r) =>
            r.kind === "diary" &&
            !r.deleted_at &&
            (r.pending || r.conflict !== undefined),
        ) && <p role="status">请等待日记同步完成，并处理同步冲突后再总结。</p>}
        {!rows.length && <p className="muted">暂无可总结的已同步日记。</p>}
        <label className="checkbox">
          <input
            type="checkbox"
            checked={agree}
            disabled={busy}
            onChange={(e) => setAgree(e.target.checked)}
          />
          我同意将全部可读取日记（含伴侣共享日记）的作者标记、日期、标题和正文发送给
          DeepSeek，并使用自己的 API 额度。
        </label>
        <button
          className="primary"
          disabled={
            busy ||
            !agree ||
            rows.length < 1 ||
            d.records.some(
              (r) =>
                r.kind === "diary" &&
                !r.deleted_at &&
                (r.pending || r.conflict !== undefined),
            )
          }
          onClick={() => void generate()}
        >
          {busy ? "正在整理，通常需要几十秒…" : "总结全部日记"}
        </button>
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
        {summary && (
          <>
            <p className="muted">AI 生成草稿，请核对事实后保存。</p>
            <div
              className="markdown"
              dangerouslySetInnerHTML={{
                __html: safeMarkdown(summary),
              }}
            />
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void d
                  .save(
                    "diary",
                    {
                      title: "日记回顾 · " + today(),
                      date: today(),
                      content: summary,
                      tags: "AI 总结",
                    },
                    d.space ? "couple" : "private",
                  )
                  .then(close)
                  .catch((e) => setError(String(e)))
                  .finally(() => setBusy(false));
              }}
            >
              保存为共享日记
            </button>
          </>
        )}
      </section>
    </div>
  );
}
