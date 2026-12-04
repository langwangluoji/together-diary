// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import {
  putPoints,
  listPoints,
  nextBatch,
  completeBatch,
} from "../src/features/tracks/db";
const p = {
  id: "one",
  capturedAt: 1000,
  latitude: 30,
  longitude: 104,
  accuracy: 10,
  segmentId: "a",
  source: "browser" as const,
  coordinateSystem: "WGS84" as const,
};
it("isolates accounts and owners, deduplicates native imports, keeps retry batch stable", async () => {
  await putPoints("a", "a", [p], true);
  await putPoints("a", "a", [p], true);
  expect(await listPoints("b")).toHaveLength(0);
  expect(await listPoints("a")).toHaveLength(1);
  const batch = await nextBatch("a", "a");
  expect(batch?.points).toHaveLength(1);
  await putPoints("a", "a", [{ ...p, id: "two" }], true);
  expect((await nextBatch("a", "a"))?.id).toBe(batch!.id);
  expect((await nextBatch("a", "a"))?.points).toHaveLength(1);
  await completeBatch("a", "a", batch!.id);
  expect((await nextBatch("a", "a"))?.points[0].id).toBe("two");
  await putPoints("a", "partner", [p], false);
  expect(await listPoints("a")).toHaveLength(3);
});
it("validates whole import before persisting any point", async () => {
  await expect(
    putPoints("c", "c", [p, { ...p, id: "bad", latitude: 999 }], true),
  ).rejects.toThrow();
  expect(await listPoints("c")).toHaveLength(0);
});
import { prepareBatch } from "../src/features/tracks/db";
it("concurrent tabs persist one immutable encryption envelope for each batch", async () => {
  await putPoints(
    "parallel",
    "parallel",
    [{ ...p, id: "parallel-point" }],
    true,
  );
  const b = (await nextBatch("parallel", "parallel"))!;
  const [first, second] = await Promise.all([
    prepareBatch("parallel", "parallel", b.id, { ciphertext: "a" }),
    prepareBatch("parallel", "parallel", b.id, { ciphertext: "b" }),
  ]);
  expect(first).toEqual(second);
  expect((await nextBatch("parallel", "parallel"))!.prepared).toEqual(first);
});
