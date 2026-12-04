import { describe, it, expect } from "vitest";
import {
  footprintRecords,
  periodPoints,
  relatedMemories,
} from "../src/features/tracks/footprint-records";
const row = (id: string, owner_id = "me", payload: any = {}) =>
  ({ id, owner_id, payload, kind: "checkin", deleted_at: null }) as any;
it("accepts only valid footprint annotations and separates corrections from places", () => {
  const result = footprintRecords([
    row("a", "me", {
      category: "footprint-place",
      title: "家",
      latitude: 30,
      longitude: 104,
    }),
    row("b", "me", {
      category: "footprint-place",
      latitude: 999,
      longitude: 104,
    }),
    row("c", "me", {
      category: "footprint-mode",
      eventId: "move",
      mode: "walking",
    }),
  ]);
  expect(result.places.map((x) => x.id)).toEqual(["a"]);
  expect(result.corrections[0].payload.mode).toBe("walking");
});
it("selects local calendar month and year without mutating source", () => {
  const points = [
    { capturedAt: new Date("2026-01-31T23:59:00").getTime() },
    { capturedAt: new Date("2026-02-01T00:01:00").getTime() },
  ] as any;
  expect(periodPoints(points, "2026-02-01", "month")).toEqual([points[1]]);
  expect(periodPoints(points, "2026-01-01", "year")).toHaveLength(2);
});
it("explicitly linked memories win; same-date candidates do not claim a location", () => {
  const rows = [
    {
      ...row("a", "me", { date: "2026-01-01", footprintPlaceId: "place" }),
      kind: "diary",
    },
    { ...row("b", "me", { date: "2026-01-01" }), kind: "photo" },
    { ...row("c", "me", { date: "2026-01-02" }), kind: "diary" },
  ];
  const found = relatedMemories(rows as any, "2026-01-01", "place");
  expect(found.linked.map((r) => r.id)).toEqual(["a"]);
  expect(found.candidates.map((r) => r.id)).toEqual(["b"]);
});
