import { it, expect } from "vitest";
import { parseBackup, makeRecord, assertCouponReady } from "../src/lib/model";
import { forEachSync, readPages } from "../src/lib/sync";
it.each([
  { content: {} },
  { tags: [] },
  { days: {} },
  { date: 42 },
  { annual: "yes" },
  { media: [{ id: "bad" }] },
])("rejects malformed UI fields before storing %j", (payload) => {
  const r = makeRecord(
    "diary",
    { title: "safe", ...payload } as never,
    crypto.randomUUID(),
    null,
    "private",
  );
  expect(() =>
    parseBackup(
      JSON.stringify({
        format: "together-diary",
        version: 1,
        records: [r],
        blobs: [],
      }),
    ),
  ).toThrow();
});
it("one rejected mutation does not block later records", async () => {
  const processed: number[] = [];
  const errors = await forEachSync([1, 2, 3], async (n) => {
    if (n === 1) throw new Error("rejected");
    processed.push(n);
  });
  expect(processed).toEqual([2, 3]);
  expect(errors).toEqual(["rejected"]);
});
it("coupon action is blocked for unsynced changes", () => {
  const r = makeRecord("coupon", { title: "gift" }, "a", null, "private");
  expect(() => assertCouponReady(r)).toThrow();
  expect(() => assertCouponReady({ ...r, pending: false })).not.toThrow();
  expect(() =>
    assertCouponReady({
      ...r,
      pending: false,
      deleted_at: new Date().toISOString(),
    }),
  ).toThrow();
});
it("cursor pagination does not skip records when an earlier row disappears", async () => {
  let rows = ["01", "02", "03", "04", "05"];
  const result = await readPages(async (after) => {
    if (after) rows = rows.filter((id) => id !== "01");
    return rows
      .filter((id) => !after || id > after)
      .slice(0, 2)
      .map((id) => ({ id }));
  }, 2);
  expect(result.map((r) => r.id)).toEqual(["01", "02", "03", "04", "05"]);
});
