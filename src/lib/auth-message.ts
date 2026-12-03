export function authMessage(error: unknown) {
  const text = error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error);
  if (/otp_expired|expired|invalid.*link|access_denied/i.test(text))
    return "验证链接已过期或已经使用。请重新发送邮件，点击最新邮件正文中的验证按钮；底部网站地址只会打开首页。";
  if (/Error sending.*email|smtp|535/i.test(text))
    return "验证邮件发送失败。请检查发信邮箱的 SMTP 服务是否开启、授权码是否正确，以及发件人与 SMTP 用户名是否一致；修复后重新尝试注册或发信。";
  if (/Email not confirmed/i.test(text))
    return "邮箱尚未验证，请点击最新邮件正文里的 Confirm your mail 按钮，底部网站地址不能完成验证。";
  if (/rate limit|too many requests/i.test(text))
    return "请求过于频繁，请稍后再试。";
  if (/Invalid login credentials/i.test(text))
    return "邮箱或密码不正确。请确认邮箱已验证；使用免密码邮件登录的账号可在登录后设置密码，已有密码可通过“找回密码”重设。";
  return text;
}
