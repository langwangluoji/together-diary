import { describe, it, expect } from 'vitest';
import { buildJourney } from './journey';
import { estimatedDistance, isObservation } from './journey-quality';
import type { StoredPoint } from './model';
const p=(i:number,x=0,accuracy=5):StoredPoint=>({id:String(i),ownerId:'me',ns:'n',pending:false,source:'android',coordinateSystem:'WGS84',segmentId:'s',latitude:0,longitude:x/111195,accuracy,capturedAt:1700000000000+i*60000});
describe('journey quality',()=>{
 it('uses neighboring precise fixes to ignore one coarse drift without fragmenting a stay',()=>{
  const points=Array.from({length:12},(_,i)=>p(i,i===5?180:0,i===5?200:5)); const before=JSON.stringify(points);
  const events=buildJourney(points);expect(events.map(e=>e.kind)).toEqual(['stay']);expect(events[0].end).toBe(points[11].capturedAt);expect(JSON.stringify(points)).toBe(before);
 });
 it('never joins across a long outage or a recording restart',()=>{
  const points=[...Array.from({length:7},(_,i)=>p(i)),...Array.from({length:7},(_,i)=>p(i+30))];
  expect(buildJourney(points).filter(e=>e.kind==='gap')).toHaveLength(1);
  expect(buildJourney(points.map((x,i)=>i>6?{...x,segmentId:'new'}:x)).filter(e=>e.kind==='stay')).toHaveLength(2);
 });
 it('does not accumulate a short stationary zigzag as walked distance',()=>{
  expect(estimatedDistance(Array.from({length:30},(_,i)=>({...p(i,i%2?8:0,20),capturedAt:1700000000000+i*5000})))).toBe(0);
 });
 it('keeps slow real movement by accumulating displacement from the last accepted anchor',()=>{
  const points=Array.from({length:101},(_,i)=>({...p(i,i,5),capturedAt:1700000000000+i*1000}));
  expect(estimatedDistance(points)).toBeGreaterThan(94);expect(estimatedDistance(points)).toBeLessThan(101);
 });
 it('marks isolated fixes as observations without deleting them',()=>{const e=buildJourney([p(0)])[0];expect(isObservation(e)).toBe(true);expect(e.points).toHaveLength(1);});
});

it('combines two same-place stays around a brief nearby wobble',()=>{
 const points=Array.from({length:16},(_,i)=>p(i,i===7?85:i===8?20:0));
 const events=buildJourney(points);
 expect(events.map(e=>e.kind)).toEqual(['stay']);expect(events[0].end).toBe(points[15].capturedAt);
});
it('keeps a substantial excursion between stays',()=>{
 const points=Array.from({length:20},(_,i)=>p(i,i>=7&&i<=10?(i-6)*100:0));
 expect(buildJourney(points).some(e=>e.kind==='move'&&e.distance>300)).toBe(true);
});

it('preserves a real short stop/restart and consecutive uncertain fixes as gaps',()=>{
 const restarted=Array.from({length:14},(_,i)=>({...p(i),segmentId:i<7?'first':'second'}));
 expect(buildJourney(restarted).filter(e=>e.kind==='stay')).toHaveLength(2);
 expect(buildJourney(restarted).filter(e=>e.kind==='gap')).toHaveLength(1);
 const uncertain=Array.from({length:15},(_,i)=>p(i,i===5||i===6?180:0,i===5||i===6?200:5));
 expect(buildJourney(uncertain).some(e=>e.kind==='gap')).toBe(true);
});
it('keeps a real corner and an out-and-back excursion in estimated distance',()=>{
 const origin=p(0), east=p(1,100), north={...p(2,100),latitude:100/111195};
 expect(estimatedDistance([origin,east,north])).toBeGreaterThan(199);
 expect(estimatedDistance([origin,east,{...origin,id:'return',capturedAt:p(2).capturedAt}])).toBeGreaterThan(199);
});
