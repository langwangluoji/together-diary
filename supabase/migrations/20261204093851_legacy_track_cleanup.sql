-- Owner-requested cleanup. Keep ciphertext in a private recovery table and retain
-- relay_manifest as the immutable upload tombstone. No key material is inspected.
create table public.relay_legacy_cleanup_backup (
 id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade, item jsonb not null,
 receipts jsonb not null, removed_at timestamptz not null default now()
);
alter table public.relay_legacy_cleanup_backup enable row level security;
revoke all on public.relay_legacy_cleanup_backup from public,anon,authenticated;

create function public.relay_cleanup_legacy_tracks(p_actor uuid,p_targets jsonb,p_inventory jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer; safe boolean;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception '账户已切换';end if;
 if jsonb_typeof(p_targets) is distinct from 'array' or jsonb_typeof(p_inventory) is distinct from 'array'
 or jsonb_array_length(p_targets)=0 or jsonb_array_length(p_targets)>10000 or jsonb_array_length(p_inventory)>10000
 then raise exception '清理清单无效';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_actor::text,0));
 -- Abort the whole operation on an incomplete/stale inventory or foreign target.
 if (select count(*) from public.relay_items where owner_id=p_actor and kind='track')<>jsonb_array_length(p_inventory)
 or exists(select from jsonb_to_recordset(p_inventory) as x(id uuid,sha256 text)
   left join public.relay_items r on r.id=x.id and r.owner_id=p_actor and r.kind='track' and r.sha256=x.sha256 where r.id is null)
 or (select count(distinct x.id) from jsonb_to_recordset(p_inventory) as x(id uuid,sha256 text))<>jsonb_array_length(p_inventory)
 or exists(select from jsonb_to_recordset(p_targets) as x(id uuid,sha256 text)
   left join public.relay_items r on r.id=x.id and r.owner_id=p_actor and r.kind='track' and r.sha256=x.sha256 where r.id is null)
 or (select count(distinct x.id) from jsonb_to_recordset(p_targets) as x(id uuid,sha256 text))<>jsonb_array_length(p_targets)
 then raise exception '轨迹清单已变化，请重新检查';end if;
 safe:=(select count(*) from public.relay_manifest where owner_id=p_actor and kind='track')=jsonb_array_length(p_inventory);
 insert into public.relay_legacy_cleanup_backup(id,owner_id,item,receipts)
 select r.id,r.owner_id,to_jsonb(r),coalesce((select jsonb_agg(to_jsonb(c)) from public.relay_receipts c where c.item_id=r.id),'[]'::jsonb)
 from public.relay_items r join jsonb_to_recordset(p_targets) as x(id uuid,sha256 text) on r.id=x.id and r.sha256=x.sha256
 where r.owner_id=p_actor and r.kind='track';
 insert into public.relay_audit(actor,item_id,action)
 select p_actor,x.id,'legacy_track_cleanup' from jsonb_to_recordset(p_targets) as x(id uuid,sha256 text);
 delete from public.relay_items r using jsonb_to_recordset(p_targets) as x(id uuid,sha256 text)
 where r.id=x.id and r.sha256=x.sha256 and r.owner_id=p_actor and r.kind='track';
 get diagnostics n=row_count;
 return jsonb_build_object('removed',n,'local_safe',safe);
end;$$;
revoke all on function public.relay_cleanup_legacy_tracks(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.relay_cleanup_legacy_tracks(uuid,jsonb,jsonb) to authenticated;
