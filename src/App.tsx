import { NotificationSettings, NotificationLifecycle } from "./features/notifications/NotificationSettings";
import { WeChatSettings } from "./features/notifications/WeChatSettings";
import { TracksPage } from "./features/tracks/TracksPage";
import { RelayPanel } from "./features/relay/RelayPanel";
import { AiSettings, AiSummary } from "./components/AiSummary";
import { AccountPanel } from "./components/AccountPanel";
import { FolderBackup } from './components/FolderBackup';
import { isAuthReturn } from './lib/cloud';
import { useAutosave } from './lib/use-autosave';
import { weekDays, markdownExport } from "./lib/views";
import { useEffect, useRef, useState } from "react";
import { DiaryFields } from "./components/DiaryFields";
import { diaryToSave, editableDiary, hasDiaryContent } from "./lib/diary-writing";
import {
  Heart,
  BookHeart,
  CalendarDays,
  Images,
  Settings,
  House,
  Plus,
  X,
  Search,
  Lock,
  Users,
  Trash2,
  Check,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Cloud,
  Menu,
  MapPin,
  Archive,
} from "lucide-react";
import { safeMarkdown } from "./lib/markdown";

import { useDiary, download } from "./lib/store";
import {
  today,
  dateLabel,
  dayDistance,
  moods,
  moodIcons,
  weatherLabels,
  upcomingDate,
  couponAction,
  canEdit,
  makeRecord,
} from "./lib/model";
import type { Kind, LocalRecord, Payload, Media } from "./lib/model";
const names: Record<Kind, string> = {
  diary: "日记",
  photo: "照片",
  schedule: "日程",
  anniversary: "纪念日",
  wish: "心愿",
  todo: "共同待办",
  habit: "习惯",
  checkin: "打卡",
  coupon: "情侣券",
  focus: "专注",
};
const nav = [
  ["home", "此刻", House],
  ["tracks", "足迹", MapPin],
  ["diary", "日记", BookHeart],
  ["photo", "相册", Images],
  ["schedule", "日程", CalendarDays],
  ["together", "我们", Heart],
  ["archive", "归档", Archive],
  ["settings", "设置", Settings],
] as const;
function Picture({ media, onClick }: { media: Media; onClick?: () => void }) {
  const d = useDiary();
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true,
      u = "";
    d.mediaUrl(media)
      .then((v) => {
        u = v;
        if (live) setUrl(v);
      })
      .catch(() => {});
    return () => {
      live = false;
      if (u.startsWith("blob:")) URL.revokeObjectURL(u);
    };
  }, [media.id, d.ns]);
  return url ? (
    <img src={url} alt={media.name} onClick={onClick} loading="lazy" />
  ) : (
    <div className="image-placeholder">照片待联网加载</div>
  );
}
export function DiaryApp() {
  const d = useDiary();
  return d.ready ? (
    <><NotificationLifecycle /><App key={d.ns} /></>
  ) : (
    <div className="empty">正在打开日记…</div>
  );
}
export default function App() {
  const [aiOpen, setAiOpen] = useState(false);
  const d = useDiary();
  const [page, setPage] = useState(
      location.hash.startsWith("#invite=") || isAuthReturn ? "settings" : "home",
    ),
    [editor, setEditor] = useState<{ kind: Kind; old?: LocalRecord; seed?:Payload } | null>(
      null,
    ),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [tool, setTool] = useState<Kind>("anniversary"),
    [month, setMonth] = useState(today().slice(0, 7)),
    [day, setDay] = useState(""),
    [lightbox, setLightbox] = useState<Media | null>(null),
    [mobile, setMobile] = useState(false),
    [notice, setNotice] = useState(""),
    [view, setView] = useState("month"),
    [mood, setMood] = useState(""),
    [diaryMonth, setDiaryMonth] = useState(""),
    [scheduleStatus, setScheduleStatus] = useState("all");
  useEffect(() => {
    if (d.recovery) setPage("settings");
  }, [d.recovery]);
  useEffect(() => {
    if (editor?.old && !d.records.some((r) => r.id === editor.old!.id))
      setEditor(null);
  }, [d.records, editor]);
  useEffect(() => {
    if (
      lightbox &&
      !d.records.some(
        (r) =>
          !r.deleted_at && r.payload.media?.some((m) => m.id === lightbox.id),
      )
    )
      setLightbox(null);
  }, [d.records, lightbox]);
  const rows = d.records.filter((r) => !r.deleted_at && !String(r.payload.category||"").startsWith("footprint-"));
  const run = async (fn: () => Promise<unknown>, success = "") => {
    try {
      await fn();
      if (success) {
        setNotice(success);
        setTimeout(() => setNotice(""), 4000);
      }
    } catch (e) {
      d.setError(e instanceof Error ? e.message : String(e));
    }
  };
  const go = (p: string) => {
    setPage(p);
    setQuery("");
    setFilter("all");
    setDay("");
    setMobile(false);
  };
  const add = (kind: Kind) => setEditor({ kind });
  const activeKind: Kind =
    page === "together"
      ? tool
      : page === "photo"
        ? "photo"
        : page === "schedule"
          ? "schedule"
          : "diary";
  let visible = rows
    .filter((r) => r.kind === activeKind)
    .filter((r) =>
      (
        r.payload.title +
        " " +
        (r.payload.content || "") +
        " " +
        (r.payload.tags || "")
      )
        .toLowerCase()
        .includes(query.toLowerCase()),
    )
    .filter(
      (r) =>
        filter === "all" ||
        (filter === "mine" ? r.owner_id === d.uid : r.visibility === filter),
    )
    .filter(
      (r) =>
        !day ||
        (page === "schedule" && view !== "month" && view !== "day") ||
        r.payload.date === day,
    )
    .sort((a, b) =>
      (b.payload.date || b.updated_at).localeCompare(
        a.payload.date || a.updated_at,
      ),
    );
  if (page === "diary")
    visible = visible.filter(
      (r) =>
        (!mood || r.payload.mood === mood) &&
        (!diaryMonth || r.payload.date?.startsWith(diaryMonth)),
    );
  if (page === "photo")
    visible = rows
      .filter(
        (r) =>
          r.payload.media?.length &&
          (!query ||
            (r.payload.title + " " + r.payload.content).includes(query)),
      )
      .filter(
        (r) =>
          filter === "all" ||
          (filter === "mine" ? r.owner_id === d.uid : r.visibility === filter),
      );
  if (page === "schedule") {
    if (view === "week")
      visible = visible.filter((r) =>
        weekDays(day || today()).includes(r.payload.date || ""),
      );
    if (view === "day")
      visible = visible.filter((r) => r.payload.date === (day || today()));
    if (view === "backlog") visible = visible.filter((r) => !r.payload.date);
    if (scheduleStatus !== "all")
      visible = visible.filter(
        (r) => (r.payload.status || "todo") === scheduleStatus,
      );
  }
  const stats = [
    ["日记", rows.filter((r) => r.kind === "diary").length],
    ["照片", rows.reduce((n, r) => n + (r.payload.media?.length || 0), 0)],
    [
      "共同心愿",
      rows.filter((r) => r.kind === "wish" && r.payload.status !== "done")
        .length,
    ],
  ];
  function card(r: LocalRecord) {
    const p = r.payload,
      owner = r.owner_id === d.uid;
    return (
      <article
        className={"entry " + (r.kind === "coupon" ? "ticket" : "")}
        key={r.id}
      >
        <div className="entry-meta">
          <span>
            {dateLabel(p.date)} {p.time}
          </span>
          <span>
            {r.visibility === "couple" ? (
              <Users size={13} />
            ) : (
              <Lock size={13} />
            )}{" "}
            {owner
              ? d.profile.nickname
              : d.members.find((m) => m.id === r.owner_id)?.nickname || "伴侣"}
          </span>
        </div>
        <h3>
          {p.mood && (moodIcons[p.mood] || "")} {p.title}
          {p.mood && <small className="entry-mood">{moods[p.mood] || p.mood}</small>}
        </h3>
        {r.kind === "anniversary" && p.date && (
          <div className="countdown">
            {dayDistance(today(), upcomingDate(p.date, p.annual)) >= 0
              ? "还有"
              : "已经"}{" "}
            <b>
              {Math.abs(dayDistance(today(), upcomingDate(p.date, p.annual)))}
            </b>{" "}
            天
          </div>
        )}
        {p.content && (
          <div
            className="markdown"
            dangerouslySetInnerHTML={{
              __html: safeMarkdown(p.content),
            }}
          />
        )}
        {p.media?.length ? (
          <div className="photo-strip">
            {p.media.map((m) => (
              <button
                key={m.id}
                className="photo-button"
                onClick={() => setLightbox(m)}
              >
                <Picture media={m} />
              </button>
            ))}
          </div>
        ) : null}
        <div className="entry-footer">
          <span className="muted">
            {[p.tags || p.category, p.weather ? weatherLabels[p.weather] || p.weather : ""].filter(Boolean).join(" · ")}
            {p.priority === "high" ? " · 重要" : ""}
            {r.pending && d.user ? " · 待同步" : ""}
            {r.conflict !== undefined ? " · 有冲突" : ""}
          </span>
          <div className="actions">
            {["todo", "wish", "schedule"].includes(r.kind) &&
              (owner || r.kind === "todo") && (
                <button
                  className="small"
                  onClick={() =>
                    run(() =>
                      d.save(
                        r.kind,
                        { ...p, status: p.status === "done" ? "todo" : "done" },
                        r.visibility,
                        r,
                      ),
                    )
                  }
                >
                  <Check size={14} />
                  {p.status === "done" ? "已完成" : "完成"}
                </button>
              )}
            {r.kind === "schedule" && owner && p.status !== "done" && (
              <button
                className="small"
                onClick={() =>
                  run(() =>
                    d.save(
                      "schedule",
                      { ...p, status: p.status === "doing" ? "todo" : "doing" },
                      r.visibility,
                      r,
                    ),
                  )
                }
              >
                {p.status === "doing" ? "进行中" : "开始"}
              </button>
            )}
            {r.kind === "habit" && owner && (
              <button
                className="small"
                disabled={p.days?.includes(today())}
                onClick={() =>
                  run(
                    () =>
                      d.save(
                        "habit",
                        { ...p, days: [...(p.days || []), today()] },
                        r.visibility,
                        r,
                      ),
                    "今天已打卡",
                  )
                }
              >
                {p.days?.includes(today()) ? "今日已打卡" : "打卡"} ·{" "}
                {p.days?.length || 0} 天
              </button>
            )}
            {r.kind === "coupon" && (
              <>
                <span className="badge">
                  {
                    { issued: "待领取", claimed: "已领取", redeemed: "已核销" }[
                      p.status || "issued"
                    ]
                  }
                </span>
                {couponAction(p.status || "issued", owner) && (
                  <button
                    className="small"
                    disabled={r.pending || r.conflict !== undefined}
                    onClick={() =>
                      run(() =>
                        d.coupon(r, couponAction(p.status || "issued", owner)!),
                      )
                    }
                  >
                    {owner ? "核销" : "领取"}
                  </button>
                )}
              </>
            )}
            {canEdit(
              r,
              d.uid,
              Boolean(d.space && r.space_id === d.space.id),
              d.members.find((m) => m.id === r.owner_id)?.allow_partner_edit,
            ) &&
              (owner || r.kind !== "todo") &&
              !(r.kind === "coupon" && p.status !== "issued") && (
                <button
                  className="small"
                  onClick={() => setEditor({ kind: r.kind, old: r })}
                >
                  编辑
                </button>
              )}
            {owner && (
              <>
                <button
                  className="icon-button"
                  aria-label={"删除" + p.title}
                  onClick={() => {
                    if (confirm("移入回收站？可在设置中恢复。"))
                      void run(() => d.remove(r));
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </>
            )}
          </div>
        </div>
      </article>
    );
  }
  return (
    <div className="app">
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            go("home");
          }}
        >
          <div className="brand-icon">
            <Heart fill="currentColor" size={22} />
          </div>
          <div>
            两人日记<small>把平凡的日子，写成我们</small>
          </div>
        </a>
        <nav>
          {nav.map(([id, label, Icon]) => (
            <button
              key={id}
              className={page === id ? "nav-item selected" : "nav-item"}
              onClick={() => go(id)}
            >
              <Icon size={20} />
              {label}
              {id === "diary" && <small>{stats[0][1]}</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="pair-symbol">
            <span>{d.profile.nickname.slice(0, 1)}</span>
            <Heart size={14} />
            <span>
              {d.members.find((p) => p.id !== d.uid)?.nickname.slice(0, 1) ||
                "你"}
            </span>
          </div>
          <strong>{d.space?.name || "属于我们的日常"}</strong>
          <p>
            {d.space?.start_date
              ? `一起走过 ${Math.max(0, dayDistance(d.space.start_date, today())) + 1} 天`
              : "从今天开始，收藏每一个小瞬间"}
          </p>
          <button className="text-button" onClick={() => go("settings")}>
            {d.user ? "管理两人空间" : "登录并邀请伴侣"}{" "}
            <ArrowUpRight size={14} />
          </button>
        </div>
      </aside>
      <main className={page === "tracks" ? "footprint-main" : undefined}>
        <header className="topbar">
          <button
            className="mobile-menu icon-button"
            onClick={() => setMobile(!mobile)}
            aria-label="展开导航"
          >
            <Menu />
          </button>
          <span>
            {new Date().toLocaleDateString("zh-CN", {
              month: "long",
              day: "numeric",
              weekday: "long",
            })}
          </span>
          <button className="sync-state" onClick={() => void run(d.sync)}>
            <Cloud size={15} />
            {
              {
                local: "保存在此设备",
                offline: "离线保存中",
                syncing: "正在同步",
                synced: "已同步",
                pending: "等待同步",
                error: "同步需处理",
              }[d.status]
            }
          </button>
          <button className="avatar" onClick={() => go("settings")}>
            {d.profile.nickname.slice(0, 1)}
          </button>
        </header>
        {d.error && (
          <div className="alert" role="alert">
            {d.error}
            <button onClick={() => d.setError("")} aria-label="关闭提示">
              <X size={16} />
            </button>
          </div>
        )}
        {notice && (
          <div className="toast" role="status">
            {notice}
          </div>
        )}
        <div className="content">
          {page === "home" ? (
            <>
              <section className="welcome">
                <div>
                  <p className="muted">你好，{d.profile.nickname}</p>
                  <h1>今天，也想和你分享。</h1>
                  <p>一件小事、一张照片，或是一句想对你说的话。</p>
                  <button className="primary" onClick={() => add("diary")}>
                    <Plus size={17} />
                    写今天的日记
                  </button>
                </div>
                <div className="paper-art" aria-hidden="true">
                  <div className="paper-note">
                    Dear you,
                    <br />
                    <span>
                      日子慢慢，
                      <br />
                      我们长长。
                    </span>
                    <Heart size={32} />
                  </div>
                  <div className="paper-stamp">
                    WITH
                    <br />
                    LOVE
                  </div>
                </div>
              </section>
              <div className="stats">
                {stats.map(([label, n]) => (
                  <button
                    key={label}
                    onClick={() =>
                      go(
                        label === "照片"
                          ? "photo"
                          : label === "日记"
                            ? "diary"
                            : "together",
                      )
                    }
                  >
                    <span>{label}</span>
                    <strong>
                      {n}
                      <small> 份珍藏</small>
                    </strong>
                  </button>
                ))}
              </div>
              <div className="home-columns">
                <section>
                  <div className="section-heading">
                    <h2>最近的故事</h2>
                    <button className="text-button" onClick={() => go("diary")}>
                      全部日记 <ArrowUpRight size={15} />
                    </button>
                  </div>
                  {rows
                    .filter((r) => r.kind === "diary")
                    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
                    .slice(0, 3)
                    .map(card)}
                  {!rows.some((r) => r.kind === "diary") && (
                    <Empty
                      title="我们的故事，从这一页开始"
                      text="写下今天的小确幸。保存后，它会留在这台设备。"
                      action={() => add("diary")}
                    />
                  )}
                </section>
                <section>
                  <div className="section-heading">
                    <h2>留给我们的时间</h2>
                    <button
                      className="icon-button"
                      onClick={() => add("schedule")}
                      aria-label="添加日程"
                    >
                      <Plus size={18} />
                    </button>
                  </div>
                  <div className="side-card">
                    {rows
                      .filter(
                        (r) =>
                          r.kind === "schedule" && r.payload.status !== "done",
                      )
                      .slice(0, 4)
                      .map((r) => (
                        <div className="agenda" key={r.id}>
                          <CalendarDays size={19} />
                          <div>
                            <strong>{r.payload.title}</strong>
                            <p>
                              {dateLabel(r.payload.date)} {r.payload.time}
                            </p>
                          </div>
                        </div>
                      ))}
                    {!rows.some(
                      (r) =>
                        r.kind === "schedule" && r.payload.status !== "done",
                    ) && <p className="muted">为下一次见面，留一点时间。</p>}
                    <button
                      className="text-button"
                      onClick={() => go("schedule")}
                    >
                      打开日程 <ArrowUpRight size={14} />
                    </button>
                  </div>
                  <div className="daily-prompt">
                    <Heart size={22} />
                    <h3>今天想对你说</h3>
                    <p>“今天有什么小事，让你想到我？”</p>
                    <button
                      className="secondary"
                      onClick={() => add("checkin")}
                    >
                      留下今天的心情
                    </button>
                  </div>
                </section>
              </div>
            </>
          ) : page === "tracks" ? (
            null
          ) : page === "archive" ? (
            <div className="relay-page"><RelayPanel /></div>
          ) : page === "settings" ? (
            <SettingsPage run={run} />
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <p className="muted">
                    {page === "diary"
                      ? "每一页，都是我们走过的日子"
                      : page === "photo"
                        ? "让值得记住的瞬间，有迹可循"
                        : page === "schedule"
                          ? "把时间留给重要的人"
                          : "一起把生活，过成喜欢的样子"}
                  </p>
                  <h1>
                    {page === "together"
                      ? "我们的清单"
                      : nav.find((n) => n[0] === page)?.[1]}
                  </h1>
                </div>
                <button className="primary" onClick={() => add(activeKind)}>
                  <Plus size={17} />
                  添加{names[activeKind]}
                </button>
              </div>
              {page === "together" && (
                <div className="tabs">
                  {(
                    [
                      "anniversary",
                      "wish",
                      "todo",
                      "habit",
                      "checkin",
                    ] as Kind[]
                  ).map((k) => (
                    <button
                      key={k}
                      className={tool === k ? "active" : ""}
                      onClick={() => setTool(k)}
                    >
                      {names[k]}
                    </button>
                  ))}
                </div>
              )}
              {page === "diary" && (
                <div className="filter-row">
                  <label>
                    月份
                    <input
                      type="month"
                      value={diaryMonth}
                      onChange={(e) => setDiaryMonth(e.target.value)}
                    />
                  </label>
                  <label>
                    日期
                    <input
                      type="date"
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                    />
                  </label>
                  <label>
                    心情
                    <select
                      value={mood}
                      onChange={(e) => setMood(e.target.value)}
                    >
                      <option value="">所有心情</option>
                      {Object.entries({...moods,...Object.fromEntries(rows.filter(r=>r.kind === "diary" && r.payload.mood && !moods[r.payload.mood]).map(r=>[r.payload.mood!,r.payload.mood!]))}).map(([v, n]) => (
                        <option key={v} value={v}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="small"
                    onClick={() => {
                      setDiaryMonth("");
                      setMood("");
                      setDay("");
                    }}
                  >
                    清除筛选
                  </button>
                </div>
              )}
              {page === "diary" && (
                <button
                  className="secondary"
                  disabled={!d.user}
                  onClick={() => setAiOpen(true)}
                >
                  AI 总结（全部日记）
                </button>
              )}
              <div className="toolbar">
                <label className="search">
                  <Search size={17} />
                  <input
                    placeholder="搜索标题、内容或标签"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <select
                  aria-label="可见范围筛选"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="all">所有内容</option>
                  <option value="mine">我写的</option>
                  <option value="couple">两人共享</option>
                  {page !== "diary" && <option value="private">仅自己可见</option>}
                </select>
              </div>
              {page === "schedule" && (
                <>
                  <div className="tabs">
                    {[
                      ["month", "月历"],
                      ["week", "本周"],
                      ["day", "当天"],
                      ["backlog", "未排期"],
                    ].map(([v, n]) => (
                      <button
                        key={v}
                        className={view === v ? "active" : ""}
                        onClick={() => {
                          setView(v);
                          setDay("");
                        }}
                      >
                        {n}
                      </button>
                    ))}
                    <select
                      aria-label="日程状态"
                      value={scheduleStatus}
                      onChange={(e) => setScheduleStatus(e.target.value)}
                    >
                      <option value="all">所有状态</option>
                      <option value="todo">待办</option>
                      <option value="doing">进行中</option>
                      <option value="done">已完成</option>
                    </select>
                  </div>
                  {(view === "week" || view === "day") && (
                    <label>
                      查看日期
                      <input
                        type="date"
                        value={day || today()}
                        onChange={(e) => setDay(e.target.value)}
                      />
                    </label>
                  )}
                </>
              )}
              {page === "schedule" && view === "month" && (
                <Calendar
                  month={month}
                  setMonth={setMonth}
                  day={day}
                  setDay={setDay}
                  rows={rows.filter((r) => r.kind === "schedule")}
                />
              )}
              {day && (
                <button className="text-button" onClick={() => setDay("")}>
                  正在查看 {day} · 显示全部
                </button>
              )}
              <div className={page === "photo" ? "album-grid" : "entries"}>
                {visible.map(card)}
              </div>
              {!visible.length && (
                <Empty
                  title={
                    query
                      ? "没有找到相符的内容"
                      : `收藏第一份${names[activeKind]}`
                  }
                  text={
                    query
                      ? "换个关键词试试。"
                      : "那些微小的快乐，值得被认真记住。"
                  }
                  action={() => add(activeKind)}
                />
              )}
            </>
          )}
          <div hidden={page !== "tracks"}><TracksPage onArchive={()=>go("archive")} onWrite={(date,placeId)=>setEditor({kind:"diary",seed:{title:"",date,content:"",...(placeId?{footprintPlaceId:placeId}:{})}})}/></div>
        </div>
        <nav className="bottom-nav" aria-label="手机主导航">
          {nav.filter(([id])=>["home","tracks","diary","photo"].includes(id)).map(([id, label, Icon]) => (
            <button
              key={id}
              className={page === id ? "active" : ""}
              onClick={() => go(id)}
            >
              <Icon size={19} />
              <span>{label}</span>
            </button>
          ))}
          <button aria-label="更多功能" aria-expanded={mobile} onClick={()=>setMobile(!mobile)}><Menu size={19}/><span>更多</span></button>
        </nav>
        {mobile&&<div className="mobile-more" role="group" aria-label="全部功能">{nav.map(([id,label,Icon])=><button key={id} onClick={()=>go(id)}><Icon size={20}/>{label}</button>)}</div>}
        <footer>
          两人日记 <Heart size={11} /> 把生活写给彼此
        </footer>
        <FolderBackup visible={page === 'settings'} />
      </main>
      {aiOpen && <AiSummary close={() => setAiOpen(false)} />}
      {editor && (
        <Editor
          key={editor.old?.id || editor.kind}
          kind={editor.kind}
          old={editor.old}
          seed={editor.seed}
          close={() => setEditor(null)}
          run={run}
        />
      )}
      {lightbox && (
        <div className="lightbox" onClick={() => setLightbox(null)}>
          <button className="icon-button" aria-label="关闭照片">
            <X />
          </button>
          <Picture media={lightbox} />
        </div>
      )}
    </div>
  );
}
function Empty({
  title,
  text,
  action,
}: {
  title: string;
  text: string;
  action: () => void;
}) {
  return (
    <div className="empty">
      <BookHeart size={38} />
      <h3>{title}</h3>
      <p>{text}</p>
      <button className="secondary" onClick={action}>
        <Plus size={15} />
        写下第一笔
      </button>
    </div>
  );
}
function Calendar({
  month,
  setMonth,
  day,
  setDay,
  rows,
}: {
  month: string;
  setMonth: (s: string) => void;
  day: string;
  setDay: (s: string) => void;
  rows: LocalRecord[];
}) {
  const [y, m] = month.split("-").map(Number),
    offset = (new Date(y, m - 1, 1).getDay() + 6) % 7,
    count = new Date(y, m, 0).getDate();
  function move(n: number) {
    const d = new Date(y, m - 1 + n, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return (
    <section className="calendar">
      <div className="section-heading">
        <button
          className="icon-button"
          onClick={() => move(-1)}
          aria-label="上个月"
        >
          <ChevronLeft />
        </button>
        <h3>
          {y} 年 {m} 月
        </h3>
        <button
          className="icon-button"
          onClick={() => move(1)}
          aria-label="下个月"
        >
          <ChevronRight />
        </button>
      </div>
      <div className="calendar-grid">
        {"一二三四五六日".split("").map((s) => (
          <span className="weekday" key={s}>
            {s}
          </span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={"blank" + i} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = month + "-" + String(i + 1).padStart(2, "0");
          return (
            <button
              key={date}
              className={
                (day === date ? "chosen " : "") +
                (date === today() ? "today" : "")
              }
              onClick={() => setDay(day === date ? "" : date)}
            >
              {i + 1}
              {rows.some((r) => r.payload.date === date) && <i />}
            </button>
          );
        })}
      </div>
    </section>
  );
}
function Editor({
  kind,
  old,
  seed,
  close,
  run,
}: {
  kind: Kind;
  old?: LocalRecord;
  seed?: Payload;
  close: () => void;
  run: (f: () => Promise<unknown>, s?: string) => Promise<void>;
}) {
  const d = useDiary(),
    partner = Boolean(old && old.owner_id !== d.uid),
    key = `draft:${d.ns}:${old?.id || (seed ? `${kind}:${seed.date}:${seed.footprintPlaceId || "journey"}` : kind)}`;
  const [draft] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  });
  const [composing, setComposing] = useState(false);
  const modalRef=useRef<HTMLElement>(null);
  const returnFocus=useRef(document.activeElement as HTMLElement|null);
  const [p, setP] = useState<Payload>(() => {
    try {
      const value = (
        draft?.payload || draft ||
        old?.payload || seed || {
          title: "",
          date: today(),
          content: "",
          status: kind === "coupon" ? "issued" : "todo",
          media: [],
        }
      );
      return kind === "diary" ? editableDiary(value) : value;
    } catch {
      return old?.payload || { title: "", date: today() };
    }
  });
  const [vis, setVis] = useState<"private" | "couple">(
      kind === "diary" ? (d.space ? "couple" : "private") : draft?.visibility || old?.visibility || "private",
    ),
    [busy, setBusy] = useState(false);
  const [initial] = useState<LocalRecord>(() => draft?.record || old ||
    makeRecord(kind, {title:''}, d.uid, d.space?.id || null, vis));
  const autosave = useAutosave({draftKey:key,initial:kind === "diary" ? {...initial,payload:editableDiary(initial.payload)} : initial,payload:p,visibility:vis,
    paused:composing,
    prepare:kind === "diary" ? (value,record)=>hasDiaryContent(value)||record.payload.autoTitle===true||Boolean(record.payload.title.trim()) ? diaryToSave(value) : null : undefined,
    save:(payload,visibility,record)=>d.save(kind,payload,visibility,record)});
  const finish = () => {
    if (busy || composing) return;
    void run(async()=>{
      try {
        await autosave.flush();
        if(kind === "diary" || p.title.trim()) localStorage.removeItem(key);
      } finally { close(); }
    });
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === "Escape") finish();
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); finish(); }
      if (e.key === "Tab" && modalRef.current) {
        const nodes=Array.from(modalRef.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea,select:not(:disabled),summary,[tabindex="0"]')).filter(node=>node.getClientRects().length);
        const first=nodes[0],last=nodes[nodes.length-1];
        if(e.shiftKey && document.activeElement===first){e.preventDefault();last?.focus();}
        else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first?.focus();}
      }
    };
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  });
  useEffect(()=>{
    const previous=returnFocus.current;
    const overflow=document.body.style.overflow; document.body.style.overflow="hidden";
    return()=>{document.body.style.overflow=overflow;previous?.focus();};
  },[]);
  const field = (name: keyof Payload, value: unknown) =>
    setP((prev) => ({ ...prev, [name]: value }));
  return (
    <div className="modal-backdrop">
      <section
        ref={modalRef}
        className={"modal " + (kind === "diary" ? "diary-editor" : "")}
        role="dialog"
        aria-modal="true"
        aria-label={"编辑" + names[kind]}
      >
        <div className="section-heading">
          <h2>
            {old ? "编辑" : "新的"}
            {names[kind]}
          </h2>
          {draft && <button type="button" className="text-button" onClick={()=>{
            if(confirm('丢弃这份设备草稿并关闭？已保存的记录会保留。')) {
              localStorage.removeItem(key); close();
            }
          }}>丢弃设备草稿</button>}
          <button
            className="icon-button"
            onClick={finish}
            disabled={busy}
            aria-label="关闭编辑器"
          >
            <X />
          </button>
        </div>
        <form
          onCompositionStart={()=>setComposing(true)}
          onCompositionEnd={()=>setComposing(false)}
          onSubmit={(e) => {
            e.preventDefault();
            if(composing || busy)return;
            setBusy(true);
            void run(async () => {
              await autosave.flush();
              localStorage.removeItem(key);
              close();
            }, "已保存").finally(() => setBusy(false));
          }}
        >
          <div className="editor-scroll">
          {kind === "diary" ? <DiaryFields payload={p} field={field} hasSpace={Boolean(d.space)}/> : <>
          <label>
            标题
            <input
              autoFocus
              required
              maxLength={300}
              value={p.title}
              onChange={(e) => field("title", e.target.value)}
              placeholder="为这件小事起个名字"
            />
          </label>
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
                disabled={partner}
                value={vis}
                onChange={(e) => setVis(e.target.value as typeof vis)}
              >
                <option value="private">仅自己</option>
                <option value="couple" disabled={!d.space}>
                  两人共享{!d.space ? "（先创建空间）" : ""}
                </option>
              </select>
            </label>
          </div>
          </>}
          {kind === "schedule" && (
            <div className="form-row">
              <label>
                分类
                <input
                  value={p.category || ""}
                  onChange={(e) => field("category", e.target.value)}
                  placeholder="约会、生活、工作"
                />
              </label>
              <label>
                优先级
                <select
                  value={p.priority || "normal"}
                  onChange={(e) => field("priority", e.target.value)}
                >
                  <option value="normal">普通</option>
                  <option value="high">重要</option>
                </select>
              </label>
            </div>
          )}
          {kind === "schedule" && (
            <div className="form-row">
              <label>
                开始时间
                <input
                  type="time"
                  value={p.time || ""}
                  onChange={(e) => field("time", e.target.value)}
                />
              </label>
              <label>
                结束时间
                <input
                  type="time"
                  value={p.endTime || ""}
                  onChange={(e) => field("endTime", e.target.value)}
                />
              </label>
            </div>
          )}
          {kind === "anniversary" && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={Boolean(p.annual)}
                onChange={(e) => field("annual", e.target.checked)}
              />
              每年纪念
            </label>
          )}
          {kind === "coupon" && (
            <label>
              有效期（可留空）
              <input
                type="date"
                value={p.expires || ""}
                onChange={(e) => field("expires", e.target.value)}
              />
            </label>
          )}
          {kind !== "diary" && <>
          <label>
            正文
            <textarea
              rows={7}
              value={p.content || ""}
              onChange={(e) => field("content", e.target.value)}
              placeholder="慢慢写，我在听。支持 Markdown 排版。"
            />
          </label>
          <label>
            标签
            <input
              value={p.tags || ""}
              onChange={(e) => field("tags", e.target.value)}
              placeholder="例如：约会、旅行、日常"
            />
          </label>
          </>}
          <div className="photo-strip">
            {p.media?.map((m) => (
              <div key={m.id}>
                <Picture media={m} />
                <button
                  type="button"
                  disabled={partner}
                  className="small"
                  onClick={() =>
                    field(
                      "media",
                      p.media?.filter((x) => x.id !== m.id),
                    )
                  }
                >
                  移除
                </button>
              </div>
            ))}
          </div>
          <label className="upload" hidden={partner}>
            添加照片（最多 12 张）
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                void run(async () => {
                  if ((p.media?.length || 0) + files.length > 12)
                    throw new Error("每条最多添加 12 张照片");
                  setBusy(true);
                  try {
                    const media: Media[] = [];
                    for (const file of files) media.push(await d.attach(file));
                    setP((prev) => ({
                      ...prev,
                      media: [...(prev.media || []), ...media],
                    }));
                  } finally {
                    setBusy(false);
                  }
                });
              }}
            />
          </label>
          </div>
          <div className="modal-footer">
            <span className="muted" role="status">{autosave.state || '填写后自动保存'}{d.user ? (d.status === 'synced' && autosave.state === '已保存到此设备' ? ' · 云端已同步' : ' · 联网后自动同步') : ' · 本地模式'}</span>
            <button type="submit" className="primary" disabled={busy || composing}>
              {busy ? "保存中…" : kind === "diary" ? "完成" : "保存" + names[kind]}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
function SettingsPage({
  run,
}: {
  run: (f: () => Promise<unknown>, s?: string) => Promise<void>;
}) {
  const d = useDiary();
  const [nickname, setNickname] = useState(d.profile.nickname),
    [allow, setAllow] = useState(d.profile.allow_partner_edit),
    [name, setName] = useState(d.space?.name || "我们的日记"),
    [start, setStart] = useState(d.space?.start_date || ""),
    [inviteEmail, setInviteEmail] = useState(""),
    [link, setLink] = useState(""),
    [token, setToken] = useState(
      new URLSearchParams(location.hash.slice(1)).get("invite") || "",
    );
  useEffect(() => {
    setNickname(d.profile.nickname);
    setAllow(d.profile.allow_partner_edit);
  }, [d.profile]);
  useEffect(() => {
    if (d.space) {
      setName(d.space.name);
      setStart(d.space.start_date || "");
    }
  }, [d.space]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="muted">把这里，变成我们喜欢的样子</p>
          <h1>设置</h1>
        </div>
      </div>
      <div className="settings-grid">
        <section className="settings-card">
          <h2>我的资料</h2>
          <label>
            主题
            <select
              defaultValue={localStorage.getItem("td-theme") || "pink"}
              onChange={(e) => {
                localStorage.setItem("td-theme", e.target.value);
                document.documentElement.dataset.theme = e.target.value;
              }}
            >
              <option value="pink">浅粉</option>
              <option value="green">浅绿</option>
              <option value="night">夜间</option>
            </select>
          </label>
          <label>
            昵称
            <input
              maxLength={40}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
            />
          </label>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={allow}
              onChange={(e) => setAllow(e.target.checked)}
            />
            允许伴侣编辑我的共享日程
          </label>
          <button
            className="primary"
            onClick={() =>
              void run(() => d.updateProfile(nickname, allow), "资料已保存")
            }
          >
            保存资料
          </button>
        </section>
        <AccountPanel />
        <AiSettings />
        <WeChatSettings />
        <NotificationSettings key={JSON.stringify([d.uid, d.space?.id])} />
        <section className="settings-card">
          <h2>两人空间</h2>
          <label>
            空间名称
            <input
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            在一起的日期
            <input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <button
            className="primary"
            onClick={() =>
              void run(
                () =>
                  d.space
                    ? d.updateSpace(name, start)
                    : d.createSpace(name, start),
                "空间已保存",
              )
            }
          >
            {d.space ? "保存空间" : "创建空间"}
          </button>
          {d.space && d.user && (
            <>
              <p>成员：{d.members.map((m) => m.nickname).join("、")}</p>
              <label>
                伴侣邮箱
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </label>
              <button
                className="secondary"
                onClick={() =>
                  void run(async () => setLink(await d.invite(inviteEmail)))
                }
              >
                生成专属邀请链接
              </button>
              {link && (
                <label>
                  链接 24 小时有效，请亲自发给伴侣
                  <textarea readOnly value={link} />
                  <button
                    className="small"
                    onClick={() =>
                      void run(
                        () => navigator.clipboard.writeText(link),
                        "已复制邀请链接",
                      )
                    }
                  >
                    复制链接
                  </button>
                </label>
              )}
              <button
                className="text-button danger"
                onClick={() => {
                  if (
                    confirm(
                      "结束配对后，两人的共享记录各自转为作者私有，双方都会退出空间。确定继续？",
                    )
                  )
                    void run(d.leave);
                }}
              >
                结束配对
              </button>
            </>
          )}
          <p className="muted">绑定同一空间后，双方位置和足迹默认同步。位置采集需各自允许系统权限，可在足迹页暂停共享；私密日记仍按原可见范围保存。</p>
          <label>
            接受邀请
            <input
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="粘贴邀请链接或邀请码"
            />
          </label>
          <button
            className="secondary"
            disabled={!d.user || !token}
            onClick={() =>
              void run(
                () =>
                  d.acceptInvite(
                    token.includes("#invite=")
                      ? token.split("#invite=")[1]
                      : token,
                  ),
                "已加入两人空间",
              )
            }
          >
            使用当前邮箱加入
          </button>
        </section>
        <section className="settings-card">
          <h2>数据与备份</h2>
          <p>
            备份包含正文和照片，请保存到自己的安全位置。导入会创建新的私有副本。
          </p>
          <button
            className="primary"
            onClick={() => void run(d.backup, "备份已导出")}
          >
            导出完整备份
          </button>
          <button
            className="secondary"
            onClick={() =>
              download(
                "两人日记-" + today() + ".md",
                markdownExport(
                  d.records.filter((r) => r.kind === "diary" && !r.deleted_at),
                ),
                "text/markdown;charset=utf-8",
              )
            }
          >
            导出 Markdown 正文
          </button>
          <label className="upload">
            从 JSON 备份恢复
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void run(() => d.importBackup(f), "已恢复为私有副本");
              }}
            />
          </label>
          <p className="muted">
            浏览器清理数据会移除此设备的本地内容。请定期导出备份。
          </p>
        </section>
        <section className="settings-card">
          <h2>回收站</h2>
          {d.records
            .filter((r) => r.deleted_at && r.owner_id === d.uid)
            .map((r) => (
              <div className="list-row" key={r.id}>
                <span>{r.payload.title}</span>
                <button
                  className="small"
                  onClick={() => void run(() => d.restore(r), "已恢复")}
                >
                  恢复
                </button>
              </div>
            ))}
          {!d.records.some((r) => r.deleted_at) && (
            <p className="muted">回收站是空的</p>
          )}
        </section>
        <section className="settings-card">
          <h2>同步冲突</h2>
          <p className="muted">
            同一条内容在两端同时修改时，由你选择保留方式。
          </p>
          {d.records
            .filter((r) => r.conflict !== undefined)
            .map((r) => (
              <div key={r.id}>
                <strong>{r.payload.title}</strong>
                <p>
                  本地：{r.payload.content}
                  <br />
                  云端：{r.conflict?.payload.content || "已删除或失去访问权限"}
                </p>
                <button
                  className="small"
                  onClick={() => void run(() => d.resolve(r, "copy"))}
                >
                  将本地修改另存私有副本
                </button>
                <button
                  className="small"
                  onClick={() => void run(() => d.resolve(r, "cloud"))}
                >
                  使用云端内容
                </button>
              </div>
            ))}
        </section>
      </div>
    </>
  );
}
