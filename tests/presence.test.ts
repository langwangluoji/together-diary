import { expect, it } from "vitest";
import {
  freshness,
  coupleDistance,
  latestPoint,
  positionTime,
} from "../src/features/tracks/presence";
import type { TrackPoint } from "../src/features/tracks/model";
const now = 1800000000000;
const p = {
  id: "a",
  segmentId: "x",
  source: "android",
  coordinateSystem: "WGS84",
  latitude: 0,
  longitude: 0,
  accuracy: 10,
  capturedAt: now,
} as TrackPoint;
it("does not call stale or future positions live and does not infer current distance from them", () => {
  expect(freshness(p, now)).toBe("fresh");
  expect(freshness({ ...p, capturedAt: now - 300001 }, now)).toBe("stale");
  expect(freshness({ ...p, capturedAt: now + 120001 }, now)).toBe("stale");
  expect(freshness(null, now)).toBe("missing");
  expect(coupleDistance(p, { ...p, longitude: 1 }, now)).toBeCloseTo(111195, 0);
  expect(coupleDistance(p, { ...p, capturedAt: now - 300001 }, now)).toBeNull();
  expect(
    latestPoint([
      { ...p, capturedAt: now - 2 },
      p,
      { ...p, capturedAt: now - 1 },
    ])?.capturedAt,
  ).toBe(now);
});

it("labels a five-minute-old fix consistently",()=>{expect(positionTime({...p,capturedAt:now-301000},now)).toContain("旧位置");});
