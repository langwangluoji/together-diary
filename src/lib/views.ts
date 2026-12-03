import type { Payload } from "./model";
export function weekDays(day: string) {
  const date = new Date(day + "T12:00:00");
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(date);
    d.setDate(d.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
}
export function markdownExport(rows: { payload: Payload }[]) {
  return rows
    .map(
      ({ payload: p }) =>
        `# ${p.title}\n\n${p.date || ""}\n\n${p.content || ""}\n\n${p.tags ? "标签：" + p.tags : ""}`,
    )
    .join("\n\n---\n\n");
}
