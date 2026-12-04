create schema if not exists diary_private;
revoke all on schema diary_private from public,anon,authenticated;
create table diary_private.wechat_bindings (
 user_id uuid primary key references auth.users on delete cascade,
 fingerprint bytea unique not null,
 secret_id uuid unique not null,
 challenge_hash bytea,
 expires_at timestamptz,
 attempts integer not null default 0,
 verified_at timestamptz,
 last_status text,
 last_attempt_at timestamptz
);
create table diary_private.wechat_limits (
 bucket text primary key, last_sent timestamptz not null, day date not null, sends integer not null
);
alter table diary_private.wechat_bindings enable row level security;
alter table diary_private.wechat_limits enable row level security;
create function diary_private.remove_wechat_secret() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from vault.secrets where id=old.secret_id; return old; end $$;
create trigger remove_wechat_secret after delete on diary_private.wechat_bindings for each row execute function diary_private.remove_wechat_secret();

create function public.wechat_account(p_user_id uuid,p_session_id uuid,p_action text,p_token text default null,p_code text default null,p_consent boolean default false,p_secret_id uuid default null,p_result text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 b diary_private.wechat_bindings; lim diary_private.wechat_limits; k text; keys text[];
 fp bytea; token_value text; active_day date:=(now() at time zone 'UTC')::date;
begin
 if not exists(select 1 from auth.sessions where id=p_session_id and user_id=p_user_id and (not_after is null or not_after>now())) then return '{"error":"ACTIVE_SESSION_REQUIRED"}'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,81));
 select * into b from diary_private.wechat_bindings where user_id=p_user_id for update;
 if b.verified_at is null and b.expires_at<=now() then
  delete from diary_private.wechat_bindings where user_id=p_user_id; b:=null;
 end if;
 if p_action='start' then
  if p_consent is not true or p_token is null or p_token!~'^[0-9a-f]{32}$' or p_code is null or p_code!~'^[0-9]{6}$' then return '{"error":"INVALID_INPUT"}'; end if;
  if b.verified_at is not null then return '{"error":"ALREADY_BOUND"}'; end if;
  fp:=sha256(convert_to(p_token,'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended(encode(fp,'hex'),82));
  delete from diary_private.wechat_bindings where fingerprint=fp and verified_at is null and expires_at<=now();
  if exists(select 1 from diary_private.wechat_bindings where fingerprint=fp and user_id<>p_user_id) then return '{"error":"TOKEN_UNAVAILABLE"}'; end if;
 elsif p_action='test' and b.verified_at is null then return '{"error":"NOT_BOUND"}';
 end if;
 if p_action in ('start','test') then
  keys:=array['account:'||p_user_id::text,'token:'||encode(coalesce(fp,b.fingerprint),'hex')];
  foreach k in array keys loop
   select * into lim from diary_private.wechat_limits where bucket=k for update;
   if lim.last_sent>now()-interval '60 seconds' or (lim.day=active_day and lim.sends>=10) then return '{"error":"RATE_LIMITED"}'; end if;
  end loop;
  foreach k in array keys loop
   insert into diary_private.wechat_limits as l values(k,now(),active_day,1)
   on conflict(bucket) do update set last_sent=now(),day=active_day,sends=case when l.day=active_day then l.sends+1 else 1 end;
  end loop;
 end if;
 case p_action
 when 'start' then
  delete from diary_private.wechat_bindings where user_id=p_user_id;
  insert into diary_private.wechat_bindings(user_id,fingerprint,secret_id,challenge_hash,expires_at,last_attempt_at)
  values(p_user_id,fp,vault.create_secret(p_token),sha256(convert_to(p_token||p_code,'UTF8')),now()+interval '10 minutes',now()) returning * into b;
  return jsonb_build_object('secret_id',b.secret_id);
 when 'verify' then
  if b.challenge_hash is null or b.verified_at is not null then return '{"error":"CHALLENGE_INVALID"}'; end if;
  select decrypted_secret into token_value from vault.decrypted_secrets where id=b.secret_id;
  if p_code is null or p_code!~'^[0-9]{6}$' or b.challenge_hash is distinct from sha256(convert_to(token_value||p_code,'UTF8')) then
   if b.attempts>=4 then delete from diary_private.wechat_bindings where user_id=p_user_id;
   else update diary_private.wechat_bindings set attempts=attempts+1 where user_id=p_user_id; end if;
   return '{"error":"CHALLENGE_INVALID"}';
  end if;
  update diary_private.wechat_bindings set verified_at=now(),challenge_hash=null,expires_at=null where user_id=p_user_id;
 when 'test' then
  select decrypted_secret into strict token_value from vault.decrypted_secrets where id=b.secret_id;
  update diary_private.wechat_bindings set last_attempt_at=now() where user_id=p_user_id;
  return jsonb_build_object('token',token_value,'secret_id',b.secret_id);
 when 'record' then
  if p_result not in ('accepted','failed') or p_result is null then return '{"error":"INVALID_INPUT"}'; end if;
  update diary_private.wechat_bindings set last_status=p_result,last_attempt_at=now() where user_id=p_user_id and secret_id=p_secret_id;
 when 'unbind' then delete from diary_private.wechat_bindings where user_id=p_user_id;
 when 'status' then null;
 else return '{"error":"INVALID_INPUT"}';
 end case;
 select * into b from diary_private.wechat_bindings where user_id=p_user_id;
 return jsonb_strip_nulls(jsonb_build_object('bound',b.verified_at is not null,'pending',b.challenge_hash is not null,'pendingExpiresAt',b.expires_at,'lastStatus',b.last_status,'lastAttemptAt',b.last_attempt_at));
end $$;
revoke all on function public.wechat_account(uuid,uuid,text,text,text,boolean,uuid,text) from public,anon,authenticated;
grant execute on function public.wechat_account(uuid,uuid,text,text,text,boolean,uuid,text) to service_role;

-- Each reservation survives retries of a different device/channel. A timeout can
-- follow provider acceptance; retain that reservation rather than send twice.
create table diary_private.push_reservations(
 job_id uuid not null references public.diary_push_jobs(id) on update cascade on delete cascade,
 event_id uuid not null, target text not null, result text not null default 'reserved', primary key(event_id,target)
);
alter table diary_private.push_reservations enable row level security;
create function diary_private.clear_previous_reservations() returns trigger language plpgsql security definer set search_path='' as $$
begin delete from diary_private.push_reservations where event_id=old.id; return new; end $$;
create trigger clear_previous_reservations before update of id on public.diary_push_jobs for each row when (old.id is distinct from new.id) execute function diary_private.clear_previous_reservations();
create function public.reserve_diary_target(p_id uuid,p_lease_id uuid,p_channel text,p_binding_id uuid default null,p_registration_id text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare target_key text; token_value text; binding uuid;
begin
 if p_channel='wechat' then
  select v.decrypted_secret,w.secret_id into token_value,binding from public.diary_push_jobs j
  join public.records r on r.id=j.record_id and r.kind='diary' and r.visibility='couple' and r.deleted_at is null and r.space_id=j.space_id
  join public.spaces s on s.id=j.space_id and s.closed_at is null
  join public.members a on a.user_id=r.owner_id and a.space_id=j.space_id
  join public.members b on b.user_id=j.recipient_id and b.space_id=j.space_id and b.user_id<>a.user_id
  join diary_private.wechat_bindings w on w.user_id=j.recipient_id and w.verified_at is not null
  join vault.decrypted_secrets v on v.id=w.secret_id
  where j.id=p_id and j.lease_id=p_lease_id and j.state='sending' and j.lease_until>now();
  if binding is null then return null; end if;
  target_key:='wechat';
 elsif p_channel='android' then
  if not exists(select 1 from public.diary_push_targets(p_id,p_lease_id) where binding_id=p_binding_id and registration_id=p_registration_id) then return null; end if;
  target_key:='android:'||p_binding_id::text||':'||p_registration_id;
 else return null; end if;
 insert into diary_private.push_reservations(job_id,event_id,target) values(p_id,p_id,target_key) on conflict do nothing;
 if not found then return null; end if;
 return jsonb_strip_nulls(jsonb_build_object('reserved',true,'token',token_value,'secret_id',binding));
end $$;
create function public.record_diary_target(p_id uuid,p_lease_id uuid,p_channel text,p_binding_id uuid,p_registration_id text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.diary_push_jobs where id=p_id and lease_id=p_lease_id and state='sending' and lease_until>now()) then return; end if;
 if p_channel='wechat' then
  update diary_private.wechat_bindings set last_status=case when p_result='accepted' then 'accepted' else 'failed' end,last_attempt_at=now() where secret_id=p_binding_id;
 end if;
 if p_result in ('accepted','failed') then
  update diary_private.push_reservations set result=p_result where event_id=p_id and target=case when p_channel='wechat' then 'wechat' else 'android:'||p_binding_id::text||':'||p_registration_id end;
 end if;
 if p_result='retry' then delete from diary_private.push_reservations where event_id=p_id and target=case when p_channel='wechat' then 'wechat' else 'android:'||p_binding_id::text||':'||p_registration_id end; end if;
end $$;
revoke all on function public.reserve_diary_target(uuid,uuid,text,uuid,text),public.record_diary_target(uuid,uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_diary_target(uuid,uuid,text,uuid,text),public.record_diary_target(uuid,uuid,text,uuid,text,text) to service_role;
create or replace function public.finish_diary_push(p_id uuid,p_lease_id uuid,p_success boolean,p_retryable boolean default true) returns void language sql security definer set search_path='' as $$
 update public.diary_push_jobs set state=case
  when not p_success and p_retryable and attempts<3 then 'pending'
  when p_success and not exists(select 1 from diary_private.push_reservations where event_id=p_id and result<>'accepted') then 'sent'
  else 'failed' end,due_at=now()+interval '2 minutes',lease_until=null
 where id=p_id and lease_id=p_lease_id and state='sending' and lease_until>now();
$$;
