import { call } from "../../lib/cloud";
import { nativeRecorder } from "./native";
function deviceId() {
 let id=localStorage.getItem("td-position-device");
 if(!id){id=crypto.randomUUID();localStorage.setItem("td-position-device",id);}
 return id;
}
export async function prepareLatestUpload(actor:string,active:()=>boolean) {
 if(!navigator.onLine || !active())return;
 if((await nativeRecorder.uploadReady({ownerId:actor})).ready || !active())return;
 const token=await call<string>("couple_device_register",{p_actor:actor,p_device:deviceId()});
 if(!active())return;
 await nativeRecorder.configureUpload({ownerId:actor,token,apiKey:import.meta.env.VITE_SUPABASE_ANON_KEY||""});
 if(!active())await nativeRecorder.clearUpload();
}
export async function revokeLatestUpload(actor:string) {
 await nativeRecorder.stop();
 await nativeRecorder.clearUpload();
 const id=localStorage.getItem("td-position-device");
 if(id) await call("couple_device_revoke",{p_device:id,p_actor:actor}).catch(()=>{});
}
