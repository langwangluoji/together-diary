// @vitest-environment node
import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
it("binds cleanup to authenticated owner and exact inventory/hash; retains manifest and private recovery", async () => {
  const pg = new PGlite();
  const [owner, partner, old, fresh, foreign] = Array.from({ length: 5 }, () => crypto.randomUUID());
  const hash = "a".repeat(64);
  try {
    await pg.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$; grant usage on schema auth to authenticated; create table public.spaces(id uuid primary key,closed_at timestamptz);create table public.members(user_id uuid,space_id uuid); insert into auth.users values('${owner}'),('${partner}');`);
    await pg.exec(readFileSync("supabase/migrations/005_relay.sql", "utf8"));
    await pg.exec(readFileSync("supabase/migrations/20261204093851_legacy_track_cleanup.sql", "utf8"));
    for (const [id, who] of [[old,owner],[fresh,owner],[foreign,partner]]) {
      await pg.query("insert into public.relay_items values($1,$2,'track','{}',$3,1,now());", [id,who,hash]);
      await pg.query("insert into public.relay_manifest values($1,$2,'track',$3,1,now());", [id,who,hash]);
    }
    const row = (id: string, sha256=hash) => ({id,sha256});
    const run = async (actor: string, targets: unknown[], inventory: unknown[]) => {
      await pg.exec(`set role authenticated;select set_config('test.uid','${owner}',false);`);
      return pg.query<{result:{removed:number;local_safe:boolean}}>("select relay_cleanup_legacy_tracks($1,$2,$3) as result", [actor,JSON.stringify(targets),JSON.stringify(inventory)]);
    };
    await expect(run(partner,[row(old)],[row(old),row(fresh)])).rejects.toThrow("账户已切换");
    await expect(run(owner,[row(foreign)],[row(old),row(fresh)])).rejects.toThrow("清单已变化");
    await expect(run(owner,[row(old,"b".repeat(64))],[row(old),row(fresh)])).rejects.toThrow("清单已变化");
    await expect(run(owner,[row(old)],[row(old)])).rejects.toThrow("清单已变化");
    expect((await run(owner,[row(old)],[row(old),row(fresh)])).rows[0].result).toEqual({removed:1,local_safe:true});
    await expect(pg.query("select * from public.relay_legacy_cleanup_backup")).rejects.toThrow();
    await pg.exec("reset role");
    expect((await pg.query("select id from public.relay_items order by id")).rows).toHaveLength(2);
    expect((await pg.query("select id from public.relay_manifest")).rows).toHaveLength(3);
    expect((await pg.query("select id from public.relay_legacy_cleanup_backup")).rows).toEqual([{id:old}]);
    expect((await run(owner,[row(fresh)],[row(fresh)])).rows[0].result.local_safe).toBe(false);
  } finally { await pg.close(); }
}, 20000);
