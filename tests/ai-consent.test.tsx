// @vitest-environment jsdom
import React from "react";
import { it, expect, vi } from "vitest";
import {
  render,
  fireEvent,
  screen,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { AiSummary } from "../src/components/AiSummary";
vi.mock("../src/lib/store", () => ({
  useDiary: () => ({
    uid: "me",
    records: [1, 2].map((n) => ({
      id: String(n),
      kind: "diary",
      owner_id: "me",
      pending: false,
      deleted_at: null,
      payload: { title: "日记" + n, date: "2026-12-03" },
      updated_at: "2026-12-03",
    })),
  }),
}));
vi.mock("../src/lib/cloud", () => ({
  cloud: {
    functions: {
      invoke: vi.fn(async () => ({ data: { summary: "总结" }, error: null })),
    },
  },
  call: vi.fn(),
}));
it("new selection and completed submission both reset AI disclosure consent", async () => {
  render(<AiSummary close={() => {}} />);
  const boxes = screen.getAllByRole("checkbox");
  fireEvent.click(boxes[0]);
  fireEvent.click(boxes[2]);
  expect((boxes[2] as HTMLInputElement).checked).toBe(true);
  fireEvent.click(boxes[1]);
  expect((boxes[2] as HTMLInputElement).checked).toBe(false);
  fireEvent.click(boxes[2]);
  fireEvent.click(screen.getByRole("button", { name: "总结 2 篇日记" }));
  await waitFor(() =>
    expect((boxes[2] as HTMLInputElement).checked).toBe(false),
  );
  cleanup();
});
