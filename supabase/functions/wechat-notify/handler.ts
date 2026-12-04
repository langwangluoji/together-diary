import { readLimitedBody } from '../diary-summary/policy.ts';
import { sendWechatDetailed } from './provider.ts';
type Env=Record<string,string|undefined>;
const errors:Record<string,[number,string]>={
 ACTIVE_SESSION_REQUIRED:[401,'请重新登录后再试。'],INVALID_INPUT:[400,'请检查输入内容。'],
 CHALLENGE_INVALID:[400,'验证码错误或已过期。'],ALREADY_BOUND:[409,'请先解除当前绑定。'],
 TOKEN_UNAVAILABLE:[409,'该令牌当前无法绑定。'],RATE_LIMITED:[429,'两次发送至少间隔 60 秒，每个 UTC 日最多发送 10 次。'],
 NOT_BOUND:[409,'请先完成微信绑定。'],PROVIDER_FAILED:[502,'通知服务暂未确认受理，请稍后重试。'],
 PROVIDER_TOKEN_INVALID:[422,'请重新复制 PushPlus 的发送消息令牌。'],
 PROVIDER_IDENTITY_REQUIRED:[422,'请先在 PushPlus 完成实名认证。'],
 PROVIDER_ACCOUNT_RESTRICTED:[429,'PushPlus 已限制该账号，请暂停发送并查看账号状态。'],
 PROVIDER_API_DISABLED:[422,'PushPlus 未授权此次请求，请检查开放接口是否启用。'],
 PROVIDER_IP_DENIED:[422,'PushPlus 拒绝了请求来源，请检查开放接口 IP 白名单。'],
 PROVIDER_CREDIT_LOW:[422,'PushPlus 账号积分不足，请查看账号余额。'],
 UNAVAILABLE:[503,'微信提醒服务暂时不可用。']
};
const origins=new Set(['https://langwangluoji.github.io','http://127.0.0.1:5173','http://localhost:5173','https://localhost','http://localhost']);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function handleWechat(req:Request,env:Env,fetcher:typeof fetch=fetch){
 const origin=req.headers.get('Origin')||'';
 const headers:Record<string,string>={'Cache-Control':'no-store',Vary:'Origin','Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
 if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;
 const reply=(http:number,value:object)=>Response.json(value,{status:http,headers});
 const fail=(key:string)=>{const [status,message]=errors[key]||errors.UNAVAILABLE;return reply(status,{error:errors[key]?key:'UNAVAILABLE',message})};
 if(origin&&!origins.has(origin))return reply(403,{error:'ORIGIN_DENIED',message:'来源无效。'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{error:'METHOD',message:'请使用 POST。'});
 const auth=req.headers.get('Authorization')||'';
 if(!auth.startsWith('Bearer '))return fail('ACTIVE_SESSION_REQUIRED');
 try{
  if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY||!env.SUPABASE_ANON_KEY)return fail('UNAVAILABLE');
  const userResponse=await fetcher(env.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:auth},signal:AbortSignal.timeout(10000)});
  if(!userResponse.ok)return fail(userResponse.status>=500?'UNAVAILABLE':'ACTIVE_SESSION_REQUIRED');
  const user=await userResponse.json();
  let session:string;
  try {session=JSON.parse(atob(auth.slice(7).split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).session_id;}catch{return fail('ACTIVE_SESSION_REQUIRED');}
  if(!uuid.test(user.id)||!uuid.test(session))return fail('ACTIVE_SESSION_REQUIRED');
  let input;
  try{input=JSON.parse(await readLimitedBody(req,2048));}catch{return fail('INVALID_INPUT');}
  const action=input?.action;
  if(!['status','start','verify','test','unbind'].includes(action))return fail('INVALID_INPUT');
  const token=typeof input.token==='string'?input.token.trim().toLowerCase():'';
  if(action==='start'&&(input.consent!==true||!/^[a-f0-9]{32}$/.test(token)))return fail('INVALID_INPUT');
  if(action==='verify'&&(typeof input.code!=='string'||!/^\d{6}$/.test(input.code)))return fail('CHALLENGE_INVALID');
  const rpc=async(p_action:string,params:object={})=>{
   const response=await fetcher(env.SUPABASE_URL+'/rest/v1/rpc/wechat_account',{method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({p_action,p_user_id:user.id,p_session_id:session,...params}),signal:AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('UNAVAILABLE');
   return await response.json();
  };
  const code=action==='start'?String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0'):undefined;
  let result=await rpc(action,action==='start'?{p_token:token,p_code:code,p_consent:true}:action==='verify'?{p_code:input.code}:{});
  if(result.error)return fail(result.error);
  if(action==='start'||action==='test'){
   const delivery=await sendWechatDetailed(action==='start'?token:result.token,action==='start'?'challenge':'test',fetcher,code);
   result=await rpc('record',{p_secret_id:result.secret_id,p_result:delivery.result==='accepted'?'accepted':'failed'});
   if(result.error)return fail(result.error);
   if(delivery.result!=='accepted')return fail(delivery.error||'PROVIDER_FAILED');
  }
  return reply(200,{bound:result.bound===true,pending:result.pending===true,pendingExpiresAt:result.pendingExpiresAt,lastStatus:result.lastStatus,lastAttemptAt:result.lastAttemptAt,message:action==='start'?'通知服务已受理验证码，请在微信中查看。':action==='verify'?'微信提醒已绑定。':action==='test'?'通知服务已受理测试提醒。':undefined});
 }catch{return fail('UNAVAILABLE');}
}
