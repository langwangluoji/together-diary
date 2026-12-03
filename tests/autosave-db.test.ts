import 'fake-indexeddb/auto';
import { it, expect } from 'vitest';
import * as db from '../src/lib/db';
import { makeRecord } from '../src/lib/model';
it('uses the acknowledged version for the next typing save without creating duplicates', async () => {
 const r=makeRecord('diary',{title:'first'},'auto',null,'private');
 await db.putLocal('auto',r);
 await db.commitSync('auto',r,{...r,version:1});
 const saved=await db.saveEdit('auto',{...r,payload:{title:'second'},editId:'second'},r);
 expect(saved.baseVersion).toBe(1);
 expect((await db.getRecords('auto'))).toHaveLength(1);
 expect(saved.payload.title).toBe('second');
});
it('refuses to replace a remote edit or a conflict with an old open editor', async () => {
 const r=makeRecord('diary',{title:'first'},'conflict-auto',null,'private');
 await db.putLocal('conflict-auto',{...r,payload:{title:'remote'},baseVersion:2});
 await expect(db.saveEdit('conflict-auto',{...r,payload:{title:'mine'}},r)).rejects.toThrow();
 expect((await db.getRecords('conflict-auto'))[0].payload.title).toBe('remote');
 await db.putLocal('conflict-auto',{...r,conflict:null});
 await expect(db.saveEdit('conflict-auto',r,r)).rejects.toThrow();
});
it('accepts a server acknowledgement whose JSON keys were reordered',async()=>{
 const r=makeRecord('diary',{title:'a',content:'b'},'order-auto',null,'private');
 await db.putLocal('order-auto',r);
 await db.commitSync('order-auto',r,{...r,payload:{content:'b',title:'a'},version:1});
 const saved=await db.saveEdit('order-auto',{...r,payload:{title:'a',content:'next'}},r);
 expect(saved.baseVersion).toBe(1);
});
