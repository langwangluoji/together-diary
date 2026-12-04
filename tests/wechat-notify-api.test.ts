// @vitest-environment node
import {expect,it} from 'vitest';
import {handleWechat} from '../supabase/functions/wechat-notify/handler';
import {handlePush} from '../supabase/functions/diary-push/worker';
it('authorizes account actions and redacts credentials, codes and provider receipts',async()=>{
 const user=crypto.randomUUID(),session=crypto.randomUUID(),token='a'.repeat(32);
 const auth='Bearer e30.'+btoa(JSON.stringify({session_id:session}))+'.test';
 const env={SUPABASE_URL:'https://db.example',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service'};
 const calls:string[]=[];let challenge='';
 const fake:typeof fetch=async(url,init)=>{
  if(String(url).endsWith('/auth/v1/user'))return Response.json({id:user});
  const data=JSON.parse(String(init?.body));
  if(String(url).includes('pushplus.plus')){
   expect(data.content).toContain(challenge);return Response.json({code:200,data:'provider-private'});
  }
  expect(data.p_user_id).toBe(user);expect(data.p_session_id).toBe(session);calls.push(data.p_action);
  if(data.p_action==='start'){challenge=data.p_code;expect(challenge).toMatch(/^\d{6}$/);return Response.json({secret_id:'internal'});}
  return Response.json({bound:false,pending:true,token,code:challenge,receipt:'provider-private'});
 };
 const send=(input:object)=>handleWechat(new Request('https://edge',{method:'POST',headers:{Authorization:auth},body:JSON.stringify(input)}),env,fake);
 expect((await send({action:'start',token})).status).toBe(400);expect(calls).toEqual([]);
 expect((await send({action:'record',p_result:'accepted'})).status).toBe(400);
 const result=await send({action:'start',token,consent:true,user_id:'other'});
 expect(result.status).toBe(200);const body=await result.text();
 expect(body).not.toContain(token);expect(body).not.toContain(challenge);expect(body).not.toContain('provider-private');expect(calls).toEqual(['start','record']);
});
it('sends verified WeChat notifications independently of JPush configuration',async()=>{
 const calls:string[]=[];const token='b'.repeat(32);
 const fake:typeof fetch=async(url,init)=>{
  const name=String(url).split('/').pop()!;const data=JSON.parse(String(init?.body));calls.push(name);
  if(name==='authorize_diary_dispatch')return Response.json(true);
  if(name==='claim_diary_push')return Response.json([{id:'event',lease_id:'lease'}]);
  if(name==='reserve_diary_target')return Response.json({reserved:true,token,secret_id:'binding'});
  if(name==='send'){expect(data.content).not.toContain('event');expect(data.token).toBe(token);return Response.json({code:200});}
  if(name==='record_diary_target')expect(data.p_result).toBe('accepted');
  if(name==='finish_diary_push')expect(data.p_success).toBe(true);
  return new Response(null,{status:204});
 };
 const response=await handlePush(new Request('https://edge',{method:'POST',headers:{Authorization:'Bearer '+'d'.repeat(48)}}),{SUPABASE_URL:'https://db.example',SUPABASE_SERVICE_ROLE_KEY:'service'},fake);
 expect(await response.json()).toEqual({processed:1});expect(calls).toEqual(['authorize_diary_dispatch','claim_diary_push','reserve_diary_target','send','record_diary_target','finish_diary_push']);
});
