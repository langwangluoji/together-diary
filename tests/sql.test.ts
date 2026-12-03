import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, it, expect } from "vitest";
const pg = new PGlite();
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222",
  c = "33333333-3333-4333-8333-333333333333";
async function asUser(id: string, sql: string) {
  await pg.exec(
    `set role authenticated; select set_config('request.jwt.claim.sub','${id}',false);`,
  );
  return pg.query(sql);
}
beforeAll(async () => {
  await pg.exec(
    `create role anon;create role authenticated;create schema auth;create schema storage;create schema extensions;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('email',(select email from auth.users where id=auth.uid()))$$;grant usage on schema auth to authenticated;grant select on auth.users to authenticated;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;create function extensions.gen_random_bytes(integer) returns bytea language sql as $$select decode(repeat('ab',$1),'hex')$$;create function extensions.digest(text,text) returns bytea language sql as $$select decode(md5($1),'hex')$$;create publication supabase_realtime;insert into auth.users values ('${a}','a@example.com',now()),('${b}','b@example.com',now()),('${c}','c@example.com',now());`,
  );
  const sql = readFileSync(
    "supabase/migrations/001_initial.sql",
    "utf8",
  ).replace(
    "create extension if not exists pgcrypto with schema extensions;",
    "",
  );
  await pg.exec(sql);
  await pg.exec(`grant usage on schema public to authenticated;`);
}, 30000);
afterAll(() => pg.close());
it("private diary is invisible to another authenticated user", async () => {
  await asUser(
    a,
    `select public.apply_record('{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","owner_id":"${a}","kind":"diary","visibility":"private","payload":{"title":"secret"}}',0)`,
  );
  const result = await asUser(b, "select * from public.records");
  expect(result.rows).toHaveLength(0);
});
it("optimistic writes reject stale versions", async () => {
  await expect(
    asUser(
      a,
      `select public.apply_record('{"id":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","owner_id":"${a}","kind":"diary","visibility":"private","payload":{"title":"stale"}}',0)`,
    ),
  ).rejects.toThrow("VERSION_CONFLICT");
});
it("email-bound invite accepts intended partner and blocks a third person", async () => {
  await asUser(a, `select public.create_space('ours',null)`);
  const token = await asUser(
    a,
    `select public.create_invite('b@example.com') token`,
  );
  const value = (token.rows[0] as { token: string }).token;
  await expect(
    asUser(c, `select public.accept_invite('${value}')`),
  ).rejects.toThrow("指定的邮箱");
  await asUser(b, `select public.accept_invite('${value}')`);
  await expect(
    asUser(a, `select public.create_invite('c@example.com')`),
  ).rejects.toThrow("两位成员");
});
it("shared data readable to pair but not outsider", async () => {
  await asUser(
    a,
    `select public.apply_record(jsonb_build_object('id','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','owner_id','${a}','kind','diary','visibility','couple','space_id',public.my_space(),'payload',jsonb_build_object('title','shared')),0)`,
  );
  expect((await asUser(b, "select * from public.records")).rows).toHaveLength(
    1,
  );
  expect((await asUser(c, "select * from public.records")).rows).toHaveLength(
    0,
  );
});
it("partner cannot change diary author content", async () => {
  await expect(
    asUser(
      b,
      `select public.apply_record(jsonb_build_object('id','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','owner_id','${a}','kind','diary','visibility','couple','space_id',public.my_space(),'payload',jsonb_build_object('title','changed')),1)`,
    ),
  ).rejects.toThrow("仅作者");
});
it("claimed coupon terms cannot be changed by issuer", async () => {
  await asUser(
    a,
    `select public.apply_record(jsonb_build_object('id','cccccccc-cccc-4ccc-8ccc-cccccccccccc','owner_id','${a}','kind','coupon','visibility','couple','space_id',public.my_space(),'payload',jsonb_build_object('title','dinner','status','issued')),0)`,
  );
  await asUser(
    b,
    `select public.coupon_action('cccccccc-cccc-4ccc-8ccc-cccccccccccc','claim')`,
  );
  await expect(
    asUser(
      a,
      `select public.apply_record(to_jsonb(r)||jsonb_build_object('payload',r.payload||'{"title":"changed"}'::jsonb),2) from public.records r where id='cccccccc-cccc-4ccc-8ccc-cccccccccccc'`,
    ),
  ).rejects.toThrow("已领取");
});
it("server rejects malformed title and rendering fields", async () => {
  for (const payload of [
    { content: "missing title" },
    { title: "bad", content: {} },
    { title: "bad", days: {} },
    { title: "bad", annual: "yes" },
  ])
    await expect(
      asUser(
        a,
        `select public.apply_record('${JSON.stringify({ id: crypto.randomUUID(), owner_id: a, kind: "diary", visibility: "private", payload })}',0)`,
      ),
    ).rejects.toThrow();
});
it("unpair makes shared records private to authors", async () => {
  await asUser(a, "select public.leave_space()");
  expect((await asUser(b, "select * from public.records")).rows).toHaveLength(
    0,
  );
  const result = await asUser(
    a,
    "select * from public.records where visibility='couple'",
  );
  expect(result.rows).toHaveLength(0);
});
it("rejects a null expected version and malformed photo metadata", async () => {
  const value = {
    id: crypto.randomUUID(),
    owner_id: a,
    kind: "diary",
    visibility: "private",
    payload: { title: "check" },
  };
  await expect(
    asUser(a, `select public.apply_record('${JSON.stringify(value)}',null)`),
  ).rejects.toThrow();
  const bad = {
    ...value,
    id: crypto.randomUUID(),
    payload: {
      title: "check",
      media: [
        {
          path: a + "/12345678-1234-1234-1234-123456789abc.jpg",
          id: { bad: true },
          name: { bad: true },
          mime: "image/jpeg",
        },
      ],
    },
  };
  await expect(
    asUser(a, `select public.apply_record('${JSON.stringify(bad)}',0)`),
  ).rejects.toThrow();
});
it("partner cannot read soft-deleted shared diaries through the API", async () => {
  await asUser(a, "select public.create_space('trash test',null)");
  const t = await asUser(
    a,
    "select public.create_invite('b@example.com') token",
  );
  await asUser(
    b,
    `select public.accept_invite('${(t.rows[0] as { token: string }).token}')`,
  );
  const id = crypto.randomUUID();
  await asUser(
    a,
    `select public.apply_record(jsonb_build_object('id','${id}','owner_id','${a}','kind','diary','visibility','couple','space_id',public.my_space(),'payload',jsonb_build_object('title','trash'),'deleted_at',now()),0)`,
  );
  expect(
    (await asUser(b, `select * from public.records where id='${id}'`)).rows,
  ).toHaveLength(0);
});
