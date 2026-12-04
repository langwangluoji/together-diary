import { isObservation } from "./journey-quality";
import { RouteSummary } from "./RouteSummary";
import { useMemo, useState, useEffect } from "react";
import {
  MapPin,
  Footprints,
  Heart,
  BookOpen,
  Navigation,
  X,
  Camera,
  Archive,
  Bookmark,
} from "lucide-react";
import { useDiary } from "../../lib/store";
import type { LocalRecord, Media } from "../../lib/model";
import type { StoredPoint } from "./model";
import { localDay } from "./model";
import { buildJourney, sharedStays, modeLabels } from "./journey";
import type { JourneyEvent, TransportMode } from "./journey";
import { footprintRecords, relatedMemories } from "./footprint-records";
const time = (t: number) =>
  new Date(t).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
const duration = (a: number, b: number) => {
  const minutes=Math.max(1, Math.round((b-a)/60000));
  return a===b ? "瞬时位置" : minutes<60 ? `${minutes} 分钟` : `${Math.floor(minutes/60)} 小时${minutes%60 ? ` ${minutes%60} 分钟` : ""}`;
};
function MemoryPhoto({ media }: { media: Media }) {
  const d = useDiary(),
    [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true,
      u = "";
    void d
      .mediaUrl(media)
      .then((value) => {
        u = value;
        if (alive) setUrl(value);
        else if (u.startsWith("blob:")) URL.revokeObjectURL(u);
      })
      .catch(() => {});
    return () => {
      alive = false;
      if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    };
  }, [d.ns, media.id]);
  return url ? (
    <img src={url} alt={media.name} loading="lazy" />
  ) : (
    <span>照片待联网加载</span>
  );
}
export function JourneyPanel({
  points,
  journeys,
  summaryLabel,
  day,
  onFocus,
  onNavigate,
  onArchive,
  onWrite,
}: {
  points: StoredPoint[];
  journeys?: JourneyEvent[];
  summaryLabel?: string;
  day: string;
  onFocus: (latitude: number, longitude: number) => void;
  onNavigate: (p: StoredPoint) => void;
  onArchive?: () => void;
  onWrite?: (day: string, placeId?: string) => void;
}) {
  const [showSummary, setShowSummary] = useState(false);
  const [showObservations, setShowObservations] = useState(false);
  const d = useDiary(),
    [tab, setTab] = useState<"journey" | "memories" | "places">("journey"),
    [limit, setLimit] = useState(40),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<JourneyEvent | null>(null),
    [name, setName] = useState(""),
    [city, setCity] = useState(""),
    [placeId, setPlaceId] = useState(""),
    [opened, setOpened] = useState<LocalRecord | null>(null);
  const records = d.records || [],
    events = useMemo(
      () => journeys ?? buildJourney(points),
      [points, journeys],
    ),
    shared = useMemo(() => sharedStays(events), [events]);
  const { places, corrections } = useMemo(
    () => footprintRecords(records),
    [records],
  );
  const observations = events.filter(isObservation);
  const visibleEvents = showObservations ? events : events.filter(e => !isObservation(e));
  const memories = relatedMemories(records, day, placeId);
  const currentOpened = opened
    ? records.find((r) => r.id === opened.id && !r.deleted_at)
    : null;
  useEffect(() => {
    setLimit(40);
    setShowObservations(false);
    setSelected(null);
  }, [day, summaryLabel, d.ns]);
  const who = (owner: string) =>
    owner === d.uid
      ? "我"
      : d.members?.find((m) => m.id === owner)?.nickname || "对方";
  async function savePlace(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !name.trim() || busy) return;
    setBusy(true);
    try {
      await d.save(
        "checkin",
        {
          title: name.trim(),
          category: "footprint-place",
          date: localDay(selected.start),
          latitude: selected.latitude,
          longitude: selected.longitude,
          city: city.trim(),
          eventId: selected.id,
        },
        "couple",
      );
      setSelected(null);
      setName("");
      setCity("");
      setStatus("地点已保存，绑定空间内自动同步");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }
  async function correct(event: JourneyEvent, mode: TransportMode) {
    setBusy(true);
    try {
      const old = corrections.find(
        (r) => r.owner_id === d.uid && r.payload.eventId === event.id,
      );
      await d.save(
        "checkin",
        {
          title: "行程方式",
          category: "footprint-mode",
          eventId: event.id,
          date: localDay(event.start),
          mode,
        },
        "couple",
        old,
      );
      setStatus("出行方式已更新");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }
  const cities = [
    ...new Set(
      places.map((r) => String(r.payload.city || "").trim()).filter(Boolean),
    ),
  ];
  return (
    <aside className="journey-panel" aria-label="足迹行程与回忆">
      {showSummary && <RouteSummary events={events.map(event => { const correction = corrections.find(r => r.owner_id === event.ownerId && r.payload.eventId === event.id); return correction ? {...event, mode: correction.payload.mode as TransportMode} : event; })} label={summaryLabel || day || "当前范围"} close={() => setShowSummary(false)} />}
      <button className="secondary" onClick={() => setShowSummary(true)}>AI 路线总结</button>
      <div className="journey-heading">
        <div>
          <small>把走过的路，留成回忆</small>
          <h2>
            {tab === "journey"
              ? "沿途时光"
              : tab === "memories"
                ? "共同回忆"
                : "收藏地点"}
          </h2>
        </div>
        <Footprints size={25} />
      </div>
      <div className="journey-tabs" role="group" aria-label="足迹内容">
        {(
          [
            ["journey", "行程"],
            ["memories", "回忆"],
            ["places", "地点"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "journey" && (
        <>
          <div className="journey-statline">
            <span>{events.filter((e) => e.kind === "stay").length} 次停留</span>
            <span>{shared.length} 次附近同时停留</span>
            <span>估算里程
              {(events.reduce((n, e) => n + e.distance, 0) / 1000).toFixed(1)}{" "}
              km
            </span>
          </div>
          {!events.length && (
            <div className="journey-empty">
              <MapPin />
              <h3>今天的故事，从一个位置开始</h3>
              <p>
                允许记录后，行程会自动整理在这里。停留约五分钟后生成地点，断开的记录会单独标出。
              </p>
            </div>
          )}
          {observations.length > 0 && <div className="journey-observations">
            <span>{observations.length} 段零散位置，暂不足以确认行程</span>
            <button className="text-button" aria-expanded={showObservations} onClick={()=>setShowObservations(v=>!v)}>{showObservations ? "收起零散位置" : "展开零散位置"}</button>
          </div>}
          <ol className="journey-events">
            {visibleEvents.slice(0, limit).map((event) => {
              const correction = corrections.find(
                  (r) =>
                    r.owner_id === event.ownerId &&
                    r.payload.eventId === event.id,
                ),
                mode = correction
                  ? (correction.payload.mode as TransportMode)
                  : event.mode;
              return (
                <li
                  key={event.id}
                  className={`journey-event ${event.kind} ${event.ownerId === d.uid ? "mine" : "partner"}`}
                >
                  <div className="journey-time">
                    <time>{time(event.start)}</time>
                    <small>{localDay(event.start).slice(5)}</small>
                  </div>
                  <div className="journey-event-body">
                    <span className="journey-owner">{who(event.ownerId)}</span>
                    <button
                      className="journey-event-title"
                      onClick={() => onFocus(event.latitude, event.longitude)}
                    >
                      {event.kind === "stay"
                        ? "在这里停留"
                        : event.kind === "gap"
                          ? "记录中断"
                          : isObservation(event) ? "位置记录" : mode === "unknown" ? "移动 · 方式待确认" : `${modeLabels[mode]} · 估计`}
                    </button>
                    <p>
                      {time(event.start)} — {time(event.end)} ·{" "}
                      {duration(event.start, event.end)}
                      {event.kind === "move" && !isObservation(event)
                        ? ` · ${(event.distance / 1000).toFixed(2)} km`
                        : ""}
                    </p>
                    {event.kind === "gap" ? (
                      <small>这段没有连续位置，不推测路线。</small>
                    ) : (
                      <div className="journey-row-actions">
                        <button
                          onClick={() => {
                            setSelected(event);
                            setName("");
                            setCity("");
                          }}
                        >
                          <Bookmark size={13} />
                          存为地点
                        </button>
                        <button
                          onClick={() =>
                            event.points[0] &&
                            onNavigate({
                              ...event.points[0],
                              latitude: event.latitude,
                              longitude: event.longitude,
                            })
                          }
                        >
                          <Navigation size={13} />
                          查看路线
                        </button>
                        {event.kind === "move" && !isObservation(event) && event.ownerId === d.uid && (
                          <label>
                            出行方式
                            <select
                              aria-label={`修正${time(event.start)}出行方式`}
                              value={mode}
                              disabled={busy}
                              onChange={(e) =>
                                void correct(
                                  event,
                                  e.target.value as TransportMode,
                                )
                              }
                            >
                              {Object.entries(modeLabels).map(
                                ([key, label]) => (
                                  <option key={key} value={key}>
                                    {label}
                                  </option>
                                ),
                              )}
                            </select>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {visibleEvents.length > limit && (
            <button
              className="secondary"
              onClick={() => setLimit((n) => n + 40)}
            >
              查看更多行程
            </button>
          )}
          {!!events.length && (
            <p className="journey-hint">
              里程经过漂移过滤，仍是估算；记录中断不补算距离。附近同时停留不等于确认同行。原始位置保留，可展开零散记录。
            </p>
          )}
        </>
      )}
      {tab === "memories" && (
        <>
          <div className="journey-section-title">
            <Heart size={16} />
            <h3>同一时间，在同一个地方</h3>
          </div>
          {shared.length ? (
            shared.slice(0, 40).map((s) => (
              <button
                className="shared-stay"
                key={s.id}
                onClick={() => onFocus(s.latitude, s.longitude)}
              >
                <Heart size={18} />
                <span>
                  <strong>{localDay(s.start)} · 一起停留</strong>
                  <small>
                    {time(s.start)} — {time(s.end)}，{duration(s.start, s.end)}
                  </small>
                </span>
              </button>
            ))
          ) : (
            <p className="journey-hint">
              双方在相近位置同时停留五分钟后，会出现共同足迹。定位误差可能影响判断。
            </p>
          )}
          <div className="journey-section-title">
            <BookOpen size={16} />
            <h3>{day} 的日记与照片</h3>
          </div>
          <label className="journey-place-filter">
            关联地点
            <select
              value={placeId}
              onChange={(e) => setPlaceId(e.target.value)}
            >
              <option value="">按日期回顾</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.payload.title}
                </option>
              ))}
            </select>
          </label>
          {memories.linked.map((r) => (
            <button
              className="memory-link"
              key={r.id}
              onClick={() => setOpened(r)}
            >
              <MapPin size={16} />
              {r.payload.title || "这一天的记录"}
              <small>已关联地点</small>
            </button>
          ))}
          {memories.candidates.slice(0, 40).map((r) => (
            <div className="memory-item" key={r.id}>
              <button className="memory-link" onClick={() => setOpened(r)}>
                {r.kind === "photo" ? (
                  <Camera size={16} />
                ) : (
                  <BookOpen size={16} />
                )}
                <span>{r.payload.title || "这一天的记录"}</span>
                <small>同日记录</small>
              </button>
              {placeId && r.owner_id === d.uid && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void d
                      .save(
                        r.kind,
                        { ...r.payload, footprintPlaceId: placeId },
                        r.visibility,
                        r,
                      )
                      .then(() => setStatus("已关联地点"))
                      .catch((e) => setStatus(String(e)))
                      .finally(() => setBusy(false));
                  }}
                >
                  关联到此地点
                </button>
              )}
            </div>
          ))}
          {!memories.linked.length && !memories.candidates.length && (
            <p className="journey-hint">
              这一天还没有日记或照片。写下沿途的小事吧。
            </p>
          )}
          {onWrite && (
            <button
              className="primary"
              onClick={() => onWrite(day, placeId || undefined)}
            >
              <BookOpen size={16} />
              写这一天的日记
            </button>
          )}
          <p className="journey-hint">
            同日记录只是回忆候选；关联地点由你确认，不自动推断照片拍摄位置。
          </p>
        </>
      )}
      {tab === "places" && (
        <>
          <p className="journey-hint">
            {places.length} 个收藏地点 · {cities.length}{" "}
            座标记城市。城市由保存地点时填写，离线也可使用。
          </p>
          {cities.length > 0 && (
            <div className="city-chips">
              {cities.map((c) => (
                <span key={c}>{c}</span>
              ))}
            </div>
          )}
          {!places.length && (
            <div className="journey-empty">
              <Bookmark />
              <h3>留下我们喜欢的地方</h3>
              <p>在行程中点击“存为地点”，为这段回忆取个名字。</p>
            </div>
          )}
          {places.slice(0, limit).map((p) => (
            <div key={p.id} className="saved-place">
              <button
                onClick={() =>
                  onFocus(
                    Number(p.payload.latitude),
                    Number(p.payload.longitude),
                  )
                }
              >
                <MapPin size={18} />
                <span>
                  <strong>{p.payload.title}</strong>
                  <small>
                    {String(p.payload.city || "")} {p.payload.date} ·{" "}
                    {who(p.owner_id)}
                  </small>
                </span>
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setPlaceId(p.id);
                  setTab("memories");
                }}
              >
                回忆
              </button>
              {p.owner_id === d.uid && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void d
                      .remove(p)
                      .then(() => setStatus("地点已移到回收站"))
                      .catch((e) => setStatus(String(e)))
                      .finally(() => setBusy(false));
                  }}
                >
                  移除
                </button>
              )}
            </div>
          ))}
          {places.length > limit && (
            <button
              className="secondary"
              onClick={() => setLimit((n) => n + 40)}
            >
              更多地点
            </button>
          )}
        </>
      )}
      {onArchive && (
        <button className="journey-archive" onClick={onArchive}>
          <Archive size={17} />
          <span>
            设备与存储<small>查看电脑归档、容量与恢复</small>
          </span>
        </button>
      )}
      {status && (
        <p role="status" className="journey-hint">
          {status}
        </p>
      )}
      {selected && (
        <form className="place-editor" onSubmit={savePlace}>
          <div>
            <h3>为这段足迹取个名字</h3>
            <button
              type="button"
              aria-label="取消保存地点"
              className="icon-button"
              onClick={() => setSelected(null)}
            >
              <X size={18} />
            </button>
          </div>
          <label>
            地点名称
            <input
              autoFocus
              maxLength={80}
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：第一次见面的咖啡馆"
            />
          </label>
          <label>
            城市（选填）
            <input
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="用于到访城市回顾"
            />
          </label>
          <button className="primary" disabled={busy || !name.trim()}>
            保存地点
          </button>
        </form>
      )}
      {currentOpened && (
        <div className="memory-detail" role="dialog" aria-label="足迹关联回忆">
          <button
            aria-label="关闭回忆"
            className="icon-button"
            onClick={() => setOpened(null)}
          >
            <X />
          </button>
          <h3>{currentOpened.payload.title || "这一天的记录"}</h3>
          <small>
            {currentOpened.payload.date} · {who(currentOpened.owner_id)}
          </small>
          <p>{currentOpened.payload.content}</p>
          <div>
            {currentOpened.payload.media?.map((m) => (
              <MemoryPhoto key={m.id} media={m} />
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
