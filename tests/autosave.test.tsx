// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { DiaryApp } from '../src/App';
const api=vi.hoisted(()=>({save:vi.fn()}));
vi.mock('../src/lib/store',()=>({useDiary:()=>({ns:'auto-ui',uid:'auto-ui',ready:true,records:[],profile:{nickname:'我'},members:[],status:'local',space:null,user:null,save:api.save,setError:vi.fn()}),download:vi.fn()}));
afterEach(()=>{cleanup();vi.useRealTimers();localStorage.clear();vi.clearAllMocks()});
it('saves typing after a pause and reuses the record for subsequent edits',async()=>{
 vi.useFakeTimers();
 api.save.mockImplementation(async (_k,p,v,old)=>({...old,payload:p,visibility:v}));
 render(<DiaryApp/>);
 fireEvent.click(screen.getAllByRole('button',{name:'此刻',exact:true})[0]);
 fireEvent.click(screen.getByRole('button',{name:'写今天的日记'}));
 await act(async()=>{await vi.advanceTimersByTimeAsync(1000)});
 expect(api.save).not.toHaveBeenCalled();
 fireEvent.change(screen.getByRole('textbox',{name:'标题'}),{target:{value:'one'}});
 await act(async()=>{await vi.advanceTimersByTimeAsync(1000)});
 expect(api.save).toHaveBeenCalledTimes(1);
 const id=api.save.mock.calls[0][3].id;
 fireEvent.change(screen.getByRole('textbox',{name:'标题'}),{target:{value:'two'}});
 await act(async()=>{await vi.advanceTimersByTimeAsync(1000)});
 expect(api.save).toHaveBeenCalledTimes(2);
 expect(api.save.mock.calls[1][3].id).toBe(id);
 expect(api.save.mock.calls[1][1].title).toBe('two');
});
it('serializes edits typed while saving and flushes before closing',async()=>{
 vi.useFakeTimers(); let release:()=>void=()=>{};
 api.save.mockImplementationOnce(async(_k,p,v,old)=>{await new Promise<void>(r=>{release=r});return {...old,payload:p,visibility:v}})
 .mockImplementation(async(_k,p,v,old)=>({...old,payload:p,visibility:v}));
 render(<DiaryApp/>);fireEvent.click(screen.getAllByRole('button',{name:'此刻',exact:true})[0]);
 fireEvent.click(screen.getByRole('button',{name:'写今天的日记'}));
 fireEvent.change(screen.getByRole('textbox',{name:'标题'}),{target:{value:'first'}});
 await act(async()=>{await vi.advanceTimersByTimeAsync(1000)});
 fireEvent.change(screen.getByRole('textbox',{name:'标题'}),{target:{value:'latest'}});
 fireEvent.click(screen.getByRole('button',{name:'关闭编辑器'}));
 expect(screen.getByRole('dialog')).toBeTruthy();
 await act(async()=>{release();await Promise.resolve()});
 expect(api.save).toHaveBeenCalledTimes(2);
 expect(api.save.mock.calls[1][1].title).toBe('latest');
 expect(screen.queryByRole('dialog')).toBeNull();
});
it('allows closing after a save conflict and keeps the draft for recovery',async()=>{
 api.save.mockRejectedValue(new Error('conflict'));
 render(<DiaryApp/>);fireEvent.click(screen.getAllByRole('button',{name:'此刻',exact:true})[0]);
 fireEvent.click(screen.getByRole('button',{name:'写今天的日记'}));
 fireEvent.change(screen.getByRole('textbox',{name:'标题'}),{target:{value:'recover me'}});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'关闭编辑器'}));});
 expect(screen.queryByRole('dialog')).toBeNull();
 expect(localStorage.getItem('draft:auto-ui:diary')).toContain('recover me');
});
