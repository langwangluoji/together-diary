/** Parse locally; never follow an untrusted URL or log credentials. */
export function parseLoginInput(origin,email,input) {
  const value=input.trim();
  if (/^\d{6,10}$/.test(value)) return {type:'verify',body:{email,token:value,type:'email'}};
  let url;
  try {url=new URL(value);} catch {throw Error('请输入邮件验证码，或右键 Sign in 复制的完整链接。');}
  if(url.protocol!=='https:'||url.username||url.password)throw Error('请选择本项目的 HTTPS 登录链接。');
  if(url.origin===origin&&url.pathname==='/auth/v1/verify') {
    const type=url.searchParams.get('type');
    const token=url.searchParams.get('token_hash')||url.searchParams.get('token');
    if(!['magiclink','email'].includes(type)||!token||!/^[A-Za-z0-9_-]{16,256}$/.test(token))throw Error('这不是有效的登录链接，请复制最新邮件的 Sign in 按钮链接。');
    return {type:'verify',body:{token_hash:token,type}};
  }
  if(url.origin==='https://langwangluoji.github.io'&&url.pathname==='/together-diary/') {
    const hash=new URLSearchParams(url.hash.slice(1));
    const access_token=hash.get('access_token'),refresh_token=hash.get('refresh_token');
    if(access_token&&refresh_token)return {type:'session',session:{access_token,refresh_token}};
  }
  throw Error('链接不属于本项目或已丢失验证信息，请复制邮件中 Sign in 的原始链接。');
}
