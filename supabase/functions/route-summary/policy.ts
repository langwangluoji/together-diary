export type RouteAggregate = { date:string; start:string; end:string; durationMinutes:number; distanceKm:number; mode:'unknown'|'walking'|'cycling'|'driving'; kind:'stay'|'move'|'gap' };
export function validateRouteRequest(body:unknown): RouteAggregate[] {
 const b=body as Record<string,unknown>;
 if(!b || b.acknowledged!==true) throw new Error('请先确认将路线摘要发送给 DeepSeek');
 if(Object.keys(b).some(k=>!['acknowledged','events'].includes(k))) throw new Error('路线请求包含未允许的字段');
 if(!Array.isArray(b.events)||b.events.length<1||b.events.length>120) throw new Error('请选择 1–120 段路线，请缩小日期范围');
 return b.events.map((value:unknown)=>{
  if(!value || typeof value!=='object') throw new Error('路线数据格式不正确');
  const r=value as RouteAggregate;
  if(Object.keys(r).sort().join(',')!=='date,distanceKm,durationMinutes,end,kind,mode,start') throw new Error('路线请求包含未允许的字段');
  if(typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||typeof r.start!=='string'||typeof r.end!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.start)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.end)) throw new Error('路线时间格式不正确');
  const date=Date.parse(r.date+'T00:00:00.000Z');
  if(!Number.isFinite(date)||new Date(date).toISOString().slice(0,10)!==r.date) throw new Error('路线日期不正确');
  const start=Date.parse(r.start),end=Date.parse(r.end);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||end-start>366*86400000||new Date(start).toISOString()!==r.start||new Date(end).toISOString()!==r.end) throw new Error('路线时间范围不正确');
  if(typeof r.durationMinutes!=='number'||!Number.isFinite(r.durationMinutes)||Math.abs(r.durationMinutes-(end-start)/60000)>0.011||typeof r.distanceKm!=='number'||!Number.isFinite(r.distanceKm)||r.distanceKm<0||r.distanceKm>100000||!['unknown','walking','cycling','driving'].includes(r.mode)||!['stay','move','gap'].includes(r.kind)) throw new Error('路线统计数据不正确');
  return {date:r.date,start:r.start,end:r.end,durationMinutes:r.durationMinutes,distanceKm:r.distanceKm,mode:r.mode,kind:r.kind};
 });
}

