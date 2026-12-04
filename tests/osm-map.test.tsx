// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TrackMap from "../src/features/tracks/TrackMap";
const state = vi.hoisted(() => ({
  fit: vi.fn(),
  marker: vi.fn(),
  events: {} as Record<string, Function>,
}));
vi.mock("leaflet", () => {
  const overlay = () => ({
    addTo() {
      return this;
    },
    bindPopup() {
      return this;
    },
    bindTooltip() {
      return this;
    },
  });
  return {
    map: () => ({
      setView() {
        return this;
      },
      fitBounds: state.fit,
      remove: vi.fn(),
      invalidateSize: vi.fn(),
    }),
    control: { zoom: overlay, scale: overlay },
    tileLayer: () => ({
      on(name: string, fn: Function) {
        state.events[name] = fn;
        return this;
      },
      addTo() {
        return this;
      },
      redraw: vi.fn(),
    }),
    layerGroup: () => ({
      addTo() {
        return this;
      },
      clearLayers: vi.fn(),
    }),
    latLngBounds: (rows: number[][]) => ({
      rows,
      extend(p: number[]) {
        rows.push(p);
      },
      isValid: () => rows.length > 0,
    }),
    circleMarker: (...args: unknown[]) => {
      state.marker(...args);
      return overlay();
    },
    circle: overlay,
    polyline: overlay,
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const p = {
  id: "synthetic",
  ns: "test",
  ownerId: "me",
  pending: false,
  latitude: 30,
  longitude: 104,
  accuracy: 10,
  capturedAt: 1000,
  segmentId: "x",
  source: "browser" as const,
  coordinateSystem: "WGS84" as const,
};
it("keeps a pending mine focus until that position arrives, independent of tile loading", () => {
  const focus = { target: "mine", nonce: 1 };
  const view = render(<TrackMap points={[]} ownerId="me" focus={focus} />);
  expect(state.fit).not.toHaveBeenCalled();
  view.rerender(
    <TrackMap
      points={[p, { ...p, id: "partner", ownerId: "partner", latitude: 40 }]}
      ownerId="me"
      focus={focus}
    />,
  );
  expect(state.fit.mock.calls[0][0].rows).toEqual([[30, 104]]);
  expect(state.marker).toHaveBeenCalledTimes(2);
});
