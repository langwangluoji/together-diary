// @vitest-environment node
import { expect, it } from "vitest";
import { seal, open, canonical } from "../src/features/relay/crypto";
const identity = {
  id: crypto.randomUUID(),
  owner_id: crypto.randomUUID(),
  kind: "track" as const,
};
it("authenticates the item identity, secret and ciphertext", async () => {
  const secret = "long example secret";
  const encrypted = await seal(identity, [1, 2], secret);
  expect(await open(identity, encrypted, secret)).toEqual([1, 2]);
  expect(JSON.parse(canonical(encrypted))).toEqual(encrypted);
  await expect(
    open({ ...identity, id: crypto.randomUUID() }, encrypted, secret),
  ).rejects.toThrow();
  await expect(open(identity, encrypted, secret + "!")).rejects.toThrow();
  await expect(
    open(identity, { ...encrypted, ciphertext: "AAAA" }, secret),
  ).rejects.toThrow();
});
