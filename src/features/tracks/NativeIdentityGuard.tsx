import { useEffect, useRef } from "react";
import { useDiary } from "../../lib/store";
import { isNative, nativeRecorder } from "./native";
/** Stop native recording on identity change, even when the map screen is closed. */
export function NativeIdentityGuard() {
  const d = useDiary(),
    previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!d.ready || !isNative) return;
    const id = d.user?.id;
    if (previous.current !== undefined && previous.current !== id)
      void nativeRecorder
        .stop()
        .catch(() =>
          d.setError("切换账户时未能停止原生记录，请在通知栏停止记录"),
        );
    else
      void nativeRecorder
        .status()
        .then((s) => {
          if (s.recording && s.ownerId !== id) return nativeRecorder.stop();
        })
        .catch(() => {});
    previous.current = id ?? "";
  }, [d.ready, d.user?.id]);
  return null;
}
