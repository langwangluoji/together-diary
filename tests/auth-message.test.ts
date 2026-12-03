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
it('handles plain Supabase errors and expired verification links', () => {
  expect(authMessage({message:'Invalid login credentials',code:'invalid_credentials'})).toContain('密码');
  expect(authMessage({message:'Email link is invalid or has expired',code:'otp_expired'})).toContain('最新');
});
