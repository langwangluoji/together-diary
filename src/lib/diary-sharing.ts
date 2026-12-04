import type { LocalRecord } from './model';
export function shareOwnDiary(record: LocalRecord, owner: string, space: string | null): LocalRecord | null {
  if (!space || record.kind !== 'diary' || record.owner_id !== owner || record.deleted_at ||
      record.conflict !== undefined || record.visibility !== 'private' || record.space_id) return null;
  return {...record, visibility:'couple', space_id:space, pending:true,
    editId:crypto.randomUUID(), updated_at:new Date().toISOString()};
}
