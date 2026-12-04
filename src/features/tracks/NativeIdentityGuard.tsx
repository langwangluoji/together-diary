import { useEffect, useRef } from "react";
import { useDiary } from "../../lib/store";
import { isNative, nativeRecorder } from "./native";
import { prepareLatestUpload } from "./native-upload";
/** Serialize transitions so late configuration cannot overwrite a new account. */
export function NativeIdentityGuard() {
 const d=useDiary(),queue=useRef(Promise.resolve());
 useEffect(()=>{
  if(!d.ready||!isNative)return;
  let active=true;
  const id=d.user?.id;
  const run=()=>{
   queue.current=queue.current.catch(()=>{}).then(async()=>{
    if(!active)return;
    const status=await nativeRecorder.status();
    if(!active)return;
    if(status.recording && status.ownerId!==id)await nativeRecorder.stop();
    if(!id)await nativeRecorder.clearUpload();
    else await prepareLatestUpload(id,()=>active);
   }).catch(()=>{if(active)d.setError("后台位置同步暂不可用；本机记录会继续，联网后请重新打开 App。");});
  };
  run();window.addEventListener("online",run);window.addEventListener("focus",run);
  return ()=>{active=false;window.removeEventListener("online",run);window.removeEventListener("focus",run);};
 },[d.ready,d.user?.id]);
 return null;
}
