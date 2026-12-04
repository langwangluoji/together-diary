import { call } from "../../lib/cloud";
import { nativeRecorder } from "./native";
let identity: string | null | undefined;
let generation = 0;
let queue: Promise<void> = Promise.resolve();
function deviceId() {
  let id = localStorage.getItem("td-position-device");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("td-position-device", id);
  }
  return id;
}
function enqueue(action: () => Promise<void>) {
  const work = queue.catch(() => {}).then(action);
  queue = work;
  return work;
}
/** Stop calls bypass network work; configuration and clearing share one barrier. */
export function bindNativeIdentity(actor: string | null): Promise<void> {
  if (identity === actor) return queue;
  const initial = identity === undefined;
  identity = actor;
  const version = ++generation;
  const stop = initial
    ? nativeRecorder.status().then((s) => {
        if (version !== generation) return;
        if (
          (s.recording && s.ownerId !== actor) ||
          (s.pendingOwnerId && s.pendingOwnerId !== actor)
        )
          return nativeRecorder.stop();
      })
    : nativeRecorder.stop();
  return enqueue(async () => {
    await stop;
    if (!initial || !actor) await nativeRecorder.clearUpload();
  });
}
export function prepareLatestUpload(actor: string, active: () => boolean) {
  const version = generation;
  const current = () =>
    active() && identity === actor && version === generation;
  return enqueue(async () => {
    if (!navigator.onLine || !current()) return;
    if (
      (await nativeRecorder.uploadReady({ ownerId: actor })).ready ||
      !current()
    )
      return;
    const token = await call<string>("couple_device_register", {
      p_actor: actor,
      p_device: deviceId(),
    });
    const forget = () =>
      call<void>("couple_device_forget", { p_token: token }).catch(() => {});
    if (!current()) {
      await forget();
      return;
    }
    try {
      await nativeRecorder.configureUpload({
        ownerId: actor,
        token,
        apiKey: import.meta.env.VITE_SUPABASE_ANON_KEY || "",
      });
      if (!current()) {
        await nativeRecorder.clearUpload();
        await forget();
      }
    } catch (e) {
      await forget();
      throw e;
    }
  });
}
export function revokeLatestUpload(actor: string) {
  identity = null;
  ++generation;
  const stop = nativeRecorder.stop();
  return enqueue(async () => {
    await stop;
    await nativeRecorder.clearUpload();
    const id = localStorage.getItem("td-position-device");
    if (id)
      await call("couple_device_revoke", {
        p_device: id,
        p_actor: actor,
      }).catch(() => {});
  });
}
