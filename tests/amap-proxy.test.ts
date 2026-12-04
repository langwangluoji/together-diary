// @vitest-environment node
import { expect, it } from "vitest";
import { upstreamURL } from "../supabase/functions/amap-proxy/policy";
const base = "https://example.test/functions/v1/amap-proxy/_AMapService";
it("only forwards coordinate conversion to a fixed official upstream and replaces supplied secrets", () => {
  const u = upstreamURL(
    new URL(
      base +
        "/v3/assistant/coordinate/convert?key=public&locations=104,30&coordsys=gps&jscode=evil&callback=cb",
    ),
    "public",
    "server-secret",
  );
  expect(u.origin).toBe("https://restapi.amap.com");
  expect(u.searchParams.get("jscode")).toBe("server-secret");
  expect(u.searchParams.get("callback")).toBe("cb");
});
it("rejects other destinations, wrong keys, script callbacks and oversized requests", () => {
  for (const suffix of [
    "/https://evil.test?key=public",
    "/v3/assistant/coordinate/convert?key=wrong&locations=104,30&coordsys=gps",
    "/v3/assistant/coordinate/convert?key=public&locations=104,30&coordsys=gps&callback=alert(1)",
    "/v3/assistant/coordinate/convert?key=public&coordsys=gps&locations=" +
      Array(41).fill("104,30").join(";"),
  ]) {
    expect(() =>
      upstreamURL(new URL(base + suffix), "public", "secret"),
    ).toThrow();
  }
});
