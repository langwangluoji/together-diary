import { openDB } from "idb";
import type { LocalRecord, RecordItem } from "./model";
import { toLocal } from "./model";
const db = openDB("together-diary-v1", 1, {
  upgrade(d) {
    d.createObjectStore("records", { keyPath: "key" });
    d.createObjectStore("blobs", { keyPath: "key" });
    d.createObjectStore("meta");
  },
});
const key = (ns: string, id: string) => `${ns}:${id}`;
export async function getRecords(ns: string): Promise<LocalRecord[]> {
  return (await (await db).getAll("records"))
    .filter((v) => v.ns === ns)
    .map((v) => v.value);
}
export async function putLocal(ns: string, value: LocalRecord) {
  await (await db).put("records", { key: key(ns, value.id), ns, value });
}
// Compare and update in one IDB transaction: network acknowledgements may
// advance versions, but another editor/remote payload must never be overwritten.
export async function saveEdit(ns: string, next: LocalRecord, expected?: LocalRecord) {
  const tx = (await db).transaction('records', 'readwrite');
  const stored = await tx.store.get(key(ns, next.id));
  const current: LocalRecord | undefined = stored?.value;
  const shape = (r: LocalRecord) => JSON.stringify([r.payload, r.visibility, r.space_id, r.deleted_at],
    (_key, v) => v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  if (current?.conflict !== undefined || (current && (!expected || shape(current) !== shape(expected))) ||
      (!current && expected && (expected.baseVersion > 0 || !expected.pending))) {
    await tx.done;
    throw new Error('这条内容已在其他位置修改或存在同步冲突。草稿已保留，请关闭编辑器并核对最新内容。');
  }
  const value = current ? {...next, version:current.version, baseVersion:current.baseVersion} : next;
  await tx.store.put({key:key(ns,value.id), ns, value});
  await tx.done;
  return value;
}
export async function putMany(ns: string, values: LocalRecord[]) {
  const tx = (await db).transaction("records", "readwrite");
  for (const value of values)
    await tx.store.put({ key: key(ns, value.id), ns, value });
  await tx.done;
}
export async function dropRecord(ns: string, id: string) {
  await (await db).delete("records", key(ns, id));
}
export async function saveBlob(ns: string, id: string, blob: Blob) {
  await (await db).put("blobs", { key: key(ns, id), ns, id, blob });
}
export async function getBlob(
  ns: string,
  id: string,
): Promise<Blob | undefined> {
  return (await (await db).get("blobs", key(ns, id)))?.blob;
}
export async function allBlobs(
  ns: string,
): Promise<{ id: string; blob: Blob }[]> {
  return (await (await db).getAll("blobs"))
    .filter((v) => v.ns === ns)
    .map((v) => ({ id: v.id, blob: v.blob }));
}
export async function setMeta(ns: string, id: string, value: unknown) {
  await (await db).put("meta", value, key(ns, id));
}
export async function getMeta<T>(
  ns: string,
  id: string,
): Promise<T | undefined> {
  return (await db).get("meta", key(ns, id));
}
export async function commitSync(
  ns: string,
  sent: LocalRecord,
  remote: RecordItem,
) {
  const tx = (await db).transaction("records", "readwrite");
  const saved = await tx.store.get(key(ns, sent.id));
  if (saved) {
    const current: LocalRecord = saved.value;
    const value =
      current.editId === sent.editId
        ? toLocal(remote)
        : {
            ...current,
            version: remote.version,
            baseVersion: remote.version,
            pending: true,
          };
    await tx.store.put({ ...saved, value });
  }
  await tx.done;
}
export async function markConflict(
  ns: string,
  sent: LocalRecord,
  remote: RecordItem | null,
) {
  const tx = (await db).transaction("records", "readwrite");
  const saved = await tx.store.get(key(ns, sent.id));
  if (saved)
    await tx.store.put({
      ...saved,
      value: { ...saved.value, conflict: remote },
    });
  await tx.done;
}
export async function clearNamespace(ns: string) {
  const d = await db;
  for (const name of ["records", "blobs"] as const) {
    const tx = d.transaction(name, "readwrite");
    for (const row of await tx.store.getAll())
      if (row.ns === ns) await tx.store.delete(row.key);
    await tx.done;
  }
  const tx = d.transaction("meta", "readwrite");
  for (const k of await tx.store.getAllKeys())
    if (String(k).startsWith(ns + ":")) await tx.store.delete(k);
  await tx.done;
}
export async function pruneMedia(ns: string) {
  const ids = new Set(
    (await getRecords(ns))
      .flatMap((r) => r.payload.media || [])
      .map((m) => m.id),
  );
  const tx = (await db).transaction("blobs", "readwrite");
  for (const row of await tx.store.getAll())
    if (row.ns === ns && !ids.has(row.id)) await tx.store.delete(row.key);
  await tx.done;
}
export async function mergeRemote(
  ns: string,
  snapshot: LocalRecord,
  remote: RecordItem | null,
) {
  const tx = (await db).transaction(["records", "blobs"], "readwrite");
  const records = tx.objectStore("records"),
    blobs = tx.objectStore("blobs");
  const saved = await records.get(key(ns, snapshot.id));
  if (saved && !saved.value.pending && saved.value.editId === snapshot.editId) {
    if (remote) await records.put({ ...saved, value: toLocal(remote) });
    else await records.delete(key(ns, snapshot.id));
    const candidates = (snapshot.payload.media || []).filter(
      (m) =>
        !m.path.startsWith(ns + "/") &&
        !remote?.payload.media?.some((next) => next.id === m.id),
    );
    if (candidates.length) {
      const retained = new Set(
        (await records.getAll())
          .filter((v) => v.ns === ns)
          .flatMap((v) => (v.value as LocalRecord).payload.media || [])
          .map((m) => m.id),
      );
      for (const m of candidates)
        if (!retained.has(m.id)) await blobs.delete(key(ns, m.id));
    }
  }
  await tx.done;
}
export async function revokeForeignRecord(ns: string, snapshot: LocalRecord) {
  const tx = (await db).transaction(["records", "blobs"], "readwrite");
  const records = tx.objectStore("records"),
    blobs = tx.objectStore("blobs");
  const saved = await records.get(key(ns, snapshot.id));
  if (saved && saved.value.owner_id !== ns) {
    await records.delete(key(ns, snapshot.id));
    const retained = new Set(
      (await records.getAll())
        .filter((v) => v.ns === ns)
        .flatMap((v) => (v.value as LocalRecord).payload.media || [])
        .map((m) => m.id),
    );
    for (const m of [
      ...(saved.value.payload.media || []),
      ...(saved.value.conflict?.payload.media || []),
    ])
      if (!m.path.startsWith(ns + "/") && !retained.has(m.id))
        await blobs.delete(key(ns, m.id));
  }
  await tx.done;
}
export async function insertRemoteIfAbsent(ns: string, remote: RecordItem) {
  const tx = (await db).transaction("records", "readwrite");
  if (!(await tx.store.get(key(ns, remote.id))))
    await tx.store.put({ key: key(ns, remote.id), ns, value: toLocal(remote) });
  await tx.done;
}
export async function cacheAccessibleMedia(ns: string, id: string, blob: Blob) {
  const tx = (await db).transaction(["records", "blobs"], "readwrite");
  const visible = (await tx.objectStore("records").getAll()).some(
    (row) =>
      row.ns === ns &&
      !row.value.deleted_at &&
      row.value.payload.media?.some((m: { id: string }) => m.id === id),
  );
  if (visible)
    await tx.objectStore("blobs").put({ key: key(ns, id), ns, id, blob });
  await tx.done;
  return visible;
}
