import { expect, it } from "vitest";
import { resolvePublicSite } from "../src/lib/site-url";
it("native invitations and auth callbacks use hosted website instead of device localhost", () => {
  expect(resolvePublicSite(true, "https://localhost", "/")).toBe(
    "https://langwangluoji.github.io/together-diary/",
  );
  expect(resolvePublicSite(false, "https://example.test", "/diary/")).toBe(
    "https://example.test/diary/",
  );
});
