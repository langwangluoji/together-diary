import { restoreTrackArchive } from '../tracks/restore';
import { accountKeys, ownKey, withKeys, rememberLegacy } from "./account-keys";
import { validatePoint } from "../tracks/model";
import { useEffect, useRef, useState } from "react";
import { useDiary } from "../../lib/store";
import { open } from "./crypto";
import { parseBackup } from "../../lib/model";
import { call } from "../../lib/cloud";
import {
  decryptRelay,
  listGrants,
  listRelay,
  grantRelay,
  revokeRelay,
  uploadRelay,
  readRelay,
  gcSetting,
  setGc,
  collectRelay,
} from "./client";
import type { Grant, RelayMetadata, Scope } from "./client";

export function RelayPanel() {
  const { user } = useDiary();
  return user ? (
    <AccountRelay key={user.id} owner={user.id} />
  ) : (
    <p>登录后可备份日记、授权恢复和管理加密中转。</p>
  );
}
function AccountRelay({ owner }: { owner: string }) {
  const { buildOwnBackup, importBackup, ns } = useDiary();
  const [secret, setSecret] = useState(""),
    [email, setEmail] = useState(""),
    [scope, setScope] = useState<Scope>("archive");
  const [items, setItems] = useState<RelayMetadata[]>([]),
    [grants, setGrants] = useState<Grant[]>([]);
  const [usage, setUsage] = useState<number | null>(null);
  const [gc, setEnabled] = useState(false),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState("");
  const mounted = useRef(false);
  function check() {
    if (!mounted.current) throw new Error("账户已切换");
  }
  async function refresh() {
    const [snapshots, permissions, enabled] = await Promise.all([
      listRelay(),
      listGrants(),
      gcSetting(),
    ]);
    check();
    setItems(snapshots.filter((item) => item.kind === "snapshot"));
    setUsage(
      snapshots
        .filter((item) => item.owner_id === owner)
        .reduce((n, item) => n + item.bytes, 0),
    );
    setGrants(permissions);
    setEnabled(enabled);
  }
  useEffect(() => {
    mounted.current = true;
    void refresh().catch(e=>{if(mounted.current)setStatus(e instanceof Error?e.message:"容量读取失败");});
    return () => {
      mounted.current = false;
    };
  }, []);
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setStatus("");
    try {
      const message = await action();
      check();
      setStatus(message);
    } catch (error) {
      if (mounted.current)
        setStatus(error instanceof Error ? error.message : "请求失败");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function recover(item: RelayMetadata, restore: boolean) {
    const backup = await withKeys(
      secret ? [secret] : await accountKeys(item.owner_id, item.kind, owner),
      (key) => readRelay(item, key),
    );
    if (secret && item.owner_id === owner)
      await rememberLegacy(owner, item.kind, secret);
    return finishRecovery(backup, item, restore);
  }
  async function finishRecovery(
    backup: unknown,
    item: { id: string; owner_id: string },
    restore: boolean,
  ) {
    const json = JSON.stringify(backup);
    parseBackup(json);
    check();
    const file = new File([json], `日记恢复-${item.owner_id}-${item.id}.json`, {
      type: "application/json",
    });
    if (restore) {
      if (item.owner_id !== owner) throw new Error("请选择本账户的快照");
      const count = await importBackup(file);
      return `已恢复 ${count} 条私人副本`;
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "已导出明文备份，请妥善保存";
  }
  return (
    <section>
      <h2>加密备份与恢复</h2>
      <p>
        我的密文中转：
        {usage === null
          ? "点击查看快照与授权以读取容量"
          : `${(usage / 1048576).toFixed(2)} / 64 MiB`}
        。单个密文上限 16
        MiB。此限制用于保护项目空间，不包含原有日记数据库与照片桶。
      </p>
      <fieldset disabled={busy}>
        <legend>账号备份与恢复</legend>
        <p>
          登录后自动取得账号密钥，日常无需填写口令。服务端具备恢复能力；快照备份只包含你自己的日记。
        </p>
        <details>
          <summary>旧版口令恢复</summary>
          <label>
            旧版恢复口令（新数据留空）
            <input
              type="password"
              autoComplete="off"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
            />
          </label>
          <p>成功恢复自己的旧档后，原口令将由账号托管，之后无需再填。</p>
        </details>
        <button
          onClick={() =>
            void run(async () => {
              const backup = await buildOwnBackup();
              check();
              await uploadRelay(
                owner,
                "snapshot",
                backup,
                await ownKey(owner, "snapshot"),
              );
              await refresh();
              return "加密快照已保存";
            })
          }
        >
          备份我的日记快照
        </button>
        <button
          onClick={() =>
            void run(async () => {
              await refresh();
              return "已更新快照与授权列表";
            })
          }
        >
          查看快照与授权
        </button>
        <label>
          从电脑归档恢复自己的快照（snapshot 文件夹中的原名 JSON）
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (
                file &&
                window.confirm("解密此电脑快照，并在当前账户创建私人副本？")
              )
                void run(async () => {
                  const id = file.name.replace(/\.json$/i, "");
                  if (
                    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                      id,
                    )
                  )
                    throw new Error("请选择以原始对象 UUID 命名的快照");
                  if (file.size > 16777216) throw new Error("归档超过 16 MiB");
                  const envelope = JSON.parse(await file.text());
                  const backup = await withKeys(
                    secret
                      ? [secret]
                      : await accountKeys(owner, "snapshot", owner),
                    (key) =>
                      open(
                        { id, owner_id: owner, kind: "snapshot" },
                        envelope,
                        key,
                      ),
                  );
                  const json = JSON.stringify(backup);
                  parseBackup(json);
                  check();
                  const n = await importBackup(new File([json], "恢复.json"));
                  if (secret)
                    await rememberLegacy(owner, "snapshot", secret).catch(
                      () => {},
                    );
                  return `已从电脑归档恢复 ${n} 条私人副本`;
                });
            }}
          />
        </label>
        <label>
          恢复我的足迹归档（track 文件夹中的加密 JSON，可多选）
          <input type="file" accept=".json" multiple onChange={e=>{
            const files=Array.from(e.target.files||[]);e.target.value='';if(!files.length)return;
            void run(async()=>{
              if(files.length>100)throw new Error('每次最多恢复100份归档，请分批选择');
              const keys=secret?[secret]:await accountKeys(owner,'track',owner);check();let total=0;
              for(const file of files){
                check();if(file.size>16777216)throw new Error('单份归档超过16 MiB');
                const raw=await file.text();
                const points=await withKeys(keys,key=>restoreTrackArchive(file.name,raw,owner,key));
                check();const {putPoints}=await import("../tracks/db");check();await putPoints(ns,owner,points,false);total+=points.length;
                window.dispatchEvent(new Event('tracks-restored'));
              }
              if(secret){check();await rememberLegacy(owner,'track',secret).catch(()=>{});}
              return `已恢复 ${total} 个轨迹点到本机，重复点自动去重；到足迹选择对应日期查看。`;
            });
          }}/>
        </label>
        <label>
          受托导出电脑中的日记或足迹（使用原名 JSON）
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void run(async () => {
                const id = file.name.replace(/\.json$/i, "");
                const [metadata] = await call<
                  Omit<RelayMetadata, "can_receive">[]
                >("relay_archive_restore", { p_item: id, p_actor: owner });
                if (!metadata)
                  throw new Error("当前账户没有此快照的归档恢复授权");
                if (file.size > 16777216)
                  throw new Error("归档密文超过 16 MiB");
                const envelope = JSON.parse(await file.text());
                const backup = await withKeys(
                  secret
                    ? [secret]
                    : await accountKeys(
                        metadata.owner_id,
                        metadata.kind,
                        owner,
                      ),
                  (key) => decryptRelay({ ...metadata, envelope }, key),
                );
                if (metadata.kind === "track") {
                  const data = backup as {
                    format: string;
                    version: number;
                    points: unknown[];
                  };
                  if (
                    data.format !== "together-tracks" ||
                    data.version !== 1 ||
                    !Array.isArray(data.points) ||
                    data.points.length > 10000
                  )
                    throw new Error("轨迹归档格式无效");
                  const points = data.points.map(validatePoint);
                  check();
                  const blob = new Blob(
                      [
                        JSON.stringify({
                          format: "together-tracks",
                          version: 1,
                          points,
                        }),
                      ],
                      { type: "application/json" },
                    ),
                    url = URL.createObjectURL(blob),
                    a = document.createElement("a");
                  a.href = url;
                  a.download = `足迹恢复-${metadata.owner_id}.json`;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  return "已导出授权足迹供离线查看；在网站恢复请由原账户选择加密归档";
                }
                return finishRecovery(backup, metadata, false);
              });
            }}
          />
        </label>
        {items.map((item) => (
          <article key={item.id}>
            <strong>
              {item.owner_id === owner ? "我的快照" : "受托恢复快照"}
            </strong>{" "}
            <time>{new Date(item.created_at).toLocaleString()}</time>{" "}
            <small>{item.owner_id}</small>
            <button onClick={() => void run(() => recover(item, false))}>
              解密并导出 JSON
            </button>
            {item.owner_id === owner && (
              <button
                onClick={() => {
                  if (
                    window.confirm(
                      "将快照中的日记和照片作为新的私人副本导入当前账户？",
                    )
                  )
                    void run(() => recover(item, true));
                }}
              >
                恢复为私人副本
              </button>
            )}
          </article>
        ))}
      </fieldset>
      <details>
        <summary>独立保存账号恢复密钥</summary>
        <p>
          此文件能解密你的电脑归档，请保存在私密离线位置，不要上传
          GitHub。需要离线恢复时，可将文件中对应类型的一条密钥填入旧版口令框尝试解密。
        </p>
        <button
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const track = await accountKeys(owner, "track", owner),
                snapshot = await accountKeys(owner, "snapshot", owner);
              check();
              const blob = new Blob(
                [
                  JSON.stringify(
                    {
                      format: "together-account-recovery",
                      version: 1,
                      owner_id: owner,
                      track,
                      snapshot,
                    },
                    null,
                    2,
                  ),
                ],
                { type: "application/json" },
              );
              const url = URL.createObjectURL(blob),
                a = document.createElement("a");
              a.href = url;
              a.download = "两人日记-私密恢复密钥.json";
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
              return "恢复密钥已导出，请私下保存";
            })
          }
        >
          导出我的恢复密钥
        </button>
      </details>
      <fieldset disabled={busy}>
        <legend>委托归档</legend>
        <p>
          足迹随情侣空间自动共享，可在足迹页暂停。这里用于额外指定恢复管理员。
        </p>
        <label>
          授权范围
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value as Scope)}
          >
            <option value="archive">委托归档全部足迹与日记快照</option>
          </select>
        </label>
        <label>
          对方已验证的邮箱
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <button
          onClick={() =>
            void run(async () => {
              await grantRelay(scope, email, owner);
              await refresh();
              return "授权已保存";
            })
          }
        >
          授权此账户
        </button>
        <p>撤回后停止新的云端读取。对方已下载的副本仍在其设备上。</p>
        {grants
          .filter((g) => g.scope === "archive")
          .map((g) => (
            <p key={g.grantee_id + g.scope}>
              {g.email} · {g.scope === "archive" ? "归档与恢复" : "历史足迹"}{" "}
              <button
                onClick={() =>
                  void run(async () => {
                    await revokeRelay(g.scope, g.grantee_id, owner);
                    await refresh();
                    return "已撤回授权";
                  })
                }
              >
                撤回
              </button>
            </p>
          ))}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>云端回收</legend>
        <p>
          回收满七天、已有归档回执的密文。分享的足迹还需当前伴侣的接收回执。回收后依赖电脑归档恢复，请保存独立副本。
        </p>
        <button
          onClick={() =>
            void run(async () => {
              const enabled = await gcSetting();
              check();
              if (
                !window.confirm(
                  enabled ? "关闭云端回收？" : "允许回收满足条件的云端密文？",
                )
              )
                return "已取消";
              await setGc(!enabled, owner);
              await refresh();
              return enabled ? "已关闭回收" : "已允许回收";
            })
          }
        >
          {gc ? "关闭" : "设置"}云端回收
        </button>
        <button
          disabled={!gc}
          onClick={() => {
            if (window.confirm("立即回收符合条件的密文？"))
              void run(async () => {
                const n = await collectRelay(owner);
                await refresh();
                return `已回收 ${n} 个对象`;
              });
          }}
        >
          立即回收
        </button>
      </fieldset>
      <p role="status">{busy ? "处理中…" : status}</p>
    </section>
  );
}
