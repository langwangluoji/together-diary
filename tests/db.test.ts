import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import {
  putLocal,
  getRecords,
  saveBlob,
  getBlob,
  commitSync,
} from "../src/lib/db";
import { makeRecord } from "../src/lib/model";
it("isolates records between accounts", async () => {
  const r = makeRecord("diary", { title: "private" }, "a", null, "private");
  await putLocal("a", r);
  expect((await getRecords("a"))[0].payload.title).toBe("private");
  expect(await getRecords("b")).toEqual([]);
});
it("stores photo bytes without localStorage quota", async () => {
  const b = new Blob(["image"], { type: "image/jpeg" });
  await saveBlob("a", "image1", b);
  expect((await getBlob("a", "image1"))?.size).toBe(5);
  expect(await getBlob("b", "image1")).toBeUndefined();
});
it("does not lose edit made while upload is in flight", async () => {
  const r = makeRecord("diary", { title: "first" }, "c", null, "private");
  await putLocal("c", r);
  const edited = { ...r, payload: { title: "second" }, editId: "new-edit" };
  await putLocal("c", edited);
  await commitSync("c", r, { ...r, version: 1 });
  const current = (await getRecords("c"))[0];
  expect(current.payload.title).toBe("second");
  expect(current.pending).toBe(true);
  expect(current.baseVersion).toBe(1);
});
