export function authMessage(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  if (/Error sending.*email|smtp|535/i.test(text))
    return "验证邮件发送失败。请检查发信邮箱的 SMTP 服务是否开启、授权码是否正确，以及发件人与 SMTP 用户名是否一致；修复后重新尝试注册或发信。";
  if (/Email not confirmed/i.test(text))
    return "邮箱尚未验证，请先打开验证邮件中的链接。";
  if (/rate limit|too many requests/i.test(text))
    return "请求过于频繁，请稍后再试。";
  if (/Invalid login credentials/i.test(text))
    return "邮箱或密码不正确，请检查后重试。";
  return text;
}
