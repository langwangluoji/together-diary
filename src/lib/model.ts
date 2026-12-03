export const KINDS = [
  "diary",
  "photo",
  "schedule",
  "anniversary",
  "wish",
  "todo",
  "habit",
  "checkin",
  "coupon",
  "focus",
] as const;
export type Kind = (typeof KINDS)[number];
export type Media = { id: string; path: string; name: string; mime: string };
export type Payload = {
  title: string;
  content?: string;
  date?: string;
  time?: string;
  endTime?: string;
  mood?: string;
  weather?: string;
  tags?: string;
  media?: Media[];
  status?: string;
  category?: string;
  priority?: string;
  days?: string[];
  minutes?: number;
  annual?: boolean;
  expires?: string;
  [key: string]: unknown;
};
export type RecordItem = {
  id: string;
  kind: Kind;
  owner_id: string;
  space_id: string | null;
  visibility: "private" | "couple";
  payload: Payload;
  version: number;
  updated_at: string;
  deleted_at: string | null;
};
export type LocalRecord = RecordItem & {
  pending: boolean;
  baseVersion: number;
  editId: string;
  conflict?: RecordItem | null;
};
export type Profile = {
  id: string;
  nickname: string;
  allow_partner_edit: boolean;
};
export type Space = {
  id: string;
  name: string;
  start_date: string | null;
  closed_at: string | null;
};
export const moods: Record<string, string> = {
  happy: "开心",
  sweet: "甜蜜",
  miss: "想念",
  calm: "平静",
  sad: "低落",
};
export const moodIcons: Record<string, string> = {
  happy: "☀️",
  sweet: "🍓",
  miss: "🌙",
  calm: "🍃",
  sad: "🌧️",
};
export const weatherLabels: Record<string, string> = {
  sunny: "晴天",
  cloudy: "多云",
  rainy: "下雨",
  snowy: "下雪",
};
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function validDay(s: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(Date.parse(s)) &&
    new Date(s + "T12:00:00Z").toISOString().slice(0, 10) === s
  );
}
export function dayDistance(a: string, b: string) {
  if (!validDay(a) || !validDay(b)) return 0;
  return Math.round(
    (Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000,
  );
}
export function dateLabel(s?: string) {
  if (!s) return "未排期";
  return new Date(s.slice(0, 10) + "T12:00:00").toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short",
  });
}
export function canEdit(
  r: Pick<RecordItem, "owner_id" | "kind" | "visibility">,
  uid: string,
  inSpace: boolean,
  allowSchedule = false,
) {
  return (
    r.owner_id === uid ||
    (inSpace &&
      r.visibility === "couple" &&
      (r.kind === "todo" || (r.kind === "schedule" && allowSchedule)))
  );
}
export function decideSync(
  local: { pending: boolean; baseVersion: number; version: number } | undefined,
  remote: { version: number } | null,
) {
  if (!local) return "pull";
  if (local.pending)
    return (remote?.version ?? 0) === local.baseVersion ? "push" : "conflict";
  return "pull";
}
export function couponAction(state: string, isOwner: boolean) {
  if (state === "issued" && !isOwner) return "claim";
  if (state === "claimed" && isOwner) return "redeem";
  return null;
}
export type Backup = {
  format: "together-diary";
  version: 1;
  created_at?: string;
  records: RecordItem[];
  blobs: { id: string; data: string }[];
};
export function parseBackup(raw: string): Backup {
  if (raw.length > 150 * 1024 * 1024)
    throw new Error("备份超过 150 MB，请分批导入");
  const value = JSON.parse(raw);
  if (
    value?.format !== "together-diary" ||
    value.version !== 1 ||
    !Array.isArray(value.records) ||
    !Array.isArray(value.blobs) ||
    value.records.length > 20000
  )
    throw new Error("这不是有效的两人日记备份");
  const ids = new Set<string>();
  for (const r of value.records) {
    if (
      !r ||
      typeof r.id !== "string" ||
      !isUUID(r.id) ||
      ids.has(r.id) ||
      !KINDS.includes(r.kind) ||
      !["private", "couple"].includes(r.visibility) ||
      typeof r.owner_id !== "string" ||
      !r.payload ||
      typeof r.payload.title !== "string" ||
      r.payload.title.length > 300 ||
      JSON.stringify(r.payload).length > 300000 ||
      !Number.isInteger(r.version) ||
      r.version < 0
    )
      throw new Error("备份记录格式不正确");
    validatePayload(r.payload);
    if (r.payload.date && !validDay(r.payload.date))
      throw new Error("备份中存在无效日期");
    if (
      r.payload.media &&
      (!Array.isArray(r.payload.media) ||
        r.payload.media.length > 12 ||
        r.payload.media.some(
          (m: Media) =>
            !m ||
            !isUUID(m.id) ||
            typeof m.path !== "string" ||
            typeof m.name !== "string" ||
            !["image/jpeg", "image/png", "image/webp"].includes(m.mime),
        ))
    )
      throw new Error("备份照片格式不正确");
    ids.add(r.id);
  }
  for (const b of value.blobs)
    if (
      !b ||
      !isUUID(b.id) ||
      typeof b.data !== "string" ||
      !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(b.data)
    )
      throw new Error("备份图片格式不正确");
  return value;
}
export function isUUID(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
  );
}
export function toLocal(r: RecordItem): LocalRecord {
  return {
    ...r,
    pending: false,
    baseVersion: r.version,
    editId: crypto.randomUUID(),
  };
}
export function makeRecord(
  kind: Kind,
  payload: Payload,
  owner: string,
  space: string | null,
  visibility: "private" | "couple",
): LocalRecord {
  return {
    id: crypto.randomUUID(),
    kind,
    payload,
    owner_id: owner,
    space_id: visibility === "couple" ? space : null,
    visibility: space ? visibility : "private",
    version: 0,
    baseVersion: 0,
    pending: true,
    editId: crypto.randomUUID(),
    updated_at: new Date().toISOString(),
    deleted_at: null,
  };
}
export function upcomingDate(date: string, annual?: boolean) {
  if (!annual) return date;
  const now = today();
  let d = `${now.slice(0, 4)}${date.slice(4)}`;
  if (!validDay(d)) d = `${now.slice(0, 4)}-02-28`;
  if (d < now) {
    d = `${Number(now.slice(0, 4)) + 1}${date.slice(4)}`;
    if (!validDay(d)) d = `${Number(now.slice(0, 4)) + 1}-02-28`;
  }
  return d;
}
export function copyPayload(kind: Kind, payload: Payload): Payload {
  const next = { ...payload };
  if (kind === "coupon") {
    next.status = "issued";
    delete next.claimedBy;
  }
  return next;
}
export function assertCouponReady(r: LocalRecord) {
  if (r.pending || r.conflict !== undefined || r.deleted_at)
    throw new Error("请先同步这张券的修改并处理冲突，再领取或核销");
}
export function validatePayload(p: Payload) {
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    typeof p.title !== "string" ||
    !p.title.trim() ||
    p.title.length > 300
  )
    throw new Error("标题格式不正确");
  for (const key of [
    "content",
    "date",
    "time",
    "endTime",
    "mood",
    "weather",
    "tags",
    "status",
    "category",
    "priority",
    "expires",
  ])
    if (p[key] !== undefined && typeof p[key] !== "string")
      throw new Error("内容字段格式不正确：" + key);
  for (const key of ["date", "expires"])
    if (p[key] && !validDay(p[key] as string))
      throw new Error("日期格式不正确");
  if (p.annual !== undefined && typeof p.annual !== "boolean")
    throw new Error("纪念日选项格式不正确");
  if (
    p.days !== undefined &&
    (!Array.isArray(p.days) ||
      p.days.some((d) => typeof d !== "string" || !validDay(d)))
  )
    throw new Error("打卡日期格式不正确");
  if (
    p.minutes !== undefined &&
    (typeof p.minutes !== "number" ||
      !Number.isFinite(p.minutes) ||
      p.minutes < 0)
  )
    throw new Error("时长格式不正确");
  if (
    p.media !== undefined &&
    (!Array.isArray(p.media) ||
      p.media.length > 12 ||
      p.media.some(
        (m) =>
          !m ||
          !isUUID(m.id) ||
          typeof m.path !== "string" ||
          typeof m.name !== "string" ||
          !["image/jpeg", "image/png", "image/webp"].includes(m.mime),
      ))
  )
    throw new Error("照片格式不正确");
}
