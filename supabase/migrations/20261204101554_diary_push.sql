-- No diary payload is stored in this queue. All delivery APIs are service-role only.
create table public.push_devices(registration_id text primary key,user_id uuid not null references auth.users(id) on delete cascade,session_id uuid not null references auth.sessions(id) on delete cascade,binding_id uuid not null,updated_at timestamptz not null default now());
create table public.diary_push_jobs(id uuid primary key default gen_random_uuid(),record_id uuid not null references public.records(id) on delete cascade,recipient_id uuid not null references auth.users(id) on delete cascade,space_id uuid not null,created_at timestamptz not null default now(),due_at timestamptz not null default now()+interval '60 seconds',state text not null default 'pending',attempts integer not null default 0,lease_id uuid,lease_until timestamptz,unique(record_id,recipient_id));
create table public.diary_push_cooldowns(recipient_id uuid primary key references auth.users(id) on delete cascade,next_at timestamptz not null);
alter table public.push_devices enable row level security;
alter table public.diary_push_jobs enable row level security;
alter table public.diary_push_cooldowns enable row level security;
revoke all on public.push_devices,public.diary_push_jobs,public.diary_push_cooldowns from public,anon,authenticated;
create function public.register_push_device(p_registration_id text,p_binding_id uuid,p_actor uuid) returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
 if u is null or p_actor is distinct from u or p_binding_id is null or not exists(select 1 from auth.sessions where id=s and user_id=u and (not_after is null or not_after>now())) then raise exception 'ACTIVE_SESSION_REQUIRED';end if;
 if p_registration_id is null or p_registration_id !~ '^[A-Za-z0-9_-]{8,128}$' then raise exception 'INVALID_REGISTRATION_ID';end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,12));
 insert into public.push_devices values(p_registration_id,u,s,p_binding_id,now()) on conflict(registration_id) do update set user_id=u,session_id=s,binding_id=p_binding_id,updated_at=now();
 delete from public.push_devices where registration_id in(select registration_id from public.push_devices where user_id=u order by updated_at desc,registration_id offset 5);
end$$;
create function public.unregister_push_device(p_registration_id text,p_binding_id uuid,p_actor uuid) returns void language sql security definer set search_path='' as $$
 delete from public.push_devices where registration_id=p_registration_id and binding_id=p_binding_id and user_id=auth.uid() and p_actor=auth.uid() and session_id=nullif(auth.jwt()->>'session_id','')::uuid;
$$;
create function public.enqueue_diary_push() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind<>'diary' or new.visibility<>'couple' or new.deleted_at is not null then return new;end if;
 if tg_op='UPDATE' then
  if old.payload is not distinct from new.payload and old.visibility is not distinct from new.visibility and old.space_id is not distinct from new.space_id and old.deleted_at is not distinct from new.deleted_at then return new;end if;
 end if;
 insert into public.diary_push_jobs(record_id,recipient_id,space_id)
 select new.id,m.user_id,new.space_id from public.members m join public.spaces s on s.id=m.space_id
 where m.space_id=new.space_id and m.user_id<>new.owner_id and s.closed_at is null
 and exists(select 1 from public.members a where a.user_id=new.owner_id and a.space_id=new.space_id)
 on conflict(record_id,recipient_id) do update set
 id=case when diary_push_jobs.state='pending' then diary_push_jobs.id else gen_random_uuid() end,
 created_at=case when diary_push_jobs.state='pending' then diary_push_jobs.created_at else now() end,
 due_at=case when diary_push_jobs.state='pending' then least(diary_push_jobs.created_at+interval '2 minutes',now()+interval '60 seconds') else now()+interval '60 seconds' end,
 state='pending',attempts=case when diary_push_jobs.state='pending' then diary_push_jobs.attempts else 0 end,lease_id=null,lease_until=null,space_id=excluded.space_id;
 return new;
end$$;
create trigger diary_push_enqueue after insert or update on public.records for each row execute function public.enqueue_diary_push();
create function public.claim_diary_push() returns setof public.diary_push_jobs language plpgsql security definer set search_path='' as $$
declare j public.diary_push_jobs;
begin
 -- Serialize the short claim transaction, not external HTTP requests.
 perform pg_advisory_xact_lock(724110);
 update public.diary_push_jobs set state='failed' where attempts>=3 and state='sending' and lease_until<now();
 for j in select q.* from public.diary_push_jobs q where q.attempts<3 and q.created_at>now()-interval '24 hours' and ((q.state='pending' and q.due_at<=now()) or (q.state='sending' and q.lease_until<now())) and not exists(select 1 from public.diary_push_cooldowns c where c.recipient_id=q.recipient_id and c.next_at>now()) order by q.due_at limit 1 for update skip locked loop
  -- A preceding row in this batch may already reserve the same recipient.
  if exists(select 1 from public.diary_push_cooldowns where recipient_id=j.recipient_id and next_at>now()) then continue;end if;
  insert into public.diary_push_cooldowns values(j.recipient_id,now()+interval '2 minutes') on conflict(recipient_id) do update set next_at=excluded.next_at;
  update public.diary_push_jobs set state='sending',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '3 minutes' where id=j.id returning * into j;
  return next j;
 end loop;
end$$;
create function public.diary_push_targets(p_id uuid,p_lease_id uuid) returns table(registration_id text,binding_id uuid,recipient_id uuid,space_id uuid) language sql security definer set search_path='' as $$
 select d.registration_id,d.binding_id,j.recipient_id,j.space_id from public.diary_push_jobs j
 join public.records r on r.id=j.record_id and r.kind='diary' and r.visibility='couple' and r.deleted_at is null and r.space_id=j.space_id
 join public.spaces s on s.id=j.space_id and s.closed_at is null
 join public.members a on a.user_id=r.owner_id and a.space_id=j.space_id
 join public.members b on b.user_id=j.recipient_id and b.space_id=j.space_id and b.user_id<>a.user_id
 join public.push_devices d on d.user_id=j.recipient_id
 join auth.sessions se on se.id=d.session_id and se.user_id=d.user_id and (se.not_after is null or se.not_after>now())
 where j.id=p_id and j.lease_id=p_lease_id and j.state='sending' and j.lease_until>now();
$$;
create function public.finish_diary_push(p_id uuid,p_lease_id uuid,p_success boolean,p_retryable boolean default true) returns void language sql security definer set search_path='' as $$
 update public.diary_push_jobs set state=case when p_success then 'sent' when p_retryable and attempts<3 then 'pending' else 'failed' end,due_at=now()+interval '2 minutes',lease_until=null where id=p_id and lease_id=p_lease_id and state='sending' and lease_until>now();
$$;
revoke all on function public.register_push_device(text,uuid,uuid),public.unregister_push_device(text,uuid,uuid),public.enqueue_diary_push(),public.claim_diary_push(),public.diary_push_targets(uuid,uuid),public.finish_diary_push(uuid,uuid,boolean,boolean) from public,anon,authenticated;
grant execute on function public.register_push_device(text,uuid,uuid),public.unregister_push_device(text,uuid,uuid) to authenticated;
grant execute on function public.claim_diary_push(),public.diary_push_targets(uuid,uuid),public.finish_diary_push(uuid,uuid,boolean,boolean) to service_role;

-- Generated inside the database; never returned to clients or migration output.
do $$begin
 if not exists(select 1 from vault.decrypted_secrets where name='diary_push_dispatch_secret') then
  perform vault.create_secret(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''),'diary_push_dispatch_secret');
 end if;
end$$;
create function public.authorize_diary_dispatch(p_secret text) returns boolean language sql security definer set search_path='' as $$
 select length(p_secret)>=32 and exists(select 1 from vault.decrypted_secrets where name='diary_push_dispatch_secret' and decrypted_secret=p_secret);
$$;
revoke all on function public.authorize_diary_dispatch(text) from public,anon,authenticated;
grant execute on function public.authorize_diary_dispatch(text) to service_role;
