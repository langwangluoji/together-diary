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
import { cloud } from "../src/lib/cloud";
import { AiSummary } from "../src/components/AiSummary";
vi.mock("../src/lib/store", () => ({
  useDiary: () => ({
    uid: "me",
    records: [1, 2].map((n) => ({
      id: String(n),
      kind: "diary",
      owner_id: n === 1 ? "me" : "partner",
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
it("summarizes all readable diaries only after disclosure consent and resets it", async () => {
 render(<AiSummary close={()=>{}}/>);
 const consent=screen.getByRole('checkbox');
 const button=screen.getByRole('button',{name:'总结全部日记'});
 expect((button as HTMLButtonElement).disabled).toBe(true);
 expect(screen.getByText(/当前设备可见 2 篇/)).toBeTruthy();
 fireEvent.click(consent);fireEvent.click(button);
 await waitFor(()=>expect(cloud!.functions.invoke).toHaveBeenCalledWith('diary-summary',{body:{scope:'all',acknowledged:true}}));
 await waitFor(()=>expect((consent as HTMLInputElement).checked).toBe(false));
 expect(screen.getByText('保存为共享日记')).toBeTruthy();cleanup();
});
