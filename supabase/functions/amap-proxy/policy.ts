export function upstreamURL(input: URL, key: string, secret: string): URL {
  const marker = "/amap-proxy/_AMapService";
  const start = input.pathname.indexOf(marker);
  if (
    start < 0 ||
    input.href.length > 12000 ||
    input.searchParams.get("key") !== key
  )
    throw new Error("Invalid request");
  const path = input.pathname.slice(start + marker.length);
  // The app uses the standard map style and GPS conversion only.
  if (path !== "/v3/assistant/coordinate/convert") throw new Error("Unsupported service");
  const callback = input.searchParams.get("callback");
  if (callback && !/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(callback))
    throw new Error("Invalid callback");
  const coords = input.searchParams.get("locations")?.split(";") ?? [];
  if (
    !coords.length ||
    coords.length > 40 ||
    input.searchParams.get("coordsys") !== "gps"
  )
    throw new Error("Invalid coordinates");
  for (const pair of coords) {
    const parts = pair.split(",");
    const [x, y] = parts.map(Number);
    if (
      parts.length !== 2 ||
      parts.some((p) => !p.trim()) ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      Math.abs(x) > 180 ||
      Math.abs(y) > 90
    )
      throw new Error("Invalid coordinates");
  }
  const output = new URL("https://restapi.amap.com" + path);
  for (const name of ["locations", "coordsys", "callback", "output", "platform", "s", "logversion", "sdkversion", "appname", "csid"]) {
    const value = input.searchParams.get(name);
    if (value) output.searchParams.set(name, value);
  }
  output.searchParams.set("key", key);
  output.searchParams.set("jscode", secret);
  return output;
}
