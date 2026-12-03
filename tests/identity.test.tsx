// @vitest-environment jsdom
import React from "react";
import { it, expect, vi } from "vitest";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import { DiaryApp } from "../src/App";
let identity = "account-a";
vi.mock("../src/lib/store", () => ({
  useDiary: () => ({
    ns: identity,
    uid: identity,
    ready: true,
    records: [],
    profile: { nickname: "我" },
    members: [],
    status: "local",
    space: null,
    user: null,
  }),
  download: vi.fn(),
}));
it("account switch unmounts editor and never copies the previous draft", () => {
  localStorage.clear();
  const view = render(<DiaryApp />);
  fireEvent.click(screen.getByRole("button", { name: "写今天的日记" }));
  fireEvent.change(screen.getByRole("textbox", { name: "标题" }), {
    target: { value: "A secret" },
  });
  expect(localStorage.getItem("draft:account-a:diary")).toContain("A secret");
  identity = "account-b";
  view.rerender(<DiaryApp />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(localStorage.getItem("draft:account-b:diary")).toBeNull();
  cleanup();
});
