import { call } from "../../lib/cloud";
import { notifications } from "./native";
let lastRegistration="", registeredAt=0;
let registrationQueue:Promise<unknown>=Promise.resolve();
function ordered<T>(action:()=>Promise<T>):Promise<T> {const next=registrationQueue.then(action,action);registrationQueue=next.catch(()=>{});return next;}
export async function disableNotifications(actor:string) {
  const state=await notifications.status();
  await notifications.disable();lastRegistration="";
  if(state.ownerId===actor && state.registrationId && state.bindingId)
    await ordered(()=>call("unregister_push_device",{p_registration_id:state.registrationId,p_binding_id:state.bindingId,p_actor:actor}));
}
export function registerCurrent(actor:string,space:string) { return ordered(async()=>{
 const s=await notifications.status();
 if(!s.enabled || s.ownerId!==actor || s.spaceId!==space || !s.registrationId)return false;
 const key=[actor,space,s.registrationId,s.bindingId].join(":");
 if(lastRegistration===key && Date.now()-registeredAt<600000)return true;
 await call("register_push_device",{p_registration_id:s.registrationId,p_binding_id:s.bindingId,p_actor:actor});
 const now=await notifications.status();
 if(now.ownerId!==actor||now.bindingId!==s.bindingId)return false;
 await notifications.markRegistered({ownerId:actor,bindingId:s.bindingId});
 lastRegistration=key;registeredAt=Date.now();return true;
 });
}
export async function enableNotifications(actor:string,space:string,isActive:()=>boolean=()=>true) {
 const permission=await notifications.requestPermission();
 if(!isActive())throw Error("账号或页面已切换，请重新开启提醒");
 if(!permission.allowed)throw Error("请在系统设置中允许两人日记通知");
 if(!permission.configured)throw Error("此安装包尚未配置推送服务，请更新安装包");
 const binding=crypto.randomUUID();
 await notifications.enable({ownerId:actor,spaceId:space,bindingId:binding,consent:true});
 try {
  for(let i=0;i<30;i++) {
   const state=await notifications.status();
   if(!isActive()||state.ownerId!==actor||state.bindingId!==binding||!state.enabled)throw Error("账号或推送状态已改变");
   if(state.registrationId){if(await registerCurrent(actor,space))return;throw Error("账号已切换，请重新开启");}
   await new Promise(resolve=>setTimeout(resolve,1000));
  }
  throw Error("暂未连上推送服务，请检查网络后重试");
 } catch(error) {const current=await notifications.status();if(current.bindingId===binding)await notifications.disable();throw error;}
}
