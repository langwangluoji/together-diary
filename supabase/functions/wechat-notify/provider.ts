const site='https://langwangluoji.github.io/together-diary/';
export type SendResult='accepted'|'failed'|'retry';
type Kind='diary'|'test'|'challenge';
type Outcome={result:SendResult;error?:string};
const errors:Record<number,string>={
 401:'PROVIDER_API_DISABLED',403:'PROVIDER_IP_DENIED',888:'PROVIDER_CREDIT_LOW',
 900:'PROVIDER_ACCOUNT_RESTRICTED',903:'PROVIDER_TOKEN_INVALID',905:'PROVIDER_IDENTITY_REQUIRED'
};
function failure(stage:'network'|'http'|'parse'|'provider',httpStatus?:number,providerCode?:number):Outcome{
 console.warn(JSON.stringify({event:'wechat_send_failure',stage,httpStatus,providerCode}));
 return {result:httpStatus===429||providerCode===429?'retry':'failed',error:errors[providerCode??0]??'PROVIDER_FAILED'};
}
export async function sendWechatDetailed(token:string,kind:Kind,fetcher:typeof fetch=fetch,code?:string):Promise<Outcome>{
 const body=kind==='challenge' ? `绑定验证码为 ${code}，10 分钟内有效。` :
  kind==='test' ? '微信测试提醒。' : '伴侣更新了共享日记。';
 let response:Response;
 try {
  response=await fetcher('https://www.pushplus.plus/send',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,channel:'clawbot',template:'txt',title:'双人日记',content:body+'\n'+site}),signal:AbortSignal.timeout(10000)});
 }catch{return failure('network');}
 let raw:unknown;
 try{raw=(await response.json())?.code;}catch{return failure(response.ok?'parse':'http',response.status);}
 // Only three-digit integers are meaningful diagnostics; other fields can contain user data.
 const providerCode=typeof raw==='number'&&Number.isInteger(raw)&&raw>=100&&raw<=999?raw:undefined;
 if(!response.ok)return failure('http',response.status,providerCode);
 if(providerCode!==200)return failure('provider',response.status,providerCode);
 return {result:'accepted'};
}
export async function sendWechat(token:string,kind:Kind,fetcher:typeof fetch=fetch,code?:string):Promise<SendResult>{
 return (await sendWechatDetailed(token,kind,fetcher,code)).result;
}
