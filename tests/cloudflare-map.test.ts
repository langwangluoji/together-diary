// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
// @ts-ignore standalone worker module
import worker from '../cloudflare/amap-proxy/worker.mjs';
afterEach(()=>vi.unstubAllGlobals());
it('relays only the fixed map endpoint and drops account cookies',async()=>{
 const fetch=vi.fn().mockResolvedValue(new Response('{"status":"1"}'));vi.stubGlobal('fetch',fetch);
 const r=await worker.fetch(new Request('https://map.example/_AMapService/v3/assistant/coordinate/convert?key=public',{headers:{Origin:'https://langwangluoji.github.io',Cookie:'private',Authorization:'Bearer private'}}));
 expect(r.status).toBe(200);
 expect(fetch.mock.calls[0][0]).toBe('https://fxilhcnqgxatjphzffgo.supabase.co/functions/v1/amap-proxy/_AMapService/v3/assistant/coordinate/convert?key=public');
 expect(fetch.mock.calls[0][1].headers).toEqual({Origin:'https://langwangluoji.github.io',Referer:'https://langwangluoji.github.io/'});
 expect(r.headers.get('Cache-Control')).toBe('no-store');
});
it('rejects arbitrary routes and foreign origins without network calls',async()=>{
 const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
 expect((await worker.fetch(new Request('https://map.example/anything'))).status).toBe(404);
 expect((await worker.fetch(new Request('https://map.example/_AMapService/v3/assistant/coordinate/convert',{headers:{Origin:'https://evil.example'}}))).status).toBe(403);
 expect(fetch).not.toHaveBeenCalled();
});
