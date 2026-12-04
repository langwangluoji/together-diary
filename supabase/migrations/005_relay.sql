create table public.relay_items(
 id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('track','snapshot')), envelope jsonb not null,
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'), bytes bigint not null check(bytes>0),
 created_at timestamptz not null default now());
create table public.relay_manifest(id uuid primary key,owner_id uuid not null references auth.users(id) on delete cascade,kind text not null,sha256 text not null,bytes bigint not null,created_at timestamptz not null default now());
alter table public.relay_manifest enable row level security;
revoke all on public.relay_manifest from public,anon,authenticated;
create index relay_items_owner on public.relay_items(owner_id,id);
create table public.relay_grants(
 owner_id uuid not null references auth.users(id) on delete cascade,
 grantee_id uuid not null references auth.users(id) on delete cascade,
 scope text not null check(scope in ('history','archive')), space_id uuid references public.spaces(id) on delete cascade,
 primary key(owner_id,grantee_id,scope), check(owner_id<>grantee_id));
create table public.relay_receipts(
 item_id uuid not null references public.relay_items(id) on delete cascade,
 actor uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('received','archive')),sha256 text not null, created_at timestamptz not null default now(),
 primary key(item_id,actor,role));
create table public.relay_retention(owner_id uuid primary key references auth.users(id) on delete cascade, enabled boolean not null);
create table public.relay_audit(actor uuid not null, item_id uuid not null, action text not null, happened_at timestamptz not null default now());
alter table public.relay_items enable row level security;
revoke all on public.relay_items from public,anon,authenticated;
alter table public.relay_grants enable row level security;
revoke all on public.relay_grants from public,anon,authenticated;
alter table public.relay_receipts enable row level security;
revoke all on public.relay_receipts from public,anon,authenticated;
alter table public.relay_retention enable row level security;
revoke all on public.relay_retention from public,anon,authenticated;
create unique index relay_archive_audit_once on public.relay_audit(actor,item_id) where action='relay_archive_page';
alter table public.relay_audit enable row level security;
revoke all on public.relay_audit from public,anon,authenticated;
create function public.relay_active(g public.relay_grants) returns boolean language sql stable security definer set search_path='' as $$
 select g.scope='archive' or exists(select 1 from public.members a join public.members b using(space_id) join public.spaces s on s.id=a.space_id where a.user_id=g.owner_id and b.user_id=g.grantee_id and s.id=g.space_id and s.closed_at is null)
$$;
revoke all on function public.relay_active(public.relay_grants) from public,anon,authenticated;
create function public.relay_put(p_row jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare x public.relay_items; raw text; existing public.relay_items;
begin
 select * into x from jsonb_populate_record(null::public.relay_items,p_row);
 if auth.uid() is null or x.owner_id is distinct from auth.uid() then raise exception '账户已切换';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if x.bytes>16777216 or octet_length(x.envelope::text)>16777216+32 then raise exception '单个密文上限 16 MiB，请使用本地备份保存大型快照'; end if;
 if not exists(select from public.relay_manifest where id=x.id) and (select coalesce(sum(bytes),0) from public.relay_items where owner_id=x.owner_id)+x.bytes>67108864 then raise exception '账户中转容量已达 64 MiB，请先归档并回收';end if;
 if jsonb_typeof(x.envelope) is distinct from 'object' or x.envelope->'v' is distinct from '1'::jsonb
 or x.envelope-array['v','salt','iv','ciphertext'] <> '{}'::jsonb
 or not (x.envelope ?& array['salt','iv','ciphertext'])
 or jsonb_typeof(x.envelope->'salt') is distinct from 'string' or jsonb_typeof(x.envelope->'iv') is distinct from 'string'
 or jsonb_typeof(x.envelope->'ciphertext') is distinct from 'string'
 or length(decode(x.envelope->>'salt','base64'))<>16 or length(decode(x.envelope->>'iv','base64'))<>12
 or length(decode(x.envelope->>'ciphertext','base64'))<16 then raise exception '无效密文';end if;
 raw:=format('{"v":1,"salt":%s,"iv":%s,"ciphertext":%s}',x.envelope->'salt',x.envelope->'iv',x.envelope->'ciphertext');
 if x.bytes is distinct from octet_length(raw)::bigint or x.sha256 is distinct from encode(sha256(convert_to(raw,'UTF8')),'hex') then raise exception '校验失败';end if;
 insert into public.relay_manifest(id,owner_id,kind,sha256,bytes) values(x.id,x.owner_id,x.kind,x.sha256,x.bytes) on conflict(id) do nothing;
 if not found then
 if exists(select from public.relay_manifest m where m.id=x.id and m.owner_id=x.owner_id and m.kind=x.kind and m.sha256=x.sha256) then return x.id; end if;
 raise exception '对象编号冲突';
 end if;
 insert into public.relay_items values(x.id,x.owner_id,x.kind,x.envelope,x.sha256,x.bytes,now()) on conflict(id) do nothing;
 if not found then
 select * into existing from public.relay_items where id=x.id;
 if (existing.owner_id,existing.kind,existing.sha256) is distinct from (x.owner_id,x.kind,x.sha256) then raise exception '对象编号冲突';end if;
 end if; return x.id;
end;
$$;
revoke all on function public.relay_put(jsonb) from public,anon;
grant execute on function public.relay_put(jsonb) to authenticated;
create function public.relay_grant(p_scope text,p_email text,p_actor uuid) returns void language plpgsql security definer set search_path='' as $$
declare target uuid; shared uuid;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select id into target from auth.users where lower(email)=lower(trim(p_email)) and email_confirmed_at is not null;
 if p_scope='history' then
 select a.space_id into shared from public.members a join public.members b using(space_id) join public.spaces s on s.id=a.space_id where a.user_id=auth.uid() and b.user_id=target and s.closed_at is null;
 if shared is null then raise exception '请填写当前伴侣的注册邮箱';end if;
 end if;
 if target is null or target=auth.uid() then raise exception '请选择其他已验证账户';end if;
 insert into public.relay_grants values(auth.uid(),target,p_scope,shared) on conflict(owner_id,grantee_id,scope) do update set space_id=excluded.space_id;
end;
$$;
revoke all on function public.relay_grant(text,text,uuid) from public,anon;
grant execute on function public.relay_grant(text,text,uuid) to authenticated;
create function public.relay_revoke(p_scope text,p_grantee uuid,p_actor uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 delete from public.relay_grants where owner_id=auth.uid() and scope=p_scope and grantee_id=p_grantee;
end;
$$;
revoke all on function public.relay_revoke(text,uuid,uuid) from public,anon;
grant execute on function public.relay_revoke(text,uuid,uuid) to authenticated;
create function public.relay_grants_list() returns table(grantee_id uuid,scope text,email text) language plpgsql security definer set search_path='' as $$
begin return query select g.grantee_id,g.scope,u.email::text from public.relay_grants g join auth.users u on u.id=g.grantee_id where g.owner_id=auth.uid();end;
$$;
revoke all on function public.relay_grants_list() from public,anon;
grant execute on function public.relay_grants_list() to authenticated;
create function public.relay_page(p_after uuid default null,p_limit integer default 25,p_kind text default null) returns table(id uuid,owner_id uuid,kind text,sha256 text,bytes bigint,created_at timestamptz,can_receive boolean) language sql stable security definer set search_path='' as $$
 select r.id,r.owner_id,r.kind,r.sha256,r.bytes,r.created_at,
 exists(select from public.relay_grants g where g.owner_id=r.owner_id and g.grantee_id=auth.uid() and g.scope='history' and r.kind='track' and public.relay_active(g))
 from public.relay_items r where (p_after is null or r.id>p_after)
 and (p_kind is null or p_kind=r.kind)
 and (r.owner_id=auth.uid() or exists(select from public.relay_grants g where g.owner_id=r.owner_id and g.grantee_id=auth.uid() and public.relay_active(g) and (g.scope='archive' or r.kind='track')))
 order by r.id limit least(greatest(coalesce(p_limit,25),1),100)
$$;
revoke all on function public.relay_page(uuid,integer,text) from public,anon;
grant execute on function public.relay_page(uuid,integer,text) to authenticated;
create function public.relay_archive_page(p_after uuid default null,p_limit integer default 25) returns table(id uuid,owner_id uuid,kind text,sha256 text,bytes bigint,created_at timestamptz) language sql stable security definer set search_path='' as $$
 select r.id,r.owner_id,r.kind,r.sha256,r.bytes,r.created_at from public.relay_items r
 where (p_after is null or r.id>p_after)
 and (r.owner_id=auth.uid() or exists(select from public.relay_grants g where g.owner_id=r.owner_id and g.grantee_id=auth.uid() and g.scope='archive'))
 order by r.id limit least(greatest(coalesce(p_limit,25),1),100)
$$;
revoke all on function public.relay_archive_page(uuid,integer) from public,anon;
grant execute on function public.relay_archive_page(uuid,integer) to authenticated;
create function public.relay_receipt(p_item uuid,p_role text,p_sha256 text,p_actor uuid) returns void language plpgsql security definer set search_path='' as $$
declare r public.relay_items;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换'; end if; select * into r from public.relay_items where id=p_item;
 if r.id is null or r.sha256 is distinct from p_sha256 or not(
 (p_role='archive' and r.owner_id=auth.uid()) or exists(select from public.relay_grants g where g.owner_id=r.owner_id and g.grantee_id=auth.uid() and public.relay_active(g) and ((g.scope='archive' and p_role='archive') or (r.kind='track' and g.scope='history' and p_role='received'))))
 then raise exception '回执未获授权或校验失败';end if;
 insert into public.relay_receipts values(r.id,auth.uid(),p_role,r.sha256,now()) on conflict do nothing;
end;
$$;
revoke all on function public.relay_receipt(uuid,text,text,uuid) from public,anon;
grant execute on function public.relay_receipt(uuid,text,text,uuid) to authenticated;
create function public.relay_gc_enabled() returns boolean language plpgsql security definer set search_path='' as $$
begin return coalesce((select enabled from public.relay_retention where owner_id=auth.uid()),false);end;
$$;
revoke all on function public.relay_gc_enabled() from public,anon;
grant execute on function public.relay_gc_enabled() to authenticated;
create function public.relay_gc_setting(p_enabled boolean,p_actor uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换'; end if; perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));insert into public.relay_retention values(auth.uid(),p_enabled) on conflict(owner_id) do update set enabled=excluded.enabled;end;
$$;
revoke all on function public.relay_gc_setting(boolean,uuid) from public,anon;
grant execute on function public.relay_gc_setting(boolean,uuid) to authenticated;
create function public.relay_collect(p_actor uuid) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if not public.relay_gc_enabled() then return 0;end if;
 delete from public.relay_items r where r.owner_id=auth.uid() and r.created_at<=now()-interval '7 days'
 and exists(select from public.relay_receipts c where c.item_id=r.id and c.role='archive' and c.sha256=r.sha256 and (c.actor=r.owner_id or exists(select from public.relay_grants g where g.owner_id=r.owner_id and g.grantee_id=c.actor and g.scope='archive')))
 and (r.kind='snapshot' or not exists(select from public.relay_grants g where g.owner_id=r.owner_id and g.scope='history' and public.relay_active(g) and not exists(select from public.relay_receipts c where c.item_id=r.id and c.actor=g.grantee_id and c.role='received' and c.sha256=r.sha256)));
 get diagnostics n=row_count;return n;
end;
$$;
revoke all on function public.relay_collect(uuid) from public,anon;
grant execute on function public.relay_collect(uuid) to authenticated;
create function public.relay_get(p_item uuid) returns setof public.relay_items language plpgsql security definer set search_path='' as $$
declare x public.relay_items;
begin
 select r.* into x from public.relay_items r where r.id=p_item and (r.owner_id=auth.uid() or exists(select from public.relay_grants g where g.owner_id=r.owner_id and g.grantee_id=auth.uid() and public.relay_active(g) and (g.scope='archive' or r.kind='track')));
 if x.id is not null then
 insert into public.relay_audit values(auth.uid(),x.id,'relay_get',now());
 return next x;
 end if;
end;
$$;
revoke all on function public.relay_get(uuid) from public,anon;
grant execute on function public.relay_get(uuid) to authenticated;

create function public.relay_archive_restore(p_item uuid,p_actor uuid) returns setof public.relay_manifest language plpgsql security definer set search_path='' as $$
declare m public.relay_manifest;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换'; end if;
 select * into m from public.relay_manifest where id=p_item and (owner_id=auth.uid() or exists(select from public.relay_grants g where g.owner_id=relay_manifest.owner_id and g.grantee_id=auth.uid() and g.scope='archive'));
 if found then
 insert into public.relay_audit values(auth.uid(),m.id,'archive_restore',now());
 return next m;
 end if;
end;
$$;
revoke all on function public.relay_archive_restore(uuid,uuid) from public,anon;
grant execute on function public.relay_archive_restore(uuid,uuid) to authenticated;
