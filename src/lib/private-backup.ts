import type { LocalRecord, RecordItem } from "./model";
/** Delegation belongs to the author: never include partner rows or conflict copies. */
export function ownBackupRecords(
  records: LocalRecord[],
  owner: string,
): RecordItem[] {
  return records
    .filter((r) => r.owner_id === owner && !r.deleted_at)
    .map((r) => ({
      id: r.id,
      owner_id: r.owner_id,
      space_id: r.space_id,
      visibility: r.visibility,
      kind: r.kind,
      payload: structuredClone(r.payload),
      version: r.version,
      updated_at: r.updated_at,
      deleted_at: null,
    }));
}
