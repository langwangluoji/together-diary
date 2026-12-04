const target = 'https://fxilhcnqgxatjphzffgo.supabase.co/functions/v1/amap-proxy';
const origins = new Set(['https://langwangluoji.github.io','https://localhost','http://localhost','capacitor://localhost','http://127.0.0.1:5173']);
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/health') return Response.json({service:'together-diary-map-proxy'});
    if (url.pathname !== '/_AMapService/v3/assistant/coordinate/convert') return new Response('Not found',{status:404});
    if (!['GET','OPTIONS'].includes(request.method)) return new Response('Method not allowed',{status:405});
    let origin = request.headers.get('Origin') || '';
    if (!origin) { try { origin = new URL(request.headers.get('Referer')).origin; } catch {} }
    if (!origins.has(origin)) return new Response('Origin not allowed',{status:403});
    const headers = {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
    if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
    if(url.search.length>12000) return new Response('Request too large',{status:400,headers});
    try {
      const response = await fetch(target+url.pathname+url.search,{
        headers:{Origin:origin,Referer:origin+'/'},redirect:'manual',signal:AbortSignal.timeout(15000)
      });
      if(response.status>=300&&response.status<400) return new Response('Unexpected upstream redirect',{status:502,headers});
      return new Response(response.body,{status:response.status,headers:{...headers,'Content-Type':response.headers.get('Content-Type')||'text/plain'}});
    } catch {return new Response('Map service unavailable',{status:502,headers});}
  }
};
