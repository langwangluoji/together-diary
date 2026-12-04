import {handleWechat} from './handler.ts';
import {wechatTransport} from './transport.ts';
const names=['SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY'];
const env=Object.fromEntries(names.map(name=>[name,Deno.env.get(name)]));
Deno.serve(req=>handleWechat(req,env,wechatTransport(env)));
