// @vitest-environment jsdom
import { it, expect } from "vitest";
import { safeMarkdown } from "../src/lib/markdown";
it("strips automatically loaded resources and unsafe styles from diary and AI Markdown", () => {
  const html = safeMarkdown(
    '<video src="https://tracker.invalid/v.mp4" autoplay></video><audio src="https://tracker.invalid/a.mp3"></audio><svg><image href="https://tracker.invalid/i.svg"/></svg><p style="background:url(https://tracker.invalid/p)">Hi</p>',
  );
  expect(html).not.toContain("tracker.invalid");
  expect(html).not.toContain("style=");
  expect(html).toContain("Hi");
});
it("keeps useful formatting while rejecting script links", () => {
  const html = safeMarkdown("**保留**\n\n[危险](javascript:alert(1))");
  expect(html).toContain("<strong>保留</strong>");
  expect(html).not.toContain("javascript:");
});
