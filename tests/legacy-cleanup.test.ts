// @vitest-environment node
import "fake-indexeddb/auto";
import { it, expect, vi } from "vitest";
vi.mock("../src/lib/cloud", () => ({ call: vi.fn() }));
import { classifyTrack, cleanupLegacyTracks, removeLegacyLocalPoints } from "../src/features/tracks/legacy-cleanup";
import { call } from "../src/lib/cloud";
import { prepareRelay } from "../src/features/relay/client";
import { putPoints, listPoints, nextBatch } from "../src/features/tracks/db";
const p = { id: "old", capturedAt: 1000, latitude: 30, longitude: 104, accuracy: 10, segmentId: "a", source: "browser" as const, coordinateSystem: "WGS84" as const };
const current = "current account key 123456", old = "historical password 123456";
it("classifies only successful key authentication, preserving current and unknown envelopes", async () => {
  const make = async (key: string) => ({ ...await prepareRelay("owner", "track", { format: "together-tracks", version: 1, points: [p] }, key), created_at: "2026-12-04" });
  expect((await classifyTrack(await make(current), current, [current, old])).kind).toBe("current");
  expect((await classifyTrack(await make(old), current, [old])).kind).toBe("legacy");
  expect((await classifyTrack(await make("unknown password 123"), current, [old])).kind).toBe("unknown");
  const damaged = await make(old); damaged.sha256 = "0".repeat(64);
  expect((await classifyTrack(damaged, current, [old])).kind).toBe("unknown");
});
it("removes exact owner IDs while preserving overlap, pending, batches, other namespaces and partners", async () => {
  const ns = "cleanup-test", actor = "owner";
  await putPoints(ns, actor, [p, { ...p, id: "overlap" }], false);
  await putPoints(ns, actor, [{ ...p, id: "pending" }], true);
  await nextBatch(ns, actor);
  await putPoints(ns, "partner", [p], false);
  await putPoints("elsewhere", actor, [p], false);
  expect(await removeLegacyLocalPoints(ns, actor, new Set(["old", "overlap", "pending"]), new Set(["overlap"]))).toBe(1);
  expect((await listPoints(ns)).map(x => x.ownerId + ":" + x.id).sort()).toEqual(["owner:overlap", "owner:pending", "partner:old"]);
  expect(await listPoints("elsewhere")).toHaveLength(1);
});
it("never selects partner/current/unknown objects and preserves local data when archived protection is incomplete", async () => {
  const actor = "own-workflow", ns = "cleanup-workflow";
  const make = async (owner: string, key: string, id: string) => ({...await prepareRelay(owner,"track",{format:"together-tracks",version:1,points:[{...p,id}]},key),created_at:"2026-12-04",can_receive:false});
  const oldRow = await make(actor,old,"old"), currentRow = await make(actor,current,"current"), partner = await make("partner",old,"partner");
  const inventory = [oldRow,currentRow,partner];
  const requested: string[] = [];
  vi.mocked(call).mockImplementation(async (name, args = {}) => {
    if(name === "relay_account_key") return current;
    if(name === "relay_legacy_keys") return [old];
    if(name === "relay_page") return inventory;
    if(name === "relay_get") { requested.push(args.p_item as string); return inventory.filter(r => r.id === args.p_item); }
    if(name === "relay_cleanup_legacy_tracks") {
      expect(args.p_targets).toEqual([{id:oldRow.id,sha256:oldRow.sha256}]);
      expect(args.p_inventory).toHaveLength(2);
      return {removed:1,local_safe:false};
    }
    throw Error("Unexpected RPC");
  });
  await putPoints(ns,actor,[p],false);
  expect(await cleanupLegacyTracks(ns,actor)).toEqual({removed:1,localRemoved:0,unknown:0,localPreserved:true});
  expect(requested).not.toContain(partner.id);
  expect(await listPoints(ns)).toHaveLength(1);
});
