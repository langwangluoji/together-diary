// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
const fake = vi.hoisted(() => ({
  call: vi.fn(),
  stop: vi.fn().mockResolvedValue(undefined),
  clear: vi.fn().mockResolvedValue(undefined),
  configure: vi.fn().mockResolvedValue(undefined),
  ready: vi.fn().mockResolvedValue({ ready: false }),
  status: vi.fn().mockResolvedValue({ recording: false, pendingOwnerId: "a" }),
}));
vi.mock("../src/lib/cloud", () => ({ call: fake.call }));
vi.mock("../src/features/tracks/native", () => ({
  nativeRecorder: {
    stop: fake.stop,
    clearUpload: fake.clear,
    configureUpload: fake.configure,
    uploadReady: fake.ready,
    status: fake.status,
  },
}));
it("stops pending A immediately and revokes a registration completed after logout without clearing B", async () => {
  const m = await import("../src/features/tracks/native-upload");
  expect(typeof m.bindNativeIdentity).toBe("function");
  await m.bindNativeIdentity("a");
  let resolve!: (s: string) => void;
  fake.call.mockImplementation((name: string, args: any) =>
    name === "couple_device_register" && args.p_actor === "a"
      ? new Promise<string>((r) => (resolve = r))
      : Promise.resolve(
          name === "couple_device_register" ? "b".repeat(64) : undefined,
        ),
  );
  const a = m.prepareLatestUpload("a", () => true);
  await vi.waitFor(() => expect(resolve).toBeDefined());
  const before = fake.stop.mock.calls.length;
  const logout = m.revokeLatestUpload("a");
  expect(fake.stop.mock.calls.length).toBeGreaterThan(before);
  const transition = m.bindNativeIdentity("b");
  const b = m.prepareLatestUpload("b", () => true);
  resolve("a".repeat(64));
  await Promise.all([a, logout, transition, b]);
  expect(fake.configure.mock.calls.map((x) => x[0].ownerId)).toEqual(["b"]);
  expect(
    fake.call.mock.calls.some(
      ([name, args]) =>
        name === "couple_device_forget" && args.p_token === "a".repeat(64),
    ),
  ).toBe(true);
  const configuredAt = fake.configure.mock.invocationCallOrder.at(-1)!;
  expect(
    fake.clear.mock.invocationCallOrder.every((n) => n < configuredAt),
  ).toBe(true);
});
