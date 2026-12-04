// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { requestPosition } from "../src/features/tracks/location-request";
it("requests a fresh accurate fix and preserves WGS84", async () => {
  const getCurrentPosition = vi.fn((ok) =>
    ok({
      timestamp: Date.now(),
      coords: { latitude: 30, longitude: 104, accuracy: 12 },
    }),
  );
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition },
  });
  const p = await requestPosition();
  expect(p).toMatchObject({
    latitude: 30,
    longitude: 104,
    coordinateSystem: "WGS84",
    source: "browser",
  });
  expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({
    enableHighAccuracy: true,
    maximumAge: 0,
    timeout: 20000,
  });
});
it("explains permission failure instead of leaving the user waiting", async () => {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (_ok: unknown, fail: Function) => fail({ code: 1 }),
    },
  });
  await expect(requestPosition()).rejects.toThrow("权限");
});
