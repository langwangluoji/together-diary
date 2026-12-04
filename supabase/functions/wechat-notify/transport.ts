type Env=Record<string,string|undefined>;
const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
export function wechatTransport(env:Env,fetcher:typeof fetch=fetch,sleep=wait):typeof fetch{
 return async(input,init)=>{
  if(input!=='https://www.pushplus.plus/send')return fetcher(input,init);
  if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY||init?.method!=='POST'||typeof init.body!=='string')throw Error('TRANSPORT_UNAVAILABLE');
  const secret=env.SUPABASE_SERVICE_ROLE_KEY;
  const deadline=Date.now()+14500;
  const rpc=async(name:string,body:object)=>{
   const remaining=deadline-Date.now();
   if(remaining<=0)throw Error('TRANSPORT_TIMEOUT');
   const response=await fetcher(env.SUPABASE_URL+'/rest/v1/rpc/'+name,{method:'POST',redirect:'error',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(remaining)});
   if(!response.ok)throw Error('TRANSPORT_UNAVAILABLE');
   return response.json();
  };
  const id=await rpc('enqueue_wechat_request',{p_body:JSON.parse(init.body)});
  if(!Number.isSafeInteger(id)||id<=0)throw Error('TRANSPORT_UNAVAILABLE');
  for(let attempt=0;attempt<26;attempt++){
   const result=await rpc('read_wechat_response',{p_id:id});
   if(result.ready){
    if(!Number.isInteger(result.status)||result.status<200||result.status>599)throw Error('TRANSPORT_UNAVAILABLE');
    const status=result.status;
    // Preserve invalid/missing provider code as an unparseable response.
    const body=status===204||status===205||status===304?null:result.code==null?'':JSON.stringify({code:result.code});
    return new Response(body,{status});
   }
   await sleep(Math.min(500,Math.max(0,deadline-Date.now())));
  }
  throw Error('TRANSPORT_TIMEOUT');
 };
}
