// @vitest-environment node
import { expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

it("isolates account keys, consent, pair changes, device tokens and latest timestamps", async () => {
  const pg = new PGlite();
  const [a, b, c, s, t, device] = Array.from({ length: 6 }, () =>
    crypto.randomUUID(),
  );
  try {
    await pg.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      grant usage on schema auth to authenticated;
      create table spaces(id uuid primary key,closed_at timestamptz);
      create table members(user_id uuid primary key,space_id uuid);
      insert into auth.users values ('${a}','a@test',now()),('${b}','b@test',now()),('${c}','c@test',now());
      insert into spaces values('${s}',null),('${t}',null);
      insert into members values('${a}','${s}'),('${b}','${s}');
      create schema vault; create table vault.decrypted_secrets(id uuid primary key default gen_random_uuid(),decrypted_secret text);
      create function vault.create_secret(secret text) returns uuid language plpgsql as $$declare k uuid;begin insert into vault.decrypted_secrets(decrypted_secret) values(secret) returning id into k;return k;end$$;`);
    await pg.exec(readFileSync("supabase/migrations/005_relay.sql", "utf8"));
    const file = readdirSync("supabase/migrations").find((f) =>
      f.endsWith("_account_location.sql"),
    );
    expect(file, "account location migration exists").toBeTruthy();
    await pg.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
    async function as(id: string, sql: string) {
      await pg.exec(
        `reset role; set role authenticated;select set_config('test.uid','${id}',false)`,
      );
      const results = await pg.exec(sql);
      return results[results.length - 1].rows as any[];
    }
    const key = async (actor: string, owner: string, kind = "track") =>
      (
        await as(
          actor,
          `select relay_account_key('${owner}','${kind}','${actor}') k`,
        )
      )[0].k;
    const own = await key(a, a);
    expect(own.length).toBeGreaterThanOrEqual(32);
    expect(await key(a, a)).toBe(own);
    await as(
      a,
      `select relay_remember_legacy('track','old secret for tests','${a}')`,
    );
    expect(
      (await as(a, `select relay_legacy_keys('${a}','track','${a}') k`))[0].k,
    ).toEqual(["old secret for tests"]);
    await expect(
      as(b, `select relay_legacy_keys('${a}','track','${b}')`),
    ).rejects.toThrow();
    expect(await key(a, a, "snapshot")).not.toBe(own);
    await expect(key(b, a)).rejects.toThrow();
    await expect(as(a, "select * from relay_account_keys")).rejects.toThrow();
    await as(
      a,
      `select couple_share('live',true,'${s}','${a}'); select couple_share('history',true,'${s}','${a}')`,
    );
    expect(await key(b, a)).toBe(own);
    await expect(
      as(b, `select relay_legacy_keys('${a}','track','${b}')`),
    ).rejects.toThrow();
    await expect(key(b, a, "snapshot")).rejects.toThrow();
    await expect(key(c, a)).rejects.toThrow();
    const now = Date.now();
    const point = (time: number, lat = 30) =>
      JSON.stringify({
        id: "test",
        segmentId: "trip",
        source: "android",
        coordinateSystem: "WGS84",
        latitude: lat,
        longitude: 104,
        accuracy: 12,
        capturedAt: time,
      });
    await as(a, `select couple_position('${point(now)}','${a}')`);
    const state = async (id: string) =>
      (await as(id, `select couple_state('${id}') s`))[0].s;
    expect((await state(b)).partner.point.capturedAt).toBe(now);
    expect((await state(b)).partner.share_history).toBe(true);
    await as(a, `select couple_position('${point(now - 1000)}','${a}')`);
    expect((await state(b)).partner.point.capturedAt).toBe(now);
    await expect(
      as(a, `select couple_position('${point(now + 600000)}','${a}')`),
    ).rejects.toThrow();
    await expect(
      as(a, `select couple_position('${point(now, 91)}','${a}')`),
    ).rejects.toThrow();
    await expect(
      as(
        b,
        `select couple_share('live',true,'${s}','${a}'); select couple_share('history',true,'${s}','${a}')`,
      ),
    ).rejects.toThrow();
    await as(a, `select couple_checkin('我已到家','${s}','${a}')`);
    expect((await state(b)).partner.note).toBe("我已到家");
    await as(
      a,
      `select couple_share('live',false,'${s}','${a}'); select couple_share('history',false,'${s}','${a}')`,
    );
    expect((await state(b)).partner.point).toBeNull();
    await as(a, `select couple_share('history',true,'${s}','${a}')`);
    expect((await state(a)).share_live).toBe(false);
    await as(a, `select couple_share('history',false,'${s}','${a}')`);
    await expect(key(b, a)).rejects.toThrow();
    const token = (
      await as(a, `select couple_device_register('${device}','${a}') token`)
    )[0].token;
    await pg.exec(
      "reset role; set role anon;select set_config('test.uid','',false)",
    );
    await pg.query(
      `select couple_device_position('${token}','${point(now + 1000)}')`,
    );
    await expect(pg.query(`select couple_state('${a}')`)).rejects.toThrow();
    await expect(
      pg.query(`select couple_device_position('invalid','${point(now)}')`),
    ).rejects.toThrow();
    await pg.exec(
      `reset role;update couple_location_devices set expires_at=now()-interval '1 second' where owner_id='${a}';set role anon`,
    );
    await expect(
      pg.query(`select couple_device_position('${token}','${point(now)}')`),
    ).rejects.toThrow();
    const renewed = (
      await as(a, `select couple_device_register('${device}','${a}') token`)
    )[0].token;
    await pg.exec("reset role;set role anon");
    await pg.query(`select couple_device_forget('${renewed}')`);
    await expect(
      pg.query(`select couple_device_position('${renewed}','${point(now)}')`),
    ).rejects.toThrow();
    await as(a, `select couple_device_revoke('${device}','${a}')`);
    await pg.exec("reset role; set role anon");
    await expect(
      pg.query(`select couple_device_position('${token}','${point(now)}')`),
    ).rejects.toThrow();
    await as(
      a,
      `select couple_share('live',true,'${s}','${a}'); select couple_share('history',true,'${s}','${a}')`,
    );
    await pg.exec(
      `reset role;update members set space_id='${t}' where user_id='${b}';insert into members values('${c}','${t}');`,
    );
    await expect(key(b, a)).rejects.toThrow();
    expect((await state(b)).partner.point).toBeNull();
    expect((await state(b)).share_live).toBe(true);
    expect((await state(b)).share_history).toBe(true);
    await expect(
      as(b, `select couple_share('history',false,'${s}','${b}')`),
    ).rejects.toThrow();
    await expect(
      as(b, `select couple_checkin('我已到家','${s}','${b}')`),
    ).rejects.toThrow();
  } finally {
    await pg.close();
  }
}, 30000);
