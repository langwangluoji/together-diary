// @vitest-environment jsdom
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { afterEach, it, expect, vi } from "vitest";
import { JourneyPanel } from "../src/features/tracks/JourneyPanel";
const state = vi.hoisted(() => ({
  records: [] as any[],
  save: vi.fn().mockResolvedValue({}),
  remove: vi.fn().mockResolvedValue({}),
}));
vi.mock("../src/lib/store", () => ({
  useDiary: () => ({
    uid: "me",
    ns: "account-me",
    records: state.records,
    save: state.save,
    remove: state.remove,
    members: [],
  }),
}));
const base = {
  ns: "test",
  ownerId: "me",
  pending: false,
  accuracy: 10,
  latitude: 30,
  longitude: 104,
  segmentId: "one",
  source: "android" as const,
  coordinateSystem: "WGS84" as const,
};
const points = Array.from({ length: 7 }, (_, i) => ({
  ...base,
  id: String(i),
  capturedAt: new Date("2026-12-01T10:00:00").getTime() + i * 60000,
}));
afterEach(() => {
  cleanup();
  state.records = [];
  vi.clearAllMocks();
});
it("keeps an unfinished place name while new position points arrive", async () => {
  const props = { day: "2026-12-01", onFocus: vi.fn(), onNavigate: vi.fn() };
  const view = render(<JourneyPanel {...props} points={points} />);
  fireEvent.click(screen.getByText("存为地点"));
  fireEvent.change(screen.getByLabelText("地点名称"), {
    target: { value: "见面的地方" },
  });
  view.rerender(
    <JourneyPanel
      {...props}
      points={[
        ...points,
        { ...points[6], id: "new", capturedAt: points[6].capturedAt + 60000 },
      ]}
    />,
  );
  expect((screen.getByLabelText("地点名称") as HTMLInputElement).value).toBe(
    "见面的地方",
  );
  fireEvent.click(screen.getByText("保存地点"));
  await waitFor(() =>
    expect(state.save).toHaveBeenCalledWith(
      "checkin",
      expect.objectContaining({
        title: "见面的地方",
        category: "footprint-place",
        latitude: 30,
      }),
      "couple",
    ),
  );
});
it("shows only current records and opens a linked diary on its selected date", () => {
  const onWrite = vi.fn();
  state.records = [
    {
      id: "place",
      owner_id: "me",
      kind: "checkin",
      payload: {
        title: "公园",
        category: "footprint-place",
        latitude: 30,
        longitude: 104,
      },
      deleted_at: null,
    },
  ];
  render(
    <JourneyPanel
      points={[]}
      day="2026-12-01"
      onFocus={vi.fn()}
      onNavigate={vi.fn()}
      onWrite={onWrite}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "回忆", exact: true }));
  fireEvent.change(screen.getByLabelText("关联地点"), {
    target: { value: "place" },
  });
  fireEvent.click(screen.getByText("写这一天的日记"));
  expect(onWrite).toHaveBeenCalledWith("2026-12-01", "place");
});

it("collapses isolated observations and explains estimated mileage", () => {
 render(<JourneyPanel points={[points[0]]} day="2026-12-01" onFocus={vi.fn()} onNavigate={vi.fn()}/>);
 expect(screen.queryByText("位置记录")).toBeNull();
 fireEvent.click(screen.getByRole("button", {name: /展开.*零散位置/}));
 expect(screen.getByText("位置记录")).toBeTruthy();
 expect(screen.queryByText(/0.00 km/)).toBeNull();
 expect(screen.getByText(/估算里程/)).toBeTruthy();
});
