import { afterEach, it, expect, vi } from "vitest";
const mocks=vi.hoisted(()=>({state:{allowed:true,configured:true,enabled:true,registered:false,registrationId:"device-123",bindingId:"binding-1",ownerId:"owner-1",spaceId:"space-1"},call:vi.fn(),disable:vi.fn(),mark:vi.fn(),enable:vi.fn(),permission:vi.fn()}));
vi.mock("../src/lib/cloud",()=>({call:mocks.call}));
vi.mock("../src/features/notifications/native",()=>({notifications:{status:vi.fn(async()=>mocks.state),disable:mocks.disable,markRegistered:mocks.mark,enable:mocks.enable,requestPermission:mocks.permission}}));
import { registerCurrent, disableNotifications, enableNotifications } from "../src/features/notifications/client";
afterEach(()=>{vi.clearAllMocks();mocks.state={allowed:true,configured:true,enabled:true,registered:false,registrationId:"device-123",bindingId:"binding-1",ownerId:"owner-1",spaceId:"space-1"};});
it("does not register a different account or space",async()=>{
 expect(await registerCurrent("other","space-1")).toBe(false);expect(await registerCurrent("owner-1","other-space")).toBe(false);expect(mocks.call).not.toHaveBeenCalled();
});
it("binds the registration RPC to its actor and only then marks registered",async()=>{
 await registerCurrent("owner-1","space-1");expect(mocks.call).toHaveBeenCalledWith("register_push_device",{p_registration_id:"device-123",p_binding_id:"binding-1",p_actor:"owner-1"});expect(mocks.mark).toHaveBeenCalledWith({ownerId:"owner-1",bindingId:"binding-1"});
});
it("disables local delivery even if remote unregister fails",async()=>{
 mocks.call.mockRejectedValueOnce(Error("offline"));await expect(disableNotifications("owner-1")).rejects.toThrow("offline");expect(mocks.disable).toHaveBeenCalled();expect(mocks.disable.mock.invocationCallOrder[0]).toBeLessThan(mocks.call.mock.invocationCallOrder[0]);
});
it("permission denial never initializes the push SDK",async()=>{
 mocks.permission.mockResolvedValueOnce({...mocks.state,allowed:false});await expect(enableNotifications("owner-1","space-1")).rejects.toThrow("允许");expect(mocks.enable).not.toHaveBeenCalled();
});

it("serializes an old registration before a replacement binding",async()=>{
 mocks.state={...mocks.state,bindingId:"old-delayed"};let release:()=>void=()=>{};
 mocks.call.mockImplementationOnce(()=>new Promise<void>(resolve=>{release=resolve;}));
 const old=registerCurrent("owner-1","space-1");await vi.waitFor(()=>expect(mocks.call).toHaveBeenCalledTimes(1));
 mocks.state={...mocks.state,bindingId:"new-binding"};const next=registerCurrent("owner-1","space-1");
 expect(mocks.call).toHaveBeenCalledTimes(1);release();expect(await old).toBe(false);expect(await next).toBe(true);
 expect(mocks.call.mock.calls.map(x=>x[1].p_binding_id)).toEqual(["old-delayed","new-binding"]);
 expect(mocks.mark).toHaveBeenLastCalledWith({ownerId:"owner-1",bindingId:"new-binding"});
});
it("a permission response after leaving the account cannot initialize push",async()=>{
 mocks.permission.mockResolvedValueOnce(mocks.state);await expect(enableNotifications("owner-1","space-1",()=>false)).rejects.toThrow("切换");expect(mocks.enable).not.toHaveBeenCalled();
});
