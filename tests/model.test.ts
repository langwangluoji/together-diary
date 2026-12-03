import { describe, it, expect } from "vitest";
import {
  dayDistance,
  validDay,
  decideSync,
  parseBackup,
  canEdit,
  couponAction,
} from "../src/lib/model";

describe("calendar dates", () => {
  it("keeps calendar dates across DST and leap years", () => {
    expect(dayDistance("2024-02-28", "2024-03-01")).toBe(2);
    expect(dayDistance("2026-03-08", "2026-03-09")).toBe(1);
  });
  it("rejects impossible days", () => {
    expect(validDay("2026-02-30")).toBe(false);
    expect(validDay("2024-02-29")).toBe(true);
  });
});
describe("sync decisions", () => {
  it("preserves pending edit when cloud version changes", () =>
    expect(
      decideSync({ pending: true, baseVersion: 2, version: 2 }, { version: 3 }),
    ).toBe("conflict"));
  it("uploads a pending edit based on current version", () =>
    expect(
      decideSync({ pending: true, baseVersion: 2, version: 2 }, { version: 2 }),
    ).toBe("push"));
  it("pulls remote deletion when no pending edit", () =>
    expect(
      decideSync(
        { pending: false, baseVersion: 2, version: 2 },
        { version: 3 },
      ),
    ).toBe("pull"));
  it("never resurrects a missing server row as an update", () =>
    expect(
      decideSync({ pending: true, baseVersion: 2, version: 2 }, null),
    ).toBe("conflict"));
});
describe("import trust boundary", () => {
  it("rejects unrelated JSON", () =>
    expect(() => parseBackup('{"hello":"world"}')).toThrow());
  it("rejects invalid record kind", () =>
    expect(() =>
      parseBackup(
        JSON.stringify({
          format: "together-diary",
          version: 1,
          records: [{ id: "abc", kind: "admin" }],
          blobs: [],
        }),
      ),
    ).toThrow());
  it("accepts an empty valid backup", () =>
    expect(
      parseBackup(
        '{"format":"together-diary","version":1,"records":[],"blobs":[]}',
      ).records,
    ).toEqual([]));
});
describe("client permissions mirror server", () => {
  it("partner cannot edit diary", () =>
    expect(
      canEdit(
        { owner_id: "a", kind: "diary", visibility: "couple" },
        "b",
        true,
      ),
    ).toBe(false));
  it("partner can finish shared todo", () =>
    expect(
      canEdit({ owner_id: "a", kind: "todo", visibility: "couple" }, "b", true),
    ).toBe(true));
  it("private todo stays private", () =>
    expect(
      canEdit(
        { owner_id: "a", kind: "todo", visibility: "private" },
        "b",
        true,
      ),
    ).toBe(false));
});
describe("coupon lifecycle", () => {
  it("recipient claims then issuer redeems", () => {
    expect(couponAction("issued", false)).toBe("claim");
    expect(couponAction("claimed", true)).toBe("redeem");
    expect(couponAction("redeemed", true)).toBe(null);
  });
});
