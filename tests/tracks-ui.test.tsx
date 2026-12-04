// @vitest-environment jsdom
import {
  render,
  fireEvent,
  screen,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadCouple, publishPosition } from "../src/features/tracks/couple";
import { listPoints, forgetPartner } from "../src/features/tracks/db";
import { withKeys, rememberLegacy } from "../src/features/relay/account-keys";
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
vi.mock("../src/features/relay/account-keys", () => ({
  ownKey: vi.fn().mockResolvedValue("managed-test-key"),
  accountKeys: vi.fn().mockResolvedValue(["managed-test-key"]),
  withKeys: vi.fn(),
  rememberLegacy: vi.fn(),
}));
vi.mock("../src/features/tracks/couple", () => ({
  loadCouple: vi.fn().mockResolvedValue({
    share_live: false,
    share_history: false,
    own_point: null,
    partner: null,
    note: "",
    note_at: null,
  }),
  publishPosition: vi.fn().mockResolvedValue(undefined),
  shareCouple: vi.fn(),
  checkIn: vi.fn(),
}));
vi.mock("../src/features/tracks/restore", () => ({
  restoreTrackArchive: vi.fn().mockResolvedValue([]),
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
  receiptNeeded: vi.fn().mockResolvedValue(false),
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
it("starts automatic account sync without requesting location or sharing", async () => {
  render(<TracksPage />);
  expect(
    (screen.getByLabelText("共享最新位置") as HTMLInputElement).checked,
  ).toBe(false);
  expect(
    (screen.getByLabelText("共享历史路线") as HTMLInputElement).checked,
  ).toBe(false);
  await waitFor(() => expect(screen.getByText("已同步到账号")).toBeTruthy());
  expect(screen.queryByLabelText("我的恢复口令")).toBeNull();
  expect(screen.getByText("打开地图")).toBeTruthy();
  expect(
    screen.getByText("网页关闭后停止定位；已保存轨迹会在下次打开时自动同步。"),
  ).toBeTruthy();
});

it("restores local archive with a supplied key even when the network is unavailable", async () => {
  vi.mocked(withKeys).mockImplementation(async (keys, read) => read(keys[0]));
  vi.mocked(rememberLegacy).mockRejectedValue(new Error("offline"));
  vi.mocked(loadCouple).mockRejectedValue(new Error("offline"));
  render(<TracksPage />);
  fireEvent.change(screen.getByLabelText("旧版恢复口令（可选）"), {
    target: { value: "old recovery password" },
  });
  fireEvent.change(screen.getByLabelText("恢复加密足迹"), {
    target: {
      files: [
        {
          name: "11111111-1111-4111-8111-111111111111.json",
          size: 2,
          text: async () => "{}",
        },
      ],
    },
  });
  await waitFor(() =>
    expect(screen.getByText(/已恢复电脑轨迹到本机/)).toBeTruthy(),
  );
});
it("keeps an authorized partner's local history after all relay objects were collected", async () => {
  let rows: any[] = [
    {
      id: "a",
      ns: "account-a",
      ownerId: "partner",
      pending: false,
      latitude: 30,
      longitude: 104,
      accuracy: 10,
      capturedAt: Date.now(),
      segmentId: "t",
      source: "android",
      coordinateSystem: "WGS84",
    },
  ];
  vi.mocked(listPoints).mockImplementation(async () => rows);
  vi.mocked(forgetPartner).mockImplementation(async () => {
    rows = [];
  });
  vi.mocked(loadCouple).mockResolvedValue({
    space_id: "space",
    share_live: true,
    share_history: true,
    own_point: null,
    note: "",
    note_at: null,
    partner: {
      id: "partner",
      sharing: true,
      share_history: true,
      point: null,
      note: "",
      note_at: null,
    },
  });
  render(<TracksPage />);
  await waitFor(() => expect(screen.getByText("已同步到账号")).toBeTruthy());
  fireEvent.click(screen.getByText("走过的路"));
  fireEvent.click(screen.getByText("人生总览"));
  expect(screen.getByText("1", { selector: "strong" })).toBeTruthy();
});
it("refreshes partner state and continues sync even if a local fix is ten minutes ahead", async () => {
  vi.mocked(listPoints).mockResolvedValue([
    {
      id: "future",
      ns: "account-a",
      ownerId: "account-a",
      pending: false,
      latitude: 30,
      longitude: 104,
      accuracy: 10,
      capturedAt: Date.now() + 600000,
      segmentId: "t",
      source: "android",
      coordinateSystem: "WGS84",
    },
  ]);
  vi.mocked(publishPosition).mockImplementation(async (_actor, point) => {
    if (point.capturedAt > Date.now() + 120000)
      throw new Error("位置坐标或时间无效");
  });
  vi.mocked(loadCouple).mockResolvedValue({
    space_id: "space",
    share_live: true,
    share_history: true,
    own_point: null,
    note: "",
    note_at: null,
    partner: {
      id: "partner",
      sharing: false,
      share_history: false,
      point: null,
      note: "一切都好",
      note_at: null,
    },
  });
  render(<TracksPage />);
  await waitFor(() => expect(screen.getByText("已同步到账号")).toBeTruthy());
  expect(screen.getByText("对方：一切都好")).toBeTruthy();
});
it('updates my position on demand and stores it in the current account before sync', async()=>{
 vi.mocked(listPoints).mockResolvedValue([]);
 const getCurrentPosition=vi.fn((ok)=>ok({timestamp:Date.now(),coords:{latitude:30,longitude:104,accuracy:12}}));
 Object.defineProperty(navigator,'geolocation',{configurable:true,value:{getCurrentPosition,clearWatch:state.clear}});
 render(<TracksPage/>);
 expect(getCurrentPosition).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole('button',{name:'更新我的位置'}));
 await waitFor(()=>expect(state.save).toHaveBeenCalledWith('account-a','account-a',[expect.objectContaining({latitude:30,longitude:104})],true));
 await screen.findByText('位置已更新 · 精度约 12 米');
});
