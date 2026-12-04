import { call } from "../../lib/cloud";
import { seal, open, fingerprint } from "./crypto";
import type { Identity, RelayKind, Envelope } from "./crypto";
export interface RelayItemUpload extends Identity {
  envelope: Envelope;
  sha256: string;
  bytes: number;
}
export interface RelayItem extends RelayItemUpload {
  created_at: string;
}
export type RelayMetadata = Omit<RelayItem, "envelope"> & {
  can_receive: boolean;
};
export type Scope = "history" | "archive";
export interface Grant {
  grantee_id: string;
  scope: Scope;
  email: string;
}
export async function prepareRelay(
  ownerId: string,
  kind: RelayKind,
  payload: unknown,
  passphrase: string,
  id: string = crypto.randomUUID(),
): Promise<RelayItemUpload> {
  const identity = { id, owner_id: ownerId, kind };
  const envelope = await seal(identity, payload, passphrase);
  return { ...identity, envelope, ...(await fingerprint(envelope)) };
}
export function putRelay(prepared: RelayItemUpload) {
  return call<string>("relay_put", { p_row: prepared });
}
export async function uploadRelay(
  ownerId: string,
  kind: RelayKind,
  payload: unknown,
  passphrase: string,
  id?: string,
) {
  return putRelay(await prepareRelay(ownerId, kind, payload, passphrase, id));
}
export async function listRelay(kind?: RelayKind) {
  const items: RelayMetadata[] = [];
  let after: string | null = null;
  for (;;) {
    const page: RelayMetadata[] = await call("relay_page", {
      p_after: after,
      p_limit: 25,
      p_kind: kind ?? null,
    });
    items.push(...page);
    if (page.length < 25) return items;
    after = page[page.length - 1].id;
  }
}
export async function readRelay<T>(
  metadata: RelayMetadata,
  passphrase: string,
) {
  const [item] = await call<RelayItem[]>("relay_get", { p_item: metadata.id });
  if (!item) throw new Error("该对象已回收或授权已撤回");
  return decryptRelay<T>(item, passphrase);
}
export async function decryptRelay<T>(
  item: RelayItemUpload,
  passphrase: string,
) {
  const { sha256, bytes } = await fingerprint(item.envelope);
  if (sha256 !== item.sha256 || bytes !== item.bytes)
    throw new Error("密文完整性校验失败");
  return open<T>(item, item.envelope, passphrase);
}
export function acknowledgeRelay(
  item: RelayMetadata,
  role: "archive" | "received",
  actor: string,
) {
  return call<void>("relay_receipt", {
    p_item: item.id,
    p_actor: actor,
    p_role: role,
    p_sha256: item.sha256,
  });
}
export const listGrants = () => call<Grant[]>("relay_grants_list");
export const grantRelay = (scope: Scope, email: string, actor: string) =>
  call<void>("relay_grant", { p_scope: scope, p_email: email, p_actor: actor });
export const revokeRelay = (scope: Scope, grantee: string, actor: string) =>
  call<void>("relay_revoke", {
    p_scope: scope,
    p_grantee: grantee,
    p_actor: actor,
  });
export const gcSetting = () => call<boolean>("relay_gc_enabled");
export const setGc = (enabled: boolean, actor: string) =>
  call<void>("relay_gc_setting", { p_enabled: enabled, p_actor: actor });
export const collectRelay = (actor: string) =>
  call<number>("relay_collect", { p_actor: actor });
