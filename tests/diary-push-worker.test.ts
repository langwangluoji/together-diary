// @vitest-environment node
import {it,expect} from 'vitest';
import {handlePush} from '../supabase/functions/diary-push/worker';
it('rejects unauthorized dispatch without requests and sends only generic session-bound messages',async()=>{
 const requests:{url:string,body:any}[]=[];let finish:any;
 const env={SUPABASE_URL:'https://db.example',SUPABASE_SERVICE_ROLE_KEY:'service',DIARY_PUSH_DISPATCH_SECRET:'dispatch',JPUSH_APP_KEY:'app',JPUSH_MASTER_SECRET:'secret'};
 const fetcher=async(url:string|URL|Request,init?:RequestInit)=>{const body=JSON.parse(String(init?.body));requests.push({url:String(url),body});
 if(String(url).endsWith('authorize_diary_dispatch'))return Response.json(true);if(String(url).endsWith('claim_diary_push'))return Response.json([{id:'event',lease_id:'lease'}]);
 if(String(url).endsWith('reserve_diary_target'))return Response.json(body.p_channel==='android'?{reserved:true}:null);if(String(url).endsWith('diary_push_targets'))return Response.json([{registration_id:'device',binding_id:'binding',recipient_id:'recipient',space_id:'space'}]);
 if(String(url).endsWith('finish_diary_push'))finish=body;
 return Response.json({msg_id:1});};
 expect((await handlePush(new Request('https://edge',{method:'POST'}),env,fetcher)).status).toBe(401);expect(requests).toHaveLength(0);
 expect((await handlePush(new Request('https://edge',{method:'POST',headers:{Authorization:'Bearer dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd'},body:'{"recipient_id":"attacker"}'}),env,fetcher)).status).toBe(200);
 const push=requests.find(r=>r.url.includes('jpush.cn'))!.body;expect(push.notification).toBeUndefined();expect(push.audience).toEqual({registration_id:['device']});expect(push.message.extras).toEqual({event_id:'event',binding_id:'binding',recipient_id:'recipient',space_id:'space'});expect(finish.p_success).toBe(true);
});

it('retries provider throttling without exposing provider errors',async()=>{
 const calls:any[]=[];
 const env={SUPABASE_URL:'https://db.example',SUPABASE_SERVICE_ROLE_KEY:'service',DIARY_PUSH_DISPATCH_SECRET:'dispatch',JPUSH_APP_KEY:'app',JPUSH_MASTER_SECRET:'secret'};
 const f:typeof fetch=async(url,init)=>{const body=JSON.parse(String(init?.body));calls.push(body);if(String(url).endsWith('authorize_diary_dispatch'))return Response.json(true);if(String(url).endsWith('claim_diary_push'))return Response.json([{id:'e',lease_id:'l'}]);if(String(url).endsWith('reserve_diary_target'))return Response.json(body.p_channel==='android'?{reserved:true}:null);if(String(url).endsWith('diary_push_targets'))return Response.json([{registration_id:'d',binding_id:'b',recipient_id:'r',space_id:'s'}]);if(String(url).includes('jpush.cn'))return new Response('sensitive provider error',{status:429});return new Response(null,{status:204});};
 const response=await handlePush(new Request('https://edge',{method:'POST',headers:{Authorization:'Bearer dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd'}}),env,f);
 expect(await response.text()).not.toContain('sensitive');expect(calls.at(-1)).toMatchObject({p_success:false,p_retryable:true});
});
