import { useLayoutEffect, useRef, useState } from "react";
import { moods, moodIcons, weatherLabels, type Payload } from "../lib/model";
const weatherIcons: Record<string, string> = {
  sunny: "☀️",
  cloudy: "⛅",
  rainy: "🌧️",
  snowy: "❄️",
};
export function DiaryFields({
  payload: p,
  field,
  visibility,
  setVisibility,
  hasSpace,
}: {
  payload: Payload;
  field: (key: keyof Payload, value: unknown) => void;
  visibility: "private" | "couple";
  setVisibility: (v: "private" | "couple") => void;
  hasSpace: boolean;
}) {
  const [panel, setPanel] = useState<"mood" | "weather" | null>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = body.current;
    if (node) {
      node.style.height = "auto";
      node.style.height = Math.max(230, node.scrollHeight) + "px";
    }
  }, [p.content]);
  const label = (key: "mood" | "weather") => {
    const value = p[key];
    return value
      ? (key === "mood" ? moods : weatherLabels)[value] || value
      : `添加${key === "mood" ? "心情" : "天气"}`;
  };
  return (
    <div className="diary-fields">
      <label className="writing-title">
        <span className="sr-only">标题</span>
        <input
          aria-label="标题"
          maxLength={300}
          value={p.title}
          onChange={(e) => field("title", e.target.value)}
          placeholder="标题，想写再写"
        />
      </label>
      <label className="writing-body">
        <span className="sr-only">正文</span>
        <textarea
          ref={body}
          aria-label="正文"
          autoFocus
          value={p.content || ""}
          onChange={(e) => field("content", e.target.value)}
          placeholder="从一句话开始。今天发生了什么，或只是此刻的想法…"
          rows={8}
        />
      </label>
      <div className="writing-undertext">
        <span>一句话、一张照片，也是一篇日记</span>
        <span>{Array.from(p.content || "").length} 字</span>
      </div>
      <div className="writing-context" aria-label="为日记补充一点细节">
        {(["mood", "weather"] as const).map((key) => (
          <button
            type="button"
            key={key}
            className={"context-trigger " + (p[key] ? "has-value" : "")}
            aria-label={
              p[key]
                ? `${key === "mood" ? "心情" : "天气"}：${label(key)}`
                : label(key)
            }
            aria-expanded={panel === key}
            aria-controls="diary-context-picker"
            onClick={() => setPanel(panel === key ? null : key)}
          >
            <span aria-hidden="true">
              {key === "mood"
                ? moodIcons[p.mood || ""] || "☺"
                : weatherIcons[p.weather || ""] || "☁"}
            </span>{" "}
            {label(key)}
          </button>
        ))}
      </div>
      {panel && (
        <section
          id="diary-context-picker"
          className="context-picker"
          aria-label={panel === "mood" ? "心情选择" : "天气选择"}
        >
          <div className="context-picker-heading">
            <span>
              {panel === "mood" ? "此刻的心情" : "这一天的天气"}{" "}
              <small>选一个，或自己写</small>
            </span>
            <button
              type="button"
              className="text-button"
              onClick={() => setPanel(null)}
            >
              收起
            </button>
          </div>
          <div className="context-options">
            {Object.entries(panel === "mood" ? moods : weatherLabels).map(
              ([value, text]) => (
                <button
                  type="button"
                  key={value}
                  aria-label={text}
                  aria-pressed={p[panel] === value}
                  onClick={() => field(panel, p[panel] === value ? "" : value)}
                >
                  <span aria-hidden="true">
                    {(panel === "mood" ? moodIcons : weatherIcons)[value]}
                  </span>{" "}
                  {text}
                </button>
              ),
            )}
          </div>
          <label>
            {panel === "mood" ? "写下自己的心情" : "写下这一天的天气"}
            <input
              value={
                (panel === "mood" ? moods : weatherLabels)[p[panel] || ""] ||
                p[panel] ||
                ""
              }
              onChange={(e) => field(panel, e.target.value)}
              placeholder={
                panel === "mood"
                  ? "例如：累，但很满足"
                  : "例如：午后下了一小阵雨"
              }
            />
          </label>
          <button
            type="button"
            className="text-button"
            disabled={!p[panel]}
            onClick={() => field(panel, "")}
          >
            清空{panel === "mood" ? "心情" : "天气"}
          </button>
        </section>
      )}
      <details className="writing-details">
        <summary>
          <span>更多选项</span>
          <span>
            {p.date || "未选日期"} ·{" "}
            {visibility === "couple" ? "两人可见" : "仅自己"}
          </span>
        </summary>
        <div className="form-row">
          <label>
            日期
            <input
              type="date"
              value={p.date || ""}
              onChange={(e) => field("date", e.target.value)}
            />
          </label>
          <label>
            谁可以看
            <select
              value={visibility}
              onChange={(e) =>
                setVisibility(e.target.value as "private" | "couple")
              }
            >
              <option value="private">仅自己</option>
              <option value="couple" disabled={!hasSpace}>
                两人共享{!hasSpace ? "（先创建空间）" : ""}
              </option>
            </select>
          </label>
        </div>
        <label>
          标签（可不填）
          <input
            value={p.tags || ""}
            onChange={(e) => field("tags", e.target.value)}
            placeholder="约会、旅行，或者自己的分类"
          />
        </label>
        <p className="muted">
          正文支持 Markdown。所有细节都可以留空，写完会自动保存。
        </p>
      </details>
    </div>
  );
}
