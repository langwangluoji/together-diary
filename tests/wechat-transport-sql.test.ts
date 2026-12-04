// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
it('restricts pg_net, validates fixed payload and returns only its own redacted response',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema diary_private;create schema net;grant usage on schema net to public;
   create table net.http_request_queue(id bigserial primary key,url text,body jsonb,headers jsonb,timeout_milliseconds int);
   create table net._http_response(id bigint primary key,status_code int,content text,timed_out boolean,error_msg text);
   grant all on net.http_request_queue,net._http_response to public,anon,authenticated;
   create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer) returns bigint
   language sql as $$insert into net.http_request_queue(url,body,headers,timeout_milliseconds) values($1,$2,$3,$4) returning id$$;`);
  await db.exec(readFileSync('supabase/migrations/20261204111053_wechat_transport.sql','utf8'));
  for(const role of ['anon','authenticated']){
   await db.exec('set role '+role);
   for(const q of ['select * from net.http_request_queue','select * from net._http_response',"select enqueue_wechat_request('{}')",'select read_wechat_response(2)'])await expect(db.query(q)).rejects.toThrow(/permission denied/);
   await db.exec('reset role');
  }
  await db.exec('set role service_role');
  const data={token:'0'.repeat(32),title:'双人日记',channel:'clawbot',template:'txt',content:'微信测试提醒。\nhttps://langwangluoji.github.io/together-diary/'};
  const send=(body:object)=>db.query<{id:number}>('select enqueue_wechat_request($1::jsonb) id',[JSON.stringify(body)]);
  await expect(send({...data,callbackUrl:'https://example.test'})).rejects.toThrow('INVALID_WECHAT_REQUEST');
  await expect(send({...data,content:data.content+'?private'})).rejects.toThrow('INVALID_WECHAT_REQUEST');
  await expect(send({...data,content:'微信测试提醒。\nsecret\nhttps://langwangluoji.github.io/together-diary/'})).rejects.toThrow('INVALID_WECHAT_REQUEST');
  const id=(await send(data)).rows[0].id;
  const poll=()=>db.query<{v:unknown}>('select read_wechat_response($1) v',[id]);
  expect((await poll()).rows[0].v).toEqual({ready:false});
  await expect(db.query('select read_wechat_response(99999)')).rejects.toThrow('UNKNOWN_WECHAT_REQUEST');
  await db.exec('reset role');
  expect((await db.query('select url,timeout_milliseconds from net.http_request_queue')).rows[0]).toEqual({url:'https://www.pushplus.plus/send',timeout_milliseconds:10000});
  await db.query('insert into net._http_response values($1,200,$2,false,null)',[id,JSON.stringify({code:903,msg:'private',data:'receipt'})]);
  await db.exec('set role service_role');
  expect((await poll()).rows[0].v).toEqual({ready:true,status:200,code:903});
  await expect(poll()).rejects.toThrow('UNKNOWN_WECHAT_REQUEST');
 }finally{await db.close();}
},20000);
