// @vitest-environment node
import {it,expect,vi} from 'vitest';
import {sendWechatDetailed} from '../supabase/functions/wechat-notify/provider';
it('retains only numeric provider diagnostics and fixed failure categories',async()=>{
 const spy=vi.spyOn(console,'warn').mockImplementation(()=>{});
 const privateText='sensitive-token-314159';
 try{
  for(const [fetcher,error,log] of [
   [async()=>Response.json({code:903,msg:privateText,data:privateText}),'PROVIDER_TOKEN_INVALID',{stage:'provider',httpStatus:200,providerCode:903}],
   [async()=>new Response(privateText,{status:502}),'PROVIDER_FAILED',{stage:'http',httpStatus:502}],
   [async()=>new Response(privateText),'PROVIDER_FAILED',{stage:'parse',httpStatus:200}],
   [async()=>{throw Error(privateText)},'PROVIDER_FAILED',{stage:'network'}],
   [async()=>Response.json({code:314159,msg:privateText}),'PROVIDER_FAILED',{stage:'provider',httpStatus:200}]
  ] as const){
   const result=await sendWechatDetailed(privateText,'challenge',fetcher,'314159');
   expect(result.error).toBe(error);
   expect(JSON.parse(String(spy.mock.calls.at(-1)?.[0]))).toEqual({event:'wechat_send_failure',...log});
  }
  expect(JSON.stringify(spy.mock.calls)).not.toMatch(/314159|sensitive|https:/);
 }finally{spy.mockRestore();}
});
