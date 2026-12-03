-- Together Diary. Run once in the Supabase SQL editor as project owner.
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,nickname text not null default '我' check(length(nickname) between 1 and 40),allow_partner_edit boolean not null default false);
create table public.spaces(id uuid primary key default gen_random_uuid(),name text not null check(length(name) between 1 and 60),start_date date,created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),closed_at timestamptz);
create table public.members(user_id uuid primary key references auth.users(id) on delete cascade,space_id uuid not null references public.spaces(id),joined_at timestamptz not null default now());
create table public.invites(id uuid primary key default gen_random_uuid(),space_id uuid not null references public.spaces(id),email text not null,token_hash text not null unique,created_by uuid not null references auth.users(id),expires_at timestamptz not null default now()+interval '24 hours',used_at timestamptz);
create table public.records(id uuid primary key,kind text not null check(kind in('diary','photo','schedule','anniversary','wish','todo','habit','checkin','coupon','focus')),owner_id uuid not null references auth.users(id),space_id uuid references public.spaces(id),visibility text not null check(visibility in('private','couple')),payload jsonb not null check(jsonb_typeof(payload)='object'),version integer not null default 1,updated_at timestamptz not null default now(),deleted_at timestamptz);
create index records_owner on public.records(owner_id);
create index records_space on public.records(space_id);
alter table public.profiles enable row level security;
alter table public.spaces enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.records enable row level security;

create function public.my_space() returns uuid language sql stable security definer set search_path=public,pg_temp as $$select space_id from public.members where user_id=auth.uid()$$;
create function public.is_member(s uuid) returns boolean language sql stable security definer set search_path=public,pg_temp as $$select exists(select 1 from public.members m join public.spaces p on p.id=m.space_id where m.user_id=auth.uid() and m.space_id=s and p.closed_at is null)$$;
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or exists(select 1 from public.members m where m.user_id=id and m.space_id=public.my_space()));
create policy profile_insert on public.profiles for insert to authenticated with check(id=auth.uid());
create policy profile_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy space_read on public.spaces for select to authenticated using(public.is_member(id));
create policy member_read on public.members for select to authenticated using(space_id=public.my_space());
create policy record_read on public.records for select to authenticated using(owner_id=auth.uid() or (visibility='couple' and deleted_at is null and public.is_member(space_id)));
revoke all on public.invites,public.members,public.spaces,public.records from anon,authenticated;
grant select on public.members,public.spaces,public.records to authenticated;
revoke all on public.profiles from anon,authenticated;
grant select,insert on public.profiles to authenticated;
grant update(nickname,allow_partner_edit) on public.profiles to authenticated;

create function public.create_space(p_name text,p_start_date date default null) returns public.spaces language plpgsql security definer set search_path=public,pg_temp as $$
declare result public.spaces;
begin
 if auth.uid() is null then raise exception '请先登录';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if public.my_space() is not null then raise exception '你已加入一个空间';end if;
 insert into public.spaces(name,start_date,created_by) values(p_name,p_start_date,auth.uid()) returning * into result;
 insert into public.members(user_id,space_id) values(auth.uid(),result.id);
 return result;
end$$;
create function public.update_space(p_name text,p_start_date date default null) returns void language plpgsql security definer set search_path=public,pg_temp as $$begin
 if public.my_space() is null then raise exception '请先创建空间';end if;
 update public.spaces set name=p_name,start_date=p_start_date where id=public.my_space();
end$$;
create function public.create_invite(p_email text) returns text language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare s uuid:=public.my_space(); t text;
begin
 if s is null then raise exception '请先创建空间';end if;
 perform 1 from public.spaces where id=s for update;
 if (select count(*) from public.members where space_id=s)>=2 then raise exception '空间已有两位成员';end if;
 if p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(p_email)>254 then raise exception '邮箱格式不正确';end if;
 if lower(trim(p_email))=lower(auth.jwt()->>'email') then raise exception '请输入伴侣的邮箱';end if;
 delete from public.invites where space_id=s and used_at is null;
 t:=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.invites(space_id,email,token_hash,created_by) values(s,lower(trim(p_email)),encode(extensions.digest(t,'sha256'),'hex'),auth.uid());
 return t;
end$$;
create function public.accept_invite(p_token text) returns public.spaces language plpgsql security definer set search_path=public,extensions,pg_temp as $$
declare inv public.invites; result public.spaces; verified_email text;
begin
 if auth.uid() is null then raise exception '请先登录';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if public.my_space() is not null then raise exception '请先退出当前空间再接受邀请';end if;
 select lower(email) into verified_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if verified_email is null then raise exception '请先验证邮箱';end if;
 select * into inv from public.invites where token_hash=encode(extensions.digest(p_token,'sha256'),'hex') for update;
 if inv.id is null or inv.used_at is not null or inv.expires_at<now() then raise exception '邀请无效或已过期';end if;
 if inv.email<>verified_email then raise exception '请使用邀请指定的邮箱登录';end if;
 select * into result from public.spaces where id=inv.space_id for update;
 if result.closed_at is not null or (select count(*) from public.members where space_id=inv.space_id)>=2 then raise exception '这个空间已关闭或已有两位成员';end if;
 insert into public.members(user_id,space_id) values(auth.uid(),inv.space_id);
 update public.invites set used_at=now() where id=inv.id;
 return result;
end$$;
create function public.revoke_invites() returns void language plpgsql security definer set search_path=public,pg_temp as $$begin delete from public.invites where space_id=public.my_space() and used_at is null;end$$;
create function public.leave_space() returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare s uuid:=public.my_space();
begin
 if s is null then return;end if;
 perform 1 from public.spaces where id=s for update;
 update public.spaces set closed_at=now() where id=s;
 update public.records set visibility='private',space_id=null,version=version+1,updated_at=now() where space_id=s;
 delete from public.invites where space_id=s;
 delete from public.members where space_id=s;
end$$;

create function public.apply_record(p_record jsonb,p_expected_version integer) returns public.records language plpgsql security definer set search_path=public,pg_temp as $$
declare old public.records; result public.records; rid uuid; own uuid:=auth.uid(); shared boolean; item jsonb; media_path text; new_space uuid; new_payload jsonb:=p_record->'payload'; new_kind text:=p_record->>'kind'; new_visibility text:=p_record->>'visibility'; field_name text;
begin
 if own is null then raise exception '请先登录';end if;
 if p_expected_version is null or p_expected_version<0 then raise exception 'VERSION_REQUIRED';end if;
 rid:=(p_record->>'id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(rid::text,1));
 select * into old from public.records where id=rid for update;
 if (old.id is null and p_expected_version<>0) or (old.id is not null and old.version<>p_expected_version) then raise exception 'VERSION_CONFLICT';end if;
 if old.id is null and (p_record->>'owner_id')::uuid<>own then raise exception '无权创建他人内容';end if;
 new_space:=nullif(p_record->>'space_id','')::uuid;
 if new_space is not null then perform 1 from public.spaces where id=new_space for update;end if;
 if new_visibility='couple' and not public.is_member(new_space) then raise exception '你已不在该共享空间';end if;
 if new_visibility='private' then new_space:=null;end if;
 if jsonb_typeof(new_payload) is distinct from 'object' or jsonb_typeof(new_payload->'title') is distinct from 'string' or length(new_payload->>'title') not between 1 and 300 or octet_length(new_payload::text)>300000 then raise exception '内容格式不正确或过长';end if;
 foreach field_name in array array['content','date','time','endTime','mood','weather','tags','status','category','priority','expires'] loop
  if new_payload ? field_name and jsonb_typeof(new_payload->field_name) is distinct from 'string' then raise exception '内容字段格式不正确';end if;
 end loop;
 foreach field_name in array array['date','expires'] loop
  if coalesce(new_payload->>field_name,'')<>'' then
   if new_payload->>field_name !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '日期格式不正确';end if;
   perform (new_payload->>field_name)::date;
  end if;
 end loop;
 if new_payload ? 'annual' and jsonb_typeof(new_payload->'annual') is distinct from 'boolean' then raise exception '纪念日选项格式不正确';end if;
 if new_payload ? 'days' then
  if jsonb_typeof(new_payload->'days') is distinct from 'array' then raise exception '打卡日期格式不正确';end if;
  for item in select * from jsonb_array_elements(new_payload->'days') loop
   if jsonb_typeof(item) is distinct from 'string' or (item #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception '打卡日期格式不正确';end if;
   perform (item #>> '{}')::date;
  end loop;
 end if;
 if new_payload ? 'minutes' and jsonb_typeof(new_payload->'minutes') is distinct from 'number' then raise exception '时长格式不正确';end if;
 if new_payload ? 'media' and (jsonb_typeof(new_payload->'media')<>'array' or jsonb_array_length(new_payload->'media')>12) then raise exception '每条最多 12 张图片';end if;
 if old.id is not null then
  if old.owner_id<>(p_record->>'owner_id')::uuid or old.kind<>new_kind then raise exception '不可更改内容归属';end if;
  if old.owner_id<>own then
   shared:=old.visibility='couple' and public.is_member(old.space_id);
   if not shared or old.space_id is distinct from new_space or old.visibility<>new_visibility or old.deleted_at is distinct from nullif(p_record->>'deleted_at','')::timestamptz then raise exception '无权修改这条内容';end if;
   if old.kind='todo' then
    if (new_payload-'status')<>(old.payload-'status') or new_payload->>'status' not in('todo','done') then raise exception '伴侣仅可勾选共同待办';end if;
   elsif old.kind='schedule' and exists(select 1 from public.profiles where id=old.owner_id and allow_partner_edit) then
    if (new_payload->'media') is distinct from (old.payload->'media') then raise exception '不可更改他人附件';end if;
   else raise exception '仅作者可编辑';end if;
  end if;
 end if;
 if old.id is null or old.owner_id=own then
  for item in select * from jsonb_array_elements(coalesce(new_payload->'media','[]')) loop
   if jsonb_typeof(item->'id') is distinct from 'string' or (item->>'id') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or jsonb_typeof(item->'name') is distinct from 'string' or coalesce(item->>'mime','') not in('image/jpeg','image/png','image/webp') then raise exception '图片元数据格式不正确';end if;
   media_path:=item->>'path';
   if media_path is null or split_part(media_path,'/',1)<>own::text or media_path like '%..%' or media_path !~ '^[0-9a-f-]+/[0-9a-f-]+\.(jpg|png|webp)$' then raise exception '图片归属不正确';end if;
  end loop;
 end if;
 if new_kind='coupon' then
  if old.id is not null and old.payload->>'status' in('claimed','redeemed') and new_payload is distinct from old.payload then raise exception '已领取的券不可修改内容';end if;
  if old.id is null and coalesce(new_payload->>'status','issued')<>'issued' then raise exception '新券状态不正确';end if;
  if old.id is not null and (new_payload->>'status') is distinct from (old.payload->>'status') then raise exception '请使用券领取或核销操作';end if;
 end if;
 insert into public.records(id,kind,owner_id,space_id,visibility,payload,version,updated_at,deleted_at)
 values(rid,new_kind,coalesce(old.owner_id,own),new_space,new_visibility,new_payload,coalesce(old.version,0)+1,now(),nullif(p_record->>'deleted_at','')::timestamptz)
 on conflict(id) do update set space_id=excluded.space_id,visibility=excluded.visibility,payload=excluded.payload,version=excluded.version,updated_at=excluded.updated_at,deleted_at=excluded.deleted_at returning * into result;
 return result;
end$$;
create function public.coupon_action(p_id uuid,p_action text) returns public.records language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.records;
begin
 select * into r from public.records where id=p_id for update;
 if r.id is null or r.kind<>'coupon' or r.deleted_at is not null or r.visibility<>'couple' or not public.is_member(r.space_id) then raise exception '找不到可使用的券';end if;
 if nullif(r.payload->>'expires','')::date<current_date then raise exception '这张券已过期';end if;
 if p_action='claim' and r.owner_id<>auth.uid() and r.payload->>'status'='issued' then
  r.payload:=r.payload||jsonb_build_object('status','claimed','claimedBy',auth.uid());
 elsif p_action='redeem' and r.owner_id=auth.uid() and r.payload->>'status'='claimed' then
  r.payload:=r.payload||jsonb_build_object('status','redeemed');
 else raise exception '当前状态不能进行此操作';end if;
 update public.records set payload=r.payload,version=version+1,updated_at=now() where id=p_id returning * into r;return r;
end$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('diary-media','diary-media',false,5242880,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy media_insert on storage.objects for insert to authenticated with check(bucket_id='diary-media' and (storage.foldername(name))[1]=auth.uid()::text);
create policy media_read on storage.objects for select to authenticated using(bucket_id='diary-media' and ((storage.foldername(name))[1]=auth.uid()::text or exists(select 1 from public.records r where r.deleted_at is null and r.visibility='couple' and public.is_member(r.space_id) and exists(select 1 from jsonb_array_elements(coalesce(r.payload->'media','[]')) m where m->>'path'=name))));
-- No client overwrite/delete of stored bytes: immutable paths protect offline edits.
-- Removed records are soft-deleted; owner can restore. Server-side retention cleanup can be added later.
revoke all on function public.my_space(),public.is_member(uuid),public.create_space(text,date),public.update_space(text,date),public.create_invite(text),public.accept_invite(text),public.revoke_invites(),public.leave_space(),public.apply_record(jsonb,integer),public.coupon_action(uuid,text) from public,anon;
grant execute on function public.my_space(),public.is_member(uuid),public.create_space(text,date),public.update_space(text,date),public.create_invite(text),public.accept_invite(text),public.revoke_invites(),public.leave_space(),public.apply_record(jsonb,integer),public.coupon_action(uuid,text) to authenticated;
-- Poll-on-focus is always available; realtime is an optional latency improvement.
do $$begin alter publication supabase_realtime add table public.records;exception when duplicate_object then null;end$$;
