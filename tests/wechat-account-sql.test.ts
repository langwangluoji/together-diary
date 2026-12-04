// @vitest-environment node
import { expect,it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync,readdirSync } from 'node:fs';
it('enforces verification, rate limits, private secrets and current membership in PostgreSQL',async()=>{
 const db=new PGlite();const [a,b,sa,sb,space,record]=Array.from({length:6},()=>crypto.randomUUID());
 const token='a'.repeat(32);
 const account=async(u:string,s:string,action:string,extra='')=>(await db.query<any>(`select wechat_account('${u}','${s}','${action}'${extra}) value`)).rows[0].value;
 const start=(u:string,s:string)=>account(u,s,'start',`,'${token}','012345',true`);
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema auth;create schema vault;create table auth.users(id uuid primary key);
   create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
   create function auth.uid() returns uuid language sql as $$select null::uuid$$;
   create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
   create table vault.secrets(id uuid primary key default gen_random_uuid(),name text,decrypted_secret text);
   create view vault.decrypted_secrets as select * from vault.secrets;
   create function vault.create_secret(s text,n text default null) returns uuid language sql as $$insert into vault.secrets(name,decrypted_secret) values(n,s) returning id$$;
   create table spaces(id uuid primary key,closed_at timestamptz);create table members(user_id uuid,space_id uuid);
   create table records(id uuid primary key,owner_id uuid,space_id uuid,kind text,visibility text,deleted_at timestamptz,payload jsonb);
   insert into auth.users values('${a}'),('${b}');insert into auth.sessions values('${sa}','${a}',null),('${sb}','${b}',null);
   insert into spaces values('${space}',null);insert into members values('${a}','${space}'),('${b}','${space}');`);
  for(const suffix of ['_diary_push.sql','_wechat_notifications.sql']){
   const folder='supabase/migrations/';
   await db.exec(readFileSync(folder+readdirSync(folder).find(f=>f.endsWith(suffix)),'utf8'));
  }
  expect(await account(a,sb,'status')).toMatchObject({error:'ACTIVE_SESSION_REQUIRED'});
  await db.exec('set role authenticated');await expect(account(a,sa,'status')).rejects.toThrow();await db.exec('reset role');
  expect(await start(b,sb)).toHaveProperty('secret_id');
  expect(await start(b,sb)).toMatchObject({error:'RATE_LIMITED'});
  expect(await start(a,sa)).toMatchObject({error:'TOKEN_UNAVAILABLE'});
  expect(await account(b,sb,'test')).toMatchObject({error:'NOT_BOUND'});
  for(let i=0;i<5;i++)expect(await account(b,sb,'verify',",null,'111111'")).toMatchObject({error:'CHALLENGE_INVALID'});
  expect(await account(b,sb,'status')).toEqual({pending:false,bound:false});
  await db.exec("update diary_private.wechat_limits set last_sent=now()-interval '1 hour'");
  await start(b,sb);await db.exec("update diary_private.wechat_bindings set expires_at=now()-interval '1 second'");
  expect(await account(b,sb,'verify',",null,'012345'")).toMatchObject({error:'CHALLENGE_INVALID'});
  await db.exec("update diary_private.wechat_limits set last_sent=now()-interval '1 hour',sends=10");
  expect(await start(b,sb)).toMatchObject({error:'RATE_LIMITED'});
  await db.exec('delete from diary_private.wechat_limits');await start(b,sb);
  const status=await account(b,sb,'verify',",null,'012345'");expect(status).toMatchObject({bound:true,pending:false});expect(JSON.stringify(status)).not.toContain(token);
  await db.exec(`insert into records values('${record}','${a}','${space}','diary','couple',null,'{}');update diary_push_jobs set due_at=now();`);
  const job=(await db.query<any>('select * from claim_diary_push()')).rows[0];
  const reserve=async()=>(await db.query<any>(`select reserve_diary_target('${job.id}','${job.lease_id}','wechat') value`)).rows[0].value;
  await db.exec(`delete from members where user_id='${b}'`);expect(await reserve()).toBeNull();
  await db.exec(`insert into members values('${b}','${space}')`);expect(await reserve()).toMatchObject({reserved:true,token});expect(await reserve()).toBeNull();
  expect(await account(b,sb,'unbind')).toEqual({bound:false,pending:false});
  expect((await db.query('select * from vault.secrets where name is null')).rows).toEqual([]);
 }finally{await db.close();}
},30000);
