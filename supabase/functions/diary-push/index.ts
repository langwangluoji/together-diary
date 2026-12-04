import { handlePush } from './worker.ts';
const names=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','JPUSH_APP_KEY','JPUSH_MASTER_SECRET'];
Deno.serve(request=>handlePush(request,Object.fromEntries(names.map(name=>[name,Deno.env.get(name)]))));
