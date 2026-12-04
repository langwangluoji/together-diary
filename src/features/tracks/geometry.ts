import { distance, type StoredPoint } from "./model";
import { sourceSegments } from "./journey";
type Bounds = { south: number; north: number; west: number; east: number };
// Liang-Barsky line/rectangle intersection retains source endpoints at the edge.
function intersects(a: StoredPoint, b: StoredPoint, r: Bounds): boolean {
  if (r.west > r.east)
    return (
      intersects(a, b, { ...r, east: 180 }) ||
      intersects(a, b, { ...r, west: -180 })
    );
  const dx = b.longitude - a.longitude,
    dy = b.latitude - a.latitude;
  let low = 0,
    high = 1;
  const ps = [-dx, dx, -dy, dy],
    qs = [
      a.longitude - r.west,
      r.east - a.longitude,
      a.latitude - r.south,
      r.north - a.latitude,
    ];
  for (let i = 0; i < 4; i++) {
    if (ps[i] === 0) {
      if (qs[i] < 0) return false;
    } else {
      const t = qs[i] / ps[i];
      if (ps[i] < 0) low = Math.max(low, t);
      else high = Math.min(high, t);
      if (low > high) return false;
    }
  }
  return true;
}
export function displaySegments(
  points: StoredPoint[],
  zoom: number,
  bounds?: Bounds,
): StoredPoint[][] {
  const visible: StoredPoint[][] = [];
  const sources: StoredPoint[][] = [];
  for (const original of sourceSegments(points)) {
    let source: StoredPoint[] = [];
    for (const point of original) {
      if (
        !source.length ||
        Math.abs(point.longitude - source[source.length - 1].longitude) > 180
      ) {
        source = [];
        sources.push(source);
      }
      source.push(point);
    }
  }
  for (const source of sources) {
    if (!bounds) {
      visible.push(source);
      continue;
    }
    if (source.length === 1) {
      if (intersects(source[0], source[0], bounds)) visible.push(source);
      continue;
    }
    let run: StoredPoint[] = [];
    for (let i = 1; i < source.length; i++) {
      if (intersects(source[i - 1], source[i], bounds)) {
        if (!run.length) {
          run = [source[i - 1]];
          visible.push(run);
        }
        run.push(source[i]);
      } else run = [];
    }
  }
  const tolerance =
    (156543.03392 /
      2 ** Math.max(0, Math.min(22, Number.isFinite(zoom) ? zoom : 10))) *
    2;
  const simplified = visible.map((run) => {
    if (run.length <= 2) return run;
    const out = [run[0]];
    for (let i = 1; i < run.length - 1; i++)
      if (distance(out[out.length - 1], run[i]) >= tolerance) out.push(run[i]);
    out.push(run[run.length - 1]);
    return out;
  });
  // Allocate a strict global display budget; omitted runs stay omitted, never merged.
  const result: StoredPoint[][] = [];
  let budget = 6000;
  const total = simplified.reduce((s, r) => s + r.length, 0);
  for (const run of simplified) {
    if (budget <= 0) break;
    const count = Math.min(
      budget,
      run.length,
      Math.max(
        run.length === 1 ? 1 : 2,
        Math.floor((6000 * run.length) / Math.max(1, total)),
      ),
    );
    if (count < 2 && run.length > 1) continue;
    result.push(
      count >= run.length
        ? run
        : Array.from(
            { length: count },
            (_, i) => run[Math.round((i * (run.length - 1)) / (count - 1))],
          ),
    );
    budget -= count;
  }
  return result;
}
