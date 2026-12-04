import { distance } from "./model";
import type { TrackPoint } from "./model";
export function latestPoint<T extends TrackPoint>(points: T[]): T | null {
  return points.reduce<T | null>(
    (a, p) => (!a || p.capturedAt > a.capturedAt ? p : a),
    null,
  );
}
export function freshness(
  point: TrackPoint | null | undefined,
  now = Date.now(),
) {
  if (!point) return "missing";
  return now - point.capturedAt <= 300000 && point.capturedAt - now <= 120000
    ? "fresh"
    : "stale";
}
export function coupleDistance(
  a: TrackPoint | null | undefined,
  b: TrackPoint | null | undefined,
  now = Date.now(),
) {
  return a &&
    b &&
    freshness(a, now) === "fresh" &&
    freshness(b, now) === "fresh"
    ? distance(a, b)
    : null;
}
export function positionTime(
  point: TrackPoint | null | undefined,
  now = Date.now(),
) {
  if (!point) return "尚无位置";
  const age = Math.max(0, Math.floor((now - point.capturedAt) / 60000));
  if (age < 1) return "刚刚更新";
  if (age < 60) return `${age} 分钟前${freshness(point,now)==="stale" ? " · 旧位置" : ""}`;
  return `${new Date(point.capturedAt).toLocaleString("zh-CN")} · 旧位置`;
}
