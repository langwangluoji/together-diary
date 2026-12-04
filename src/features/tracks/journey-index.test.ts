import { expect, it } from 'vitest';
import { JourneyIndex } from './journey-index';
import type { StoredPoint } from './model';
const point = (day: number, minute: number, ownerId = 'a'): StoredPoint => ({
  id: `${ownerId}-${day}-${minute}`, capturedAt: new Date(2026, 10, day, 12, minute).getTime(),
  latitude: 0, longitude: 0, accuracy: 5, segmentId: 's', source: 'browser',
  coordinateSystem: 'WGS84', ownerId, ns: 'n', pending: false,
});
it('reuses unchanged days and recomputes only an appended day', () => {
  const index = new JourneyIndex();
  const points = [point(1, 0), point(1, 6), point(2, 0), point(2, 6)];
  const before = index.update(points);
  const unchanged = index.update([...points].reverse().map(p => ({ ...p })));
  expect(unchanged[0]).toBe(before[0]); expect(unchanged[1]).toBe(before[1]);
  const after = index.update([...points, point(2, 7)]);
  expect(after[0]).toBe(before[0]); expect(after[1]).not.toBe(before[1]);
  expect(after[1].end).toBe(point(2, 7).capturedAt);
});
it('invalidates a same-count coordinate edit and removes revoked owners', () => {
  const index = new JourneyIndex();
  const points = [point(1, 0), point(1, 6), point(1, 0, 'b'), point(1, 6, 'b')];
  const before = index.update(points);
  const changed = index.update(points.map(p => p.ownerId === 'a' ? { ...p, longitude: 1 } : p));
  expect(changed.find(e => e.ownerId === 'a')).not.toBe(before.find(e => e.ownerId === 'a'));
  expect(changed.find(e => e.ownerId === 'a')?.longitude).toBe(1);
  expect(index.update(points.filter(p => p.ownerId === 'a')).every(e => e.ownerId === 'a')).toBe(true);
  expect(index.update([])).toEqual([]);
  expect(index.update(points).find(e => e.ownerId === 'b')).not.toBe(before.find(e => e.ownerId === 'b'));
});
it('bounds cache retention without dropping output and keeps source references', () => {
  const index = new JourneyIndex({ maxGroups: 1, maxPoints: 2 });
  const points = [point(1, 0), point(1, 6), point(2, 0), point(2, 6)];
  const before = index.update(points), after = index.update(points);
  expect(after).toHaveLength(2); expect(after[0]).not.toBe(before[0]); expect(after[1]).toBe(before[1]);
  expect(after.flatMap(e => e.points).every(p => points.includes(p))).toBe(true);
});
