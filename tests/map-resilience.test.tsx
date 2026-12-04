// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { expect, it, vi, afterEach } from "vitest";
import { MapBoundary } from "../src/features/tracks/MapBoundary";
import { amapMarker, amapRoute, amapAppMarker } from "../src/features/tracks/map-links";
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("contains map errors while keeping the rest of the location screen available", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  function Broken(): never {
    throw new TypeError("Failed to fetch dynamically imported module");
  }
  render(
    <>
      <p>账号仍在同步</p>
      <MapBoundary>
        <Broken />
      </MapBoundary>
      <button>高德查看位置</button>
    </>,
  );
  expect(screen.getByText("地图暂时无法打开")).toBeTruthy();
  expect(screen.getByText("账号仍在同步")).toBeTruthy();
  expect(screen.getByRole("button", { name: "高德查看位置" })).toBeTruthy();
});
it("labels original GPS coordinates explicitly and does not leak private account labels", () => {
  const url = new URL(amapMarker({ latitude: 31.2, longitude: 121.4 }));
  expect(url.origin).toBe("https://uri.amap.com");
  expect(url.searchParams.get("position")).toBe("121.400000,31.200000");
  expect(url.searchParams.get("coordinate")).toBe("wgs84");
  expect(url.searchParams.get("callnative")).toBe("1");
  expect(() => amapMarker({ latitude: NaN, longitude: 121 })).toThrow();
});

it('opens route planning instead of turn-by-turn navigation',()=>{
 const url=new URL(amapRoute({latitude:31.2,longitude:121.4}));
 expect(url.protocol).toBe('amapuri:');expect(url.hostname).toBe('route');expect(url.pathname).toBe('/plan/');
 expect(url.searchParams.get('dev')).toBe('1');expect(url.searchParams.get('dlat')).toBe('31.200000');expect(url.searchParams.has('slat')).toBe(false);
 expect(()=>amapRoute({latitude:91,longitude:121})).toThrow();
});
it('opens an app marker using original WGS84 coordinates without starting navigation',()=>{
 const url=new URL(amapAppMarker({latitude:31.2,longitude:121.4}));
 expect(url.protocol).toBe('androidamap:');expect(url.hostname).toBe('viewMap');expect(url.searchParams.get('dev')).toBe('1');expect(url.searchParams.get('lat')).toBe('31.200000');
});
