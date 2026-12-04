export type RelayKind = "track" | "snapshot";
export interface Identity {
  id: string;
  owner_id: string;
  kind: RelayKind;
}
export interface Envelope {
  v: 1;
  salt: string;
  iv: string;
  ciphertext: string;
}
const encoder = new TextEncoder();
function base64(bytes: Uint8Array) {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 32768)
    raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(raw);
}
function binary(value: string) {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
async function derive(secret: string, salt: Uint8Array<ArrayBuffer>) {
  if (Array.from(secret).length < 12)
    throw new Error("恢复口令至少需要 12 个字符");
  const input = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
    input,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function additionalData({ id, owner_id, kind }: Identity) {
  return encoder.encode(JSON.stringify([id, owner_id, kind]));
}
export function canonical({ v, salt, iv, ciphertext }: Envelope) {
  return JSON.stringify({ v, salt, iv, ciphertext });
}
export async function fingerprint(envelope: Envelope) {
  const bytes = encoder.encode(canonical(envelope));
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return {
    bytes: bytes.length,
    sha256: Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join(""),
  };
}
export async function seal(
  identity: Identity,
  payload: unknown,
  secret: string,
): Promise<Envelope> {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(secret, salt);
  const result = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(identity) },
    key,
    encoder.encode(JSON.stringify(payload)),
  );
  return {
    v: 1,
    salt: base64(salt),
    iv: base64(iv),
    ciphertext: base64(new Uint8Array(result)),
  };
}
export async function open<T>(
  identity: Identity,
  envelope: Envelope,
  secret: string,
): Promise<T> {
  const salt = binary(envelope.salt),
    iv = binary(envelope.iv);
  if (envelope.v !== 1 || salt.length !== 16 || iv.length !== 12)
    throw new Error("加密信封格式无效");
  const key = await derive(secret, salt);
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(identity) },
    key,
    binary(envelope.ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}
