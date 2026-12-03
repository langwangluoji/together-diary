create or replace function public.apply_record(p_record jsonb,p_expected_version integer) returns public.records language plpgsql security definer set search_path=public,pg_temp as $$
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

create function public.cleanup_ai_secret() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$begin delete from vault.secrets where id=old.secret_id;return old;end$$;
revoke all on function public.cleanup_ai_secret() from public,anon,authenticated;
create trigger cleanup_ai_credential after delete on public.ai_credentials for each row execute function public.cleanup_ai_secret();
