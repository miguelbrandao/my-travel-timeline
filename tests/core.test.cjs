// node --test tests/
const { test } = require('node:test'), assert = require('node:assert');
const Core = require('../core.js');
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≉ ${b}`);

const android = { semanticSegments: [
  { startTime: '2026-03-01T08:00:00.000+00:00', endTime: '2026-03-01T10:00:00.000+00:00', timelinePath: [
    { point: '41.5°, -8.7°', time: '2026-03-01T08:20:00.000+00:00' }, { point: '41.3°, -8.6°', time: '2026-03-01T08:40:00.000+00:00' }, { point: '10°, 10°', time: '2026-03-01T09:59:00.000+00:00' }] },
  { startTime: '2026-03-01T08:00:00.000+00:00', endTime: '2026-03-01T09:00:00.000+00:00', activity: { start: { latLng: '41.6932°, -8.8328°' }, end: { latLng: '41.1496°, -8.6110°' }, distanceMeters: 75000, topCandidate: { type: 'IN_PASSENGER_VEHICLE' } } },
  { startTime: '2026-03-01T09:00:00.000+00:00', endTime: '2026-03-01T12:00:00.000+00:00', visit: { topCandidate: { placeLocation: { latLng: '41.1°, -8.6°' } } } }] };
const iphone = [
  { startTime: '2026-03-01T08:00:00.000Z', endTime: '2026-03-01T10:00:00.000Z', timelinePath: [{ point: 'geo:41.5,-8.7', durationMinutesOffsetFromStartTime: '20' }, { point: 'geo:41.3,-8.6', durationMinutesOffsetFromStartTime: '40' }] },
  { startTime: '2026-03-01T08:00:00.000Z', endTime: '2026-03-01T09:00:00.000Z', activity: { start: 'geo:41.6932,-8.8328', end: 'geo:41.1496,-8.6110', distanceMeters: '75000.0', topCandidate: { type: 'in passenger vehicle' } } }];
const takeout = { timelineObjects: [{ activitySegment: { startLocation: { latitudeE7: 416932000, longitudeE7: -88328000 }, endLocation: { latitudeE7: 411496000, longitudeE7: -86110000 },
  duration: { startTimestamp: '2023-03-01T08:00:00Z', endTimestamp: '2023-03-01T09:00:00Z' }, distance: 75000, activityType: 'IN_PASSENGER_VEHICLE', waypointPath: { waypoints: [{ latE7: 415000000, lngE7: -87000000 }] } } }, { placeVisit: {} }] };

test('reads Android, iPhone and old Takeout', () => {
  for (const [j, n] of [[android, 4], [iphone, 4], [takeout, 3]]) {
    const { trips } = Core.parse([j]);
    assert.equal(trips.length, 1); assert.equal(trips[0].km, 75); assert.equal(trips[0].path.length, n);
  }
});
test('merging the same file twice adds no duplicates', () => assert.equal(Core.parse([android, android]).trips.length, 1));
test('uses the local date in the file around New Year', () => {
  const j = [{ startTime: '2026-01-01T00:30:00.000+09:00', endTime: '2026-01-01T01:00:00.000+09:00', activity: { start: 'geo:35.6,139.7', end: 'geo:35.7,139.8', distanceMeters: '15000' } }];
  assert.equal(Core.parse([j]).trips[0].date.y, 2026);
});
test('rejects other JSON and ignores impossible jumps', () => {
  assert.throws(() => Core.parse([{ a: 1 }]), /FORMAT/); assert.throws(() => Core.parse([[]]), /FORMAT/); assert.throws(() => Core.parse([null]), /FORMAT/);
  assert.throws(() => Core.parse([{ locations: [] }]), /RECORDS/);
  const j = [{ startTime: '2026-01-01T00:00:00Z', endTime: '2026-01-01T00:10:00Z', activity: { start: 'geo:41,-8', end: 'geo:-33,151', distanceMeters: '1' } }];
  const r = Core.parse([j]); assert.equal(r.trips.length, 0); assert.equal(r.ignored, 1);
});
test('falls back to paths when there are no activities', () => assert.equal(Core.parse([[iphone[0]]]).trips.length, 1));

const mk = (list) => Core.parse([list.map(([a, b, d, type], i) => ({ startTime: new Date(Date.UTC(2026, 0, 1 + i)).toJSON(), endTime: new Date(Date.UTC(2026, 0, 1 + i, 11)).toJSON(),
  activity: { start: 'geo:' + a, end: 'geo:' + b, distanceMeters: String(d * 1000), topCandidate: { type } } }))]).trips;
const check = (trips, dur) => {
  trips = Core.project(trips);
  const plan = Core.schedule(trips, dur), cam = Core.camera(trips, plan, 1080, 1920);
  near(plan.total, trips.reduce((a, t) => a + t.km, 0), 1e-6);
  let out = 0, n = 0;
  for (let s = 0; s < plan.runEnd; s += 1 / 30, n++) {
    const t = trips[Core.active(trips, s)], h = Core.pointAt(t, Core.progress(t, s)), v = cam.at(s);
    const x = h.x * v.scale - v.left, y = h.y * v.scale - v.top;
    assert.ok(isFinite(x) && isFinite(y));
    if (x < 20 || x > 1060 || y < 500 || y > 1860) out++;
  }
  assert.ok(out / n < 0.01, `marker off screen in ${out}/${n} instants`);
  return { trips, plan, cam };
};
test('camera follows the marker: local trips, flights and return', () => {
  const l = [];
  for (let i = 0; i < 400; i++) l.push(['41.69,-8.83', `${41.6 + (i % 7) * 0.03},${-8.8 + (i % 5) * 0.04}`, 8, 'WALKING']);
  l.splice(200, 0, ['41.69,-8.83', '41.24,-8.67', 60, 'X'], ['41.24,-8.67', '52.36,13.50', 2180, 'FLYING'], ['52.5,13.4', '52.6,13.9', 40, 'X'], ['52.36,13.50', '41.24,-8.67', 2180, 'FLYING']);
  const { plan } = check(mk(l), 28); near(plan.duration, 28, 1e-6);
});
test('crosses the antimeridian the short way', () => {
  const { trips } = check(mk([['35.7,139.7', '37.6,-122.4', 8270, 'FLYING'], ['37.6,-122.4', '40.6,-73.8', 4150, 'FLYING'], ['40.6,-73.8', '38.7,-9.1', 5400, 'FLYING']]), 15);
  assert.ok(trips[0].box[2] - trips[0].box[0] < 0.5);
});
test('a single short trip does not sit still for 28 s', () => { const { plan } = check(mk([['41.69,-8.83', '41.7,-8.8', 3, 'WALKING']]), 28); assert.ok(plan.duration < 8); });
test('drops GPS spikes at the start and end of a trip', () => {
  for (const m of ['5', '55']) {
    const j = [{ startTime: '2026-03-01T08:00:00Z', endTime: '2026-03-01T10:00:00Z', timelinePath: [{ point: 'geo:10,10', durationMinutesOffsetFromStartTime: m }, { point: 'geo:41.4,-8.7', durationMinutesOffsetFromStartTime: '30' }] },
      { startTime: '2026-03-01T08:00:00Z', endTime: '2026-03-01T09:00:00Z', activity: { start: 'geo:41.69,-8.83', end: 'geo:41.15,-8.61', distanceMeters: '0' } }];
    const { trips } = Core.parse([j]); assert.equal(trips[0].path.length, 3); assert.ok(trips[0].km < 80);
  }
});
test('entries without a date do not scramble the order', () => {
  const s = (m, d) => ({ activitySegment: { startLocation: { latitudeE7: 416932000, longitudeE7: -88328000 }, endLocation: { latitudeE7: 411496000, longitudeE7: -86110000 }, distance: 75000,
    duration: d ? { startTimestamp: `2023-0${m}-01T08:00:00Z`, endTimestamp: `2023-0${m}-01T09:00:00Z` } : {}, waypointPath: { waypoints: [{ latE7: 415000000, lngE7: -87000000 }] } } });
  const { trips, ignored } = Core.parse([{ timelineObjects: [s(3, 1), s(2, 0), s(1, 1)] }]);
  assert.deepEqual(trips.map(t => [t.date.m, t.path.length]), [[0, 3], [2, 3]]); assert.equal(ignored, 1);
});
test('coordinates in scientific notation', () => {
  assert.deepEqual(Core.point('geo:51.5074,-1.2e-5'), { lat: 51.5074, lon: -1.2e-5 });
  assert.deepEqual(Core.point('1.2E-5°, -78.5°'), { lat: 1.2e-5, lon: -78.5 });
});
test('hostile or odd input stays cheap and never breaks the dates', () => {
  const act = (t0, t1, extra) => ({ startTime: t0, endTime: t1, activity: { start: 'geo:41.6,-8.8', end: 'geo:41.7,-8.7', distanceMeters: '15000' }, ...extra });
  const t = Date.now(); assert.equal(Core.point('1'.repeat(5e5)), null); assert.ok(Date.now() - t < 100);
  const { trips } = Core.parse([[act('Jan 1 2026 10:00:00 +0000', 'Jan 1 2026 11:00:00 +0000', { timelinePath: [null] })]]);
  assert.equal(trips[0].date.y, 2026);
  const at = m => new Date(Date.UTC(2026, 0, 1) + m * 1000).toJSON();
  const path = Array.from({ length: 5000 }, (_, i) => ({ point: `geo:41.6${i % 9},-8.8`, durationMinutesOffsetFromStartTime: String(i / 60) }));
  const many = Core.parse([[{ startTime: at(0), endTime: at(5000), timelinePath: path }, ...Array.from({ length: 1500 }, (_, i) => act(at(0), at(5000 + i)))]]).trips;
  assert.equal(many.length, 1500); assert.ok(many.reduce((n, x) => n + x.path.length, 0) < 3.1e6);
});
