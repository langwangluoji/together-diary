import {sendWechat,type SendResult} from '../wechat-notify/provider.ts';
type Env = Record<string,string|undefined>;
type Job = {id:string;lease_id:string};
type Target = {registration_id:string;binding_id:string;recipient_id:string;space_id:string};
export async function handlePush(request:Request,env:Env,fetcher:typeof fetch=fetch):Promise<Response>{
 if(request.method!=='POST')return new Response(null,{status:405});
 const secret=request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/)?.[1];
 if(!secret)return new Response(null,{status:401});
 if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return Response.json({error:'PUSH_NOT_CONFIGURED'},{status:503});
 const rpc=async(name:string,body:object)=>{
  const r=await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`,{method:'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY!,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('QUEUE_UNAVAILABLE');
  const text=await r.text();return text?JSON.parse(text):null;
 };
 try{
  if(await rpc('authorize_diary_dispatch',{p_secret:secret})!==true)return new Response(null,{status:401});
  const jobs:Job[]=await rpc('claim_diary_push',{});
  for(const job of jobs){
   let success=true,retryable=true;
   try{
    const lease={p_id:job.id,p_lease_id:job.lease_id};
    const record=async(channel:string,binding:string,registration:string|null,result:SendResult)=>{
     if(result!=='accepted'){success=false;retryable=retryable||result==='retry';}
     await rpc('record_diary_target',{...lease,p_channel:channel,p_binding_id:binding,p_registration_id:registration,p_result:result});
    };
    retryable=false;
    const wechat=await rpc('reserve_diary_target',{...lease,p_channel:'wechat'});
    if(wechat?.reserved){
     await record('wechat',wechat.secret_id,null,await sendWechat(wechat.token,'diary',fetcher));
    }
    const targets:Target[]=env.JPUSH_APP_KEY&&env.JPUSH_MASTER_SECRET?await rpc('diary_push_targets',lease):[];
    for(const target of targets){
     const reservation=await rpc('reserve_diary_target',{...lease,p_channel:'android',p_binding_id:target.binding_id,p_registration_id:target.registration_id});
     if(!reservation?.reserved)continue;
     let result:SendResult='failed';
     try {
      const r=await fetcher('https://api.jpush.cn/v3/push',{method:'POST',redirect:'error',headers:{Authorization:`Basic ${btoa(`${env.JPUSH_APP_KEY}:${env.JPUSH_MASTER_SECRET}`)}`,'Content-Type':'application/json'},body:JSON.stringify({platform:'android',audience:{registration_id:[target.registration_id]},message:{msg_content:'伴侣更新了共享日记，打开应用查看。',content_type:'text',extras:{event_id:job.id,binding_id:target.binding_id,recipient_id:target.recipient_id,space_id:target.space_id}},options:{time_to_live:3600}}),signal:AbortSignal.timeout(10000)});
      result=r.ok?'accepted':r.status===429?'retry':'failed';
     }catch{/* Provider acceptance is unknown after a transport failure. */}
     await record('android',target.binding_id,target.registration_id,result);
    }
   }catch{success=false;retryable=true;}
   await rpc('finish_diary_push',{p_id:job.id,p_lease_id:job.lease_id,p_success:success,p_retryable:retryable});
  }
  return Response.json({processed:jobs.length});
 }catch{return Response.json({error:'DISPATCH_UNAVAILABLE'},{status:503});}
}
