-- Personal API keys remain encrypted in Supabase Vault; only service-role backend can read.
create table public.ai_credentials(user_id uuid primary key references auth.users(id) on delete cascade,secret_id uuid not null unique references vault.secrets(id),updated_at timestamptz not null default now());
create table public.ai_usage(user_id uuid not null references auth.users(id) on delete cascade,day date not null,requests integer not null default 0 check(requests between 0 and 10),primary key(user_id,day));
alter table public.ai_credentials enable row level security;
alter table public.ai_usage enable row level security;
revoke all on public.ai_credentials,public.ai_usage from public,anon,authenticated;
create function public.configure_ai(p_key text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare own uuid:=auth.uid();sid uuid;
begin
 if own is null or not exists(select 1 from auth.users where id=own and email_confirmed_at is not null) then raise exception '请先验证邮箱并登录';end if;
 perform pg_advisory_xact_lock(hashtextextended(own::text,31));
 select secret_id into sid from public.ai_credentials where user_id=own;
 if p_key='' then
  delete from public.ai_credentials where user_id=own;
  if sid is not null then delete from vault.secrets where id=sid;end if;
  return;
 end if;
 if p_key is null or p_key !~ '^sk-[A-Za-z0-9_-]{16,200}$' then raise exception 'DeepSeek API Key 格式不正确';end if;
 if sid is null then
  select vault.create_secret(p_key,'diary-deepseek-'||own::text,'Personal DeepSeek API credential') into sid;
  insert into public.ai_credentials(user_id,secret_id) values(own,sid);
 else
  perform vault.update_secret(sid,p_key);
  update public.ai_credentials set updated_at=now() where user_id=own;
 end if;
end$$;
create function public.ai_status() returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('configured',exists(select 1 from public.ai_credentials where user_id=auth.uid()),'used',coalesce((select requests from public.ai_usage where user_id=auth.uid() and day=(now() at time zone 'Asia/Shanghai')::date),0),'limit',10)
$$;
create function public.ai_begin_request(p_user uuid) returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare secret_value text;used integer;day_now date:=(now() at time zone 'Asia/Shanghai')::date;
begin
 if auth.role() is distinct from 'service_role' then raise exception '服务端专用操作';end if;
 if not exists(select 1 from auth.users where id=p_user and email_confirmed_at is not null) then raise exception '请先验证邮箱';end if;
 select v.decrypted_secret into secret_value from public.ai_credentials c join vault.decrypted_secrets v on v.id=c.secret_id where c.user_id=p_user;
 if secret_value is null then raise exception '请先在设置中配置 DeepSeek API Key';end if;
 insert into public.ai_usage(user_id,day,requests) values(p_user,day_now,1)
 on conflict(user_id,day) do update set requests=ai_usage.requests+1 where ai_usage.requests<10 returning requests into used;
 if used is null then raise exception '今天已达到 10 次上限，明天再试';end if;
 return secret_value;
end$$;
revoke all on function public.configure_ai(text),public.ai_status(),public.ai_begin_request(uuid) from public,anon,authenticated;
grant execute on function public.configure_ai(text),public.ai_status() to authenticated;
grant execute on function public.ai_begin_request(uuid) to service_role;
