drop policy record_read on public.records;
create policy record_read on public.records for select to authenticated using(owner_id=auth.uid() or (visibility='couple' and deleted_at is null and public.is_member(space_id)));
