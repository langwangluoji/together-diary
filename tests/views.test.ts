import { it, expect } from "vitest";
import { weekDays, markdownExport } from "../src/lib/views";
it("week view spans year boundary using date-only local days", () =>
  expect(weekDays("2027-01-01")).toEqual([
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]));
it("Markdown export keeps diary text and date", () =>
  expect(
    markdownExport([
      { payload: { title: "散步", content: "一起看月亮", date: "2026-12-03" } },
    ]),
  ).toContain("# 散步\n\n2026-12-03\n\n一起看月亮"));
