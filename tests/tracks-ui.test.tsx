// @vitest-environment jsdom
import {
  render,
  fireEvent,
  screen,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TracksPage } from "../src/features/tracks/TracksPage";
const state = vi.hoisted(() => ({
  save: vi.fn().mockResolvedValue(undefined),
  watch: vi.fn(),
  clear: vi.fn(),
}));
vi.mock("../src/lib/store", () => ({
  useDiary: () => ({
    ns: "account-a",
    uid: "account-a",
    user: { id: "account-a" },
  }),
  download: vi.fn(),
}));
vi.mock("../src/features/tracks/native", () => ({
  isNative: false,
  nativeRecorder: {},
}));
vi.mock("../src/features/tracks/db", () => ({
  putPoints: state.save,
  listPoints: vi.fn().mockResolvedValue([]),
  nextBatch: vi.fn().mockResolvedValue(undefined),
  completeBatch: vi.fn(),
  prepareBatch: vi.fn(),
  forgetPartner: vi.fn(),
  hasReceived: vi.fn().mockResolvedValue(false),
  markReceived: vi.fn(),
}));
vi.mock("../src/features/relay/client", () => ({
  prepareRelay: vi.fn(),
  putRelay: vi.fn(),
  listRelay: vi.fn().mockResolvedValue([]),
  readRelay: vi.fn(),
  acknowledgeRelay: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
it("does not request location until explicit start, rejects late callback after leaving account screen", async () => {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      watchPosition: state.watch.mockReturnValue(44),
      clearWatch: state.clear,
    },
  });
  const view = render(<TracksPage />);
  expect(state.watch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("允许并开始记录"));
  await waitFor(() => expect(state.watch).toHaveBeenCalledOnce());
  const callback = state.watch.mock.calls[0][0];
  view.unmount();
  expect(state.clear).toHaveBeenCalledWith(44);
  callback({
    timestamp: Date.now(),
    coords: {
      latitude: 30,
      longitude: 104,
      accuracy: 10,
      altitude: null,
      speed: null,
      heading: null,
    },
  });
  await Promise.resolve();
  expect(state.save).not.toHaveBeenCalled();
});
it("starts with sharing and network tiles off", () => {
  render(<TracksPage />);
  expect(screen.getByRole("checkbox").checked).toBe(false);
  expect(screen.getByText("打开地图")).toBeTruthy();
  expect(
    screen.getByText(
      "网页定位需要保持网站打开。安卓 App 可在锁屏后继续本地记录。",
    ),
  ).toBeTruthy();
});
