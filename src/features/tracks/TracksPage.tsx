import { restoreTrackArchive } from "./restore";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  MapPin,
  Pause,
  Play,
  Download,
  Cloud,
  Shield,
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
  markReceived,
} from "./db";
import { selectPoints, trackDistance, validatePoint } from "./model";
import type { StoredPoint, TrackPoint } from "./model";
import {
  prepareRelay,
  putRelay,
  listRelay,
  readRelay,
  acknowledgeRelay,
} from "../relay/client";
const TrackMap = lazy(() => import("./TrackMap"));
export function TracksPage() {
  const d = useDiary(),
    [points, setPoints] = useState<StoredPoint[]>([]),
    [day, setDay] = useState(today()),
    [filter, setFilter] = useState("both"),
    [mapAllowed, setMapAllowed] = useState(false),
    [recording, setRecording] = useState(false),
    [mode, setMode] = useState<"daily" | "trip">("daily"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [key, setKey] = useState(""),
    [partnerKey, setPartnerKey] = useState(""),
    [autoSync, setAutoSync] = useState(false),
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
      if (active()) setRecording(status.recording && status.ownerId === d.uid);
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
              setMessage(
                error.code === 1
                  ? "定位权限未允许，请在浏览器设置中授权"
                  : `定位暂不可用：${error.message}`,
              );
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
            ? "后台记录已启动；返回此页面可将本地轨迹同步到云端"
            : "前台定位已开启，关闭网页会停止记录",
        );
      }
    } catch (e) {
      if (active()) setMessage(e instanceof Error ? e.message : String(e));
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
    if (key.length < 12) {
      setMessage("请填写至少 12 个字符的恢复口令，用于加密轨迹");
      return;
    }
    syncing.current = true;
    setBusy(true);
    try {
      await pullNative();
      let sent = 0,
        received = 0;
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
            key,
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
        sent += batch.points.length;
      }
      for (const item of await listRelay("track")) {
        if (!active()) return;
        if (await hasReceived(d.ns, item.id, item.sha256)) {
          if (item.can_receive) await acknowledgeRelay(item, "received", d.uid);
          continue;
        }
        const pass = item.owner_id === d.uid ? key : partnerKey;
        if (!pass) continue;
        const payload = await readRelay<{
          format: string;
          version: number;
          points: unknown[];
        }>(item, pass);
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
        await markReceived(d.ns, item.owner_id, item.id, item.sha256);
        received += payload.points.length;
      }
      if (active()) {
        await refresh();
        setMessage(
          `已上传 ${sent} 个点，读取 ${received} 个点（重复点自动合并）`,
        );
      }
    } catch (e) {
      if (active()) setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      syncing.current = false;
      if (active()) setBusy(false);
    }
  }
  const syncRef = useRef(synchronize);
  syncRef.current = synchronize;
  useEffect(() => {
    if (!autoSync) return;
    const run = () => {
      if (navigator.onLine) void syncRef.current();
    };
    run();
    const timer = setInterval(run, 30000);
    window.addEventListener("online", run);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", run);
    };
  }, [autoSync]);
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
    last = shown.at(-1),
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
  return (
    <section className="tracks-page">
      <header className="page-heading">
        <div>
          <p className="muted">把走过的地方，留在我们之间</p>
          <h1>我们的足迹</h1>
        </div>
        <MapPin size={28} />
      </header>
      <div className="track-controls">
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
          className="secondary"
          onClick={() => {
            setDay("");
            setPosition(100);
          }}
        >
          人生总览
        </button>
        <label>
          显示
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="both">我们两人</option>
            <option value="mine">只看我</option>
            <option value="partner">只看对方缓存</option>
          </select>
        </label>
      </div>
      <div className="track-stage">
        {mapAllowed ? (
          <Suspense fallback={<div className="empty">正在打开地图…</div>}>
            <TrackMap points={shown} ownerId={d.uid} />
          </Suspense>
        ) : (
          <div className="track-map-intro">
            <Navigation size={40} />
            <h2>走过的路，慢慢连成故事</h2>
            <p>
              打开地图会向 OpenStreetMap
              请求当前区域的底图。轨迹记录与地图开关相互独立。
            </p>
            <button className="primary" onClick={() => setMapAllowed(true)}>
              打开地图
            </button>
          </div>
        )}
        <div className="track-legend">
          <span>● 我的路线</span>
          <span>┄ 对方授权路线</span>
        </div>
      </div>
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
          {last
            ? new Date(last.capturedAt).toLocaleTimeString("zh-CN")
            : "暂无轨迹"}
        </span>
      </div>
      <div className="track-summary">
        <span>
          <strong>{selected.length.toLocaleString()}</strong> 个记录点
        </span>
        <span>
          <strong>{km.toFixed(2)}</strong> km · 连续段估算
        </span>
        <span>
          <strong>{pending}</strong> 点待加密同步
        </span>
      </div>
      {last && (
        <p className="muted">
          最近记录：{new Date(last.capturedAt).toLocaleString("zh-CN")} · 精度约{" "}
          {Math.round(last.accuracy)} 米。位置可能已经变化；断档处不连线。
        </p>
      )}
      <div className="track-settings-grid">
        <section className="settings-card">
          <h2>
            <Navigation size={20} /> 记录设置
          </h2>
          <p>
            {isNative
              ? "Android 前台服务会在通知栏显示记录状态，可随时停止。"
              : "网页定位需要保持网站打开。安卓 App 可在锁屏后继续本地记录。"}
          </p>
          <label>
            记录模式
            <select
              disabled={recording || busy}
              value={mode}
              onChange={(e) => setMode(e.target.value as "daily" | "trip")}
            >
              <option value="daily">日常记录</option>
              <option value="trip">出行记录 · 更高精度</option>
            </select>
          </label>
          <div className="track-actions">
            <button
              className={recording ? "secondary" : "primary"}
              disabled={busy}
              onClick={() => void (recording ? stop() : start())}
            >
              {recording ? "停止记录" : "允许并开始记录"}
            </button>
            <span>{recording ? "正在记录" : "记录已关闭"}</span>
          </div>
          <p className="muted">
            记录只属于本人；分享在“加密归档”中单独授权。地图读取后的坐标以明文保存在本机浏览器或
            App 网页缓存中，借用设备使用后请退出并清理浏览器站点数据。
          </p>
        </section>
        <section className="settings-card">
          <h2>
            <Cloud size={20} /> 加密同步
          </h2>
          <label>
            我的恢复口令
            <input
              type="password"
              autoComplete="off"
              minLength={12}
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setAutoSync(false);
              }}
              placeholder="至少 12 个字符，请妥善保存"
            />
          </label>
          <label>
            对方提供的恢复口令（可选）
            <input
              type="password"
              autoComplete="off"
              value={partnerKey}
              onChange={(e) => setPartnerKey(e.target.value)}
            />
          </label>
          <p className="muted">
            口令仅在当前页面内存中使用。更换口令不会重加密旧轨迹，历史数据仍需原口令。对方还需授予历史轨迹访问权限。
          </p>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={autoSync}
              disabled={!d.user || key.length < 12}
              onChange={(e) => setAutoSync(e.target.checked)}
            />{" "}
            网页打开时每 30 秒自动同步
          </label>
          <button
            className="secondary"
            disabled={busy || !d.user}
            onClick={() => void synchronize()}
          >
            立即同步
          </button>
        </section>
      </div>
      <section className="settings-card">
        <h2>恢复电脑里的加密足迹</h2>
        <p>
          先在上方填写原恢复口令，再选择本人归档目录 track 文件夹中的原名
          JSON。云端已经回收也可以恢复。
        </p>
        <input
          aria-label="恢复加密足迹"
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            void (async () => {
              try {
                if (f.size > 16777216) throw new Error("归档超过 16 MiB");
                const restored = await restoreTrackArchive(
                  f.name,
                  await f.text(),
                  d.uid,
                  key,
                );
                if (!active()) return;
                await putPoints(d.ns, d.uid, restored, false);
                await refresh();
                setMessage(`已恢复 ${restored.length} 个轨迹点到本机`);
              } catch (error) {
                if (active())
                  setMessage(
                    error instanceof Error ? error.message : String(error),
                  );
              }
            })();
          }}
        />
      </section>
      <section className="settings-card">
        <h2>
          <Shield size={20} /> 本地导出与恢复
        </h2>
        <p>
          导出的轨迹 JSON
          为明文，只包含自己的记录。对方已下载的轨迹不能通过撤回授权远程抹除。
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
            <Download size={16} /> 导出我的轨迹
          </button>
          <label className="secondary">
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
          <button
            className="secondary"
            onClick={() =>
              void Promise.all(
                [
                  ...new Set(
                    points
                      .filter((p) => p.ownerId !== d.uid)
                      .map((p) => p.ownerId),
                  ),
                ].map((owner) => forgetPartner(d.ns, owner)),
              )
                .then(refresh)
                .catch((e) => setMessage(String(e)))
            }
          >
            清除对方本地缓存
          </button>
        </div>
      </section>
      {message && (
        <p className="track-message" role="status">
          {message}
        </p>
      )}
    </section>
  );
}
