import {it,expect} from 'vitest';
import {writeFolderBackup} from '../src/lib/folder-backup';
import type {Backup} from '../src/lib/model';
function folder(permission='granted') {
 const files=new Map<string,string>();let aborts=0;
 const dir:any={name:'test-folder',queryPermission:async()=>permission,getDirectoryHandle:async(name:string)=>{expect(name).toMatch(/^(两人日记备份|account-a)$/);return dir},getFileHandle:async(name:string)=>({createWritable:async()=>{
  let pending='';return {write:async(data:string)=>{pending=data},close:async()=>{files.set(name,pending)},abort:async()=>{aborts++}};
 }})};return {dir,files,aborts:()=>aborts};
}
const backup:Backup={format:'together-diary',version:1,records:[],blobs:[{id:'photo',data:'data:image/jpeg;base64,YQ=='}]};
it('writes a complete restorable backup including photo bytes',async()=>{
 const f=folder();await writeFolderBackup(f.dir,'account-a',backup,()=>true);
 expect(JSON.parse(f.files.get('完整备份.json')!)).toEqual(backup);
});
it('does not write without folder permission',async()=>{
 const f=folder('prompt');await expect(writeFolderBackup(f.dir,'account-a',backup,()=>true)).rejects.toThrow('授权');
 expect(f.files.size).toBe(0);
});
it('aborts the temporary file when account access changes before commit',async()=>{
 const f=folder();let checks=0;
 await expect(writeFolderBackup(f.dir,'account-a',backup,()=>++checks===1)).rejects.toThrow();
 expect(f.files.size).toBe(0);expect(f.aborts()).toBe(1);
});
