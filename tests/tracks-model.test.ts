import { describe, it, expect } from "vitest";
import {
  validatePoint,
  splitSegments,
  trackDistance,
  selectPoints,
} from "../src/features/tracks/model";
const point = (id: string, time = 1000) => ({
  id,
  capturedAt: time,
  latitude: 30,
  longitude: 104,
  accuracy: 10,
  segmentId: "a",
  source: "browser" as const,
  coordinateSystem: "WGS84" as const,
});
describe("track geometry", () => {
  it("rejects invalid coordinates, timestamps and uncertainty", () => {
    for (const change of [
      { latitude: 91 },
      { longitude: NaN },
      { accuracy: -1 },
      { capturedAt: Infinity },
      { coordinateSystem: "GCJ02" },
      { id: "" },
    ])
      expect(() => validatePoint({ ...point("one"), ...change })).toThrow();
  });
  it("preserves no fictional line across outages or explicit stops", () => {
    const p = [
      point("a", 1000),
      point("b", 2000),
      point("c", 800000),
      { ...point("d", 801000), segmentId: "b" },
    ];
    expect(splitSegments(p).map((x) => x.length)).toEqual([2, 1, 1]);
  });
  it("distance omits gaps and is nonzero for a real nearby step", () => {
    expect(
      trackDistance([point("a"), { ...point("b", 2000), longitude: 104.001 }]),
    ).toBeGreaterThan(90);
    expect(
      trackDistance([point("a"), { ...point("b", 800000), longitude: 105 }]),
    ).toBe(0);
  });
  it("filters a day in local timezone and returns chronological points", () => {
    const time = new Date(2026, 11, 4, 12).getTime();
    expect(
      selectPoints(
        [point("b", time + 1), point("a", time), point("x", time - 86400000)],
        "2026-12-04",
      ).map((p) => p.id),
    ).toEqual(["a", "b"]);
  });
});
