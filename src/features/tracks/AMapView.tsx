import { useEffect, useRef, useState } from "react";
import { convertGPS, loadAMap } from "./amap";
import type { AMapAPI } from "./amap";
import { splitSegments } from "./model";
import type { StoredPoint } from "./model";

export type MapProps = {
  points: StoredPoint[];
  pins?: {id:string;latitude:number;longitude:number;label:string}[];
  ownerId: string;
  focus?: { target: string; nonce: number; latitude?:number; longitude?:number };
  viewKey?: string;
  partnerName?: string;
};
export default function AMapView({
  points,
  ownerId,
  focus,
  viewKey,
  partnerName = "对方",
}: MapProps) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState<{ api: AMapAPI; map: AMap.Map } | null>(
    null,
  );
  const [message, setMessage] = useState("正在加载高德地图…");
  const [retry, setRetry] = useState(0);
  const fitted = useRef(false),
    previousView = useRef(viewKey),
    lastFocus = useRef<number | undefined>(undefined);
  const cache = useRef(new Map<string, [number, number]>());
  const geometry = JSON.stringify(
    points.map((p) => [
      p.ownerId,
      p.id,
      p.segmentId,
      p.capturedAt,
      p.longitude,
      p.latitude,
      p.accuracy,
    ]),
  );
  useEffect(() => {
    let disposed = false,
      map: AMap.Map | undefined;
    setMessage("正在加载高德地图…");
    setReady(null);
    fitted.current = false;
    const timer = setTimeout(() => {
      if (!disposed)
        setMessage(
          "高德地图加载较慢，请检查网络后重试；也可使用下方高德入口。",
        );
    }, 15000);
    loadAMap()
      .then((api) => {
        if (disposed || !host.current) return;
        map = new api.Map(host.current, {
          viewMode: "2D",
          zoom: 4,
          center: [104, 30],
        });
        map.addControl(new api.Scale());
        map.addControl(new api.ToolBar({ position: "RB" }));
        map.on("complete", () => {
          if (!disposed) {
            clearTimeout(timer);
            setMessage("");
          }
        });
        setReady({ api, map });
      })
      .catch(() => {
        if (!disposed) {
          clearTimeout(timer);
          setMessage("高德地图加载失败，请检查网络和地图配置后重试。");
        }
      });
    return () => {
      disposed = true;
      clearTimeout(timer);
      map?.destroy();
    };
  }, [retry]);
  useEffect(() => {
    if (!ready) return;
    const { api, map } = ready,
      abort = new AbortController();
    const overlays: (AMap.Polyline | AMap.CircleMarker | AMap.Circle)[] = [];
    const info = new api.InfoWindow({ offset: new api.Pixel(0, -10) });
    const key = (p: StoredPoint) => `${p.longitude},${p.latitude}`;
    (async () => {
      const missing = [
        ...new Map(
          points
            .filter((p) => !cache.current.has(key(p)))
            .map((p) => [key(p), p]),
        ).values(),
      ];
      const converted = await convertGPS(api, missing, abort.signal);
      if (abort.signal.aborted) return;
      missing.forEach((p, i) => cache.current.set(key(p), converted[i]));
      const focusOverlays: typeof overlays = [];
      for (const owner of new Set(points.map((p) => p.ownerId))) {
        const own = owner === ownerId,
          color = own ? "#bc5079" : "#168880";
        const rows = points
          .filter((p) => p.ownerId === owner)
          .sort((a, b) => a.capturedAt - b.capturedAt);
        const selected =
          !focus ||
          focus.target === "both" ||
          (focus.target === "mine" ? own : !own);
        for (const segment of splitSegments(rows)) {
          if (segment.length < 2) continue;
          const line = new api.Polyline({
            path: segment.map((p) => cache.current.get(key(p))!),
            strokeColor: color,
            strokeWeight: 3,
            strokeStyle: own ? "solid" : "dashed",
          });
          overlays.push(line);
          if (selected) focusOverlays.push(line);
        }
        const last = rows[rows.length - 1];
        if (last) {
          const center = cache.current.get(key(last))!;
          const marker = new api.CircleMarker({
            center,
            radius: 7,
            strokeColor: color,
            fillColor: color,
            fillOpacity: 1,
          });
          const text = document.createElement("div");
          text.textContent = `${own ? "我" : partnerName} · ${new Date(last.capturedAt).toLocaleString("zh-CN")} · 精度 ${Math.round(last.accuracy)} 米`;
          marker.on("click", () => {
            info.setContent(text);
            info.open(map, center);
          });
          overlays.push(
            marker,
            new api.Circle({
              center,
              radius: Math.min(last.accuracy, 5000),
              strokeColor: color,
              strokeWeight: 1,
              fillOpacity: 0.08,
            }),
          );
          if (selected) focusOverlays.push(marker);
        }
      }
      map.add(overlays);
      const focusChanged = focus && lastFocus.current !== focus.nonce;
      const changedView = previousView.current !== viewKey;
      if (focusChanged && focusOverlays.length)
        map.setFitView(focusOverlays, false, [50, 65, 50, 65], 16);
      else if (overlays.length && (!fitted.current || changedView))
        map.setFitView(overlays, false, [50, 65, 50, 65], 16);
      if (overlays.length) fitted.current = true;
      lastFocus.current = focus?.nonce;
      previousView.current = viewKey;
      // Bound the in-memory display-coordinate cache; no history is written to disk here.
      if (cache.current.size > 20000) cache.current.clear();
    })().catch(() => {
      if (!abort.signal.aborted)
        setMessage("轨迹显示转换失败，请重试。原始记录已保留，可继续同步。");
    });
    return () => {
      abort.abort();
      info.close();
      map.remove(overlays);
    };
  }, [
    ready,
    geometry,
    ownerId,
    focus?.nonce,
    focus?.target,
    viewKey,
    partnerName,
  ]);
  return (
    <>
      <div ref={host} className="track-map" aria-label="高德双方位置轨迹地图" />
      {message && (
        <div className="map-tile-notice" role="status">
          {message}
          <button onClick={() => setRetry((n) => n + 1)}>重试高德地图</button>
        </div>
      )}
      <small>
        高德地图提供底图及显示坐标转换；原始足迹仍保存在日记账号下。
      </small>
    </>
  );
}
