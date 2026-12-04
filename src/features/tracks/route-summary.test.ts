import { expect, it } from 'vitest';
import { buildRouteSummary } from './route-summary';
import { validateRouteRequest } from '../../../supabase/functions/route-summary/policy';
import type { JourneyEvent } from './journey';
const event: JourneyEvent = {id:'secret',ownerId:'me',kind:'move',start:Date.UTC(2026,11,4),end:Date.UTC(2026,11,4,1),latitude:31,longitude:121,distance:1234,mode:'walking',points:[]};
it('sends only own bounded aggregates without identifiers or coordinates',()=>{
 const rows=buildRouteSummary([event,{...event,ownerId:'partner'}],'me');
 expect(rows).toHaveLength(1);expect(rows[0].durationMinutes).toBe(60);
 expect(JSON.stringify(rows)).not.toMatch(/secret|ownerId|latitude|longitude|points/);
 expect(validateRouteRequest({acknowledged:true,events:rows})).toEqual(rows);
});
it('rejects empty, oversized and invalid selections rather than truncating',()=>{
 expect(()=>buildRouteSummary([],'me')).toThrow();
 expect(()=>buildRouteSummary(Array(121).fill(event),'me')).toThrow();
 expect(()=>buildRouteSummary([{...event,end:0}],'me')).toThrow();
});
it('server requires consent and rejects unapproved fields and impossible values',()=>{
 const rows=buildRouteSummary([event],'me');
 expect(()=>validateRouteRequest({events:rows})).toThrow();
 expect(()=>validateRouteRequest({acknowledged:true,events:[{...rows[0],latitude:31}]})).toThrow();
 expect(()=>validateRouteRequest({acknowledged:true,events:[{...rows[0],distanceKm:-1}]})).toThrow();
});
it('rejects invalid calendar dates and reversed times on the server',()=>{
 const row=buildRouteSummary([event],'me')[0];
 expect(()=>validateRouteRequest({acknowledged:true,events:[{...row,date:'2026-99-99'}]})).toThrow();
 expect(()=>validateRouteRequest({acknowledged:true,events:[{...row,end:'2026-12-03T00:00:00.000Z'}]})).toThrow();
});
