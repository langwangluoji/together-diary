// @vitest-environment node
import {it,expect} from 'vitest';
import {wechatTransport} from '../supabase/functions/wechat-notify/transport';
import {sendWechatDetailed} from '../supabase/functions/wechat-notify/provider';
it('dispatches once, polls until ready and confines the token to the enqueue RPC',async()=>{
 const token='c'.repeat(32);const calls:{path:string;headers:Headers;body:any}[]=[];
 const resultFetch:typeof fetch=async(url,init)=>{
  const path=new URL(String(url)).pathname;calls.push({path,headers:new Headers(init?.headers),body:JSON.parse(String(init?.body??'null'))});
  if(path.endsWith('/enqueue_wechat_request'))return Response.json(17);
  if(path.endsWith('/read_wechat_response'))return Response.json(calls.length===2?{ready:false}:{ready:true,status:200,code:903});
  return new Response('untouched');
 };
 const proxy=wechatTransport({SUPABASE_URL:'https://db.example',SUPABASE_SERVICE_ROLE_KEY:'service'},resultFetch,async()=>{});
 const result=await sendWechatDetailed(token,'test',proxy);
 expect(result.error).toBe('PROVIDER_TOKEN_INVALID');
 expect(calls.map(c=>c.path)).toEqual(['/rest/v1/rpc/enqueue_wechat_request','/rest/v1/rpc/read_wechat_response','/rest/v1/rpc/read_wechat_response']);
 expect(calls[0].body.p_body.token).toBe(token);expect(calls[1].body).toEqual({p_id:17});
 expect(calls.every(c=>c.headers.get('Authorization')==='Bearer service')).toBe(true);
 expect(await (await proxy('https://db.example/auth/v1/user')).text()).toBe('untouched');
 expect(calls.at(-1)?.headers.has('Authorization')).toBe(false);
});
