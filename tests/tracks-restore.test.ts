import { it, expect } from "vitest";
import { seal } from "../src/features/relay/crypto";
import { restoreTrackArchive } from "../src/features/tracks/restore";
const owner = "11111111-1111-4111-8111-111111111111",
  id = "22222222-2222-4222-8222-222222222222",
  secret = "twelve-characters-for-recovery";
it("recovers encrypted track archive without cloud object and rejects wrong owner", async () => {
  const point = {
    id: "point",
    capturedAt: 1000,
    latitude: 30,
    longitude: 104,
    accuracy: 10,
    segmentId: "segment",
    source: "android",
    coordinateSystem: "WGS84",
  };
  const envelope = await seal(
    { id, owner_id: owner, kind: "track" },
    { format: "together-tracks", version: 1, points: [point] },
    secret,
  );
  expect(
    await restoreTrackArchive(
      id + ".json",
      JSON.stringify(envelope),
      owner,
      secret,
    ),
  ).toEqual([point]);
  await expect(
    restoreTrackArchive(
      id + ".json",
      JSON.stringify(envelope),
      "other",
      secret,
    ),
  ).rejects.toThrow();
});
