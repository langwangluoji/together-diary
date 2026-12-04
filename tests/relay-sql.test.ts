// @vitest-environment node
import { expect, it } from "vitest";
import { seal, fingerprint } from "../src/features/relay/crypto";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
it("enforces history, archive, revocation and retention as authenticated callers", async () => {
  const pg = new PGlite();
  const [owner, partner, admin, item, space] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  );
  try {
    await pg.exec(
      `create role anon;create role authenticated; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid')::uuid$$;grant usage on schema auth to authenticated;create table public.spaces(id uuid primary key,closed_at timestamptz);create table public.members(user_id uuid primary key,space_id uuid);insert into auth.users values ('${owner}','me@test',now()),('${partner}','p@test',now()),('${admin}','a@test',now());insert into public.spaces values ('${space}',null);insert into public.members values ('${owner}','${space}'),('${partner}','${space}')`,
    );
    await pg.exec(readFileSync("supabase/migrations/005_relay.sql", "utf8"));
    const as = async (id: string, sql: string) => {
      await pg.exec(
        `set role authenticated;select set_config('test.uid','${id}',false)`,
      );
      const bound = sql.replace(
        /relay_(grant|revoke|receipt|gc_setting|collect)\(([^)]*)\)/g,
        (_, name, args) => `relay_${name}(${args}${args ? "," : ""}'${id}')`,
      );
      return (await pg.query(bound)).rows;
    };
    const identity = { id: item, owner_id: owner, kind: "track" as const };
    const envelope = await seal(identity, [1, 2], "test password 12");
    const prepared = {
      ...identity,
      envelope,
      ...(await fingerprint(envelope)),
    };
    const hash = prepared.sha256;
    const put = `select relay_put('${JSON.stringify(prepared)}')`;
    await expect(as(admin, put)).rejects.toThrow();
    await expect(
      as(
        owner,
        `select relay_put('${JSON.stringify({ ...prepared, bytes: 16777217 })}')`,
      ),
    ).rejects.toThrow("16 MiB");
    await pg.exec(
      `reset role;insert into public.relay_items select gen_random_uuid(),'${owner}','snapshot','{}','${hash}',16777216,now() from generate_series(1,4)`,
    );
    await expect(as(owner, put)).rejects.toThrow("64 MiB");
    await pg.exec(
      `reset role;delete from public.relay_items where kind='snapshot'`,
    );
    await as(owner, put);
    await as(owner, put);
    await expect(
      as(
        owner,
        `select relay_put('${JSON.stringify({ ...prepared, sha256: "a".repeat(64) })}')`,
      ),
    ).rejects.toThrow();
    await expect(as(admin, "select * from relay_items")).rejects.toThrow();
    const page = "select * from relay_page(null,10,null)";
    expect(await as(admin, page)).toHaveLength(0);
    await expect(
      as(owner, "select relay_grant('history','a@test')"),
    ).rejects.toThrow();
    await as(owner, "select relay_grant('history','p@test')");
    expect((await as(partner, page))[0]).toMatchObject({
      id: item,
      can_receive: true,
    });
    expect((await as(partner, page))[0]).not.toHaveProperty("envelope");
    await as(owner, `select relay_revoke('history','${partner}')`);
    expect(await as(partner, page)).toHaveLength(0);
    await as(owner, "select relay_grant('history','p@test')");
    await as(owner, "select relay_grant('archive','a@test')");
    await expect(
      as(partner, `select relay_receipt('${item}','archive','${hash}')`),
    ).rejects.toThrow();
    await as(admin, `select relay_receipt('${item}','archive','${hash}')`);
    expect(await as(owner, "select relay_collect() n")).toEqual([{ n: 0 }]);
    await as(owner, "select relay_gc_setting(true)");
    expect(await as(owner, "select relay_collect() n")).toEqual([{ n: 0 }]);
    await as(partner, `select relay_receipt('${item}','received','${hash}')`);
    expect(await as(owner, "select relay_collect() n")).toEqual([{ n: 0 }]);
    await pg.exec(
      `reset role; update public.relay_items set created_at=now()-interval '8 days'`,
    );
    expect(await as(owner, "select relay_collect() n")).toEqual([{ n: 1 }]);
    expect(
      await as(
        admin,
        `select * from relay_archive_restore('${item}','${admin}')`,
      ),
    ).toHaveLength(1);
    await as(owner, `select relay_revoke('archive','${admin}')`);
    expect(
      await as(
        admin,
        `select * from relay_archive_restore('${item}','${admin}')`,
      ),
    ).toHaveLength(0);
    await expect(
      pg.query(`select relay_gc_setting(true,'${owner}')`),
    ).rejects.toThrow("账户已切换");
  } finally {
    await pg.close();
  }
}, 30000);
