import { handlePush } from './worker.ts';
import {wechatTransport} from '../wechat-notify/transport.ts';
const names=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','JPUSH_APP_KEY','JPUSH_MASTER_SECRET'];
const env=Object.fromEntries(names.map(name=>[name,Deno.env.get(name)]));
Deno.serve(req=>handlePush(req,env,wechatTransport(env)));
