// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { listPoints } from "../src/features/tracks/db";
import { render,fireEvent,screen,waitFor,cleanup } from "@testing-library/react";
import { expect,it,vi,afterEach } from "vitest";
import { webcrypto } from "node:crypto";
import { seal } from "../src/features/relay/crypto";
import { RelayPanel } from "../src/features/relay/RelayPanel";
const state=vi.hoisted(()=>({imports:[] as unknown[]}));
vi.mock("../src/lib/cloud",()=>({call:vi.fn().mockRejectedValue(new Error("offline"))}));
vi.mock("../src/lib/store",()=>({useDiary:()=>({ns:"offline-recovery",user:{id:"11111111-1111-4111-8111-111111111111"},importBackup:async(file:File)=>{state.imports.push(file);return 0;},buildOwnBackup:vi.fn()})}));
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();state.imports=[];});
it.each(["original legacy phrase","0123456789abcdef0123456789abcdef"])("persists an offline snapshot with supplied recovery material: %s",async(secret)=>{
 vi.stubGlobal("crypto",webcrypto);
 vi.spyOn(window,"confirm").mockReturnValue(true);
 const id="22222222-2222-4222-8222-222222222222";
 const raw=JSON.stringify(await seal({id,owner_id:"11111111-1111-4111-8111-111111111111",kind:"snapshot"},{format:"together-diary",version:1,records:[],blobs:[]},secret));
 render(<RelayPanel/>);
 fireEvent.change(screen.getByLabelText("旧版恢复口令（新数据留空）"),{target:{value:secret}});
 fireEvent.change(screen.getByLabelText(/从电脑归档恢复自己的快照/),{target:{files:[{name:id+".json",size:raw.length,text:async()=>raw}]}});
 await waitFor(()=>expect(screen.getByText("已从电脑归档恢复 0 条私人副本")).toBeTruthy());
 expect(state.imports).toHaveLength(1);
});

it('restores encrypted track archives offline using recovery material and deduplicates points',async()=>{
 vi.stubGlobal('crypto',webcrypto);
 const owner='11111111-1111-4111-8111-111111111111',id='33333333-3333-4333-8333-333333333333',secret='offline track recovery material';
 const raw=JSON.stringify(await seal({id,owner_id:owner,kind:'track'},{format:'together-tracks',version:1,points:[{id:'restore-point',capturedAt:1700000000000,latitude:30,longitude:104,accuracy:10,segmentId:'trip',source:'android',coordinateSystem:'WGS84'}]},secret));
 render(<RelayPanel/>);fireEvent.change(screen.getByLabelText('旧版恢复口令（新数据留空）'),{target:{value:secret}});
 const file={name:id+'.json',size:raw.length,text:async()=>raw};
 fireEvent.change(screen.getByLabelText(/恢复我的足迹归档/),{target:{files:[file,file]}});
 await screen.findByText(/已恢复 2 个轨迹点到本机/);
 const points=await listPoints('offline-recovery');expect(points).toHaveLength(1);expect(points[0]).toMatchObject({ownerId:owner,pending:false});
});
