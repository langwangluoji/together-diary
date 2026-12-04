import { useEffect, useRef, useState } from "react";
import { useDiary } from "../../lib/store";
import { isNative } from "../tracks/native";
import { notifications, type NoticeStatus } from "./native";
import { enableNotifications, disableNotifications, registerCurrent } from "./client";
export function NotificationLifecycle() {
 const d=useDiary();
 useEffect(()=>{
  if(!isNative || !d.ready)return;
  let cancelled=false;
  void (async()=>{
   const state=await notifications.status();if(cancelled)return;
   if(!d.user || state.ownerId!==d.uid){if(state.enabled)await notifications.disable();return;}
   if(d.status!=="synced")return;
   const space=d.space?.id||"";
   if(state.spaceId!==space){await disableNotifications(d.uid);return;}
   if(state.enabled && state.configured) {
    if(!state.allowed || state.diaryAllowed===false){await disableNotifications(d.uid);return;}
    await notifications.resume({ownerId:d.uid,spaceId:space});
    if(!cancelled)await registerCurrent(d.uid,space);
   }
  })().catch(()=>{});
  return ()=>{cancelled=true;};
 },[d.ready,d.uid,!!d.user,d.space?.id,d.status]);
 return null;
}
export function NotificationSettings() {
 const d=useDiary();
 const live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 const [state,setState]=useState<NoticeStatus|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const refresh=()=>notifications.status().then(setState);
 useEffect(()=>{if(!isNative)return;let active=true;const update=()=>void notifications.status().then(s=>{if(active)setState(s);}).catch(()=>{});update();window.addEventListener("focus",update);document.addEventListener("visibilitychange",update);return()=>{active=false;window.removeEventListener("focus",update);document.removeEventListener("visibilitychange",update);};},[]);
 async function run(action:()=>Promise<unknown>,success:string){setBusy(true);setMessage("");try{await action();setMessage(success);}catch(e){setMessage(e instanceof Error?e.message:"通知设置失败，请重试");}finally{await refresh().catch(()=>{});setBusy(false);}}
 return <section className="settings-card"><h2>手机通知</h2>
 {!isNative ? <p>安卓 APP 可在通知栏显示定位记录状态。日记更新提醒可在微信提醒中设置。</p> : <>
 <p>系统权限：{state ? state.allowed?"已允许":"尚未允许":"正在检查…"}</p>
 <div className="track-actions"><button className="secondary" disabled={busy} onClick={()=>void run(async()=>{const result=await notifications.requestPermission();if(!result.allowed)throw Error("请在系统设置中开启通知权限");},"通知权限已允许")}>允许通知</button><button className="text-button" onClick={()=>void run(()=>notifications.openSettings(),"返回 APP 后可查看最新权限状态")}>系统通知设置</button></div>
 <p>定位开启时，通知栏显示获取位置与记录状态，可直接停止记录。</p>
 {state?.diaryAllowed===false && state.allowed && <p role="status">日记通知类别已关闭，请到系统通知设置中开启。</p>}
 <h3>APP 日记提醒</h3>
 {state && !state.configured && <p>此版本尚未配置 APP 日记推送。可使用微信接收日记更新提醒。</p>}
 {state?.configured && <><p>{state.enabled ? state.registered ? "本机推送已登记" : "本机推送正在登记设备" : "本机推送未启用"}</p>
 <p className="muted">同一空间对方更新日记时提醒，自动保存合并发送，通常约 1–3 分钟。通知不显示日记正文。普通推送需要允许后台运行；系统强行结束 APP 后可能收不到。</p>
 {!state?.enabled && <label className="checkbox"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>允许使用极光推送处理必要设备标识与网络信息，以接收日记提醒。</label>}
 {state?.enabled ? <button className="secondary" disabled={busy} onClick={()=>void run(()=>disableNotifications(d.uid),"本机日记提醒已关闭")}>关闭本机日记提醒</button> : <button className="primary" disabled={busy||!consent||!d.user||!d.space||!state?.configured} onClick={()=>void run(()=>enableNotifications(d.uid,d.space!.id,()=>live.current),"设备已登记，请用对方账号更新日记测试提醒")}>{busy?"正在连接推送…":"开启日记提醒"}</button>}
 {(!d.user||!d.space)&&<p className="muted">登录并绑定两人空间后可开启日记提醒。</p>}
 <button className="text-button" onClick={()=>void run(()=>notifications.openBackgroundSettings(),"请将两人日记设为允许后台运行或不限制电池")}>后台运行设置</button>
 <p className="muted">荣耀／小米请允许后台运行和锁屏通知。<a href="https://docs.jiguang.cn/jpush/client/jghgzy_a_i_h" target="_blank" rel="noreferrer">推送服务说明</a></p></>}
 </>}{message&&<p role="status">{message}</p>}</section>;
}
