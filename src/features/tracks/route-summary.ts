import type { JourneyEvent } from './journey';
import { validateRouteRequest, type RouteAggregate } from '../../../supabase/functions/route-summary/policy';
export function buildRouteSummary(events:JourneyEvent[],uid:string):RouteAggregate[] {
 const rows=events.filter(e=>e.ownerId===uid).map(e=>{
  if(!Number.isFinite(e.start)||!Number.isFinite(e.end)) throw new Error('路线时间格式不正确');
  const day=new Date(e.start);
  return {date:`${day.getFullYear()}-${String(day.getMonth()+1).padStart(2,'0')}-${String(day.getDate()).padStart(2,'0')}`,start:day.toISOString(),end:new Date(e.end).toISOString(),durationMinutes:Math.round((e.end-e.start)/600)/100,distanceKm:Math.round(e.distance/10)/100,mode:e.mode,kind:e.kind};
 });
 return validateRouteRequest({acknowledged:true,events:rows});
}
