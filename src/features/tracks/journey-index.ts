import { buildJourney, type JourneyEvent } from "./journey";
import { localDay, type StoredPoint } from "./model";

export type JourneyIndexOptions = { maxGroups?: number; maxPoints?: number };
type CachedDay = { fingerprint: string; events: JourneyEvent[] };

/** Per-space, owner/local-day derived cache, shared by day/month/year views.
 * update receives the complete currently authorized source set. Missing days are
 * evicted immediately. Day boundaries intentionally delimit derived journeys.
 * Point objects are never copied; retained events refer to their source fixes.
 */
export class JourneyIndex {
  private cache = new Map<string, CachedDay>();
  private readonly maxGroups: number;
  private readonly maxPoints: number;

  constructor(options: JourneyIndexOptions = {}) {
    const limit = (value: number | undefined, fallback: number) =>
      value === undefined || !Number.isFinite(value)
        ? fallback
        : Math.max(0, Math.floor(value));
    this.maxGroups = limit(options.maxGroups, 800);
    this.maxPoints = limit(options.maxPoints, 200000);
  }

  update(points: StoredPoint[]): JourneyEvent[] {
    const groups = new Map<string, { day: string; points: StoredPoint[] }>();
    for (const point of points) {
      const day = localDay(point.capturedAt);
      const key = JSON.stringify([point.ns, point.ownerId, day]);
      let group = groups.get(key);
      if (!group) {
        group = { day, points: [] };
        groups.set(key, group);
      }
      group.points.push(point);
    }
    const next = new Map<string, CachedDay>();
    const result: JourneyEvent[] = [];
    let retainedPoints = 0;
    // Prefer retaining recent days when the configured cache budget is reached.
    for (const [key, group] of [...groups].sort((a, b) =>
      b[1].day.localeCompare(a[1].day),
    )) {
      group.points.sort(
        (a, b) => a.capturedAt - b.capturedAt || a.id.localeCompare(b.id),
      );
      // Exact canonical fingerprint avoids hash collisions and catches in-place
      // source edits as well as same-count replacement, including rejected fixes.
      const fingerprint = JSON.stringify(
        group.points.map((p) => [
          p.id,
          p.capturedAt,
          p.latitude,
          p.longitude,
          p.accuracy,
          p.segmentId,
        ]),
      );
      const old = this.cache.get(key);
      const cached =
        old?.fingerprint === fingerprint
          ? old
          : { fingerprint, events: buildJourney(group.points) };
      for (const event of cached.events) result.push(event);
      if (
        next.size < this.maxGroups &&
        retainedPoints + group.points.length <= this.maxPoints
      ) {
        next.set(key, cached);
        retainedPoints += group.points.length;
      }
    }
    // Replacing the map also drops revoked owners and days removed from source.
    this.cache = next;
    return result.sort(
      (a, b) =>
        a.start - b.start ||
        a.ownerId.localeCompare(b.ownerId) ||
        a.id.localeCompare(b.id),
    );
  }
}
