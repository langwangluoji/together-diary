import { call } from "../../lib/cloud";
import type { RelayKind } from "./crypto";
export function accountKey(owner: string, kind: RelayKind, actor: string) {
  return call<string | null>("relay_account_key", {
    p_owner: owner,
    p_kind: kind,
    p_actor: actor,
  });
}
export async function ownKey(actor: string, kind: RelayKind) {
  const key = await accountKey(actor, kind, actor);
  if (!key) throw new Error("账号密钥暂不可用，请联网后重试");
  return key;
}
export async function accountKeys(
  owner: string,
  kind: RelayKind,
  actor: string,
): Promise<string[]> {
  const [current, old] = await Promise.all([
    accountKey(owner, kind, actor),
    owner === actor
      ? call<string[]>("relay_legacy_keys", {
          p_owner: owner,
          p_kind: kind,
          p_actor: actor,
        })
      : Promise.resolve([]),
  ]);
  return [...new Set([...(current ? [current] : []), ...old])];
}
export const rememberLegacy = (
  actor: string,
  kind: RelayKind,
  secret: string,
) =>
  call<void>("relay_remember_legacy", {
    p_actor: actor,
    p_kind: kind,
    p_secret: secret,
  });
export async function withKeys<T>(
  keys: string[],
  read: (key: string) => Promise<T>,
): Promise<T> {
  for (const key of keys) {
    try {
      return await read(key);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "OperationError")) throw e;
    }
  }
  throw new DOMException(
    "旧版加密档需要原口令，请在高级恢复中输入一次",
    "OperationError",
  );
}
