import { openDB } from "idb";
import { validatePoint } from "./model";
import type { TrackPoint, StoredPoint } from "./model";
const database = openDB("together-diary-tracks", 2, {
  upgrade(db) {
    if (!db.objectStoreNames.contains("points")) {
      const s = db.createObjectStore("points", {
        keyPath: ["ns", "ownerId", "id"],
      });
      s.createIndex("namespace", "ns");
      db.createObjectStore("batches", { keyPath: ["ns", "ownerId"] });
    }
    if (!db.objectStoreNames.contains("received")) {
      const s = db.createObjectStore("received", { keyPath: ["ns", "id"] });
      s.createIndex("namespace", "ns");
    }
  },
});
export type TrackBatch = {
  id: string;
  ns: string;
  ownerId: string;
  points: TrackPoint[];
  prepared?: unknown;
};
export async function putPoints(
  ns: string,
  ownerId: string,
  points: unknown[],
  pending: boolean,
) {
  if (!ns || !ownerId || points.length > 10000)
    throw new Error("轨迹批次过大或账户无效");
  const valid = points.map(validatePoint);
  const db = await database,
    tx = db.transaction("points", "readwrite");
  for (const p of valid) {
    const existing = await tx.store.get([ns, ownerId, p.id]);
    if (!existing) await tx.store.put({ ...p, ns, ownerId, pending });
  }
  await tx.done;
}
export async function listPoints(ns: string): Promise<StoredPoint[]> {
  return (await database).getAllFromIndex("points", "namespace", ns);
}
export async function nextBatch(
  ns: string,
  ownerId: string,
): Promise<TrackBatch | undefined> {
  const db = await database,
    tx = db.transaction(["points", "batches"], "readwrite");
  let batch = await tx.objectStore("batches").get([ns, ownerId]);
  if (!batch) {
    const points = (
      await tx.objectStore("points").index("namespace").getAll(ns)
    )
      .filter((p) => p.ownerId === ownerId && p.pending)
      .sort((a, b) => a.capturedAt - b.capturedAt)
      .slice(0, 256)
      .map(validatePoint);
    if (points.length) {
      batch = { id: crypto.randomUUID(), ns, ownerId, points };
      await tx.objectStore("batches").put(batch);
    }
  }
  await tx.done;
  return batch;
}
export async function prepareBatch(
  ns: string,
  ownerId: string,
  id: string,
  prepared: unknown,
) {
  const db = await database,
    tx = db.transaction("batches", "readwrite"),
    b = await tx.store.get([ns, ownerId]);
  if (b?.id !== id) {
    await tx.done;
    throw new Error("轨迹批次已由其他页面完成，请重试");
  }
  const winner = b.prepared ?? prepared;
  if (!b.prepared) await tx.store.put({ ...b, prepared: winner });
  await tx.done;
  return winner;
}
export async function completeBatch(ns: string, ownerId: string, id: string) {
  const db = await database,
    tx = db.transaction(["points", "batches"], "readwrite"),
    b = await tx.objectStore("batches").get([ns, ownerId]);
  if (b?.id === id) {
    for (const p of b.points) {
      const row = await tx.objectStore("points").get([ns, ownerId, p.id]);
      if (row) await tx.objectStore("points").put({ ...row, pending: false });
    }
    await tx.objectStore("batches").delete([ns, ownerId]);
  }
  await tx.done;
}
export async function forgetPartner(ns: string, ownerId: string) {
  const db = await database,
    tx = db.transaction(["points", "received"], "readwrite");
  for (const row of await tx
    .objectStore("points")
    .index("namespace")
    .getAll(ns))
    if (row.ownerId === ownerId)
      await tx.objectStore("points").delete([ns, ownerId, row.id]);
  for (const row of await tx
    .objectStore("received")
    .index("namespace")
    .getAll(ns))
    if (row.ownerId === ownerId)
      await tx.objectStore("received").delete([ns, row.id]);
  await tx.done;
}

export async function hasReceived(ns: string, id: string, sha256: string) {
  return (await (await database).get("received", [ns, id]))?.sha256 === sha256;
}
export async function receiptNeeded(ns: string, id: string, sha256: string) {
  const row = await (await database).get("received", [ns, id]);
  return row?.sha256 !== sha256 || row?.acknowledged !== true;
}
export async function markReceived(
  ns: string,
  ownerId: string,
  id: string,
  sha256: string,
  acknowledged = false,
) {
  await (
    await database
  ).put("received", { ns, ownerId, id, sha256, acknowledged });
}
