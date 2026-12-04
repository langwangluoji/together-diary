import { expect, it } from 'vitest';
import { makeRecord } from '../src/lib/model';
import { shareOwnDiary } from '../src/lib/diary-sharing';
it('queues own private diaries for the bound space without changing content',()=>{
 const r=makeRecord('diary',{title:'旧日记'},'me',null,'private');
 const next=shareOwnDiary(r,'me','space');
 expect(next).toMatchObject({visibility:'couple',space_id:'space',pending:true,payload:r.payload});
 expect(next?.editId).not.toBe(r.editId);
 expect(shareOwnDiary(next!,'me','space')).toBeNull();
});
it('leaves other accounts, other spaces, trash, conflicts and non-diaries alone',()=>{
 const r=makeRecord('diary',{title:'旧日记'},'me',null,'private');
 for(const record of [{...r,owner_id:'partner'},{...r,deleted_at:'2026-12-01'},{...r,conflict:null},{...r,kind:'photo' as const},{...r,space_id:'old-space'}])
 expect(shareOwnDiary(record,'me','space')).toBeNull();
 expect(shareOwnDiary(r,'me',null)).toBeNull();
});

it('shares own footprint annotations after binding, without changing unrelated checkins',()=>{
 const r=makeRecord('checkin',{title:'家',category:'footprint-place'},'me',null,'private');
 expect(shareOwnDiary(r,'me','space')).toMatchObject({visibility:'couple',space_id:'space'});
 expect(shareOwnDiary({...r,payload:{title:'打卡'}},'me','space')).toBeNull();
});
