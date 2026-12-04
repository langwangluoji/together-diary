// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from "react";
import { it, expect, vi } from "vitest";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import { DiaryApp } from "../src/App";
let identity = "account-a";
let records: any[] = [];
vi.mock("../src/lib/store", () => ({
  useDiary: () => ({
    ns: identity,
    uid: identity,
    ready: true,
    records,
    profile: { nickname: "我" },
    members: [{ id: "partner", nickname: "伴侣", allow_partner_edit: true }],
    status: "local",
    space: { id: "our-space", name: "我们的日记" },
    user: null,
  }),
  download: vi.fn(),
}));
it("account switch unmounts editor and never copies the previous draft", () => {
  localStorage.clear();
  const view = render(<DiaryApp />);
  fireEvent.click(screen.getAllByRole("button", { name: "此刻", exact:true })[0]);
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

it("author can edit their own todo title", () => {
  records = [
    {
      id: "todo-id",
      kind: "todo",
      owner_id: identity,
      space_id: "our-space",
      visibility: "couple",
      payload: { title: "todo" },
      updated_at: new Date().toISOString(),
    },
  ];
  render(<DiaryApp />);
  fireEvent.click(
    screen.getAllByRole("button", { name: "我们", exact: true })[0],
  );
  fireEvent.click(
    screen.getByRole("button", { name: "共同待办", exact: true }),
  );
  expect(screen.getByRole("button", { name: "编辑" })).toBeTruthy();
  cleanup();
  records = [];
});
it("partner schedule editing keeps visibility locked", () => {
  records = [
    {
      id: "schedule-id",
      kind: "schedule",
      owner_id: "partner",
      space_id: "our-space",
      visibility: "couple",
      payload: { title: "shared schedule" },
      updated_at: new Date().toISOString(),
    },
  ];
  render(<DiaryApp />);
  fireEvent.click(
    screen.getAllByRole("button", { name: "日程", exact: true })[0],
  );
  fireEvent.click(screen.getByRole("button", { name: "编辑" }));
  expect(
    (screen.getByRole("combobox", { name: "谁可以看" }) as HTMLSelectElement)
      .disabled,
  ).toBe(true);
  cleanup();
  records = [];
});
