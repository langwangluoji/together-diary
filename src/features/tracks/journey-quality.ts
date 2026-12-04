import { distance, type StoredPoint } from "./model";
import type { JourneyEvent } from "./journey";

/** Derive a quieter estimate without changing any stored coordinates. Small
 * displacements accumulate from an anchor so slow walking remains visible. */
export function estimatedDistance(points: StoredPoint[]): number {
  if (points.length < 2) return 0;
  let anchor = points[0], meters = 0;
  for (const point of points.slice(1)) {
    const threshold = Math.max(5, Math.min(30, Math.hypot(anchor.accuracy, point.accuracy)));
    const step = distance(anchor, point);
    if (step >= threshold) { meters += step; anchor = point; }
  }
  return meters;
}
export function isObservation(event: JourneyEvent): boolean {
  return event.kind === "move" && (event.points.length < 2 || event.distance < 30);
}

/** Remove only one isolated coarse fix bracketed by precise fixes at the same
 * place within two minutes. Unknown intervals and recording restarts remain. */
export function cleanJourneyPoints(points: StoredPoint[]): StoredPoint[] {
  const owners = new Map<string, StoredPoint[]>();
  for (const point of points) {
    const group = owners.get(point.ownerId) || [];
    group.push(point); owners.set(point.ownerId, group);
  }
  const result: StoredPoint[] = [];
  const precise = (p: StoredPoint) => Number.isFinite(p.accuracy) && p.accuracy > 0 && p.accuracy <= 30
    && Number.isFinite(p.latitude) && Math.abs(p.latitude) <= 90 && Number.isFinite(p.longitude) && Math.abs(p.longitude) <= 180;
  for (const group of owners.values()) {
    group.sort((a,b) => a.capturedAt-b.capturedAt || a.id.localeCompare(b.id));
    group.forEach((point,i) => {
      const before=group[i-1], after=group[i+1];
      if (before && after && point.accuracy > 50 && point.accuracy <= 500
        && precise(before) && precise(after)
        && before.segmentId === point.segmentId && after.segmentId === point.segmentId
        && point.capturedAt > before.capturedAt && after.capturedAt > point.capturedAt
        && after.capturedAt-before.capturedAt <= 120000
        && distance(before,after) <= Math.max(20,before.accuracy+after.accuracy)
        && distance(before,point) > 80) return;
      result.push(point);
    });
  }
  return result;
}
