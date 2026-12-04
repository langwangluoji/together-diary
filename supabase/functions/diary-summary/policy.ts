export function validateSummaryRequest(body: unknown): string[] | null {
  const b = body as { ids?: unknown; acknowledged?: unknown; scope?: unknown };
  if (!b || b.acknowledged !== true)
    throw new Error("请先确认将选中日记发送给 DeepSeek");
  if (b.scope === "all") return null;
  if (
    !Array.isArray(b.ids) ||
    b.ids.length < 1 ||
    b.ids.length > 30 ||
    b.ids.some(
      (id) =>
        typeof id !== "string" ||
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id),
    ) ||
    new Set(b.ids).size !== b.ids.length
  )
    throw new Error("请选择 1–30 篇不同的日记");
  return b.ids;
}
type Entry = {
  id: string;
  owner_id: string;
  kind: string;
  deleted_at: string | null;
  payload: { title?: unknown; content?: unknown; date?: unknown };
};
export function buildDiaryInput(
  rows: Entry[],
  ids: string[],
  uid: string,
): string {
  if (
    rows.length !== ids.length ||
    rows.some(
      (r) =>
        !ids.includes(r.id) ||
        r.owner_id !== uid ||
        r.kind !== "diary" ||
        r.deleted_at !== null,
    )
  )
    throw new Error("部分日记不存在或不属于当前账号");
  const input = JSON.stringify(
    rows.map((r) => ({
      date: typeof r.payload.date === "string" ? r.payload.date : "",
      title: typeof r.payload.title === "string" ? r.payload.title : "",
      content: typeof r.payload.content === "string" ? r.payload.content : "",
    })),
  );
  if (input.length > 24000)
    throw new Error("选中内容超过 24000 字符，请减少日记数量");
  return input;
}
export async function readLimitedBody(request: Request, limit = 8000) {
  if (!request.body) return "";
  const reader = request.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("请求过大");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return new TextDecoder().decode(data);
}

// Call only with rows obtained using the authenticated user's RLS-scoped client.
export function buildAllDiaryChunks(rows: Entry[], uid: string): string[] {
  if (!rows.length) throw new Error("部分日记尚未同步，暂无可总结内容");
  const input = rows
    .map((r) => {
      if (r.kind !== "diary" || r.deleted_at !== null)
        throw new Error("部分日记不可读取");
      return JSON.stringify({
        author: r.owner_id === uid ? "我" : "伴侣",
        date: r.payload.date || "",
        title: r.payload.title || "",
        content: r.payload.content || "",
      });
    })
    .join("\n");
  if (input.length > 120000)
    throw new Error(
      "全部日记超过本次 120000 字符处理容量，尚未发送任何内容，请联系维护者扩容",
    );
  const chunks: string[] = [];
  for (let i = 0; i < input.length; i += 24000)
    chunks.push(input.slice(i, i + 24000));
  return chunks;
}
