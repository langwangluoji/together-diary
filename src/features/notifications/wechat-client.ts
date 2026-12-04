import { FunctionsHttpError } from "@supabase/supabase-js";
import { cloud } from "../../lib/cloud";

export type WeChatAction =
  | { action: "status" | "unbind" | "test" }
  | { action: "start"; token: string; consent: true }
  | { action: "verify"; code: string };

export interface WeChatStatus {
  bound: boolean;
  pending: boolean;
  pendingExpiresAt?: string;
  lastStatus?: string;
  lastAttemptAt?: string;
  message?: string;
}

const knownErrors: ReadonlyMap<string, string> = new Map([
  ["ACTIVE_SESSION_REQUIRED", "请重新登录后再试。"],
  ["CHALLENGE_INVALID", "验证码错误或已过期。"],
  ["ALREADY_BOUND", "当前账号已有绑定。请重新打开设置查看。"],
  ["TOKEN_UNAVAILABLE", "该 Token 当前无法绑定。"],
  ["RATE_LIMITED", "发送次数已达限制，请稍后再试。"],
  ["NOT_BOUND", "请先完成微信绑定。"],
  ["UNAVAILABLE", "微信提醒服务暂时不可用。"],
]);

export async function requestWeChat(ownerId: string, body: WeChatAction, signal: AbortSignal) {
  if (!cloud) throw new Error("云同步尚未配置。");
  const { data: { session }, error: sessionError } = await cloud.auth.getSession();
  signal.throwIfAborted();
  if (sessionError || !session || session.user.id !== ownerId) {
    throw new Error("登录状态已变化，请重新打开设置。");
  }

  const { data, error } = await cloud.functions.invoke<WeChatStatus>("wechat-notify", {
    body,
    headers: { Authorization: "Bearer " + session.access_token },
    signal,
  });
  if (error || typeof data?.bound !== "boolean" || typeof data.pending !== "boolean") {
    if (error instanceof FunctionsHttpError) {
      const failure = await error.context.json().catch(() => null);
      const message = knownErrors.get(failure?.error);
      if (message) throw new Error(message);
    }
    const actionError = {
      status: "暂时无法查询微信绑定状态，请重试。",
      start: "暂时无法发送验证码。请检查 Token，并在微信中给 ClawBot 发一条消息后重试。",
      verify: "验证失败。请检查验证码是否正确或重新获取。",
      unbind: "暂时无法解绑微信，请重试。",
      test: "暂时无法发送测试通知。请在微信中给 ClawBot 发一条消息后重试。",
    };
    throw new Error(actionError[body.action]);
  }
  return data;
}
