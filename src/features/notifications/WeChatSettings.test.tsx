/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { WeChatSettings } from "./WeChatSettings";
import { cloud } from "../../lib/cloud";

const session = vi.hoisted(() => ({ id: "first" }));
vi.mock("../../lib/store", () => ({
  useDiary: () => ({
    user: session.id ? { id: session.id } : null,
    space: null,
  }),
}));
vi.mock("../../lib/cloud", () => ({
  cloud: {
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: session.id }, access_token: "session" } },
        error: null,
      }),
    },
    functions: { invoke: vi.fn() },
  },
}));

const invoke = vi.mocked(cloud!.functions.invoke);
beforeEach(() => {
  session.id = "first";
  invoke.mockReset().mockResolvedValue({ data: { bound: false, pending: false }, error: null });
});
afterEach(cleanup);

it("requires consent, clears the token on submit and verifies the code before binding", async () => {
  render(<WeChatSettings />);
  const send = await screen.findByRole("button", { name: "发送验证码" });
  const token = screen.getByLabelText("PushPlus Token") as HTMLInputElement;
  expect(token.type).toBe("password");
  fireEvent.change(token, { target: { value: "mock-token" } });
  expect((send as HTMLButtonElement).disabled).toBe(true);

  invoke.mockResolvedValueOnce({ data: { bound: false, pending: true }, error: null });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(send);
  expect(token.value).toBe("");
  const code = await screen.findByLabelText("微信验证码");
  expect(invoke.mock.calls[1]?.[1]?.body).toEqual({ action: "start", token: "mock-token", consent: true });
  fireEvent.change(code, { target: { value: "123456" } });
  invoke.mockResolvedValueOnce({ data: { bound: true, pending: false }, error: null });
  fireEvent.click(screen.getByRole("button", { name: "确认绑定" }));
  expect(await screen.findByRole("button", { name: "发送测试通知" })).toBeTruthy();
  expect(invoke.mock.calls[2]?.[1]?.body).toEqual({ action: "verify", code: "123456" });
  expect(screen.getByText(/加入两人空间后/)).toBeTruthy();

  invoke.mockResolvedValueOnce({ data: { bound: true, pending: false, lastStatus: "accepted" }, error: null });
  fireEvent.click(screen.getByRole("button", { name: "发送测试通知" }));
  expect(await screen.findByText(/推送服务已受理/)).toBeTruthy();
  expect(invoke.mock.calls[3]?.[1]?.body).toEqual({ action: "test" });
  fireEvent.click(screen.getByRole("button", { name: "解绑微信" }));
  expect(await screen.findByRole("button", { name: "发送验证码" })).toBeTruthy();
  expect(invoke.mock.calls[4]?.[1]?.body).toEqual({ action: "unbind" });
});

it("clears the old form and discards an old response when the account changes", async () => {
  const view = render(<WeChatSettings />);
  const token = await screen.findByLabelText("PushPlus Token") as HTMLInputElement;
  fireEvent.change(token, { target: { value: "old-token" } });
  fireEvent.click(screen.getByRole("checkbox"));
  let finish: () => void = () => {};
  invoke.mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ data: { bound: false, pending: true }, error: null });
  }));
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "发送验证码" })));
  session.id = "second";
  view.rerender(<WeChatSettings />);
  const nextToken = await screen.findByLabelText("PushPlus Token") as HTMLInputElement;
  expect(nextToken.value).toBe("");
  await act(async () => finish());
  expect(screen.queryByLabelText("微信验证码")).toBeNull();
  session.id = "";
  view.rerender(<WeChatSettings />);
  expect(screen.queryByLabelText("PushPlus Token")).toBeNull();
});

it("shows a failed challenge after a send error and offers retry or verification", async () => {
  render(<WeChatSettings />);
  await screen.findByRole("button", { name: "发送验证码" });
  invoke.mockResolvedValueOnce({
    data: null,
    error: new FunctionsHttpError(Response.json({ error: "PROVIDER_TOKEN_INVALID" }, { status: 502 })),
  });
  invoke.mockResolvedValueOnce({
    data: { bound: false, pending: true, lastStatus: "failed" },
    error: null,
  });
  fireEvent.change(screen.getByLabelText("PushPlus Token"), { target: { value: "mock-token" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/Token 无效/);
  expect(await screen.findByText(/推送服务暂未确认发送验证码/)).toBeTruthy();
  expect(screen.getByLabelText("微信验证码")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "重新获取验证码" }));
  expect((screen.getByLabelText("PushPlus Token") as HTMLInputElement).value).toBe("");
});

it("explains both the minimum send interval and daily quota", async () => {
  render(<WeChatSettings />);
  await screen.findByRole("button", { name: "发送验证码" });
  invoke.mockResolvedValueOnce({
    data: null,
    error: new FunctionsHttpError(Response.json({ error: "RATE_LIMITED" }, { status: 429 })),
  });
  fireEvent.change(screen.getByLabelText("PushPlus Token"), { target: { value: "mock-token" } });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "发送验证码" }));
  expect((await screen.findByRole("alert")).textContent).toBe("请求过于频繁，请至少等待60秒后再试；每天最多发送10次验证码或测试通知。");
});
