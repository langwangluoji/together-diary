import type { LocalRecord } from "../../lib/model";
import type { StoredPoint } from "./model";
import { localDay } from "./model";
export type Period = "day" | "month" | "year" | "all";
export function periodPoints(
  points: StoredPoint[],
  day: string,
  period: Period,
) {
  const length = period === "day" ? 10 : period === "month" ? 7 : 4;
  return points
    .filter(
      (p) =>
        period === "all" ||
        localDay(p.capturedAt).slice(0, length) === day.slice(0, length),
    )
    .sort((a, b) => a.capturedAt - b.capturedAt || a.id.localeCompare(b.id));
}
export function footprintRecords(records: LocalRecord[]) {
  const rows = records.filter((r) => r.kind === "checkin" && !r.deleted_at);
  return {
    places: rows.filter(
      (r) =>
        r.payload.category === "footprint-place" &&
        typeof r.payload.title === "string" &&
        typeof r.payload.latitude === "number" &&
        Number.isFinite(r.payload.latitude) &&
        Math.abs(r.payload.latitude) <= 90 &&
        typeof r.payload.longitude === "number" &&
        Number.isFinite(r.payload.longitude) &&
        Math.abs(r.payload.longitude) <= 180,
    ),
    corrections: rows.filter(
      (r) =>
        r.payload.category === "footprint-mode" &&
        typeof r.payload.eventId === "string" &&
        ["unknown", "walking", "cycling", "driving"].includes(
          String(r.payload.mode),
        ),
    ),
  };
}
export function relatedMemories(
  records: LocalRecord[],
  day: string,
  placeId?: string,
) {
  const rows = records.filter(
    (r) => !r.deleted_at && (r.kind === "diary" || r.kind === "photo"),
  );
  return {
    linked: placeId
      ? rows.filter((r) => r.payload.footprintPlaceId === placeId)
      : [],
    candidates: rows.filter(
      (r) =>
        r.payload.date === day &&
        (!placeId || r.payload.footprintPlaceId !== placeId),
    ),
  };
}
