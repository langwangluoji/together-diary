import { disableNotifications } from "../features/notifications/client";
import { isNative } from "../features/tracks/native";
import { revokeLatestUpload } from "../features/tracks/native-upload";
import { publicSite } from "./site-url";
import { shareOwnDiary } from './diary-sharing';
import { ownBackupRecords } from "./private-backup";
import { forEachSync, readPages } from "./sync";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import type { ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { cloud, cloudConfigured, call, throwError } from "./cloud";
import * as db from "./db";
import {
  makeRecord,
  toLocal,
  decideSync,
  parseBackup,
  canEdit,
  copyPayload,
  validatePayload,
  assertCouponReady,
} from "./model";
import type {
  LocalRecord,
  RecordItem,
  Kind,
  Payload,
  Profile,
  Space,
  Media,
  Backup,
} from "./model";
function localId() {
  let id = localStorage.getItem("td-local-id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("td-local-id", id);
  }
  return id;
}
const localOwner = localId();
type Status = "local" | "offline" | "syncing" | "synced" | "pending" | "error";
type ContextValue = {
  records: LocalRecord[];
  user: User | null;
  uid: string;
  ns: string;
  ready: boolean;
  recovery: boolean;
  finishRecovery: () => void;
  profile: Profile;
  members: Profile[];
  space: Space | null;
  status: Status;
  error: string;
  configured: boolean;
  save: (
    kind: Kind,
    payload: Payload,
    visibility?: "private" | "couple",
    old?: LocalRecord,
  ) => Promise<LocalRecord>;
  remove: (r: LocalRecord) => Promise<void>;
  restore: (r: LocalRecord) => Promise<void>;
  sync: () => Promise<void>;
  refresh: () => Promise<void>;
  updateProfile: (nickname: string, allow: boolean) => Promise<void>;
  updateSpace: (name: string, start: string) => Promise<void>;
  createSpace: (name: string, start: string) => Promise<void>;
  invite: (email: string) => Promise<string>;
  acceptInvite: (token: string) => Promise<void>;
  leave: () => Promise<void>;
  signOut: (clear: boolean) => Promise<void>;
  signIn: (email: string) => Promise<void>;
  verify: (email: string, token: string) => Promise<void>;
  passwordSignIn: (email: string, password: string) => Promise<void>;
  attach: (file: File) => Promise<Media>;
  mediaUrl: (m: Media) => Promise<string>;
  backup: () => Promise<void>;
  buildBackup: () => Promise<Backup>;
  buildOwnBackup: () => Promise<Backup>;
  importBackup: (file: File) => Promise<number>;
  importLocal: () => Promise<number>;
  resolve: (r: LocalRecord, choice: "cloud" | "copy") => Promise<void>;
  coupon: (r: LocalRecord, action: string) => Promise<void>;
  setError: (s: string) => void;
};
const Context = createContext<ContextValue | null>(null);
export function useDiary() {
  const c = useContext(Context);
  if (!c) throw new Error("Missing provider");
  return c;
}
function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}
export function download(
  name: string,
  data: Blob | string,
  type = "application/json",
) {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function DiaryProvider({ children }: { children: ReactNode }) {
  const [recovery, setRecovery] = useState(false);
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [records, setRecords] = useState<LocalRecord[]>([]),
    [space, setSpace] = useState<Space | null>(null),
    [members, setMembers] = useState<Profile[]>([]),
    [profile, setProfile] = useState<Profile>({
      id: localOwner,
      nickname: "我",
      allow_partner_edit: false,
    }),
    [status, setStatus] = useState<Status>("local"),
    [error, setError] = useState("");
  const uid = user?.id || localOwner,
    ns = user?.id || "local";
  const identity = useRef(ns);
  identity.current = ns;
  const busy = useRef(new Set<string>());
  const syncAgain = useRef(new Set<string>());
  const [loadedNs, setLoadedNs] = useState<string | null>(null);
  const mounted = useRef(true);
  const refresh = useCallback(async () => {
    const rows = await db.getRecords(ns);
    if (identity.current === ns) setRecords(rows);
  }, [ns]);
  const loadContext = useCallback(async () => {
    if (!user || !cloud) {
      const prefs = await db.getMeta<{ profile: Profile; space: Space }>(
        "local",
        "preferences",
      );
      if (identity.current !== ns) return;
      setProfile(
        prefs?.profile || {
          id: localOwner,
          nickname: "我",
          allow_partner_edit: false,
        },
      );
      setSpace(prefs?.space || null);
      setMembers([]);
      return;
    }
    const { error: pe } = await cloud
      .from("profiles")
      .upsert(
        { id: user.id, nickname: "我" },
        { onConflict: "id", ignoreDuplicates: true },
      );
    throwError(pe);
    const { data: ps, error: pse } = await cloud.from("profiles").select("*");
    throwError(pse);
    const { data: ss, error: sse } = await cloud.from("spaces").select("*");
    throwError(sse);
    if (identity.current !== ns) return;
    const me = (ps as Profile[]).find((p) => p.id === user.id);
    if (me) setProfile(me);
    setMembers(ps as Profile[]);
    setSpace(ss?.[0] || null);
    await db.setMeta(ns, "context", {
      profile: me,
      members: ps,
      space: ss?.[0] || null,
    });
    return (ss?.[0] || null) as Space | null;
  }, [user, ns]);
  const sync = useCallback(async () => {
    if (!user || !cloud) {
      setStatus("local");
      return;
    }
    if (!navigator.onLine) {
      setStatus("offline");
      return;
    }
    if (busy.current.has(ns)) { syncAgain.current.add(ns); return; }
    busy.current.add(ns);
    setStatus("syncing");
    setError("");
    const runNs = ns;
    try {
      const currentSpace = await loadContext();
      const remote = await readPages<RecordItem>(async (after) => {
        let query = cloud!.from("records").select("*").order("id").limit(500);
        if (after) query = query.gt("id", after);
        const { data, error } = await query;
        throwError(error);
        return data as RecordItem[];
      });
      if (identity.current !== runNs) return;
      const remoteMap = new Map(remote.map((r) => [r.id, r]));
      const rowErrors = await forEachSync(
        await db.getRecords(runNs),
        async (local) => {
          if (identity.current !== runNs) return;
          const server = remoteMap.get(local.id) || null;
          if (!server && local.owner_id !== user.id) {
            await db.revokeForeignRecord(runNs, local);
            localStorage.removeItem("draft:" + runNs + ":" + local.id);
            remoteMap.delete(local.id);
            return;
          }
          if (local.pending) {
            if (local.conflict !== undefined) return;
            if (decideSync(local, server) === "conflict") {
              await db.markConflict(runNs, local, server);
              return;
            }
            for (const media of local.payload.media || []) {
              const blob = await db.getBlob(runNs, media.id);
              if (blob) {
                const { error: ue } = await cloud!.storage
                  .from("diary-media")
                  .upload(media.path, blob, {
                    contentType: media.mime,
                    upsert: false,
                  });
                if (ue && !/already exists|duplicate/i.test(ue.message))
                  throw ue;
              }
            }
            try {
              const r = await call<RecordItem>("apply_record", {
                p_record: local,
                p_expected_version: local.baseVersion,
              });
              await db.commitSync(runNs, local, r);
            } catch (e) {
              if (/VERSION_CONFLICT/.test(message(e))) {
                const { data } = await cloud!
                  .from("records")
                  .select("*")
                  .eq("id", local.id)
                  .maybeSingle();
                await db.markConflict(runNs, local, data as RecordItem | null);
              } else throw e;
            }
          } else {
            await db.mergeRemote(runNs, local, server);
          }
          remoteMap.delete(local.id);
        },
      );
      for (const r of remoteMap.values()) {
        if (identity.current !== runNs) return;
        await db.insertRemoteIfAbsent(runNs, r);
      }
      // Drafts may reference blobs before their first record save; retain them.
      if (identity.current !== runNs) return;
      if (currentSpace && !currentSpace.closed_at) {
        for (const record of await db.getRecords(runNs)) {
          if (identity.current !== runNs) return;
          // An open editor owns its draft and will apply the new scope on save.
          if (record.pending || localStorage.getItem('draft:' + runNs + ':' + record.id)) continue;
          const shared = shareOwnDiary(record, user.id, currentSpace.id);
          if (shared) {
            try { await db.saveEdit(runNs, shared, record); syncAgain.current.add(runNs); }
            catch(e) { rowErrors.push(message(e)); }
          }
        }
      }
      await refresh();
      const pending = (await db.getRecords(runNs)).some((r) => r.pending);
      setStatus(rowErrors.length ? "error" : pending ? "pending" : "synced");
      if (rowErrors.length)
        setError("部分内容未同步：" + [...new Set(rowErrors)].join("；"));
    } catch (e) {
      if (identity.current === runNs) {
        setStatus("error");
        setError(message(e));
      }
    } finally {
      busy.current.delete(ns);
      if (syncAgain.current.delete(ns) && identity.current === ns && mounted.current)
        void sync();
    }
  }, [user, ns, loadContext, refresh]);
  useEffect(() => {
    mounted.current = true;
    if (!cloud) {
      setReady(true);
      return;
    }
    cloud.auth.getSession().then(({ data, error: e }) => {
      if (!mounted.current) return;
      if (e) setError(e.message);
      setUser(data.session?.user || null);
      setReady(true);
    });
    const { data } = cloud.auth.onAuthStateChange((_event, session) => {
      if (_event === "PASSWORD_RECOVERY") setRecovery(true);
      setUser(session?.user || null);
      setReady(true);
    });
    return () => {
      mounted.current = false;
      data.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    setLoadedNs(null);
    setRecords([]);
    setSpace(null);
    setMembers([]);
    setError("");
    setStatus(user ? "pending" : "local");
    (async () => {
      const context = await db.getMeta<{
        profile: Profile;
        members: Profile[];
        space: Space;
      }>(ns, "context");
      if (context && identity.current === ns) {
        setProfile(context.profile);
        setMembers(context.members);
        setSpace(context.space);
      }
      await refresh();
      if (!user) await loadContext();
      if (identity.current === ns) setLoadedNs(ns);
      if (user) await sync();
    })().catch((e) => setError(message(e)));
  }, [ns, ready]);
  useEffect(() => {
    const handle = () => void sync();
    window.addEventListener("online", handle);
    window.addEventListener("focus", handle);
    const offline = () => setStatus(user ? "offline" : "local");
    window.addEventListener("offline", offline);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void sync();
    }, 30000);
    let channel: ReturnType<NonNullable<typeof cloud>["channel"]> | null = null;
    if (cloud && user)
      channel = cloud
        .channel("diary-updates-" + user.id)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "records" },
          handle,
        )
        .subscribe();
    return () => {
      window.removeEventListener("online", handle);
      window.removeEventListener("focus", handle);
      window.removeEventListener("offline", offline);
      clearInterval(timer);
      if (channel && cloud) void cloud.removeChannel(channel);
    };
  }, [sync, user]);
  async function persist(r: LocalRecord) {
    await db.putLocal(ns, r);
    await refresh();
    setStatus(user ? "pending" : "local");
    if (user) void sync();
  }
  async function save(
    kind: Kind,
    payload: Payload,
    visibility: "private" | "couple" = "private",
    old?: LocalRecord,
  ) {
    if (kind === 'diary') visibility = space ? 'couple' : 'private';
    validatePayload(payload);
    if (!payload.title.trim()) throw new Error("请写一个标题");
    if (payload.title.length > 300) throw new Error("标题最多 300 字");
    if (
      old &&
      !canEdit(
        old,
        uid,
        Boolean(space && old.space_id === space.id),
        members.find((p) => p.id === old.owner_id)?.allow_partner_edit,
      )
    )
      throw new Error("这条内容由伴侣编辑");
    const r = old
      ? {
          ...old,
          payload,
          visibility: space ? visibility : ("private" as const),
          space_id: space && visibility === "couple" ? space.id : null,
          pending: true,
          editId: crypto.randomUUID(),
          updated_at: new Date().toISOString(),
        }
      : makeRecord(kind, payload, uid, space?.id || null, visibility);
    if (old?.conflict !== undefined)
      throw new Error("请先处理这条内容的同步冲突");
    if (identity.current !== ns) throw new Error('账号已切换，请在原账号中继续编辑');
    const saved = await db.saveEdit(ns, r, old);
    await refresh();
    if (identity.current === ns) {
      setStatus(user ? 'pending' : 'local');
      if (user) void sync();
    }
    return saved;
  }
  async function remove(r: LocalRecord) {
    if (r.owner_id !== uid) throw new Error("只有作者可以移入回收站");
    await persist({
      ...r,
      deleted_at: new Date().toISOString(),
      pending: true,
      editId: crypto.randomUUID(),
    });
  }
  async function restore(r: LocalRecord) {
    if (r.owner_id !== uid) throw new Error("只有作者可以恢复");
    await persist({
      ...r,
      deleted_at: null,
      pending: true,
      editId: crypto.randomUUID(),
    });
  }
  async function updateProfile(nickname: string, allow: boolean) {
    if (!nickname.trim()) throw new Error("请填写昵称");
    const next = {
      id: uid,
      nickname: nickname.trim(),
      allow_partner_edit: allow,
    };
    if (user && cloud) {
      const { error: e } = await cloud
        .from("profiles")
        .update({ nickname: next.nickname, allow_partner_edit: allow })
        .eq("id", uid);
      throwError(e);
    } else await db.setMeta("local", "preferences", { profile: next, space });
    setProfile(next);
  }
  async function createSpace(name: string, start: string) {
    if (user) {
      await call("create_space", { p_name: name, p_start_date: start || null });
      await sync();
    } else {
      const s = {
        id: crypto.randomUUID(),
        name,
        start_date: start || null,
        closed_at: null,
      };
      await db.setMeta("local", "preferences", { profile, space: s });
      setSpace(s);
    }
  }
  async function updateSpace(name: string, start: string) {
    if (user) {
      await call("update_space", { p_name: name, p_start_date: start || null });
      await sync();
    } else if (space) {
      const s = { ...space, name, start_date: start || null };
      await db.setMeta("local", "preferences", { profile, space: s });
      setSpace(s);
    }
  }
  async function invite(email: string) {
    const token = await call<string>("create_invite", { p_email: email });
    return `${publicSite()}#invite=${token}`;
  }
  async function acceptInvite(token: string) {
    await call("accept_invite", { p_token: token });
    history.replaceState(null, "", location.pathname);
    await sync();
  }
  async function leave() {
    await call("leave_space");
    await sync();
  }
  async function signOut(clear: boolean) {
    if ((await db.getRecords(ns)).some((r) => r.pending))
      throw new Error("还有未同步内容，请先同步或导出备份");
    if (busy.current.has(ns)) throw new Error("正在同步，请稍后再退出");
    if(isNative && user) {
      await disableNotifications(user.id).catch(() => {});
      await revokeLatestUpload(user.id);
    }
    if (clear) {
      await db.clearNamespace(ns);
      for (const key of Object.keys(localStorage))
        if (key.startsWith("draft:" + ns + ":")) localStorage.removeItem(key);
    }
    if (cloud) {
      const { error } = await cloud.auth.signOut();
      throwError(error);
    }
    setUser(null);
  }
  async function signIn(email: string) {
    if (!cloud) throw new Error("云同步尚未配置");
    const { error: e } = await cloud.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: publicSite(), shouldCreateUser: false },
    });
    throwError(e);
  }
  async function verify(email: string, token: string) {
    if (!cloud) return;
    const { error: e } = await cloud.auth.verifyOtp({
      email,
      token,
      type: "email",
    });
    throwError(e);
  }
  async function passwordSignIn(email: string, password: string) {
    if (!cloud) return;
    const { error: e } = await cloud.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    throwError(e);
  }
  async function attach(file: File): Promise<Media> {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
      throw new Error("请选择 JPG、PNG 或 WebP 图片");
    if (file.size > 25 * 1024 * 1024) throw new Error("原图请小于 25 MB");
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas
      .getContext("2d")!
      .drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("图片处理失败"))),
        "image/jpeg",
        0.84,
      ),
    );
    const id = crypto.randomUUID();
    await db.saveBlob(ns, id, blob);
    return {
      id,
      path: `${uid}/${id}.jpg`,
      name: file.name,
      mime: "image/jpeg",
    };
  }
  async function mediaUrl(media: Media) {
    const blob = await db.getBlob(ns, media.id);
    if (blob) return URL.createObjectURL(blob);
    if (!cloud || !user) return "";
    const { data, error: e } = await cloud.storage
      .from("diary-media")
      .createSignedUrl(media.path, 60);
    throwError(e);
    const response = await fetch(data!.signedUrl);
    if (!response.ok) throw new Error("照片下载失败");
    const downloaded = await response.blob();
    if (
      identity.current !== ns ||
      !(await db.cacheAccessibleMedia(ns, media.id, downloaded))
    )
      throw new Error("照片的访问权限已变化");
    return URL.createObjectURL(downloaded);
  }
  async function buildBackup(ownOnly = false) {
    if(identity.current !== ns) throw new Error('账号已切换，备份已停止');
    const recordsForBackup = await db.getRecords(ns);
    const current = ownOnly ? ownBackupRecords(recordsForBackup,uid) : recordsForBackup.filter((r) => !r.deleted_at);
    const blobs: { id: string; data: string }[] = [];
    for (const m of current.flatMap((r) => r.payload.media || [])) {
      if (blobs.some((b) => b.id === m.id)) continue;
      let blob = await db.getBlob(ns, m.id);
      if (!blob) {
        const u = await mediaUrl(m);
        if (!u) throw new Error("部分照片未下载，请联网后再导出");
        const response = await fetch(u);
        if(u.startsWith('blob:')) URL.revokeObjectURL(u);
        if (!response.ok) throw new Error("照片下载失败，未生成不完整备份");
        blob = await response.blob();
      }
      const data = await new Promise<string>((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result));
        fr.onerror = rej;
        fr.readAsDataURL(blob!);
      });
      blobs.push({ id: m.id, data });
    }
    const value: Backup = {
      format: "together-diary",
      version: 1,
      created_at: new Date().toISOString(),
      records: current,
      blobs,
    };
    if(identity.current !== ns) throw new Error('账号已切换，备份已停止');
    return value;
  }
  async function backup() {
    const value = await buildBackup();
    download(
      `两人日记-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(value),
    );
  }
  async function restoreBackup(value: Backup) {
    const replacements = new Map<string, Media>();
    for (const b of value.blobs) {
      const id = crypto.randomUUID();
      const blob = await (await fetch(b.data)).blob();
      await db.saveBlob(ns, id, blob);
      const ext =
        blob.type === "image/png"
          ? "png"
          : blob.type === "image/webp"
            ? "webp"
            : "jpg";
      replacements.set(b.id, {
        id,
        path: `${uid}/${id}.${ext}`,
        name: "恢复的照片",
        mime: blob.type,
      });
    }
    const rows = value.records
      .filter((r) => !r.deleted_at)
      .map((r) => {
        const media = (r.payload.media || []).map((m) => {
          const next = replacements.get(m.id);
          if (!next) throw new Error("备份缺少图片数据，请使用完整备份");
          return next;
        });
        return makeRecord(
          r.kind,
          { ...copyPayload(r.kind, r.payload), media, title: r.payload.title },
          uid,
          null,
          "private",
        );
      });
    await db.putMany(ns, rows);
    await refresh();
    if (user) void sync();
    return rows.length;
  }
  async function importBackup(file: File) {
    const backup = parseBackup(await file.text());
    return restoreBackup(backup);
  }
  async function importLocal() {
    const rows = await db.getRecords("local");
    const replacements = new Map<string, Media>();
    for (const m of rows.flatMap((r) => r.payload.media || [])) {
      if (replacements.has(m.id)) continue;
      const blob = await db.getBlob("local", m.id);
      if (!blob) throw new Error("本地照片缺失，导入已停止");
      const id = crypto.randomUUID();
      await db.saveBlob(ns, id, blob);
      replacements.set(m.id, { ...m, id, path: `${uid}/${id}.jpg` });
    }
    const copies = rows
      .filter((r) => !r.deleted_at)
      .map((r) =>
        makeRecord(
          r.kind,
          {
            ...copyPayload(r.kind, r.payload),
            media: (r.payload.media || []).map((m) => replacements.get(m.id)!),
          },
          uid,
          null,
          "private",
        ),
      );
    await db.putMany(ns, copies);
    await refresh();
    void sync();
    return copies.length;
  }
  async function resolve(r: LocalRecord, choice: "cloud" | "copy") {
    if (choice === "copy") {
      const media: Media[] = [];
      for (const m of r.payload.media || []) {
        let blob = await db.getBlob(ns, m.id);
        if (!blob) {
          const url = await mediaUrl(m);
          const response = await fetch(url);
          if (!response.ok) throw new Error("请联网下载照片后再保留副本");
          blob = await response.blob();
        }
        const id = crypto.randomUUID();
        await db.saveBlob(ns, id, blob);
        media.push({
          ...m,
          id,
          path: `${uid}/${id}.${m.mime === "image/png" ? "png" : m.mime === "image/webp" ? "webp" : "jpg"}`,
        });
      }
      const copy = makeRecord(
        r.kind,
        {
          ...copyPayload(r.kind, r.payload),
          media,
          title: r.payload.title + "（本地副本）",
        },
        uid,
        null,
        "private",
      );
      await db.putLocal(ns, copy);
    }
    if (r.conflict) await db.putLocal(ns, toLocal(r.conflict));
    else await db.dropRecord(ns, r.id);
    await refresh();
    void sync();
  }
  async function coupon(r: LocalRecord, action: string) {
    const current = (await db.getRecords(ns)).find((x) => x.id === r.id);
    if (!current) throw new Error("找不到这张券");
    assertCouponReady(current);
    if (!user) throw new Error("登录并邀请伴侣后可领取和核销");
    const remote = await call<RecordItem>("coupon_action", {
      p_id: r.id,
      p_action: action,
    });
    await db.commitSync(ns, current, remote);
    await refresh();
  }
  return (
    <Context.Provider
      value={{
        records: loadedNs === ns ? records : [],
        user,
        uid,
        ns,
        ready: ready && loadedNs === ns,
        recovery,
        finishRecovery: () => setRecovery(false),
        profile:
          loadedNs === ns
            ? profile
            : { id: uid, nickname: "我", allow_partner_edit: false },
        members: loadedNs === ns ? members : [],
        space: loadedNs === ns ? space : null,
        status,
        error,
        configured: cloudConfigured,
        save,
        remove,
        restore,
        sync,
        refresh,
        updateProfile,
        updateSpace,
        createSpace,
        invite,
        acceptInvite,
        leave,
        signOut,
        signIn,
        verify,
        passwordSignIn,
        attach,
        mediaUrl,
        backup,
        buildBackup,
        buildOwnBackup: () => buildBackup(true),
        importBackup,
        importLocal,
        resolve,
        coupon,
        setError,
      }}
    >
      {children}
    </Context.Provider>
  );
}
