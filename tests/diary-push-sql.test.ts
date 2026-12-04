// @vitest-environment node
import { it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync,readdirSync } from 'node:fs';
it('binds devices to live sessions, isolates workers and debounces only visible new diaries',async()=>{
 const db=new PGlite(); const [a,b,s,sa,sb,bind,r]=Array.from({length:7},()=>crypto.randomUUID());
 try {
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
 create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);create function vault.create_secret(s text,n text) returns uuid language plpgsql as $$begin insert into vault.decrypted_secrets values(n,s);return gen_random_uuid();end$$;create table auth.users(id uuid primary key);create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid',true)::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('session_id',current_setting('test.session',true))$$;
 create table spaces(id uuid primary key,closed_at timestamptz);create table members(user_id uuid,space_id uuid);
 create table records(id uuid primary key,owner_id uuid,space_id uuid,kind text,visibility text,deleted_at timestamptz,payload jsonb);
 insert into auth.users values('${a}'),('${b}');insert into auth.sessions values('${sa}','${a}'),('${sb}','${b}');insert into spaces values('${s}',null);insert into members values('${a}','${s}'),('${b}','${s}');`);
 await db.exec(readFileSync('supabase/migrations/'+readdirSync('supabase/migrations').find(f=>f.endsWith('_diary_push.sql')),'utf8'));
 const as=async(u:string,se:string,sql:string)=>db.exec(`reset role;select set_config('test.uid','${u}',false),set_config('test.session','${se}',false);set role authenticated;${sql.replace(/(register_push_device|unregister_push_device)\(([^)]*)\)/g,`$1($2,'${u}')`)}`);
 await as(b,sb,`select register_push_device('registration123','${bind}')`);
 await expect(as(a,sa,'select claim_diary_push()')).rejects.toThrow();
 await expect(as(a,sa,"select authorize_diary_dispatch('not-a-secret')")).rejects.toThrow();
 await db.exec('reset role');expect((await db.query<any>("select authorize_diary_dispatch('invalid') as allowed")).rows[0].allowed).toBe(false);
 await expect(db.exec(`select set_config('test.uid','${a}',false),set_config('test.session','${sa}',false);set role authenticated;select register_push_device('registrationXYZ','${bind}','${b}')`)).rejects.toThrow('ACTIVE_SESSION_REQUIRED');

 await db.exec(`reset role;insert into records values('${r}','${a}','${s}','diary','couple',null,'{"title":"SECRET"}');`);
 expect((await db.query('select * from diary_push_jobs')).rows).toHaveLength(1);
 expect((await db.query('select * from claim_diary_push()')).rows).toHaveLength(0);
 await db.exec(`update diary_push_jobs set due_at=now()-interval '1 second';`);
 const job:any=(await db.query('select * from claim_diary_push()')).rows[0];expect(job.recipient_id).toBe(b);
 expect((await db.query('select * from claim_diary_push()')).rows).toHaveLength(0);
 expect((await db.query(`select * from diary_push_targets('${job.id}','${job.lease_id}')`)).rows).toHaveLength(1);
 await db.exec(`select finish_diary_push('${job.id}','${job.lease_id}',true);update records set payload='{"title":"changed"}';`);
 const next:any=(await db.query('select * from diary_push_jobs')).rows[0];expect(next.state).toBe('pending');expect(next.id).not.toBe(job.id);
 await db.exec(`update records set visibility='private';`);
 expect((await db.query(`select * from diary_push_targets('${job.id}','${job.lease_id}')`)).rows).toHaveLength(0);
 await as(a,sa,`select register_push_device('registration123','${crypto.randomUUID()}')`);
 await as(b,sb,`select unregister_push_device('registration123','${bind}')`);
 await db.exec('reset role');expect((await db.query<any>('select user_id from push_devices')).rows[0].user_id).toBe(a);
 for(let i=0;i<7;i++)await as(a,sa,`select register_push_device('registration${i}','${crypto.randomUUID()}')`);
 await db.exec('reset role');expect((await db.query('select * from push_devices')).rows).toHaveLength(5);
 await db.exec(`delete from auth.sessions where id='${sa}'`);
 await expect(as(a,sa,`select register_push_device('registrationABC','${bind}')`)).rejects.toThrow('ACTIVE_SESSION_REQUIRED');
 await db.exec(`reset role;update records set visibility='couple';update diary_push_jobs set due_at=now()-interval '1 second';delete from diary_push_cooldowns;`);
 for(let i=0;i<3;i++){
 const q:any=(await db.query('select * from claim_diary_push()')).rows[0];expect(q.attempts).toBe(i+1);
 await db.exec(`select finish_diary_push('${q.id}','${q.lease_id}',false);update diary_push_jobs set due_at=now()-interval '1 second';delete from diary_push_cooldowns;`);
 }
 expect((await db.query<any>('select state from diary_push_jobs')).rows[0].state).toBe('failed');expect((await db.query('select * from claim_diary_push()')).rows).toHaveLength(0);

 }finally{await db.close()}
},20000);

