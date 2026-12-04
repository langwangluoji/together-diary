import { useEffect } from "react";
import { useDiary } from "../../lib/store";
import { isNative } from "./native";
import { bindNativeIdentity, prepareLatestUpload } from "./native-upload";
export function NativeIdentityGuard() {
  const d = useDiary();
  useEffect(() => {
    if (!d.ready || !isNative) return;
    let active = true;
    const id = d.user?.id;
    const fail = () => {
      if (active)
        d.setError(
          "后台位置同步暂不可用；本机记录会继续，联网后请重新打开 App。",
        );
    };
    void bindNativeIdentity(id ?? null).catch(fail);
    const run = () => {
      if (id) void prepareLatestUpload(id, () => active).catch(fail);
    };
    run();
    window.addEventListener("online", run);
    window.addEventListener("focus", run);
    return () => {
      active = false;
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
    };
  }, [d.ready, d.user?.id]);
  return null;
}
