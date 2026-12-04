import { upstreamURL } from "./policy.ts";
const allowed = new Set([
  "https://langwangluoji.github.io",
  "https://localhost",
  "http://localhost",
  "capacitor://localhost",
  "http://127.0.0.1:5173",
]);
Deno.serve(async (req: Request) => {
  const key = Deno.env.get("AMAP_WEB_KEY")?.trim(),
    secret = Deno.env.get("AMAP_SECURITY_JS_CODE")?.trim();
  const input = new URL(req.url);
  let origin = req.headers.get("origin") ?? "";
  if (!origin) {
    try {
      origin = new URL(req.headers.get("referer") ?? "").origin;
    } catch {
      /* No browser origin */
    }
  }
  const headers = {
    "Access-Control-Allow-Origin": allowed.has(origin)
      ? origin
      : "https://langwangluoji.github.io",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    Vary: "Origin",
    "Cache-Control": "no-store",
  };
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "GET")
    return new Response("Method not allowed", { status: 405, headers });
  if (input.pathname.endsWith("/health"))
    return Response.json({ configured: Boolean(key && secret) }, { headers });
  if (!key || !secret)
    return new Response("Map configuration pending", { status: 503, headers });
  if (!allowed.has(origin))
    return new Response("Origin not allowed", { status: 403, headers });
  let url: URL;
  try {
    url = upstreamURL(input, key, secret);
  } catch {
    return new Response("Invalid map request", { status: 400, headers });
  }
  try {
    const response = await fetch(url, {
      headers: { Referer: origin + "/" },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok)
      return new Response("Map service unavailable", { status: 502, headers });
    // Do not forward provider headers, user credentials, or error bodies containing configuration.
    const body = await response.text();
    if (body.length > 100000 || body.includes(secret))
      return new Response("Invalid map response", { status: 502, headers });
    return new Response(body, {
      headers: {
        ...headers,
        "Content-Type": input.searchParams.has("callback")
          ? "application/javascript; charset=utf-8"
          : "application/json; charset=utf-8",
      },
    });
  } catch {
    return new Response("Map service timeout", { status: 502, headers });
  }
});
