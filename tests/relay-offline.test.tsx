// @vitest-environment jsdom
import { render,fireEvent,screen,waitFor,cleanup } from "@testing-library/react";
import { expect,it,vi,afterEach } from "vitest";
import { webcrypto } from "node:crypto";
import { seal } from "../src/features/relay/crypto";
import { RelayPanel } from "../src/features/relay/RelayPanel";
const state=vi.hoisted(()=>({imports:[] as unknown[]}));
vi.mock("../src/lib/cloud",()=>({call:vi.fn().mockRejectedValue(new Error("offline"))}));
vi.mock("../src/lib/store",()=>({useDiary:()=>({user:{id:"11111111-1111-4111-8111-111111111111"},importBackup:async(file:File)=>{state.imports.push(file);return 0;},buildOwnBackup:vi.fn()})}));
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
