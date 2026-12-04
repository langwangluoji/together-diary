import { expect, it } from "vitest";
import {
  diaryToSave,
  editableDiary,
  hasDiaryContent,
} from "../src/lib/diary-writing";
import { validatePayload } from "../src/lib/model";
it("keeps optional input empty after reopening while preserving a compatible stored title", () => {
  const stored = diaryToSave({
    title: "",
    content: "只有一句话",
    weather: "细雨",
  });
  expect(() => validatePayload(stored)).not.toThrow();
  expect(editableDiary(stored)).toMatchObject({
    title: "",
    content: "只有一句话",
    weather: "细雨",
  });
  expect(
    diaryToSave({ ...editableDiary(stored), title: "自己的标题" }).autoTitle,
  ).toBe(false);
});
it("accepts a photo or metadata alone but ignores date-only blank entries", () => {
  expect(hasDiaryContent({ title: "", date: "2026-12-04" })).toBe(false);
  expect(hasDiaryContent({ title: "", weather: "小雨" })).toBe(true);
  expect(
    hasDiaryContent({
      title: "",
      media: [{ id: "photo", path: "", name: "a", mime: "image/jpeg" }],
    }),
  ).toBe(true);
  expect(
    diaryToSave({ title: "", mood: "想".repeat(500) }).title.length,
  ).toBeLessThanOrEqual(300);
});
