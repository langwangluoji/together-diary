// @vitest-environment jsdom
import React from 'react';
import {it,expect,vi} from 'vitest';
import {render,screen,act,cleanup} from '@testing-library/react';
const api=vi.hoisted(()=>{
 vi.stubGlobal('showDirectoryPicker',()=>{});
 return {dir:null as any,build:vi.fn()};
});
vi.mock('../src/lib/db',()=>({getMeta:async()=>api.dir,setMeta:async()=>{}}));
vi.mock('../src/lib/store',()=>({useDiary:()=>({ns:'account-a',records:[],buildBackup:api.build})}));
import {FolderBackup} from '../src/components/FolderBackup';
it('retries a failed backup on reconnect even when records have not changed',async()=>{
 vi.useFakeTimers();let committed='';
 const directory:any={name:'backup',queryPermission:async()=>'granted',getDirectoryHandle:async()=>directory,getFileHandle:async()=>({createWritable:async()=>{
  let pending='';return {write:async(s:string)=>{pending=s},close:async()=>{committed=pending},abort:async()=>{}};
 }})};api.dir=directory;
 api.build.mockRejectedValueOnce(new Error('offline photo')).mockResolvedValue({format:'together-diary',version:1,records:[],blobs:[]});
 render(<FolderBackup visible/>);
 await act(async()=>{await Promise.resolve()});
 await act(async()=>{await vi.advanceTimersByTimeAsync(10000)});
 expect(screen.getByRole('status').textContent).toContain('offline photo');
 expect(committed).toBe('');
 await act(async()=>{window.dispatchEvent(new Event('online'))});
 await act(async()=>{await vi.advanceTimersByTimeAsync(10000)});
 expect(JSON.parse(committed).format).toBe('together-diary');
 expect(screen.getByRole('status').textContent).toContain('已备份');
 cleanup();vi.useRealTimers();vi.unstubAllGlobals();
});
