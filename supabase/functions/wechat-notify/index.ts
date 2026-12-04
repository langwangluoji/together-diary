import {handleWechat} from './handler.ts';
const names=['SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY'];
Deno.serve(req=>handleWechat(req,Object.fromEntries(names.map(name=>[name,Deno.env.get(name)]))));
