import { moods, type Payload } from "./model";
export function hasDiaryContent(p: Payload) {
  return Boolean(
    [p.title, p.content, p.mood, p.weather, p.tags].some((v) => v?.trim()) ||
    p.media?.length,
  );
}
export function editableDiary(p: Payload): Payload {
  return p.autoTitle === true ? { ...p, title: "" } : p;
}
export function diaryToSave(p: Payload): Payload {
  if (p.title.trim()) return { ...p, autoTitle: false };
  const first = p.content
    ?.split("\n")
    .find((line) => line.trim())
    ?.replace(/^\s{0,3}#{1,6}\s+/, "")
    .trim();
  const title =
    first?.slice(0, 48) ||
    (p.mood ? moods[p.mood] || p.mood : "") ||
    (p.media?.length ? "照片里的这一天" : "随手记");
  return { ...p, title: title.slice(0, 48), autoTitle: true };
}
