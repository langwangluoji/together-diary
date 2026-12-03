export async function forEachSync<T>(
  items: T[],
  apply: (item: T) => Promise<void>,
): Promise<string[]> {
  const errors: string[] = [];
  for (const item of items) {
    try {
      await apply(item);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
  }
  return errors;
}
export async function readPages<T extends { id: string }>(
  fetchAfter: (after: string | null) => Promise<T[]>,
  size = 500,
) {
  const rows: T[] = [];
  let after: string | null = null;
  while (true) {
    const page = await fetchAfter(after);
    rows.push(...page);
    if (page.length < size) break;
    const next = page[page.length - 1].id;
    if (next === after) throw new Error("同步分页未前进");
    after = next;
  }
  return rows;
}
