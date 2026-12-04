import type {} from "@amap/amap-jsapi-types";
import Loader from "@amap/amap-jsapi-loader";
export type AMapAPI = typeof AMap & {
  Scale: new () => AMap.Control;
  ToolBar: new (options: { position: string }) => AMap.Control;
};

export const amapConfigured = Boolean(
  import.meta.env.VITE_AMAP_KEY && import.meta.env.VITE_AMAP_SERVICE_HOST,
);
export async function loadAMap(): Promise<AMapAPI> {
  const key = import.meta.env.VITE_AMAP_KEY;
  const serviceHost = import.meta.env.VITE_AMAP_SERVICE_HOST;
  if (!key || !serviceHost) throw new Error("高德地图尚未配置");
  const url = new URL(serviceHost);
  if (url.protocol !== "https:" || url.pathname !== "/_AMapService" || url.search || url.hash)
    throw new Error("高德地图代理配置不正确");
  (
    window as Window & { _AMapSecurityConfig?: { serviceHost: string } }
  )._AMapSecurityConfig = { serviceHost };
  return Loader.load({
    key,
    version: "2.0",
    plugins: ["AMap.Scale", "AMap.ToolBar"],
  });
}

// Only display coordinates change. Account storage remains WGS84.
export async function convertGPS(
  api: typeof AMap,
  points: { longitude: number; latitude: number }[],
  signal: AbortSignal,
): Promise<[number, number][]> {
  const output: [number, number][] = [];
  for (let i = 0; i < points.length; i += 40) {
    signal.throwIfAborted();
    const chunk = points.slice(i, i + 40).map((p) => [p.longitude, p.latitude]);
    const values = await new Promise<[number, number][]>((resolve, reject) => {
      const finish = (error?: Error, rows?: [number, number][]) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        if (error) reject(error);
        else resolve(rows!);
      };
      const abort = () => finish(new Error("地图显示已取消"));
      const timer = setTimeout(
        () => finish(new Error("高德坐标转换超时，请重试")),
        15000,
      );
      signal.addEventListener("abort", abort, { once: true });
      api.convertFrom(
        chunk,
        "gps",
        (status: string, result: { locations?: AMap.LngLat[] }) => {
          if (signal.aborted) return;
          const rows = result.locations?.map(
            (p) => [p.getLng(), p.getLat()] as [number, number],
          );
          if (
            status !== "complete" ||
            rows?.length !== chunk.length ||
            rows.some((p) => !p.every(Number.isFinite))
          )
            finish(new Error("高德坐标转换失败，请检查地图配置或网络"));
          else finish(undefined, rows);
        },
      );
    });
    output.push(...values);
  }
  return output;
}
