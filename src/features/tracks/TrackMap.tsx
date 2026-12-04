import { useEffect, useMemo, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { StoredPoint } from "./model";
import { sourceSegments } from "./journey";
import { displaySegments } from "./geometry";
export default function TrackMap({
  points,
  pins,
  ownerId,
  focus,
  viewKey,
  partnerName = "对方",
}: {
  points: StoredPoint[];
  pins?: { id: string; latitude: number; longitude: number; label: string }[];
  ownerId: string;
  focus?: {
    target: string;
    nonce: number;
    latitude?: number;
    longitude?: number;
  };
  viewKey?: string;
  partnerName?: string;
}) {
  const [tileMessage, setTileMessage] = useState("");
  const [viewport, setViewport] = useState(0);
  // An unchanged fix should not close the popup when the page clock ticks.
  const geometry = useMemo(
    () =>
      JSON.stringify(
        points.map((p) => [
          p.ownerId,
          p.id,
          p.segmentId,
          p.capturedAt,
          p.latitude,
          p.longitude,
          p.accuracy,
        ]),
      ),
    [points],
  );
  const tiles = useRef<L.TileLayer | null>(null);
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    layer = useRef<L.LayerGroup | null>(null),
    paths = useRef<L.LayerGroup | null>(null),
    places = useRef<L.LayerGroup | null>(null),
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
    m.on?.("moveend", () => setViewport((n) => n + 1));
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
    paths.current = L.layerGroup().addTo(m);
    places.current = L.layerGroup().addTo(m);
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
      paths.current = null;
      places.current = null;
      fitted.current = false;
      lastFocus.current = undefined;
    };
  }, []);
  useEffect(() => {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    const bounds = L.latLngBounds([]);
    const safePoints = sourceSegments(points).flat();
    for (const row of safePoints) bounds.extend([row.latitude, row.longitude]);

    for (const owner of new Set(points.map((p) => p.ownerId))) {
      const own = owner === ownerId,
        color = own ? "#bc5079" : "#168880",
        rows = safePoints
          .filter((p) => p.ownerId === owner)
          .sort((a, b) => a.capturedAt - b.capturedAt);
      const last = rows[rows.length - 1];
      if (last) {
        const text = document.createElement("div");
        text.textContent = `${own ? "我" : partnerName} · ${new Date(last.capturedAt).toLocaleString("zh-CN")} · 精度 ${Math.round(last.accuracy)} 米`;
        const label = document.createElement("span");
        label.textContent = own ? "我" : partnerName;
        L.circleMarker([last.latitude, last.longitude], {
          radius: 9,
          color,
          fillColor: color,
          fillOpacity: 1,
          weight: 3,
        })
          .bindPopup(text)
          .bindTooltip(label, {
            permanent: true,
            direction: "top",
            offset: [0, -10],
          })
          .addTo(layer.current!);
        L.circle([last.latitude, last.longitude], {
          radius: Math.min(last.accuracy, 5000),
          color,
          weight: 1,
          fillOpacity: 0.08,
        }).addTo(layer.current!);
      }
    }
    if (
      focus?.target === "place" &&
      Number.isFinite(focus.latitude) &&
      Number.isFinite(focus.longitude)
    ) {
      const title = document.createElement("span");
      title.textContent = "选中的地点";
      L.circleMarker([focus.latitude!, focus.longitude!], {
        radius: 8,
        color: "#203e43",
        weight: 3,
        fillColor: "#fff",
        fillOpacity: 1,
      })
        .bindTooltip(title, { permanent: true, direction: "top" })
        .addTo(layer.current!);
    }
    const changedView = previousView.current !== viewKey;
    previousView.current = viewKey;
    if (focus && lastFocus.current !== focus.nonce) {
      if (
        focus.target === "place" &&
        Number.isFinite(focus.latitude) &&
        Number.isFinite(focus.longitude)
      ) {
        map.current.setView([focus.latitude!, focus.longitude!], 16);
        lastFocus.current = focus.nonce;
        fitted.current = true;
        return;
      }
      const target = safePoints.filter(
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
  useEffect(() => {
    const m = map.current,
      group = paths.current;
    if (!m || !group) return;
    group.clearLayers();
    const bounds = m.getBounds?.();
    const clipping = bounds
      ? {
          south: bounds.getSouth(),
          north: bounds.getNorth(),
          west: bounds.getWest(),
          east: bounds.getEast(),
        }
      : undefined;
    for (const part of displaySegments(points, m.getZoom?.() ?? 12, clipping)) {
      if (part.length < 2) continue;
      const own = part[0].ownerId === ownerId;
      L.polyline(
        part.map((p) => [p.latitude, p.longitude] as L.LatLngTuple),
        {
          color: own ? "#bc5079" : "#168880",
          weight: 3,
          opacity: 0.9,
          dashArray: own ? undefined : "7 6",
          smoothFactor: 1.4,
        },
      ).addTo(group);
    }
  }, [geometry, viewport, ownerId]);
  useEffect(() => {
    const m = map.current,
      group = places.current;
    if (!m || !group) return;
    group.clearLayers();
    const zoom = m.getZoom?.() ?? 12,
      bounds = m.getBounds?.(),
      cell = 360 / 2 ** (zoom + 2);
    const clusters = new Map<
      string,
      { latitude: number; longitude: number; label: string; count: number }
    >();
    for (const pin of pins || []) {
      if (bounds && !bounds.contains([pin.latitude, pin.longitude])) continue;
      const key =
        zoom < 14
          ? `${Math.floor(pin.latitude / cell)}/${Math.floor(pin.longitude / cell)}`
          : pin.id;
      const old = clusters.get(key);
      if (old) {
        old.latitude =
          (old.latitude * old.count + pin.latitude) / (old.count + 1);
        old.longitude =
          (old.longitude * old.count + pin.longitude) / (old.count + 1);
        old.count++;
      } else clusters.set(key, { ...pin, count: 1 });
    }
    for (const pin of [...clusters.values()].slice(0, 200)) {
      const label = document.createElement("span");
      label.textContent = pin.count > 1 ? `${pin.count} 处足迹` : pin.label;
      L.circleMarker([pin.latitude, pin.longitude], {
        radius: pin.count > 1 ? 9 : 5,
        color: "#526c68",
        weight: 2,
        fillColor: "#fff",
        fillOpacity: 0.95,
      })
        .bindTooltip(label, { direction: "top" })
        .addTo(group);
    }
  }, [pins, viewport]);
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
