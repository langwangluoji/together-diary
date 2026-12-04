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
  ["RATE_LIMITED", "请求过于频繁，请至少等待60秒后再试；每天最多发送10次验证码或测试通知。"],
  ["PROVIDER_TOKEN_INVALID", "PushPlus Token 无效，请从当前 PushPlus 账号重新复制。"],
  ["PROVIDER_IDENTITY_REQUIRED", "PushPlus 账号需要实名认证。请在 PushPlus 官网完成认证后再试。"],
  ["PROVIDER_ACCOUNT_RESTRICTED", "PushPlus 账号的发送功能受限，请登录官网查看账号状态。"],
  ["PROVIDER_API_DISABLED", "PushPlus 接口调用未启用，请登录官网检查接口设置。"],
  ["PROVIDER_IP_DENIED", "PushPlus 拒绝了当前服务的访问，请检查官网的接口 IP 限制。"],
  ["PROVIDER_CREDIT_LOW", "PushPlus 账号的发送额度不足，请登录官网查看。"],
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
      start: "暂未确认验证码发送结果。若微信中没有收到验证码，请给 ClawBot 发一条消息，等待至少 60 秒后重试。",
      verify: "验证失败。请检查验证码是否正确或重新获取。",
      unbind: "暂时无法解绑微信，请重试。",
      test: "暂未确认测试通知的发送结果。若微信中没有收到通知，请给 ClawBot 发一条消息，等待至少 60 秒后重试。",
    };
    throw new Error(actionError[body.action]);
  }
  return data;
}
