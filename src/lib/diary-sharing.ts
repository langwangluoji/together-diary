import type { LocalRecord } from './model';
export function shareOwnDiary(record: LocalRecord, owner: string, space: string | null): LocalRecord | null {
  const sharedKind=record.kind==='diary'||(record.kind==='checkin'&&['footprint-place','footprint-mode'].includes(String(record.payload.category)));
  if (!space || !sharedKind || record.owner_id !== owner || record.deleted_at ||
      record.conflict !== undefined || record.visibility !== 'private' || record.space_id) return null;
  return {...record, visibility:'couple', space_id:space, pending:true,
    editId:crypto.randomUUID(), updated_at:new Date().toISOString()};
}
