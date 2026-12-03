import { it, expect } from "vitest";
import { authMessage } from "../src/lib/auth-message";
it("explains email service failures without revealing credentials", () =>
  expect(authMessage(new Error("Error sending confirmation email"))).toContain(
    "SMTP",
  ));
it("explains unverified accounts and rate limiting", () => {
  expect(authMessage(new Error("Email not confirmed"))).toContain("验证");
  expect(authMessage(new Error("email rate limit exceeded"))).toContain("稍后");
});
