import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { StoredPoint } from "./model";
import { splitSegments } from "./model";
export default function TrackMap({
  points,
  ownerId,
  focus,
  viewKey,
  partnerName = "对方",
}: {
  points: StoredPoint[];
  ownerId: string;
  focus?: { target: string; nonce: number };
  viewKey?: string;
  partnerName?: string;
}) {
  const [tileMessage, setTileMessage] = useState("");
  // An unchanged fix should not close the popup when the page clock ticks.
  const geometry = JSON.stringify(
    points.map((p) => [
      p.ownerId,
      p.id,
      p.segmentId,
      p.capturedAt,
      p.latitude,
      p.longitude,
      p.accuracy,
    ]),
  );
  const tiles = useRef<L.TileLayer | null>(null);
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    layer = useRef<L.LayerGroup | null>(null),
    fitted = useRef(false),
    previousView = useRef(viewKey),
    lastFocus = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!host.current) return;
    const m = L.map(host.current, {
      preferCanvas: false,
      zoomControl: false,
    }).setView([30, 104], 4);
    map.current = m;
    L.control.zoom({ position: "bottomright" }).addTo(m);
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(m);
    let errors = 0,
      loaded = 0;
    const timeout = setTimeout(() => {
      if (!loaded)
        setTileMessage("底图加载较慢；位置数据仍可同步，可使用下方高德入口。");
    }, 12000);
    const tileLayer = L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
      },
    );
    tiles.current = tileLayer;
    tileLayer.on("loading", () => {
      errors = 0;
    });
    tileLayer.on("tileload", () => {
      loaded++;
      clearTimeout(timeout);
    });
    tileLayer.on("tileerror", () => {
      errors++;
      setTileMessage("底图部分加载失败；可重试或使用下方高德入口。");
    });
    tileLayer.on("load", () => {
      if (!errors && loaded) setTileMessage("");
    });
    tileLayer.addTo(m);
    layer.current = L.layerGroup().addTo(m);
    const resize =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => m.invalidateSize())
        : null;
    resize?.observe(host.current);
    const fallback = resize
      ? null
      : setInterval(() => m.invalidateSize(), 1000);
    return () => {
      resize?.disconnect();
      if (fallback) clearInterval(fallback);
      clearTimeout(timeout);
      tiles.current = null;
      m.remove();
      map.current = null;
      layer.current = null;
      fitted.current = false;
      lastFocus.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    const bounds = L.latLngBounds([]);
    for (const owner of new Set(points.map((p) => p.ownerId))) {
      const own = owner === ownerId,
        color = own ? "#bc5079" : "#168880",
        rows = points
          .filter((p) => p.ownerId === owner)
          .sort((a, b) => a.capturedAt - b.capturedAt);
      for (const segment of splitSegments(rows)) {
        const coords = segment.map(
          (p) => [p.latitude, p.longitude] as L.LatLngTuple,
        );
        for (const c of coords) bounds.extend(c);
        if (coords.length > 1)
          L.polyline(coords, {
            color,
            weight: 3,
            opacity: 0.9,
            dashArray: own ? undefined : "7 6",
            smoothFactor: 1.4,
          }).addTo(layer.current!);
      }
      const last = rows[rows.length - 1];
      if (last) {
        const text = document.createElement("div");
        text.textContent = `${own ? "我" : partnerName} · ${new Date(last.capturedAt).toLocaleString("zh-CN")} · 精度 ${Math.round(last.accuracy)} 米`;
        const label = document.createElement('span');
        label.textContent = own ? '我' : partnerName;
        L.circleMarker([last.latitude, last.longitude], {
          radius: 9,
          color,
          fillColor: color,
          fillOpacity: 1,
          weight: 3,
        })
          .bindPopup(text)
          .bindTooltip(label, {permanent:true,direction:'top',offset:[0,-10]})
          .addTo(layer.current!);
        L.circle([last.latitude, last.longitude], {
          radius: Math.min(last.accuracy, 5000),
          color,
          weight: 1,
          fillOpacity: 0.08,
        }).addTo(layer.current!);
      }
    }
    const changedView = previousView.current !== viewKey;
    previousView.current = viewKey;
    if (focus && lastFocus.current !== focus.nonce) {
      const target = points.filter(
        (p) =>
          focus.target === "both" ||
          (focus.target === "mine"
            ? p.ownerId === ownerId
            : p.ownerId !== ownerId),
      );
      const targetBounds = L.latLngBounds(
        target.map((p) => [p.latitude, p.longitude] as L.LatLngTuple),
      );
      if (targetBounds.isValid()) {
        lastFocus.current = focus.nonce;
        map.current.fitBounds(targetBounds, { padding: [50, 65], maxZoom: 16 });
        fitted.current = true;
      }
    } else if (bounds.isValid() && (!fitted.current || changedView)) {
      map.current.fitBounds(bounds, { padding: [50, 65], maxZoom: 16 });
      fitted.current = true;
    }
  }, [geometry, ownerId, focus?.nonce, focus?.target, viewKey, partnerName]);
  return (
    <>
      <div ref={host} className="track-map" aria-label="双方位置轨迹地图" />
      {tileMessage && (
        <div className="map-tile-notice" role="status">
          {tileMessage}
          <button
            onClick={() => {
              setTileMessage("正在重试底图…");
              tiles.current?.redraw();
            }}
          >
            重试底图
          </button>
        </div>
      )}
    </>
  );
}
