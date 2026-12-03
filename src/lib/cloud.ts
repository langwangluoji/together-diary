import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL || "";
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
export const cloudConfigured = Boolean(url && key);
export const cloud = cloudConfigured
  ? createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
export function throwError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}
export async function call<T>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (!cloud) throw new Error("云同步尚未配置，本地保存可正常使用");
  const { data, error } = await cloud.rpc(name, args);
  throwError(error);
  return data as T;
}
