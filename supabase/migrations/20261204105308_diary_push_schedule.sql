-- The dispatch function authenticates with a Vault-held secret, not a public key.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
do $$begin
 if not exists(select 1 from vault.decrypted_secrets where name='diary_push_url') then
  perform vault.create_secret('https://fxilhcnqgxatjphzffgo.supabase.co/functions/v1/diary-push','diary_push_url');
 end if;
end$$;
-- Run separately AFTER deploying diary-push with JWT verification disabled.
-- Set these Vault secrets securely in Dashboard first (never put real values in git):
-- diary_push_url = https://<project>.supabase.co/functions/v1/diary-push
-- diary_push_dispatch_secret is generated automatically by the migration.
-- pg_cron and pg_net must be enabled via Dashboard Extensions.
-- This configuration reads secrets server-side and never selects their values to output.
do $config$
begin
 if not exists(select 1 from vault.decrypted_secrets where name='diary_push_url') or not exists(select 1 from vault.decrypted_secrets where name='diary_push_dispatch_secret') then raise exception 'Configure diary push Vault secrets first';end if;
 perform cron.schedule('diary-push-every-minute','* * * * *', $job$
 select net.http_post(
 url:=(select decrypted_secret from vault.decrypted_secrets where name='diary_push_url'),
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='diary_push_dispatch_secret')),
 body:='{}'::jsonb,timeout_milliseconds:=120000);
 $job$);
end $config$;
