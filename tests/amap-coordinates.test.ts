// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { convertGPS } from "../src/features/tracks/amap";

it("converts GPS in batches of at most 40 without changing stored coordinates", async () => {
  const points = Array.from({ length: 41 }, (_, i) => ({
    longitude: 104 + i / 1000,
    latitude: 30,
  }));
  const original = structuredClone(points);
  const convertFrom = vi.fn((rows, type, done) => {
    expect(type).toBe("gps");
    done("complete", {
      locations: rows.map(([x, y]: number[]) => ({
        getLng: () => x + 0.01,
        getLat: () => y + 0.01,
      })),
    });
  });
  const result = await convertGPS(
    { convertFrom } as unknown as typeof AMap,
    points,
    new AbortController().signal,
  );
  expect(convertFrom.mock.calls.map((c) => c[0].length)).toEqual([40, 1]);
  expect(result[0]).toEqual([104.01, 30.01]);
  expect(points).toEqual(original);
});
it("rejects failed conversion instead of drawing unconverted GPS points", async () => {
  const api = {
    convertFrom: (_a: unknown, _b: unknown, done: Function) =>
      done("error", {}),
  };
  await expect(
    convertGPS(
      api as unknown as typeof AMap,
      [{ longitude: 104, latitude: 30 }],
      new AbortController().signal,
    ),
  ).rejects.toThrow("转换");
});
it("does not send coordinates after cancellation", async () => {
  const abort = new AbortController();
  abort.abort();
  const convertFrom = vi.fn();
  await expect(
    convertGPS(
      { convertFrom } as unknown as typeof AMap,
      [{ longitude: 104, latitude: 30 }],
      abort.signal,
    ),
  ).rejects.toThrow();
  expect(convertFrom).not.toHaveBeenCalled();
});
