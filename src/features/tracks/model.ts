export type TrackPoint = {
  id: string;
  capturedAt: number;
  latitude: number;
  longitude: number;
  accuracy: number;
  provider?: string;
  receivedAt?: number;
  altitude?: number;
  speed?: number;
  heading?: number;
  segmentId: string;
  source: "android" | "browser";
  coordinateSystem: "WGS84";
};
export type StoredPoint = TrackPoint & {
  ns: string;
  ownerId: string;
  pending: boolean;
};
export function validatePoint(value: unknown): TrackPoint {
  if (!value || typeof value !== "object") throw new Error("轨迹点格式不正确");
  const p = value as TrackPoint;
  if (
    typeof p.id !== "string" ||
    !p.id ||
    p.id.length > 100 ||
    typeof p.segmentId !== "string" ||
    !p.segmentId ||
    p.segmentId.length > 100 ||
    !Number.isSafeInteger(p.capturedAt) ||
    p.capturedAt <= 0 ||
    p.capturedAt > Date.now() + 86400000 ||
    !Number.isFinite(p.latitude) ||
    Math.abs(p.latitude) > 90 ||
    !Number.isFinite(p.longitude) ||
    Math.abs(p.longitude) > 180 ||
    !Number.isFinite(p.accuracy) ||
    p.accuracy < 0 ||
    p.accuracy > 100000 ||
    !["android", "browser"].includes(p.source) ||
    p.coordinateSystem !== "WGS84"
  )
    throw new Error("轨迹坐标、时间或精度不正确");
  for (const field of ["altitude", "speed", "heading"] as const)
    if (p[field] !== undefined && !Number.isFinite(p[field]))
      throw new Error("轨迹附加数据不正确");
  return {
    ...(typeof p.provider === "string" && p.provider.length <= 32 ? {provider:p.provider} : {}),
    ...(Number.isSafeInteger(p.receivedAt) && p.receivedAt! > 0 ? {receivedAt:p.receivedAt} : {}),
    id: p.id,
    capturedAt: p.capturedAt,
    latitude: p.latitude,
    longitude: p.longitude,
    accuracy: p.accuracy,
    segmentId: p.segmentId,
    source: p.source,
    coordinateSystem: p.coordinateSystem,
    ...(p.altitude !== undefined ? { altitude: p.altitude } : {}),
    ...(p.speed !== undefined ? { speed: p.speed } : {}),
    ...(p.heading !== undefined ? { heading: p.heading } : {}),
  };
}
export function localDay(time: number) {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function selectPoints<T extends TrackPoint>(points: T[], day: string) {
  return points
    .filter((p) => !day || localDay(p.capturedAt) === day)
    .sort((a, b) => a.capturedAt - b.capturedAt || a.id.localeCompare(b.id));
}
export function splitSegments<T extends TrackPoint>(points: T[]): T[][] {
  const segments: T[][] = [];
  let last: T | undefined;
  for (const p of points) {
    if (
      !last ||
      p.segmentId !== last.segmentId ||
      p.capturedAt - last.capturedAt > 600000 ||
      p.capturedAt < last.capturedAt
    )
      segments.push([]);
    segments[segments.length - 1].push(p);
    last = p;
  }
  return segments;
}
export function distance(a: Pick<TrackPoint, "latitude" | "longitude">, b: Pick<TrackPoint, "latitude" | "longitude">) {
  const r = Math.PI / 180,
    dlat = (b.latitude - a.latitude) * r,
    dlon = (b.longitude - a.longitude) * r;
  const h =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(a.latitude * r) *
      Math.cos(b.latitude * r) *
      Math.sin(dlon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export function trackDistance(points: TrackPoint[]) {
  return splitSegments(points).reduce(
    (sum, part) =>
      sum + part.reduce((n, p, i) => n + (i ? distance(part[i - 1], p) : 0), 0),
    0,
  );
}
