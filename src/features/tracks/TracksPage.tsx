import { MapBoundary, MapLoading } from "./MapBoundary";
import { requestPosition, locationError } from './location-request';
import { amapMarker } from "./map-links";
import { restoreTrackArchive } from "./restore";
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
import { selectPoints, trackDistance, validatePoint } from "./model";
import type { StoredPoint, TrackPoint } from "./model";
import {
  prepareRelay,
  uploadRelay,
  putRelay,
  listRelay,
  readRelay,
  acknowledgeRelay,
} from "../relay/client";
import {
  accountKeys,
  ownKey,
  withKeys,
  rememberLegacy,
} from "../relay/account-keys";
import { loadCouple, shareCouple, publishPosition, checkIn } from "./couple";
import type { CoupleState } from "./couple";
import { latestPoint, coupleDistance, positionTime } from "./presence";
const TrackMap = lazy(() => import("./ConfiguredMap"));
export function TracksPage() {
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
    [locating, setLocating] = useState(false),
    [locationStatus, setLocationStatus] = useState(''),
    [key, setKey] = useState(""),
    [couple, setCouple] = useState<CoupleState | null>(null),
    [view, setView] = useState<"now" | "history">("now"),
    [syncStatus, setSyncStatus] = useState("等待联网同步"),
    [now, setNow] = useState(Date.now()),
    [focus, setFocus] = useState({ target: "both", nonce: 0 }),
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
    if (active()) setPoints(rows);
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
    pull();
    const timer = setInterval(pull, 5000);
    window.addEventListener("focus", pull);
    return () => {
      live.current = false;
      epoch.current++;
      clearInterval(timer);
      window.removeEventListener("focus", pull);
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
          | Awaited<ReturnType<typeof prepareRelay>>
          | undefined;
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
            ? `已同步 · ${legacyCount} 份旧档待恢复`
            : positionFailed
              ? "轨迹已同步 · 位置更新待重试"
              : "已同步到账号",
        );
        if (legacyCount)
          setMessage(
            "旧版加密轨迹需要在高级设置中输入一次原口令恢复。新记录已自动同步。",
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
      selectPoints(
        points.filter(
          (p) =>
            filter === "both" ||
            (filter === "mine" ? p.ownerId === d.uid : p.ownerId !== d.uid),
        ),
        day,
      ),
    [points, filter, day, d.uid],
  );
  const shown = useMemo(
    () =>
      position === 100
        ? selected
        : selected.slice(
            0,
            Math.max(1, Math.ceil((selected.length * position) / 100)),
          ),
    [selected, position],
  );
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
  const km =
      Array.from(new Set(selected.map((p) => p.ownerId))).reduce(
        (n, id) => n + trackDistance(selected.filter((p) => p.ownerId === id)),
        0,
      ) / 1000,
    pending = points.filter((p) => p.ownerId === d.uid && p.pending).length;
  async function importFile(file: File) {
    try {
      if (file.size > 20 * 1024 * 1024)
        throw new Error("单个轨迹文件请小于 20 MB");
      const data = JSON.parse(await file.text());
      if (
        data.format !== "together-tracks" ||
        data.version !== 1 ||
        !Array.isArray(data.points)
      )
        throw new Error("请选择两人日记轨迹 JSON");
      const safe = data.points.map(validatePoint);
      if (!active()) return;
      await putPoints(d.ns, d.uid, safe, true);
      await refresh();
      setMessage("轨迹已导入本人本地空间");
    } catch (e) {
      if (active()) setMessage(e instanceof Error ? e.message : String(e));
    }
  }
  const ownLatest = latestPoint([
    ...points.filter((p) => p.ownerId === d.uid),
    ...(couple?.own_point
      ? [{ ...couple.own_point, ownerId: d.uid, ns: d.ns, pending: false }]
      : []),
  ]);
  useEffect(() => {
    if (ownLatest && isNative) setLocationStatus(`位置已更新 · 精度约 ${Math.round(ownLatest.accuracy)} 米`);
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
    setFocus(previous => ({ target, nonce: previous.nonce + 1 }));
  };
  async function locateMe() {
    locate('mine');
    if (!d.user) { setLocationStatus('请先登录日记账号，再获取并保存位置。'); return; }
    if (locating) return;
    const version = epoch.current;
    setLocating(true);
    setLocationStatus('正在获取手机位置…请允许系统位置权限。');
    try {
      if (isNative) {
        if (!recording && !await start()) return;
        await pullNative();
        const latest = latestPoint((await listPoints(d.ns)).filter(p => p.ownerId === d.uid));
        if (active()) setLocationStatus(latest ? `已读取位置 · ${positionTime(latest)} · 精度约 ${Math.round(latest.accuracy)} 米` : '正在等待手机系统定位。若长时间没有位置，请检查精确位置权限，并移到窗边或室外。');
      } else {
        const point = await requestPosition();
        if (!active() || epoch.current !== version) return;
        await putPoints(d.ns, d.uid, [point], true);
        if (!active()) return;
        await refresh();
        locate('mine');
        setLocationStatus(`位置已更新 · 精度约 ${Math.round(point.accuracy)} 米`);
        void syncRef.current();
      }
    } catch(e) {
      if (active()) setLocationStatus(e instanceof Error ? e.message : '定位失败，请重试。');
    } finally { if (active()) setLocating(false); }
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
  function externalMap(point: StoredPoint) {
    const url = amapMarker(point);
    if (isNative)
      void nativeRecorder
        .openMap({ url })
        .catch(() =>
          setMessage("请安装或更新高德地图，也可用系统浏览器打开网站后重试。"),
        );
    else window.open(url, "_blank", "noopener,noreferrer");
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
    <section className="tracks-page">
      <header className="page-heading">
        <div>
          <p className="muted">各自出发，也知道彼此在哪里</p>
          <h1>我们的足迹</h1>
        </div>
        <MapPin size={28} />
      </header>
      <div className="track-topline">
        <span className="track-sync">
          <Cloud size={15} />
          {d.user ? syncStatus : "登录后自动同步"}
        </span>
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
          <Heart size={18} />
          <strong>
            {meters === null
              ? "各自精彩"
              : meters < 1000
                ? `约 ${Math.round(meters)} 米`
                : `约 ${(meters / 1000).toFixed(1)} 公里`}
          </strong>
          <small>{meters === null ? "等待双方新位置" : "两地直线距离"}</small>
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
      <div className="track-view-tabs" role="group" aria-label="地图视图">
        <button
          className={view === "now" ? "selected" : ""}
          onClick={() => {
            setView("now");
            setPlaying(false);
          }}
        >
          现在的位置
        </button>
        <button
          className={view === "history" ? "selected" : ""}
          onClick={() => setView("history")}
        >
          走过的路
        </button>
      </div>
      {view === "history" && (
        <div className="track-controls">
          <button
            className="icon-button"
            aria-label="前一天"
            onClick={() => shiftDay(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <label>
            日期
            <input
              aria-label="轨迹日期"
              type="date"
              value={day}
              onChange={(e) => {
                setDay(e.target.value);
                setPosition(100);
                setPlaying(false);
              }}
            />
          </label>
          <button
            className="icon-button"
            aria-label="后一天"
            onClick={() => shiftDay(1)}
          >
            <ChevronRight size={18} />
          </button>
          <button
            className="secondary"
            onClick={() => {
              setDay(today());
              setPosition(100);
              setPlaying(false);
            }}
          >
            今天
          </button>
          <button
            className="secondary"
            onClick={() => {
              setDay("");
              setPosition(100);
              setPlaying(false);
            }}
          >
            人生总览
          </button>
          <label>
            显示
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="both">我们两人</option>
              <option value="mine">只看我</option>
              <option value="partner">只看对方</option>
            </select>
          </label>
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
                viewKey={`${view}/${day}/${filter}`}
                partnerName={partnerName}
              />
            </Suspense>
          </MapBoundary>
        ) : (
          <div className="track-map-intro">
            <Navigation size={40} />
            <h2>下一次见面，地图上见</h2>
            <p>
              开启后加载地图服务，地图服务商将处理视野及显示坐标。位置分享仅限你们绑定的两人空间。
            </p>
            <button className="primary" onClick={() => setMapAllowed(true)}>
              打开地图
            </button>
          </div>
        )}
        {mapAllowed && (
          <div className="track-map-actions">
            <button onClick={() => ownLatest ? locate("mine") : void locateMe()} disabled={locating}>
              看我
            </button>
            <button onClick={() => locate("partner")} disabled={!partnerLatest}>
              看对方
            </button>
            <button onClick={() => locate("both")}>看双方</button>
          </div>
        )}
        <div className="track-legend">
          <span>● 我</span>
          <span>● {partnerName}</span>
        </div>
      </div>
      <div className="location-feedback">
        <button className="secondary" disabled={locating || busy} onClick={() => void locateMe()}>
          <Navigation size={16}/>{locating ? '正在定位…' : isNative ? (recording ? '读取最新位置' : '允许定位并开始记录') : '更新我的位置'}
        </button>
        <p role="status">{locationStatus || (ownLatest ? `显示最后一次位置 · 精度约 ${Math.round(ownLatest.accuracy)} 米` : '尚未获取手机位置。点击上方按钮允许定位，地图会自动移动到你所在的位置。')}</p>
        {!partnerLatest && <p>{couple?.partner ? '对方尚无可显示的位置，请对方打开足迹并允许定位；共享开启后自动同步。' : '绑定伴侣后，可以在这里看到双方共享的位置。'}</p>}
      </div>
      <div className="track-external">
        <div className="track-actions">
          <button
            className="secondary"
            disabled={!ownLatest}
            onClick={() => ownLatest && externalMap(ownLatest)}
          >
            高德查看我的位置
          </button>
          <button
            className="secondary"
            disabled={!partnerLatest}
            onClick={() => partnerLatest && externalMap(partnerLatest)}
          >
            去高德找对方
          </button>
        </div>
        <p>
          点击会将所选坐标交给高德。打开地点页后可标记位置或点“去这里”导航；目的地是上方显示的最后一次位置。微信内无法唤起时，请用系统浏览器打开。
        </p>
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
                ? new Date(shown.at(-1)!.capturedAt).toLocaleTimeString("zh-CN")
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
      <div className="track-record-bar">
        <div>
          <strong>
            {recording ? "正在记录我们的日常" : "从今天开始，留下足迹"}
          </strong>
          <p>
            {isNative
              ? "通知栏可随时停止；最新位置后台更新，历史轨迹回到 App 自动同步。"
              : "网页关闭后停止定位；已保存轨迹会在下次打开时自动同步。"}
          </p>
        </div>
        <button
          className={recording ? "secondary" : "primary"}
          disabled={busy || !d.user}
          onClick={() => void (recording ? stop() : start())}
        >
          {recording ? "暂停记录" : "允许并开始记录"}
        </button>
      </div>
      {isNative && recording && <p className="muted">后台位置：{nativeSync}</p>}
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
        <summary>记录偏好、导出与旧版恢复</summary>
        <label>
          记录模式
          <select
            disabled={recording || busy}
            value={mode}
            onChange={(e) => setMode(e.target.value as "daily" | "trip")}
          >
            <option value="daily">日常 · 更省电</option>
            <option value="trip">出行 · 更密集</option>
          </select>
        </label>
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
          <label>
            导入轨迹
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        <p className="muted">
          导出的轨迹是明文文件，请私下保存。旧版恢复使用原口令，新版恢复留空即可。
        </p>
        <label>
          旧版恢复口令（可选）
          <input
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <button
          className="secondary"
          disabled={busy || !key || !d.user}
          onClick={() =>
            void action(async () => {
              let count = 0;
              const items = await listRelay("track");
              const known = new Set(items.map((i) => i.id));
              const managed = await ownKey(d.uid, "track");
              for (const item of items) {
                if (item.owner_id !== d.uid) continue;
                try {
                  const payload = await readRelay<{ points: unknown[] }>(
                    item,
                    key,
                  );
                  if (!active()) return;
                  await putPoints(d.ns, d.uid, payload.points, false);
                  await markReceived(d.ns, d.uid, item.id, item.sha256);
                  // Rewrap legacy routes so recipients never receive the old human password.
                  const bytes = new Uint8Array(
                    await crypto.subtle.digest(
                      "SHA-256",
                      new TextEncoder().encode(
                        "together-track-migration/" + item.id,
                      ),
                    ),
                  ).slice(0, 16);
                  bytes[6] = (bytes[6] & 15) | 80;
                  bytes[8] = (bytes[8] & 63) | 128;
                  const hex = Array.from(bytes, (b) =>
                    b.toString(16).padStart(2, "0"),
                  ).join("");
                  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
                  if (!known.has(id)) {
                    if (!active()) return;
                    await uploadRelay(
                      d.uid,
                      "track",
                      {
                        format: "together-tracks",
                        version: 1,
                        points: payload.points.map(validatePoint),
                      },
                      managed,
                      id,
                    );
                    known.add(id);
                  }
                  count++;
                } catch (e) {
                  if (e instanceof DOMException && e.name === "OperationError")
                    continue;
                  throw e;
                }
              }
              if (!count) throw new Error("原口令不匹配或没有旧版云端轨迹");
              await rememberLegacy(d.uid, "track", key);
              setKey("");
              await refresh();
            }, "旧版轨迹已恢复，原口令已由账号托管，自己的其他设备可自动读取，伴侣读取重新加密的轨迹")
          }
        >
          读取旧版云端轨迹
        </button>
        <label>
          恢复电脑中的加密足迹
          <input
            aria-label="恢复加密足迹"
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              void action(
                async () => {
                  if (f.size > 16777216) throw new Error("归档超过 16 MiB");
                  const raw = await f.text();
                  const restored = await withKeys(
                    key ? [key] : await accountKeys(d.uid, "track", d.uid),
                    (secret) => restoreTrackArchive(f.name, raw, d.uid, secret),
                  );
                  if (!active()) return;
                  await putPoints(d.ns, d.uid, restored, false);
                  await refresh();
                  if (key)
                    await rememberLegacy(d.uid, "track", key).catch(() => {});
                },
                "已恢复电脑轨迹到本机",
                false,
              );
            }}
          />
        </label>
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
