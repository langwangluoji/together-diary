import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { getRecords, putLocal, mergeRemote } from "../src/lib/db";
import { makeRecord, copyPayload } from "../src/lib/model";
it("remote refresh cannot overwrite a concurrent local edit", async () => {
  const original = makeRecord(
    "diary",
    { title: "cloud" },
    "u",
    null,
    "private",
  );
  original.pending = false;
  original.version = 1;
  original.baseVersion = 1;
  await putLocal("race", original);
  await putLocal("race", {
    ...original,
    payload: { title: "local edit" },
    pending: true,
    editId: "new",
  });
  await mergeRemote("race", original, {
    ...original,
    version: 2,
    payload: { title: "remote edit" },
  });
  expect((await getRecords("race"))[0].payload.title).toBe("local edit");
});
it("remote deletion cannot erase a newly queued local edit", async () => {
  const original = makeRecord(
    "diary",
    { title: "first" },
    "u",
    null,
    "private",
  );
  original.pending = false;
  await putLocal("delete-race", {
    ...original,
    pending: true,
    editId: "changed",
  });
  await mergeRemote("delete-race", original, null);
  expect(await getRecords("delete-race")).toHaveLength(1);
});
it("backup coupon copies restart as unclaimed gifts", () => {
  expect(
    copyPayload("coupon", {
      title: "gift",
      status: "redeemed",
      claimedBy: "old",
    }),
  ).toEqual({ title: "gift", status: "issued" });
});
