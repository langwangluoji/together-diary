-- Account-managed encryption. Vault is the production at-rest key store.
create table public.relay_account_keys (
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('track','snapshot')),
 secret_id uuid not null,
 primary key(owner_id,kind)
);
alter table public.relay_account_keys enable row level security;
revoke all on public.relay_account_keys from public,anon,authenticated;

create function public.relay_account_key(p_owner uuid,p_kind text,p_actor uuid)
returns text language plpgsql security definer set search_path='' as $$
declare k uuid; secret text;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换'; end if;
 if p_kind is null or p_kind not in ('track','snapshot') then raise exception '密钥类型无效'; end if;
 if p_owner is distinct from p_actor and not exists(
  select from public.relay_grants g where g.owner_id=p_owner and g.grantee_id=p_actor
  and public.relay_active(g) and (g.scope='archive' or (g.scope='history' and p_kind='track'))
 ) then raise exception '没有此数据的恢复授权'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,41));
 select secret_id into k from public.relay_account_keys where owner_id=p_owner and kind=p_kind;
 if k is null then
  if p_owner is distinct from p_actor then return null; end if;
  secret:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  k:=vault.create_secret(secret);
  insert into public.relay_account_keys values(p_owner,p_kind,k);
 end if;
 select decrypted_secret into secret from vault.decrypted_secrets where id=k;
 if secret is null then raise exception '账号密钥暂不可用，请稍后重试'; end if;
 return secret;
end;$$;
revoke all on function public.relay_account_key(uuid,text,uuid) from public,anon;
grant execute on function public.relay_account_key(uuid,text,uuid) to authenticated;

create table public.couple_location_preferences (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 space_id uuid references public.spaces(id) on delete cascade,
 share_live boolean not null default true, share_history boolean not null default true,
 note text not null default '', note_at timestamptz
);
create table public.couple_latest_positions (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 point jsonb not null, captured_at bigint not null, received_at timestamptz not null default now()
);
create table public.couple_location_devices (
 owner_id uuid not null references auth.users(id) on delete cascade,
 device_id uuid not null, token_hash text not null unique,
 expires_at timestamptz not null, primary key(owner_id,device_id)
);
alter table public.couple_location_preferences enable row level security;
alter table public.couple_latest_positions enable row level security;
alter table public.couple_location_devices enable row level security;
revoke all on public.couple_location_preferences,public.couple_latest_positions,public.couple_location_devices from public,anon,authenticated;

create function public.couple_pair(p_owner uuid) returns table(partner_id uuid,space_id uuid)
language sql stable security definer set search_path='' as $$
 select b.user_id,a.space_id from public.members a join public.members b using(space_id)
 join public.spaces s on s.id=a.space_id where a.user_id=p_owner and b.user_id<>p_owner and s.closed_at is null limit 1
$$;
revoke all on function public.couple_pair(uuid) from public,anon,authenticated;

create function public.couple_state(p_actor uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare pair record; mine public.couple_location_preferences; other public.couple_location_preferences; who uuid; recipient uuid;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 select * into pair from public.couple_pair(p_actor);
 -- Pairing is the default sharing boundary; explicit pause preferences are preserved.
 if pair.partner_id is not null then
  perform pg_advisory_xact_lock(hashtextextended(least(p_actor,pair.partner_id)::text,0));
  perform pg_advisory_xact_lock(hashtextextended(greatest(p_actor,pair.partner_id)::text,0));
  for who in select x from unnest(array[p_actor,pair.partner_id]) x order by x loop
   recipient:=case when who=p_actor then pair.partner_id else p_actor end;
   if coalesce((select share_history from public.couple_location_preferences where owner_id=who and space_id=pair.space_id),true) then
    insert into public.relay_grants values(who,recipient,'history',pair.space_id)
    on conflict(owner_id,grantee_id,scope) do update set space_id=excluded.space_id where relay_grants.space_id is distinct from excluded.space_id;
   end if;
  end loop;
 end if;
 select * into mine from public.couple_location_preferences where owner_id=p_actor and space_id=pair.space_id;
 select * into other from public.couple_location_preferences where owner_id=pair.partner_id and space_id=pair.space_id;
 return jsonb_build_object(
  'space_id',pair.space_id,'share_live',pair.partner_id is not null and coalesce(mine.share_live,true),
  'share_history',exists(select from public.relay_grants g where g.owner_id=p_actor and g.grantee_id=pair.partner_id and g.scope='history' and public.relay_active(g)),
  'own_point',(select point from public.couple_latest_positions where owner_id=p_actor),
  'note',coalesce(mine.note,''),'note_at',mine.note_at,
  'partner',case when pair.partner_id is null then null else jsonb_build_object(
    'id',pair.partner_id,'sharing',coalesce(other.share_live,true),'share_history',coalesce(other.share_history,true),
    'point',case when coalesce(other.share_live,true) then (select point from public.couple_latest_positions where owner_id=pair.partner_id) else null end,
    'note',coalesce(other.note,''),'note_at',other.note_at) end);
end;$$;
revoke all on function public.couple_state(uuid) from public,anon;
grant execute on function public.couple_state(uuid) to authenticated;

create function public.couple_share(p_field text,p_enabled boolean,p_space uuid,p_actor uuid) returns void
language plpgsql security definer set search_path='' as $$
declare pair record;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 if p_enabled is null or p_field is null or p_field not in ('live','history') then raise exception '请选择共享状态';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,0));
 select * into pair from public.couple_pair(p_actor);
 if pair.partner_id is null or pair.space_id is distinct from p_space then raise exception '配对空间已变化，请刷新后再操作';end if;
 insert into public.couple_location_preferences(owner_id,space_id,share_live,share_history) values(p_actor,pair.space_id,case when p_field='live' then p_enabled else true end,case when p_field='history' then p_enabled else true end)
 on conflict(owner_id) do update set space_id=excluded.space_id,
 share_live=case when p_field='live' then p_enabled when couple_location_preferences.space_id=excluded.space_id then couple_location_preferences.share_live else true end,
 share_history=case when p_field='history' then p_enabled when couple_location_preferences.space_id=excluded.space_id then couple_location_preferences.share_history else true end,
 note=case when couple_location_preferences.space_id=excluded.space_id then couple_location_preferences.note else '' end,
 note_at=case when couple_location_preferences.space_id=excluded.space_id then couple_location_preferences.note_at else null end;
 if p_field='history' then
  delete from public.relay_grants where owner_id=p_actor and scope='history';
  if p_enabled then insert into public.relay_grants values(p_actor,pair.partner_id,'history',pair.space_id);end if;
 end if;
end;$$;
revoke all on function public.couple_share(text,boolean,uuid,uuid) from public,anon;
grant execute on function public.couple_share(text,boolean,uuid,uuid) to authenticated;

create function public.couple_store_position(p_owner uuid,p_point jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare ts bigint; lat numeric; lon numeric; accuracy numeric;
begin
 if jsonb_typeof(p_point) is distinct from 'object' or octet_length(p_point::text)>4096
 or jsonb_typeof(p_point->'capturedAt') is distinct from 'number'
 or jsonb_typeof(p_point->'latitude') is distinct from 'number'
 or jsonb_typeof(p_point->'longitude') is distinct from 'number'
 or jsonb_typeof(p_point->'accuracy') is distinct from 'number'
 or p_point->>'coordinateSystem' is distinct from 'WGS84'
 then raise exception '位置格式无效';end if;
 ts:=(p_point->>'capturedAt')::bigint;lat:=(p_point->>'latitude')::numeric;lon:=(p_point->>'longitude')::numeric;accuracy:=(p_point->>'accuracy')::numeric;
 if ts<=0 or ts>extract(epoch from now())*1000+120000 or abs(lat)>90 or abs(lon)>180 or accuracy<0 or accuracy>100000
 then raise exception '位置坐标或时间无效';end if;
 -- Strip arbitrary JSON properties; account and receipt timestamps are server-owned.
 insert into public.couple_latest_positions(owner_id,point,captured_at) values(p_owner,
 jsonb_build_object('id','latest','segmentId','latest','source','android','coordinateSystem','WGS84',
 'capturedAt',ts,'latitude',lat,'longitude',lon,'accuracy',accuracy),ts)
 on conflict(owner_id) do update set point=excluded.point,captured_at=excluded.captured_at,received_at=now()
 where couple_latest_positions.captured_at<excluded.captured_at;
end;$$;
revoke all on function public.couple_store_position(uuid,jsonb) from public,anon,authenticated;

create function public.couple_position(p_point jsonb,p_actor uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 perform public.couple_store_position(p_actor,p_point);
end;$$;
revoke all on function public.couple_position(jsonb,uuid) from public,anon;
grant execute on function public.couple_position(jsonb,uuid) to authenticated;

create function public.couple_checkin(p_note text,p_space uuid,p_actor uuid) returns void
language plpgsql security definer set search_path='' as $$
declare pair record;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 if p_note is null or p_note not in ('我已到家','出发啦','一切都好','') then raise exception '平安状态无效';end if;
 select * into pair from public.couple_pair(p_actor);
 if pair.partner_id is null or pair.space_id is distinct from p_space then raise exception '配对空间已变化，请刷新后再操作';end if;
 insert into public.couple_location_preferences(owner_id,space_id,note,note_at) values(p_actor,pair.space_id,p_note,now())
 on conflict(owner_id) do update set space_id=excluded.space_id,note=excluded.note,note_at=excluded.note_at,
 share_live=case when couple_location_preferences.space_id=excluded.space_id then couple_location_preferences.share_live else true end,
 share_history=case when couple_location_preferences.space_id=excluded.space_id then couple_location_preferences.share_history else true end;
end;$$;
revoke all on function public.couple_checkin(text,uuid,uuid) from public,anon;
grant execute on function public.couple_checkin(text,uuid,uuid) to authenticated;

create function public.couple_device_register(p_device uuid,p_actor uuid) returns text
language plpgsql security definer set search_path='' as $$
declare token text;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 if p_device is null then raise exception '设备编号无效';end if;
 delete from public.couple_location_devices where owner_id=p_actor and expires_at<now();
 if (select count(*) from public.couple_location_devices where owner_id=p_actor)>=20 and not exists(select from public.couple_location_devices where owner_id=p_actor and device_id=p_device) then raise exception '设备数量已达上限';end if;
 token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 insert into public.couple_location_devices values(p_actor,p_device,encode(sha256(convert_to(token,'UTF8')),'hex'),now()+interval '30 days')
 on conflict(owner_id,device_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at;
 return token;
end;$$;
revoke all on function public.couple_device_register(uuid,uuid) from public,anon;
grant execute on function public.couple_device_register(uuid,uuid) to authenticated;

create function public.couple_device_revoke(p_device uuid,p_actor uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 delete from public.couple_location_devices where owner_id=p_actor and device_id=p_device;
end;$$;
revoke all on function public.couple_device_revoke(uuid,uuid) from public,anon;
grant execute on function public.couple_device_revoke(uuid,uuid) to authenticated;

create function public.couple_device_position(p_token text,p_point jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare account uuid;
begin
 if p_token is null or length(p_token)<>64 then raise exception '设备凭据无效';end if;
 select owner_id into account from public.couple_location_devices where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') and expires_at>now();
 if account is null then raise exception '设备凭据已过期，请打开 App 更新' using errcode='28000';end if;
 perform public.couple_store_position(account,p_point);
end;$$;
revoke all on function public.couple_device_position(text,jsonb) from public;
grant execute on function public.couple_device_position(text,jsonb) to anon,authenticated;

-- Legacy passphrases can be adopted once after client-side successful decryption.
create table public.relay_legacy_key_refs(
 owner_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('track','snapshot')), digest text not null,secret_id uuid not null,
 primary key(owner_id,kind,digest)
);
alter table public.relay_legacy_key_refs enable row level security;
revoke all on public.relay_legacy_key_refs from public,anon,authenticated;
create function public.relay_remember_legacy(p_kind text,p_secret text,p_actor uuid) returns void
language plpgsql security definer set search_path='' as $$
declare hash text;k uuid;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 if p_kind is null or p_kind not in ('track','snapshot') or p_secret is null or length(p_secret)<12 or length(p_secret)>1024 then raise exception '旧版口令格式无效';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,41));
 hash:=encode(sha256(convert_to(p_secret,'UTF8')),'hex');
 if exists(select from public.relay_legacy_key_refs where owner_id=p_actor and kind=p_kind and digest=hash) then return;end if;
 if (select count(*) from public.relay_legacy_key_refs where owner_id=p_actor and kind=p_kind)>=10 then raise exception '旧版口令数量已达上限';end if;
 k:=vault.create_secret(p_secret);
 insert into public.relay_legacy_key_refs values(p_actor,p_kind,hash,k);
end;$$;
revoke all on function public.relay_remember_legacy(text,text,uuid) from public,anon;
grant execute on function public.relay_remember_legacy(text,text,uuid) to authenticated;
create function public.relay_legacy_keys(p_owner uuid,p_kind text,p_actor uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 -- Human legacy passwords may have been reused for other files: never disclose to recipients.
 if p_owner is distinct from p_actor then raise exception '旧版口令仅限本人';end if;
 perform public.relay_account_key(p_owner,p_kind,p_actor);
 return coalesce((select jsonb_agg(s.decrypted_secret) from public.relay_legacy_key_refs r join vault.decrypted_secrets s on s.id=r.secret_id where r.owner_id=p_owner and r.kind=p_kind),'[]'::jsonb);
end;$$;
revoke all on function public.relay_legacy_keys(uuid,text,uuid) from public,anon;
grant execute on function public.relay_legacy_keys(uuid,text,uuid) to authenticated;

-- Cancellation may finish after an auth transition; possession only revokes this token.
create function public.couple_device_forget(p_token text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_token is null or length(p_token)<>64 then return;end if;
 delete from public.couple_location_devices where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex');
end;$$;
revoke all on function public.couple_device_forget(text) from public;
grant execute on function public.couple_device_forget(text) to anon,authenticated;
