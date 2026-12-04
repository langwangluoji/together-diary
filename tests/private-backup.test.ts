import { it, expect } from "vitest";
import { ownBackupRecords } from "../src/lib/private-backup";
import { makeRecord, toLocal } from "../src/lib/model";
it("relay snapshot includes only authored records and never conflict/sync metadata", () => {
  const own = toLocal(
    makeRecord("diary", { title: "own" }, "a", null, "private"),
  );
  const other = toLocal(
    makeRecord(
      "photo",
      {
        title: "partner",
        media: [
          {
            id: "secret",
            path: "b/secret.jpg",
            name: "secret",
            mime: "image/jpeg",
          },
        ],
      },
      "b",
      null,
      "couple",
    ),
  );
  own.conflict = other;
  const rows = ownBackupRecords([own, other], "a");
  expect(rows).toHaveLength(1);
  expect(rows[0].owner_id).toBe("a");
  expect(rows[0]).not.toHaveProperty("conflict");
  expect(rows[0]).not.toHaveProperty("pending");
  expect(JSON.stringify(rows)).not.toContain("secret");
});
