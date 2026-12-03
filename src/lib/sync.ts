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
