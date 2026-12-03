import { useEffect, useState } from "react";
import { useDiary } from "../lib/store";
import { today } from "../lib/model";
export function FocusTimer() {
  const d = useDiary();
  const key = "focus:" + d.ns;
  const [timer, setTimer] = useState<{ end: number | null; remaining: number }>(
    () => {
      try {
        return (
          JSON.parse(localStorage.getItem(key) || "null") || {
            end: null,
            remaining: 1500,
          }
        );
      } catch {
        return { end: null, remaining: 1500 };
      }
    },
  );
  const [clock, setClock] = useState(Date.now());
  const remaining = timer.end
    ? Math.max(0, Math.ceil((timer.end - clock) / 1000))
    : timer.remaining;
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(timer));
  }, [timer, key]);
  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <section className="focus-panel">
      <div>
        <strong>留一段专注的时间</strong>
        <p>一起读书，也一起成为更好的自己。</p>
      </div>
      <output aria-live="off">
        {String(Math.floor(remaining / 60)).padStart(2, "0")}:
        {String(remaining % 60).padStart(2, "0")}
      </output>
      {remaining > 0 ? (
        <button
          className="secondary"
          onClick={() => {
            setClock(Date.now());
            setTimer(
              timer.end
                ? { end: null, remaining }
                : { end: Date.now() + remaining * 1000, remaining },
            );
          }}
        >
          {timer.end ? "暂停" : "开始 25 分钟"}
        </button>
      ) : (
        <button
          className="primary"
          onClick={() => {
            void d
              .save(
                "focus",
                { title: "完成一次专注", date: today(), minutes: 25 },
                "private",
              )
              .then(() => setTimer({ end: null, remaining: 1500 }))
              .catch((e) => d.setError(String(e)));
          }}
        >
          完成并记录
        </button>
      )}
      <button
        className="small"
        onClick={() => setTimer({ end: null, remaining: 1500 })}
      >
        重置
      </button>
    </section>
  );
}
