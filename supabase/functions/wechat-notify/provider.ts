const site='https://langwangluoji.github.io/together-diary/';
export type SendResult='accepted'|'failed'|'retry';
export async function sendWechat(token:string,kind:'diary'|'test'|'challenge',fetcher:typeof fetch=fetch,code?:string):Promise<SendResult>{
 const body=kind==='challenge' ? `绑定验证码为 ${code}，10 分钟内有效。` :
  kind==='test' ? '微信测试提醒。' : '伴侣更新了共享日记。';
 try {
  const response=await fetcher('https://www.pushplus.plus/send',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,channel:'clawbot',template:'txt',title:'双人日记',content:body+'\n'+site}),signal:AbortSignal.timeout(10000)});
  if(response.status===429)return 'retry';
  if(!response.ok)return 'failed';
  const payload=await response.json();
  return payload.code===200?'accepted':payload.code===429?'retry':'failed';
 }catch{return 'failed';}
}
