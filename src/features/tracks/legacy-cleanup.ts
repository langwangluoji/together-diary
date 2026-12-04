import { openDB } from "idb";
import { call } from "../../lib/cloud";
import { ownKey } from "../relay/account-keys";
import { decryptRelay, listRelay } from "../relay/client";
import type { RelayItem, RelayMetadata } from "../relay/client";
import { validatePoint } from "./model";
import type { TrackPoint, StoredPoint } from "./model";

type Classification = { kind: "current" | "legacy"; points: TrackPoint[] } | { kind: "unknown"; points: [] };
function points(payload: unknown): TrackPoint[] {
  const p = payload as { format?: string; version?: number; points?: unknown[] };
  if (p?.format !== "together-tracks" || p.version !== 1 || !Array.isArray(p.points)) throw Error("轨迹格式无效");
  return p.points.map(validatePoint);
}
// Only successful authenticated decryption is evidence of a key's provenance.
export async function classifyTrack(item: RelayItem, current: string, legacy: string[]): Promise<Classification> {
  try { return { kind: "current", points: points(await decryptRelay(item, current)) }; } catch { /* Try known historical keys. */ }
  for (const key of new Set(legacy.filter(k => k !== current))) {
    try { return { kind: "legacy", points: points(await decryptRelay(item, key)) }; } catch { /* Unknown remains untouched. */ }
  }
  return { kind: "unknown", points: [] };
}

export async function removeLegacyLocalPoints(ns: string, actor: string, oldIds: Set<string>, protectedIds: Set<string>) {
  const db = await openDB("together-diary-tracks");
  try {
    if (!db.objectStoreNames.contains("points") || !db.objectStoreNames.contains("batches")) return 0;
    const tx = db.transaction(["points", "batches"], "readwrite");
    const batch = await tx.objectStore("batches").get([ns, actor]);
    const preserve = new Set([...protectedIds, ...(batch?.points ?? []).map((p: TrackPoint) => p.id)]);
    let removed = 0;
    for (const row of await tx.objectStore("points").index("namespace").getAll(ns) as StoredPoint[]) {
      if (row.ownerId === actor && !row.pending && oldIds.has(row.id) && !preserve.has(row.id)) {
        await tx.objectStore("points").delete([ns, actor, row.id]); removed++;
      }
    }
    await tx.done;
    return removed;
  } finally { db.close(); }
}

/** Call only from an explicit, logged-in owner's cleanup action; pause UI synchronization while it runs. */
export async function cleanupLegacyTracks(ns: string, actor: string) {
  if (!ns || !actor) throw Error("请先登录本人账号");
  const current = await ownKey(actor, "track");
  const legacy = await call<string[]>("relay_legacy_keys", { p_owner: actor, p_kind: "track", p_actor: actor });
  const inventory = (await listRelay("track")).filter(row => row.owner_id === actor);
  const targets: RelayMetadata[] = [], oldIds = new Set<string>(), protectedIds = new Set<string>();
  let unknown = 0;
  for (const row of inventory) {
    const [item] = await call<RelayItem[]>("relay_get", { p_item: row.id });
    if (!item || item.owner_id !== actor || item.kind !== "track" || item.sha256 !== row.sha256) throw Error("轨迹清单已变化，请重新检查");
    const result = await classifyTrack(item, current, legacy);
    if (result.kind === "unknown") unknown++;
    else if (result.kind === "current") result.points.forEach(p => protectedIds.add(p.id));
    else { targets.push(row); result.points.forEach(p => oldIds.add(p.id)); }
  }
  if (!targets.length) return { removed: 0, localRemoved: 0, unknown, localPreserved: true };
  const identity = (r: RelayMetadata) => ({ id: r.id, sha256: r.sha256 });
  const result = await call<{ removed: number; local_safe: boolean }>("relay_cleanup_legacy_tracks", {
    p_actor: actor, p_targets: targets.map(identity), p_inventory: inventory.map(identity),
  });
  // Missing archived envelopes or unknown keys can hide overlapping current IDs.
  const localPreserved = !result.local_safe || unknown > 0;
  const localRemoved = localPreserved ? 0 : await removeLegacyLocalPoints(ns, actor, oldIds, protectedIds);
  return { removed: result.removed, localRemoved, unknown, localPreserved };
}
