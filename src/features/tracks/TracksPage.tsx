import { notifications } from "../notifications/native";
import { cleanupLegacyTracks } from "./legacy-cleanup";
import "./footprints.css";
import { JourneyPanel } from "./JourneyPanel";
import { periodPoints } from "./footprint-records";
import type { Period } from "./footprint-records";
import { JourneyIndex } from "./journey-index";
import { footprintRecords } from "./footprint-records";
import { localDay } from "./model";
import { playbackPoints } from "./journey";
import { MapBoundary, MapLoading } from "./MapBoundary";
import { requestPosition, locationError } from "./location-request";
import { amapMarker, amapRoute, amapAppMarker } from "./map-links";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  MapPin,
  Pause,
  Play,
  Download,
  Cloud,
  Heart,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Navigation,
} from "lucide-react";
import { useDiary, download } from "../../lib/store";
import { today } from "../../lib/model";
import { isNative, nativeRecorder } from "./native";
import {
  putPoints,
  listPoints,
  nextBatch,
  completeBatch,
  prepareBatch,
  forgetPartner,
  hasReceived,
  receiptNeeded,
  markReceived,
} from "./db";
import { validatePoint } from "./model";
import type { StoredPoint, TrackPoint } from "./model";
import {
  prepareRelay,
  putRelay,
  listRelay,
  readRelay,
  acknowledgeRelay,
} from "../relay/client";
import { accountKeys, ownKey, withKeys } from "../relay/account-keys";
import { loadCouple, shareCouple, publishPosition, checkIn } from "./couple";
import type { CoupleState } from "./couple";
import { latestPoint, coupleDistance, positionTime } from "./presence";
const TrackMap = lazy(() => import("./ConfiguredMap"));
export function TracksPage({
  onArchive,
  onWrite,
}: {
  onArchive?: () => void;
  onWrite?: (day: string, placeId?: string) => void;
} = {}) {
  const [period, setPeriod] = useState<Period>("day");
  const d = useDiary(),
    [points, setPoints] = useState<StoredPoint[]>([]),
    [day, setDay] = useState(today()),
    [filter, setFilter] = useState("both"),
    [mapAllowed, setMapAllowed] = useState(false),
    [recording, setRecording] = useState(false),
    [nativeSync, setNativeSync] = useState("等待后台同步"),
    [mode, setMode] = useState<"daily" | "trip">("daily"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [mapTarget, setMapTarget] = useState<StoredPoint | null>(null),
    [locating, setLocating] = useState(false),
    [locationStatus, setLocationStatus] = useState(""),
    [couple, setCouple] = useState<CoupleState | null>(null),
    [view, setView] = useState<"now" | "history">("now"),
    [syncStatus, setSyncStatus] = useState("等待联网同步"),
    [now, setNow] = useState(Date.now()),
    [focus, setFocus] = useState<{
      target: string;
      nonce: number;
      latitude?: number;
      longitude?: number;
    }>({ target: "both", nonce: 0 }),
    [position, setPosition] = useState(100),
    [playing, setPlaying] = useState(false);
  const live = useRef(true),
    watch = useRef<number | null>(null),
    syncing = useRef(false),
    pulling = useRef(false),
    epoch = useRef(0),
    browserQueue = useRef(Promise.resolve());
  const active = () => live.current;
  async function refresh() {
    const rows = await listPoints(d.ns);
    if (active())
      setPoints((previous) =>
        previous.length === rows.length &&
        previous.every(
          (p, i) =>
            p.id === rows[i].id &&
            p.ownerId === rows[i].ownerId &&
            p.pending === rows[i].pending,
        )
          ? previous
          : rows,
      );
  }
  async function pullNative() {
    if (!isNative || !d.user || pulling.current) return;
    pulling.current = true;
    try {
      const status = await nativeRecorder.status();
      if (active()) {
        setRecording(status.recording && status.ownerId === d.uid);
        setNativeSync(status.uploadStatus || "等待后台同步");
      }
      const result = await nativeRecorder.read({ ownerId: d.uid, limit: 500 });
      if (!active()) return;
      await putPoints(d.ns, d.uid, result.points, true);
      await nativeRecorder.acknowledge({
        ownerId: d.uid,
        ids: result.points.map((p) => p.id),
      });
      if (active()) await refresh();
    } finally {
      pulling.current = false;
    }
  }
  useEffect(() => {
    live.current = true;
    void refresh().catch((e) => setMessage(String(e)));
    if (isNative)
      void nativeRecorder
        .status()
        .then((s) => {
          if (active()) setRecording(s.recording && s.ownerId === d.uid);
        })
        .catch((e) => {
          if (active()) setMessage(String(e));
        });
    const pull = () =>
      void pullNative().catch((e) => {
        if (active()) setMessage(e instanceof Error ? e.message : String(e));
      });
    const restored = () => {
      void refresh().catch((e) => setMessage(String(e)));
    };
    window.addEventListener("tracks-restored", restored);
    pull();
    const timer = setInterval(pull, 5000);
    window.addEventListener("focus", pull);
    return () => {
      live.current = false;
      epoch.current++;
      clearInterval(timer);
      window.removeEventListener("focus", pull);
      window.removeEventListener("tracks-restored", restored);
      if (watch.current !== null)
        navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    };
  }, [d.ns]);
  async function start() {
    if (!d.user) {
      setMessage("请先登录日记账户，再开始记录");
      return;
    }
    setBusy(true);
    const version = ++epoch.current;
    try {
      if (isNative) {
        await nativeRecorder.start({ ownerId: d.uid, mode });
        if (!active() || epoch.current !== version) {
          await nativeRecorder.stop();
          return;
        }
      } else {
        if (!navigator.geolocation) throw new Error("此浏览器不支持定位");
        const segment = crypto.randomUUID();
        watch.current = navigator.geolocation.watchPosition(
          (position) => {
            if (!active() || version !== epoch.current) return;
            const c = position.coords,
              p: TrackPoint = {
                id: crypto.randomUUID(),
                capturedAt: Math.round(position.timestamp),
                latitude: c.latitude,
                longitude: c.longitude,
                accuracy: c.accuracy,
                segmentId: segment,
                source: "browser",
                coordinateSystem: "WGS84",
                ...(c.altitude !== null ? { altitude: c.altitude } : {}),
                ...(c.speed !== null ? { speed: c.speed } : {}),
                ...(c.heading !== null ? { heading: c.heading } : {}),
              };
            browserQueue.current = browserQueue.current
              .then(async () => {
                if (!active() || version !== epoch.current) return;
                await putPoints(d.ns, d.uid, [p], true);
                await refresh();
              })
              .catch((e) => {
                if (active()) setMessage(String(e));
              });
          },
          (error) => {
            if (active()) {
              setLocationStatus(locationError(error.code));
              if (error.code === 1) {
                if (watch.current !== null)
                  navigator.geolocation.clearWatch(watch.current);
                watch.current = null;
                setRecording(false);
              }
            }
          },
          {
            enableHighAccuracy: mode === "trip",
            maximumAge: mode === "trip" ? 0 : 30000,
            timeout: 30000,
          },
        );
      }
      if (active()) {
        setRecording(true);
        setMessage(
          isNative
            ? "已开始记录；最新位置后台更新，历史轨迹回到 App 后自动同步"
            : "前台定位已开启，关闭网页会停止记录",
        );
      }
      return true;
    } catch (e) {
      if (active()) {
        const detail = e instanceof Error ? e.message : String(e);
        setMessage(detail);
        setLocationStatus(detail);
      }
      return false;
    } finally {
      if (active()) setBusy(false);
    }
  }
  async function stop() {
    epoch.current++;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    try {
      if (isNative) await nativeRecorder.stop();
      if (active()) {
        setRecording(false);
        setMessage("已停止记录，已有轨迹仍保留");
      }
    } catch (e) {
      if (active()) setMessage(String(e));
    }
  }
  async function synchronize() {
    if (syncing.current || !d.user) return;
    syncing.current = true;
    setSyncStatus("正在同步…");
    try {
      await pullNative();
      const secret = await ownKey(d.uid, "track");
      if (!active()) return;
      const local = await listPoints(d.ns);
      const latest = latestPoint(
        local.filter(
          (p) => p.ownerId === d.uid && p.capturedAt <= Date.now() + 120000,
        ),
      );
      let positionFailed = false;
      if (latest)
        await publishPosition(d.uid, latest).catch(() => {
          positionFailed = true;
        });
      const state = await loadCouple(d.uid);
      if (!active()) return;
      setCouple(state);
      const remote = await listRelay("track");
      const allowed = new Set(
        state.partner?.share_history ? [state.partner.id] : [],
      );
      for (const owner of new Set(
        local.filter((p) => p.ownerId !== d.uid).map((p) => p.ownerId),
      )) {
        if (!allowed.has(owner)) await forgetPartner(d.ns, owner);
      }
      let legacyCount = 0;
      const keys = new Map<string, string[]>([
        [d.uid, await accountKeys(d.uid, "track", d.uid)],
      ]);

      for (let i = 0; i < 10 && active(); i++) {
        const batch = await nextBatch(d.ns, d.uid);
        if (!batch) break;
        let prepared = batch.prepared as
          Awaited<ReturnType<typeof prepareRelay>> | undefined;
        if (!prepared) {
          prepared = await prepareRelay(
            d.uid,
            "track",
            { format: "together-tracks", version: 1, points: batch.points },
            secret,
            batch.id,
          );
          prepared = (await prepareBatch(
            d.ns,
            d.uid,
            batch.id,
            prepared,
          )) as Awaited<ReturnType<typeof prepareRelay>>;
        }
        if (!active()) return;
        await putRelay(prepared);
        await completeBatch(d.ns, d.uid, batch.id);
        await markReceived(d.ns, d.uid, batch.id, prepared.sha256);
      }
      for (const item of remote) {
        if (item.owner_id !== d.uid && !item.can_receive) continue;
        if (!active()) return;
        if (await hasReceived(d.ns, item.id, item.sha256)) {
          if (
            item.can_receive &&
            (await receiptNeeded(d.ns, item.id, item.sha256))
          ) {
            await acknowledgeRelay(item, "received", d.uid);
            await markReceived(d.ns, item.owner_id, item.id, item.sha256, true);
          }
          continue;
        }
        if (!keys.has(item.owner_id))
          keys.set(
            item.owner_id,
            await accountKeys(item.owner_id, "track", d.uid),
          );
        const pass = keys.get(item.owner_id);
        let payload: { format: string; version: number; points: unknown[] };
        try {
          payload = await withKeys(pass || [], (secret) =>
            readRelay(item, secret),
          );
        } catch (error) {
          if (
            (error instanceof DOMException &&
              error.name === "OperationError") ||
            !pass
          ) {
            legacyCount++;
            continue;
          }
          throw error;
        }
        if (
          payload.format !== "together-tracks" ||
          payload.version !== 1 ||
          !Array.isArray(payload.points)
        )
          throw new Error("云端轨迹格式不正确");
        if (!active()) return;
        await putPoints(d.ns, item.owner_id, payload.points, false);
        if (!active()) return;
        if (item.can_receive) await acknowledgeRelay(item, "received", d.uid);
        await markReceived(
          d.ns,
          item.owner_id,
          item.id,
          item.sha256,
          item.can_receive,
        );
      }
      if (active()) {
        await refresh();
        setSyncStatus(
          legacyCount
            ? `已同步 · ${legacyCount} 份轨迹暂未解密`
            : positionFailed
              ? "轨迹已同步 · 位置更新待重试"
              : "已同步到账号",
        );
        if (legacyCount)
          setMessage(
            "部分轨迹暂未解密，请联网后重试。新记录已自动同步；解密失败不代表记录属于旧版。",
          );
      }
    } catch (e) {
      if (active()) {
        setSyncStatus(navigator.onLine ? "同步待重试" : "离线 · 已保存在本机");
        setMessage(e instanceof Error ? e.message : String(e));
      }
    } finally {
      syncing.current = false;
    }
  }
  const syncRef = useRef(synchronize);
  syncRef.current = synchronize;
  useEffect(() => {
    if (!d.user) return;
    const run = () => {
      if (navigator.onLine) void syncRef.current();
    };
    run();
    const timer = setInterval(run, 30000);
    window.addEventListener("focus", run);
    window.addEventListener("online", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
    };
  }, [d.uid, !!d.user, d.space?.id]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  const selected = useMemo(
    () =>
      periodPoints(
        points.filter(
          (p) =>
            filter === "both" ||
            (filter === "mine" ? p.ownerId === d.uid : p.ownerId !== d.uid),
        ),
        day,
        period,
      ),
    [points, filter, day, period, d.uid],
  );
  const journeyIndex = useMemo(() => new JourneyIndex(), [d.ns]);
  const allJourneys = useMemo(
    () => journeyIndex.update(points),
    [journeyIndex, points],
  );
  const journeys = useMemo(
    () =>
      allJourneys.filter(
        (event) =>
          (filter === "both" ||
            (filter === "mine"
              ? event.ownerId === d.uid
              : event.ownerId !== d.uid)) &&
          (period === "all" ||
            localDay(event.start).slice(
              0,
              period === "day" ? 10 : period === "month" ? 7 : 4,
            ) ===
              day.slice(0, period === "day" ? 10 : period === "month" ? 7 : 4)),
      ),
    [allJourneys, filter, d.uid, period, day],
  );
  const pins = useMemo(
    () => [
      ...journeys
        .filter((e) => e.kind === "stay")
        .map((e) => ({
          id: e.id,
          latitude: e.latitude,
          longitude: e.longitude,
          label: `${e.ownerId === d.uid ? "我" : "对方"}的停留 · ${Math.round((e.end - e.start) / 60000)} 分钟`,
        })),
      ...footprintRecords(d.records || []).places.map((p) => ({
        id: p.id,
        latitude: Number(p.payload.latitude),
        longitude: Number(p.payload.longitude),
        label: p.payload.title,
      })),
    ],
    [journeys, d.records, d.uid],
  );
  const shown = useMemo(
    () => playbackPoints(selected, position),
    [selected, position],
  );
  const focusPlace = (latitude: number, longitude: number) => {
    setMapAllowed(true);
    setView("history");
    setFocus((old) => ({
      target: "place",
      nonce: old.nonce + 1,
      latitude,
      longitude,
    }));
  };
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(
      () =>
        setPosition((n) => {
          if (n >= 100) {
            setPlaying(false);
            return 100;
          }
          return Math.min(100, n + 1);
        }),
      160,
    );
    return () => clearInterval(timer);
  }, [playing]);
  const km = useMemo(
      () => journeys.reduce((sum, event) => sum + event.distance, 0) / 1000,
      [journeys],
    ),
    pending = points.filter((p) => p.ownerId === d.uid && p.pending).length;
  const ownLatest = latestPoint([
    ...points.filter((p) => p.ownerId === d.uid),
    ...(couple?.own_point
      ? [{ ...couple.own_point, ownerId: d.uid, ns: d.ns, pending: false }]
      : []),
  ]);
  useEffect(() => {
    if (ownLatest && isNative)
      setLocationStatus(
        `位置已更新 · 精度约 ${Math.round(ownLatest.accuracy)} 米`,
      );
  }, [ownLatest?.id]);
  const partnerLatest = couple?.partner?.point
    ? {
        ...couple.partner.point,
        ownerId: couple.partner.id,
        ns: d.ns,
        pending: false,
      }
    : null;
  const livePoints = [ownLatest, partnerLatest].filter(
    (p): p is StoredPoint => !!p,
  );
  const meters = coupleDistance(ownLatest, partnerLatest, now);
  const partnerName =
    d.members?.find((p) => p.id === couple?.partner?.id)?.nickname || "对方";
  const locate = (target: string) => {
    setMapAllowed(true);
    setView("now");
    setPlaying(false);
    setFocus((previous) => ({ target, nonce: previous.nonce + 1 }));
  };
  async function locateMe() {
    locate("mine");
    if (!d.user) {
      setLocationStatus("请先登录日记账号，再获取并保存位置。");
      return;
    }
    if (locating) return;
    const version = epoch.current;
    setLocating(true);
    setLocationStatus("正在获取手机位置…请允许系统位置权限。");
    try {
      if (isNative) {
        if (!recording && !(await start())) return;
        await notifications.locating().catch(() => {});
        await pullNative();
        const latest = latestPoint(
          (await listPoints(d.ns)).filter((p) => p.ownerId === d.uid),
        );
        if (active())
          setLocationStatus(
            latest
              ? `已读取位置 · ${positionTime(latest)} · 精度约 ${Math.round(latest.accuracy)} 米`
              : "正在等待手机系统定位。若长时间没有位置，请检查精确位置权限，并移到窗边或室外。",
          );
      } else {
        const point = await requestPosition();
        if (!active() || epoch.current !== version) return;
        await putPoints(d.ns, d.uid, [point], true);
        if (!active()) return;
        await refresh();
        locate("mine");
        setLocationStatus(
          `位置已更新 · 精度约 ${Math.round(point.accuracy)} 米`,
        );
        void syncRef.current();
      }
    } catch (e) {
      if (active())
        setLocationStatus(
          e instanceof Error ? e.message : "定位失败，请重试。",
        );
    } finally {
      if (active()) setLocating(false);
    }
  }
  async function action(
    fn: () => Promise<unknown>,
    success: string,
    remote = true,
  ) {
    setBusy(true);
    try {
      await fn();
      if (!active()) return;
      if (remote) setCouple(await loadCouple(d.uid));
      if (active()) setMessage(success);
    } catch (e) {
      if (active()) setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      if (active()) setBusy(false);
    }
  }
  function externalMap(point: StoredPoint, navigate = false) {
    setMapTarget(point);
    const appNavigation =
      isNative || /Android/i.test(navigator.userAgent);
    const url = appNavigation ? (navigate ? amapRoute(point) : amapAppMarker(point)) : amapMarker(point);
    if (isNative)
      void nativeRecorder
        .openMap({ url })
        .catch(() =>
          setMessage("请安装或更新高德地图，也可用系统浏览器打开网站后重试。"),
        );
    else if (appNavigation) window.location.href = url;
    else window.open(url, "_blank", "noopener,noreferrer");
  }
  async function cleanupOldTracks() {
    if (!d.user || busy) return;
    if (syncing.current) { setMessage("正在同步，请稍后清理旧版轨迹。"); return; }
    syncing.current = true; setBusy(true);
    try {
      const result = await cleanupLegacyTracks(d.ns, d.uid);
      if (!active()) return;
      await refresh();
      setMessage(`已清理 ${result.removed} 份旧版口令轨迹；${result.unknown} 份来源未确认的记录已保留。${result.localPreserved ? "本机缓存保留，以保护可能重叠的新版点位。" : `已清理本机 ${result.localRemoved} 个旧点位。`}电脑归档备份保留。`);
    } catch (error) { if (active()) setMessage(error instanceof Error ? error.message : "清理失败，请稍后重试"); }
    finally { syncing.current = false; if (active()) setBusy(false); }
  }
  function shiftDay(offset: number) {
    const date = new Date((day || today()) + "T12:00:00");
    date.setDate(date.getDate() + offset);
    setDay(
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
    );
    setPlaying(false);
    setPosition(100);
  }
  return (
    <section className="tracks-page footprint-workspace">
      <header className="footprint-heading">
        <div>
          <p>各自出发，也一起抵达</p>
          <h1>我们的足迹</h1>
        </div>
        <span className="track-sync">
          <Cloud size={15} />
          {d.user ? syncStatus : "登录后自动同步"}
        </span>
      </header>
      <div className="footprint-toolbar">
        <div className="track-view-tabs" role="group" aria-label="地图视图">
          <button
            aria-pressed={view === "now"}
            className={view === "now" ? "selected" : ""}
            onClick={() => {
              setView("now");
              setPlaying(false);
            }}
          >
            现在的位置
          </button>
          <button
            aria-pressed={view === "history"}
            className={view === "history" ? "selected" : ""}
            onClick={() => setView("history")}
          >
            走过的路
          </button>
        </div>
        <button
          className="text-button"
          disabled={!d.user}
          onClick={() => void synchronize()}
          aria-label="刷新位置与轨迹"
        >
          <RefreshCw size={16} />
          刷新
        </button>
      </div>
      <div className="footprint-layout">
        <div className="footprint-map-column">
          {view === "history" && (
            <div className="footprint-datebar">
              <button
                className="icon-button"
                aria-label="前一天"
                onClick={() => shiftDay(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <input
                aria-label="轨迹日期"
                type="date"
                value={day}
                onChange={(e) => {
                  if (e.target.value) setDay(e.target.value);
                  setPosition(100);
                  setPlaying(false);
                }}
              />
              <button
                className="icon-button"
                aria-label="后一天"
                onClick={() => shiftDay(1)}
              >
                <ChevronRight size={18} />
              </button>
              <label>
                <span className="sr-only">浏览范围</span>
                <select
                  aria-label="浏览范围"
                  value={period}
                  onChange={(e) => {
                    setPeriod(e.target.value as Period);
                    setPosition(100);
                    setPlaying(false);
                  }}
                >
                  <option value="day">这一天</option>
                  <option value="month">这个月</option>
                  <option value="year">这一年</option>
                  <option value="all">全部年份</option>
                </select>
              </label>
              <button
                className="text-button"
                onClick={() => {
                  setDay(today());
                  setPeriod("day");
                  setPosition(100);
                  setPlaying(false);
                }}
              >
                今天
              </button>
              <button
                className="text-button"
                onClick={() => {
                  setPeriod("all");
                  setPosition(100);
                  setPlaying(false);
                }}
              >
                人生总览
              </button>
              <select
                aria-label="显示谁的轨迹"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPosition(100);
                  setPlaying(false);
                }}
              >
                <option value="both">我们两人</option>
                <option value="mine">只看我</option>
                <option value="partner">只看对方</option>
              </select>
            </div>
          )}
          <div className="track-stage">
            {mapAllowed ? (
              <MapBoundary>
                <Suspense fallback={<MapLoading />}>
                  <TrackMap
                    points={view === "now" ? livePoints : shown}
                    ownerId={d.uid}
                    focus={focus}
                    viewKey={`${view}/${day}/${period}/${filter}`}
                    partnerName={partnerName}
                    pins={view === "history" ? pins : []}
                  />
                </Suspense>
              </MapBoundary>
            ) : (
              <div className="track-map-intro">
                <div className="map-intro-symbol">
                  <MapPin size={36} />
                  <Heart size={20} />
                </div>
                <h2>把生活，放回地图上</h2>
                <p>
                  看看彼此在哪里，也看看一起走过的路。打开地图后，底图服务商会接收地图视野请求。
                </p>
                <button className="primary" onClick={() => setMapAllowed(true)}>
                  打开地图
                </button>
              </div>
            )}
            {mapAllowed && (
              <div className="track-map-actions">
                <button onClick={() => void locateMe()} disabled={locating}>
                  {locating ? "定位中" : "看我"}
                </button>
                <button
                  onClick={() => locate("partner")}
                  disabled={!partnerLatest}
                >
                  看对方
                </button>
                <button
                  onClick={() => {
                    setFocus((p) => ({ target: "both", nonce: p.nonce + 1 }));
                  }}
                >
                  看全部
                </button>
              </div>
            )}
            <div className="track-legend">
              <span>● 我</span>
              <span>● {partnerName}</span>
            </div>
          </div>
          {view === "history" && (
            <>
              <div className="track-timeline">
                <button
                  className="icon-button"
                  aria-label={playing ? "暂停回放" : "播放轨迹"}
                  disabled={!selected.length}
                  onClick={() => {
                    if (position >= 100) setPosition(0);
                    setPlaying(!playing);
                  }}
                >
                  {playing ? <Pause size={20} /> : <Play size={20} />}
                </button>
                <input
                  aria-label="轨迹回放进度"
                  type="range"
                  min="0"
                  max="100"
                  value={position}
                  disabled={!selected.length}
                  onChange={(e) => {
                    setPlaying(false);
                    setPosition(Number(e.target.value));
                  }}
                />
                <span>
                  {shown.at(-1)
                    ? new Date(shown.at(-1)!.capturedAt).toLocaleTimeString(
                        "zh-CN",
                        { hour: "2-digit", minute: "2-digit" },
                      )
                    : "暂无轨迹"}
                </span>
              </div>
              <div className="track-summary">
                <span>
                  <strong>{selected.length}</strong> 个记录点
                </span>
                <span>
                  <strong>{km.toFixed(2)}</strong> km · 连续段估算
                </span>
                <span>
                  <strong>{pending}</strong> 点待自动同步
                </span>
              </div>
            </>
          )}
          <div className="couple-presence">
            <button
              className="presence-person mine"
              onClick={() => locate("mine")}
              disabled={!ownLatest}
            >
              <span className="presence-avatar">我</span>
              <span>
                <strong>{d.profile?.nickname || "我"}</strong>
                <small>{positionTime(ownLatest, now)}</small>
              </span>
            </button>
            <div className="presence-distance">
              <Heart size={17} />
              <strong>
                {meters === null
                  ? "等待新位置"
                  : meters < 1000
                    ? `约 ${Math.round(meters)} 米`
                    : `约 ${(meters / 1000).toFixed(1)} 公里`}
              </strong>
              <small>两地直线距离</small>
            </div>
            <button
              className="presence-person partner"
              onClick={() => locate("partner")}
              disabled={!partnerLatest}
            >
              <span className="presence-avatar">伴</span>
              <span>
                <strong>{partnerName}</strong>
                <small>
                  {couple?.partner
                    ? couple.partner.sharing
                      ? positionTime(partnerLatest, now)
                      : "尚未共享位置"
                    : "尚未配对"}
                </small>
              </span>
            </button>
          </div>
          {couple?.partner?.note && (
            <p className="partner-note">
              <Heart size={15} />
              {partnerName}：{couple.partner.note}
              <time>
                {couple.partner.note_at
                  ? new Date(couple.partner.note_at).toLocaleString("zh-CN")
                  : ""}
              </time>
            </p>
          )}
          <div className="location-feedback">
            <button
              className="secondary"
              disabled={locating || busy}
              onClick={() => void locateMe()}
            >
              <Navigation size={16} />
              {locating
                ? "正在定位…"
                : isNative
                  ? recording
                    ? "读取最新位置"
                    : "允许定位并开始记录"
                  : "更新我的位置"}
            </button>
            <p role="status">
              {locationStatus ||
                (ownLatest
                  ? `显示最后一次位置 · 精度约 ${Math.round(ownLatest.accuracy)} 米`
                  : "尚未获取手机位置。允许定位后，地图会移动到你的位置。")}
            </p>
          </div>
          <div className="track-record-bar">
            <div>
              <strong>
                <span
                  className={recording ? "record-dot active" : "record-dot"}
                />
                {recording ? "正在记录足迹" : "让日常留下足迹"}
              </strong>
              <p>
                {isNative
                  ? "锁屏后可继续记录，通知栏可停止；最新位置后台更新，历史轨迹回到 App 补传。强行停止或重启后需重新开启。"
                  : "网页关闭后停止定位；已保存轨迹会在下次打开时自动同步。"}
              </p>
            </div>
            <button
              className={recording ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => void (recording ? stop() : start())}
            >
              {recording ? "暂停记录" : "允许并开始记录"}
            </button>
          </div>
          {isNative && recording && (
            <p className="muted">后台位置：{nativeSync}</p>
          )}
          <div className="track-external">
            <div className="track-actions">
              <button
                className="secondary"
                disabled={!partnerLatest}
                onClick={() =>
                  partnerLatest && externalMap(partnerLatest, true)
                }
              >
                <Navigation size={16} />
                高德规划到对方的路线
              </button>
              <button
                className="text-button"
                disabled={!ownLatest}
                onClick={() => ownLatest && externalMap(ownLatest)}
              >
                高德 APP 查看我的位置
              </button>
              {partnerLatest && (
                <button
                  className="text-button"
                  onClick={() => externalMap(partnerLatest)}
                >
                  高德 APP 查看对方位置
                </button>
              )}
            </div>
            <button className="text-button" disabled={!mapTarget && !partnerLatest && !ownLatest} onClick={() => { const p = mapTarget || partnerLatest || ownLatest; if (p) window.open(amapMarker(p), "_blank", "noopener,noreferrer"); }}>无法打开高德？查看网页版点位</button>
            <p>
              路线终点为最后共享位置，打开后先查看路线。手机需安装高德；微信内请用系统浏览器打开。
            </p>
          </div>
        </div>
        <JourneyPanel
          journeys={journeys}
          summaryLabel={period === "all" ? "全部记录" : day.slice(0, period === "day" ? 10 : period === "month" ? 7 : 4)}
          points={selected}
          day={day}
          onFocus={focusPlace}
          onNavigate={(p) => externalMap(p, true)}
          onArchive={onArchive}
          onWrite={onWrite}
        />
      </div>
      <details className="footprint-preferences">
        <summary>记录、共享与备份设置</summary>
        <div className="track-settings-grid">
          <section className="settings-card">
            <h2>
              <Heart size={19} />
              只在我们之间
            </h2>
            <p>
              {couple?.partner
                ? "同一空间已默认同步双方位置和历史路线，随时可以暂停。"
                : "请先在设置中邀请并绑定伴侣。自己的轨迹仍会自动保存。"}
            </p>
            <label className="checkbox">
              <input
                type="checkbox"
                aria-label="共享最新位置"
                checked={couple?.share_live || false}
                disabled={busy || !couple?.partner}
                onChange={(e) =>
                  void action(
                    () =>
                      shareCouple(
                        d.uid,
                        "live",
                        e.target.checked,
                        couple?.space_id || null,
                      ),
                    "位置共享已更新",
                  )
                }
              />
              共享最新位置
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                aria-label="共享历史路线"
                checked={couple?.share_history || false}
                disabled={busy || !couple?.partner}
                onChange={(e) =>
                  void action(
                    () =>
                      shareCouple(
                        d.uid,
                        "history",
                        e.target.checked,
                        couple?.space_id || null,
                      ),
                    "历史路线共享已更新",
                  )
                }
              />
              共享历史路线
            </label>
            <p className="muted">
              暂停共享后，对方无法再获取新位置。已下载的历史副本无法远程收回。
            </p>
          </section>
          <section className="settings-card">
            <h2>
              <Heart size={19} />
              报个平安
            </h2>
            <p>轻轻点一下，把此刻的状态留给对方。</p>
            <div className="checkin-actions">
              {["我已到家", "出发啦", "一切都好"].map((note) => (
                <button
                  key={note}
                  className="secondary"
                  disabled={busy || !couple?.partner}
                  onClick={() =>
                    void action(
                      () => checkIn(d.uid, note, couple?.space_id || null),
                      "平安状态已分享给对方",
                    )
                  }
                >
                  {note}
                </button>
              ))}
            </div>
            {couple?.note && (
              <p className="muted">
                我的状态：{couple.note} ·{" "}
                {couple.note_at
                  ? new Date(couple.note_at).toLocaleString("zh-CN")
                  : ""}
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () => checkIn(d.uid, "", couple?.space_id || null),
                      "已清除状态",
                    )
                  }
                >
                  清除
                </button>
              </p>
            )}
            <p className="muted">
              对方打开网页或 App 时刷新查看，不发送系统推送。
            </p>
          </section>
        </div>
        <details className="track-advanced">
          <summary>记录偏好与导出</summary>
          <button className="secondary" disabled={!d.user || busy} onClick={() => void cleanupOldTracks()}>清理本人旧版口令轨迹</button>
          <p className="muted">仅清理旧密钥验证成功的本人轨迹，保留新版、伴侣和无法确认来源的记录。无需输入口令；其他设备缓存与电脑备份保留。</p>
          <label>
            记录模式
            <select
              disabled={recording || busy}
              value={mode}
              onChange={(e) => setMode(e.target.value as "daily" | "trip")}
            >
              <option value="daily">日常 · 约 60 秒采样</option>
              <option value="trip">出行 · 约 5 秒采样</option>
            </select>
          </label>
          <p className="muted">{isNative ? "采样间隔由系统调度，静止时也会请求定位。荣耀／小米请允许后台运行并解除电池限制，开启精确位置与记录通知。" : "网页仅适合前台记录；持续锁屏记录请安装安卓 APP。"}</p>
          <p>
            登录后使用账号托管密钥自动加密，服务端具备恢复能力。地图缓存由设备保护。最新位置不代表实时追踪保证，请结合采集时间与精度判断。
          </p>
          <div className="track-actions">
            <button
              className="secondary"
              onClick={() =>
                download(
                  `我的足迹-${today()}.json`,
                  JSON.stringify({
                    format: "together-tracks",
                    version: 1,
                    points: points
                      .filter((p) => p.ownerId === d.uid)
                      .map(validatePoint),
                  }),
                )
              }
            >
              <Download size={16} />
              导出我的轨迹
            </button>
          </div>
          <p className="muted">
            足迹按登录账号自动同步。电脑归档请在“归档”页面管理，无需导入旧版轨迹或输入恢复口令。
          </p>
        </details>
      </details>
      {message && (
        <p className="track-message" role="status">
          {message}
          <button
            className="text-button"
            aria-label="关闭提示"
            onClick={() => setMessage("")}
          >
            关闭
          </button>
        </p>
      )}
    </section>
  );
}
