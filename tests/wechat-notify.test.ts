// @vitest-environment node
import { expect,it } from 'vitest';
import { handleWechat } from '../supabase/functions/wechat-notify/handler';
import { sendWechat } from '../supabase/functions/wechat-notify/provider';
it('requires authentication and hides provider responses',async()=>{
 const response=await handleWechat(new Request('https://edge',{method:'POST'}),{},()=>{throw Error('unexpected')});
 expect(response.status).toBe(401);
 let sent:any;
 const result=await sendWechat('example','diary',async(url,init)=>{
  expect(String(url)).toBe('https://www.pushplus.plus/send');
  sent=JSON.parse(String(init?.body));
  return Response.json({code:200,data:'private receipt'});
 });
 expect(result).toBe('accepted');expect(sent).toMatchObject({channel:'clawbot',template:'txt'});
 expect(sent.content).toContain('https://langwangluoji.github.io/together-diary/');
 expect(await sendWechat('example','test',async()=>Response.json({code:403,msg:'private'}))).toBe('failed');
});
