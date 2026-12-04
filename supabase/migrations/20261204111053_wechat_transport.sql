-- pg_net temporarily queues the PushPlus token and challenge. The following revoke
-- is effective only when the migration role can change the managed table grants.
-- Hosted deployments must keep net outside Data API schemas, restrict direct SQL
-- access and expose the two transport RPCs only to service_role.
revoke all privileges on table net.http_request_queue,net._http_response from public,anon,authenticated;
create table diary_private.wechat_http_requests (
 id bigint primary key, created_at timestamptz not null default now()
);
alter table diary_private.wechat_http_requests enable row level security;
revoke all privileges on table diary_private.wechat_http_requests from public,anon,authenticated;

create function public.enqueue_wechat_request(p_body jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare request_id bigint; content text; site constant text:='https://langwangluoji.github.io/together-diary/';
begin
 if jsonb_typeof(p_body) is distinct from 'object' then raise exception 'INVALID_WECHAT_REQUEST'; end if;
 if (p_body-array['token','channel','template','title','content'])<>'{}'::jsonb
    or jsonb_typeof(p_body->'token') is distinct from 'string'
    or (p_body->>'token') !~ '^[0-9a-f]{32}$'
    or p_body->>'channel' is distinct from 'clawbot' or p_body->>'template' is distinct from 'txt'
    or p_body->>'title' is distinct from '双人日记' or jsonb_typeof(p_body->'content') is distinct from 'string'
 then raise exception 'INVALID_WECHAT_REQUEST'; end if;
 content:=p_body->>'content';
 if length(content)>160 or right(content,length(site)+1)<>chr(10)||site
    or (split_part(content,chr(10),1) not in ('伴侣更新了共享日记。','微信测试提醒。')
        and split_part(content,chr(10),1) !~ '^绑定验证码为 [0-9]{6}，10 分钟内有效。$')
    or content<>split_part(content,chr(10),1)||chr(10)||site
 then raise exception 'INVALID_WECHAT_REQUEST'; end if;
 delete from diary_private.wechat_http_requests where created_at<now()-interval '1 day';
 select net.http_post(url:='https://www.pushplus.plus/send',body:=p_body,headers:='{"Content-Type":"application/json"}'::jsonb,timeout_milliseconds:=10000) into strict request_id;
 insert into diary_private.wechat_http_requests(id) values(request_id);
 return request_id;
end $$;

create function public.read_wechat_response(p_id bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r record; body jsonb; code integer;
begin
 if not exists(select 1 from diary_private.wechat_http_requests where id=p_id) then raise exception 'UNKNOWN_WECHAT_REQUEST'; end if;
 delete from net._http_response where id=p_id returning status_code,content,timed_out,error_msg into r;
 if not found then return '{"ready":false}'; end if;
 delete from diary_private.wechat_http_requests where id=p_id;
 if r.timed_out is true or r.error_msg is not null or r.status_code is null then return '{"ready":true,"status":null,"code":null}'; end if;
 if octet_length(r.content)<=65536 then
  begin body:=r.content::jsonb;
  exception when invalid_text_representation then body:=null;
  end;
  if jsonb_typeof(body->'code')='number' and body->>'code' ~ '^[1-9][0-9]{2}$' then code:=(body->>'code')::integer; end if;
 end if;
 return jsonb_build_object('ready',true,'status',r.status_code,'code',code);
end $$;
revoke all on function public.enqueue_wechat_request(jsonb),public.read_wechat_response(bigint) from public,anon,authenticated;
grant execute on function public.enqueue_wechat_request(jsonb),public.read_wechat_response(bigint) to service_role;
