// @vitest-environment jsdom
import React from 'react';
import { it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { RouteSummary } from './RouteSummary';
import { cloud } from '../../lib/cloud';
vi.mock('../../lib/store',()=>({useDiary:()=>({uid:'me',user:{id:'me'},space:null})}));
vi.mock('../../lib/cloud',()=>({cloud:{functions:{invoke:vi.fn(async()=>({data:{summary:'路线回顾'},error:null}))}}}));
afterEach(cleanup);
it('requires consent before sending own aggregates and resets consent afterwards',async()=>{
 render(<RouteSummary events={[{id:'x',ownerId:'me',kind:'move',start:1700000000000,end:1700003600000,latitude:31,longitude:121,distance:1000,mode:'walking',points:[]}]} label='本周' close={()=>{}}/>);
 const button=screen.getByRole('button',{name:'生成路线总结'});
 expect((button as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(button);
 await waitFor(()=>expect(screen.getByText('路线回顾')).toBeTruthy());
 expect(cloud!.functions.invoke).toHaveBeenCalledWith('route-summary',expect.objectContaining({body:expect.objectContaining({acknowledged:true})}));
 expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
});

it('does not display a late response after the selected route changes',async()=>{
 let finish:(value:any)=>void=()=>{};
 vi.mocked(cloud!.functions.invoke).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}) as any);
 const event={id:'x',ownerId:'me',kind:'move' as const,start:1700000000000,end:1700003600000,latitude:31,longitude:121,distance:1000,mode:'walking' as const,points:[]};
 const view=render(<RouteSummary events={[event]} label='旧范围' close={()=>{}}/>);
 fireEvent.click(screen.getByRole('checkbox'));fireEvent.click(screen.getByRole('button',{name:'生成路线总结'}));
 view.rerender(<RouteSummary events={[{...event,distance:2000}]} label='新范围' close={()=>{}}/>);
 finish({data:{summary:'不应显示的旧总结'},error:null});
 await waitFor(()=>expect(screen.getByRole('button',{name:'生成路线总结'})).toBeTruthy());
 expect(screen.queryByText('不应显示的旧总结')).toBeNull();
});
