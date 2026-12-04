import { cleanJourneyPoints, estimatedDistance } from "./journey-quality";
import { distance, type StoredPoint } from "./model";

export type TransportMode = "unknown" | "walking" | "cycling" | "driving";
export const modeLabels: Record<TransportMode, string> = {
  unknown: "待确认",
  walking: "步行",
  cycling: "骑行",
  driving: "驾车",
};
export type JourneyEvent = {
  id: string;
  ownerId: string;
  kind: "stay" | "move" | "gap";
  start: number;
  end: number;
  latitude: number;
  longitude: number;
  distance: number;
  mode: TransportMode;
  points: StoredPoint[];
};
const GAP = 600000;
const ordered = (points: StoredPoint[]) =>
  [...points].sort(
    (a, b) => a.capturedAt - b.capturedAt || a.id.localeCompare(b.id),
  );

/** Shared source segmentation. Rejected fixes create a break, never a shortcut. */
export function sourceSegments(points: StoredPoint[]): StoredPoint[][] {
  const owners = new Map<string, StoredPoint[]>();
  for (const p of points) {
    const list = owners.get(p.ownerId) || [];
    list.push(p);
    owners.set(p.ownerId, list);
  }
  const result: StoredPoint[][] = [];
  for (const list of owners.values()) {
    let last: StoredPoint | undefined,
      run: StoredPoint[] = [];
    for (const p of ordered(list)) {
      if (
        !Number.isFinite(p.capturedAt) ||
        !Number.isFinite(p.latitude) ||
        Math.abs(p.latitude) > 90 ||
        !Number.isFinite(p.longitude) ||
        Math.abs(p.longitude) > 180 ||
        !Number.isFinite(p.accuracy) ||
        p.accuracy < 0 ||
        p.accuracy > 150
      ) {
        last = undefined;
        run = [];
        continue;
      }
      const dt = last ? p.capturedAt - last.capturedAt : 0;
      if (
        last &&
        p.segmentId === last.segmentId &&
        dt <= GAP &&
        (dt <= 0
          ? distance(last, p) > 80
          : distance(last, p) > Math.max(200, (dt / 1000) * 90))
      ) {
        last = undefined;
        run = [];
        continue;
      }
      // Duplicate timestamps carry no evidence of duration or movement.
      if (last && last.segmentId === p.segmentId && dt === 0) continue;
      if (!last || last.segmentId !== p.segmentId || dt > GAP) {
        run = [];
        result.push(run);
      }
      run.push(p);
      last = p;
    }
  }
  return result;
}

/** Circular longitude keeps ±180° neighbors together. Antipodal cancellation
 * has no unique mean; use the first stable source anchor in that case. */
function meanLongitude(points: { longitude: number }[]): number {
  let sin = 0, cos = 0;
  for (const point of points) {
    const radians = point.longitude * Math.PI / 180;
    sin += Math.sin(radians);
    cos += Math.cos(radians);
  }
  return Math.hypot(sin, cos) <= points.length * 1e-12
    ? points[0].longitude : Math.atan2(sin, cos) * 180 / Math.PI;
}
function event(points: StoredPoint[], kind: "stay" | "move"): JourneyEvent {
  const first = points[0],
    last = points[points.length - 1];
  const meters =
    kind === "stay"
      ? 0
      : estimatedDistance(points);
  const speed =
    meters / Math.max(1, (last.capturedAt - first.capturedAt) / 1000);
  return {
    id: `${first.ownerId}:${first.id}:${kind}`,
    ownerId: first.ownerId,
    kind,
    start: first.capturedAt,
    end: last.capturedAt,
    latitude: points.reduce((s, p) => s + p.latitude, 0) / points.length,
    longitude: meanLongitude(points),
    distance: meters,
    mode:
      kind === "stay" ||
      meters < 100 ||
      last.capturedAt - first.capturedAt < 60000
        ? "unknown"
        : speed <= 2.2
          ? "walking"
          : speed <= 7
            ? "cycling"
            : "driving",
    points,
  };
}
/** A hierarchy of enclosing balls skips whole stationary ranges during anchor search. */
function staySearch(run: StoredPoint[]) {
  type Node = {
    lo: number;
    hi: number;
    center: StoredPoint;
    radius: number;
    left?: Node;
    right?: Node;
  };
  const build = (lo: number, hi: number): Node => {
    if (hi - lo === 1) return { lo, hi, center: run[lo], radius: 0 };
    const mid = (lo + hi) >>> 1,
      left = build(lo, mid),
      right = build(mid, hi);
    const center = {
      ...left.center,
      latitude: (left.center.latitude + right.center.latitude) / 2,
      longitude: meanLongitude([left.center, right.center]),
    };
    return {
      lo,
      hi,
      center,
      radius: Math.max(
        distance(center, left.center) + left.radius,
        distance(center, right.center) + right.radius,
      ),
      left,
      right,
    };
  };
  const root = build(0, run.length);
  const outside = (node: Node, start: number, anchor: StoredPoint): number => {
    if (node.hi <= start || distance(anchor, node.center) + node.radius <= 80)
      return run.length;
    if (!node.left || !node.right) return node.lo;
    const found = outside(node.left, start, anchor);
    return found < run.length ? found : outside(node.right, start, anchor);
  };
  return (start: number) => outside(root, start + 1, run[start]);
}
/** Nearby short activity between two established stays belongs to one visit.
 * Never combine across a gap, segment restart, or a substantial excursion. */
function mergeNearbyStays(events: JourneyEvent[]): JourneyEvent[] {
  const owners = new Map<string, JourneyEvent[]>();
  for (const e of events) { const rows=owners.get(e.ownerId)||[]; rows.push(e); owners.set(e.ownerId,rows); }
  const output: JourneyEvent[]=[];
  for (const rows of owners.values()) {
    for(let i=0;i<rows.length;i++) {
      const first=rows[i];
      if(first.kind!=="stay") {output.push(first);continue;}
      const combined=[...first.points], ids=new Set(combined.map(p=>p.id));
      let last=first, merged=false;
      while(i+2<rows.length) {
        const move=rows[i+1], next=rows[i+2];
        if(move.kind!=="move" || next.kind!=="stay" || move.end-move.start>120000 || move.distance>150
          || next.start-last.end>120000 || distance(first,next)>60
          || ![...move.points,...next.points].every(p=>p.segmentId===first.points[0].segmentId)
          || !move.points.every(p=>distance(first,p)<=120)) break;
        for(const point of [...move.points,...next.points]) if(!ids.has(point.id)) {combined.push(point);ids.add(point.id);}
        merged=true; last=next; i+=2;
      }
      output.push(merged?event(combined,"stay"):first);
    }
  }
  return output;
}
export function buildJourney(points: StoredPoint[]): JourneyEvent[] {
  const result: JourneyEvent[] = [],
    previous = new Map<string, StoredPoint>();
  for (const run of sourceSegments(cleanJourneyPoints(points))) {
    const first = run[0],
      prior = previous.get(first.ownerId);
    if (prior && first.capturedAt > prior.capturedAt)
      result.push({
        id: `${first.ownerId}:${prior.id}:gap`,
        ownerId: first.ownerId,
        kind: "gap",
        start: prior.capturedAt,
        end: first.capturedAt,
        latitude: prior.latitude,
        longitude: prior.longitude,
        distance: 0,
        mode: "unknown",
        points: [],
      });
    previous.set(first.ownerId, run[run.length - 1]);
    let moveStart = 0,
      i = 0;
    const outside = staySearch(run);
    while (i < run.length) {
      if (run[run.length - 1].capturedAt - run[i].capturedAt < 300000) break;
      const end = outside(i);
      if (run[end - 1].capturedAt - run[i].capturedAt >= 300000) {
        if (i > moveStart)
          result.push(event(run.slice(moveStart, i + 1), "move"));
        result.push(event(run.slice(i, end), "stay"));
        moveStart = end - 1;
        i = end;
      } else i++;
    }
    if (
      moveStart < run.length - 1 ||
      result.length === 0 ||
      previous.get(first.ownerId) === first
    )
      result.push(event(run.slice(moveStart), "move"));
  }
  return mergeNearbyStays(result).sort(
    (a, b) => a.start - b.start || a.ownerId.localeCompare(b.ownerId),
  );
}
export function sharedStays(
  events: JourneyEvent[],
): {
  id: string;
  start: number;
  end: number;
  latitude: number;
  longitude: number;
  owners: string[];
}[] {
  const stays = events
      .filter((e) => e.kind === "stay")
      .sort((a, b) => a.start - b.start),
    active: JourneyEvent[] = [],
    result = [];
  for (const stay of stays) {
    for (let i = active.length - 1; i >= 0; i--)
      if (active[i].end < stay.start + 300000) active.splice(i, 1);
    for (const other of active) {
      const start = Math.max(stay.start, other.start),
        end = Math.min(stay.end, other.end);
      if (
        other.ownerId !== stay.ownerId &&
        end - start >= 300000 &&
        distance(
          {
            ...stay.points[0],
            latitude: stay.latitude,
            longitude: stay.longitude,
          },
          {
            ...other.points[0],
            latitude: other.latitude,
            longitude: other.longitude,
          },
        ) <= 100
      )
        result.push({
          id: `${other.id}|${stay.id}`,
          start,
          end,
          latitude: (stay.latitude + other.latitude) / 2,
          longitude: meanLongitude([other, stay]),
          owners: [other.ownerId, stay.ownerId].sort(),
        });
    }
    active.push(stay);
  }
  return result;
}
export function playbackPoints(
  points: StoredPoint[],
  percent: number,
): StoredPoint[] {
  if (!points.length) return [];
  const sorted = ordered(points),
    fraction =
      Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0)) / 100;
  const cutoff =
    sorted[0].capturedAt +
    (sorted[sorted.length - 1].capturedAt - sorted[0].capturedAt) * fraction;
  return sorted.filter((p) => p.capturedAt <= cutoff);
}
