import { useEffect, useRef } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { StoredPoint } from "./model";
import { splitSegments } from "./model";
export default function TrackMap({
  points,
  ownerId, focus, viewKey, partnerName = "对方",
}: {
  points: StoredPoint[];
  ownerId: string;
  focus?: {target:string;nonce:number};
  viewKey?: string;
  partnerName?: string;
}) {
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    layer = useRef<L.LayerGroup | null>(null),
    fitted = useRef(false), previousView = useRef(viewKey), lastFocus = useRef<number|undefined>(undefined);
  useEffect(() => {
    if (!host.current) return;
    const m = L.map(host.current, { preferCanvas: true, zoomControl:false }).setView([30, 104], 4);
    map.current = m;
    L.control.zoom({position:"bottomright"}).addTo(m);
    L.control.scale({imperial:false,position:"bottomleft"}).addTo(m);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(host.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
      layer.current = null;
    };
  }, []);
  useEffect(() => {
    if (!map.current || !layer.current) return;
    layer.current.clearLayers();
    const bounds = L.latLngBounds([]);
    for (const owner of new Set(points.map((p) => p.ownerId))) {
      const own = owner === ownerId,
        color = own ? "#bc5079" : "#168880",
        rows = points.filter((p) => p.ownerId === owner).sort((a,b)=>a.capturedAt-b.capturedAt);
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
      const last = rows.at(-1);
      if (last) {
        const text = document.createElement("div");
        text.textContent = `${own ? "我" : partnerName} · ${new Date(last.capturedAt).toLocaleString("zh-CN")} · 精度 ${Math.round(last.accuracy)} 米`;
        L.circleMarker([last.latitude, last.longitude], {
          radius: 7,
          color,
          fillColor: color,
          fillOpacity: 1,
        })
          .bindPopup(text)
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
    if(focus && lastFocus.current !== focus.nonce) {
      lastFocus.current=focus.nonce;
      const target=points.filter(p=>focus.target==="both" || (focus.target==="mine"?p.ownerId===ownerId:p.ownerId!==ownerId));
      const targetBounds=L.latLngBounds(target.map(p=>[p.latitude,p.longitude] as L.LatLngTuple));
      if(targetBounds.isValid()) {map.current.fitBounds(targetBounds,{padding:[50,65],maxZoom:16});fitted.current=true;}
    } else if(bounds.isValid() && (!fitted.current || changedView)) {
      map.current.fitBounds(bounds,{padding:[50,65],maxZoom:16});
      fitted.current=true;
    }
  }, [points, ownerId, focus, viewKey, partnerName]);
  return <div ref={host} className="track-map" aria-label="双方位置轨迹地图" />;
}
