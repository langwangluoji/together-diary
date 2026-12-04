// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { DiaryApp } from "../src/App";
const api = vi.hoisted(() => ({ save: vi.fn(), space: null as null | { id: string } }));
vi.mock("../src/lib/store", () => ({
  useDiary: () => ({
    ns: "writing-ui",
    uid: "writing-ui",
    ready: true,
    records: [],
    profile: { nickname: "我" },
    members: [],
    status: "local",
    space: api.space,
    user: null,
    save: api.save,
    setError: vi.fn(),
  }),
  download: vi.fn(),
}));
afterEach(() => {
  cleanup();
  api.space = null;
  vi.useRealTimers();
  localStorage.clear();
  vi.clearAllMocks();
});
function open() {
  vi.useFakeTimers();
  api.save.mockImplementation(async (_k, p, v, old) => ({
    ...old,
    payload: p,
    visibility: v,
  }));
  render(<DiaryApp />);
  fireEvent.click(screen.getAllByRole("button", { name: "此刻", exact:true })[0]);
  fireEvent.click(screen.getByRole("button", { name: "写今天的日记" }));
}
const pause = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
it("saves body without a required title and keeps the title input empty", async () => {
  open();
  fireEvent.change(screen.getByRole("textbox", { name: "正文" }), {
    target: { value: "一起走了很长的路。" },
  });
  await pause();
  expect(api.save).toHaveBeenCalledTimes(1);
  expect(api.save.mock.calls[0][1]).toMatchObject({
    content: "一起走了很长的路。",
    autoTitle: true,
  });
  expect(
    (screen.getByRole("textbox", { name: "标题" }) as HTMLInputElement).value,
  ).toBe("");
  expect(
    (screen.getByRole("textbox", { name: "标题" }) as HTMLInputElement)
      .required,
  ).toBe(false);
});
it("accepts a custom mood alone and allows clearing the selected preset", async () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "添加心情" }));
  fireEvent.click(screen.getByRole("button", { name: "开心", exact: true }));
  expect(
    screen
      .getByRole("button", { name: "开心", exact: true })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "开心", exact: true }));
  expect(
    screen
      .getByRole("button", { name: "开心", exact: true })
      .getAttribute("aria-pressed"),
  ).toBe("false");
  fireEvent.change(screen.getByRole("textbox", { name: "写下自己的心情" }), {
    target: { value: "累，但很满足" },
  });
  await pause();
  expect(api.save.mock.calls.at(-1)[1]).toMatchObject({
    mood: "累，但很满足",
    autoTitle: true,
  });
});
it("does not save partial Chinese composition and saves after composition ends", async () => {
  open();
  const body = screen.getByRole("textbox", { name: "正文" });
  fireEvent.compositionStart(body);
  fireEvent.change(body, { target: { value: "想念" } });
  await pause();
  expect(api.save).not.toHaveBeenCalled();
  fireEvent.compositionEnd(body);
  await pause();
  expect(api.save).toHaveBeenCalledTimes(1);
});
it("closing an untouched editor creates no record and removes the empty draft", async () => {
  open();
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "关闭编辑器" }));
  });
  expect(api.save).not.toHaveBeenCalled();
  expect(localStorage.getItem("draft:writing-ui:diary")).toBeNull();
});

it('shares new diaries automatically in a bound space without a privacy selector', async()=>{
 api.space={id:'couple-space'};
 open();
 fireEvent.change(screen.getByRole('textbox',{name:'正文'}),{target:{value:'今天也想和你分享'}});
 await pause();
 expect(api.save.mock.calls.at(-1)[2]).toBe('couple');
 expect(screen.queryByLabelText('谁可以看')).toBeNull();
 expect(screen.getByText(/自动共享给伴侣/)).toBeTruthy();
});
