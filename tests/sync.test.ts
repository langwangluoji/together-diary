import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import {
  getRecords,
  putLocal,
  mergeRemote,
  revokeForeignRecord,
  saveBlob,
  getBlob,
} from "../src/lib/db";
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
it("removes inaccessible partner photo bytes without deleting own draft photos", async () => {
  const ns = "photo-reader";
  const partner = {
    id: "partner-photo",
    path: "partner/photo.jpg",
    name: "photo",
    mime: "image/jpeg",
  };
  const own = {
    id: "own-draft",
    path: ns + "/draft.jpg",
    name: "draft",
    mime: "image/jpeg",
  };
  const r = {
    ...makeRecord(
      "photo",
      { title: "shared", media: [partner] },
      "partner",
      "space",
      "couple",
    ),
    pending: false,
  };
  await putLocal(ns, r);
  await saveBlob(ns, partner.id, new Blob(["partner"]));
  await saveBlob(ns, own.id, new Blob(["draft"]));
  await mergeRemote(ns, r, null);
  expect(await getBlob(ns, partner.id)).toBeUndefined();
  expect(await getBlob(ns, own.id)).toBeTruthy();
});
it("revokes pending partner content and all its photo bytes", async () => {
  const ns = "revoke-user",
    m = {
      id: "revoked-blob",
      path: "other/photo.jpg",
      name: "photo",
      mime: "image/jpeg",
    },
    r = makeRecord(
      "schedule",
      { title: "partner private after unpair", media: [m] },
      "other",
      "s",
      "couple",
    );
  await putLocal(ns, { ...r, conflict: null });
  await saveBlob(ns, m.id, new Blob(["photo"]));
  await revokeForeignRecord(ns, r);
  expect(await getRecords(ns)).toHaveLength(0);
  expect(await getBlob(ns, m.id)).toBeUndefined();
});
it("removes a partner attachment removed from a still-visible record", async () => {
  const ns = "remove-media",
    m = {
      id: "old-shared-photo",
      path: "other/old.jpg",
      name: "old",
      mime: "image/jpeg",
    },
    r = {
      ...makeRecord(
        "diary",
        { title: "shared", media: [m] },
        "other",
        "s",
        "couple",
      ),
      pending: false,
    };
  await putLocal(ns, r);
  await saveBlob(ns, m.id, new Blob(["photo"]));
  await mergeRemote(ns, r, {
    ...r,
    payload: { title: "shared", media: [] },
    version: 2,
  });
  expect(await getBlob(ns, m.id)).toBeUndefined();
});
