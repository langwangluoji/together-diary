import { describe, expect, it } from 'vitest';
import { buildJourney, playbackPoints, sharedStays } from './journey';
import type { StoredPoint } from './model';
const p=(i:number, ownerId='a', longitude=0):StoredPoint=>({id:`${ownerId}${i}`,capturedAt:1000+i*60000,latitude:0,longitude,accuracy:5,segmentId:'s',source:'browser',coordinateSystem:'WGS84',ownerId,ns:'n',pending:false});
describe('journey',()=>{
 it('centers seam-crossing stays and shared stays at the antimeridian',()=>{
  const points=['a','b'].flatMap(owner=>Array.from({length:8},(_,i)=>p(i,owner,(i%2?1:-1)*179.9999)));
  const stays=buildJourney(points).filter(e=>e.kind==='stay');
  expect(stays).toHaveLength(2);expect(stays.every(e=>Math.abs(e.longitude)>179.99)).toBe(true);
  const together=sharedStays(stays);expect(together).toHaveLength(1);expect(Math.abs(together[0].longitude)).toBeGreaterThan(179.99);
  const oppositeSides=stays.map((e,i)=>({...e,longitude:i?179.9999:-179.9999}));
  expect(Math.abs(sharedStays(oppositeSides)[0].longitude)).toBeGreaterThan(179.99);
 });
 it('checks a stay beginning inside a failed earlier candidate',()=>{const points=[0,70,140,140,140,140,140].map((m,i)=>p(i,'a',m/111195));const stay=buildJourney(points).find(e=>e.kind==='stay');expect(stay?.start).toBe(points[1].capturedAt);expect(stay?.end).toBe(points[6].capturedAt);});
 it('sorts mixed owners without mutating source and detects stationary noise',()=>{
 const points=Array.from({length:7},(_,i)=>p(i,'a',i%2*0.0001)).concat(Array.from({length:7},(_,i)=>p(i,'b'))).reverse(); const before=JSON.stringify(points);
 const events=buildJourney(points); expect(events.filter(e=>e.kind==='stay')).toHaveLength(2); expect(JSON.stringify(points)).toBe(before); expect(events.every(e=>e.points.every(p=>p.ownerId===e.ownerId))).toBe(true);
 });
 it('marks missing intervals and drops jumps/poor fixes',()=>{const points=[p(0),p(1),p(2,'a',30),p(3),{...p(4),accuracy:1000},p(5),p(20)]; const e=buildJourney(points); expect(e.some(e=>e.kind==='gap')).toBe(true); expect(e.flatMap(e=>e.points).some(p=>p.longitude===30||p.accuracy===1000)).toBe(false); expect(e.filter(e=>e.kind==='move').every(e=>e.distance<100)).toBe(true);});
 it('requires overlapping time, not just a matching location',()=>{const a=Array.from({length:11},(_,i)=>p(i)); const b=Array.from({length:11},(_,i)=>p(i+5,'b')); expect(sharedStays(buildJourney([...a,...b]))).toHaveLength(1); expect(sharedStays(buildJourney([...a,...b.map(p=>({...p,capturedAt:p.capturedAt+3600000}))]))).toHaveLength(0);});
 it('plays by elapsed time across owners',()=>{const points=[p(0),p(1,'b'),p(10)];expect(playbackPoints(points,50).map(p=>p.id)).toEqual(['a0','b1']);expect(playbackPoints([],50)).toEqual([]);});
 it('handles 100k dense stationary points in one pass',()=>{const points=Array.from({length:100000},(_,i)=>({...p(i),capturedAt:1000+i*10}));const events=buildJourney(points);expect(events).toHaveLength(1);expect(events[0].kind).toBe('stay');expect(events[0].points).toHaveLength(100000);});
 it('handles 100k densely sampled moving candidates without a false stay',()=>{const points=Array.from({length:100000},(_,i)=>({...p(i,'a',i*0.01/111195),capturedAt:1000+i*10}));expect(buildJourney(points).map(e=>e.kind)).toEqual(['move']);});
 it('keeps a new recording segment even at a duplicate timestamp',()=>{expect(buildJourney([p(0),{...p(0),id:'new',segmentId:'new'}])).toHaveLength(2);});
});
