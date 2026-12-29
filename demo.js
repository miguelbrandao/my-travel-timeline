/* Dados inventados, no mesmo formato que o Android exporta. */
window.demoTimeline = function () {
  'use strict';
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const P = { Coimbra: [40.2075, -8.4265], Lousa: [40.1125, -8.2470], Figueira: [40.1508, -8.8618], Condeixa: [40.1130, -8.4980], Mealhada: [40.3780, -8.4500],
    Cantanhede: [40.3460, -8.5940], Penacova: [40.2690, -8.2830], Aveiro: [40.6405, -8.6538], Porto: [41.1496, -8.6110], Leiria: [39.7436, -8.8071], Nazare: [39.6012, -9.0701],
    Santarem: [39.2362, -8.6870], Lisboa: [38.7223, -9.1393], Setubal: [38.5244, -8.8882], Evora: [38.5714, -7.9135], Beja: [38.0151, -7.8632], Lagos: [37.1028, -8.6730],
    Faro: [37.0194, -7.9304], Viseu: [40.6566, -7.9125], Guarda: [40.5373, -7.2658], Braga: [41.5454, -8.4265], OPO: [41.2370, -8.6700], FCO: [41.8003, 12.2389], Roma: [41.8986, 12.4769],
    Tivoli: [41.9634, 12.7980], AMS: [52.3105, 4.7683], Amesterdao: [52.3728, 4.8936], Utreque: [52.0907, 5.1214], LIS: [38.7742, -9.1342] };
  const segs = [], ll = p => `${p[0].toFixed(7)}°, ${p[1].toFixed(7)}°`;
  const km = (a, b) => Core.km({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
  const iso = ms => new Date(ms).toISOString();
  function road(a, b) {
    let l = [a, b], amp = 0.16;
    while (l.length < 60 && km(l[0], l[1]) > 0.6) {
      const n = [l[0]];
      for (let i = 1; i < l.length; i++) {
        const p = l[i - 1], q = l[i], r = (rnd() - 0.5) * amp * 2;
        n.push([(p[0] + q[0]) / 2 + (q[1] - p[1]) * r, (p[1] + q[1]) / 2 - (q[0] - p[0]) * r], q);
      }
      l = n; amp *= 0.85;
    }
    return l;
  }
  function go(a, b, t, type) {
    const fly = type === 'FLYING', pts = fly ? [a, b] : road(a, b);
    let d = 0; for (let i = 1; i < pts.length; i++) d += km(pts[i - 1], pts[i]);
    const dur = d / (fly ? 750 : type === 'WALKING' ? 5 : 75) * 3.6e6 + 3e5;
    if (!fly) segs.push({ startTime: iso(t), endTime: iso(t + dur), timelinePath: pts.map((p, i) => ({ point: ll(p), time: iso(t + dur * i / (pts.length - 1)) })) });
    segs.push({ startTime: iso(t), endTime: iso(t + dur), activity: { start: { latLng: ll(a) }, end: { latLng: ll(b) }, distanceMeters: d * 1000, topCandidate: { type, probability: 0.9 } } });
    return t + dur + 36e5;
  }
  const near = (p, r) => [p[0] + (rnd() - 0.5) * r, p[1] + (rnd() - 0.5) * r];
  const chain = (m, d, stops) => { let t = Date.UTC(2026, m, d, 7); for (let i = 1; i < stops.length; i++) { const [a, b] = [stops[i - 1], stops[i]]; t = go(P[a], P[b], t, a.length === 3 && b.length === 3 && a === a.toUpperCase() ? 'FLYING' : 'IN_PASSENGER_VEHICLE'); if (i % 4 === 0) t += 5e7; } };
  const away = { '1-14': ['Coimbra', 'Porto', 'Braga', 'Porto', 'Coimbra'], '3-3': ['Coimbra', 'Aveiro', 'OPO', 'FCO', 'Roma', 'Tivoli', 'Roma', 'FCO', 'OPO', 'Coimbra'],
    '5-10': ['Coimbra', 'Viseu', 'Guarda', 'Viseu', 'Coimbra'], '7-2': ['Coimbra', 'Leiria', 'Nazare', 'Santarem', 'Lisboa', 'Setubal', 'Evora', 'Beja', 'Faro', 'Lagos', 'Setubal', 'Lisboa', 'Coimbra'],
    '9-22': ['Coimbra', 'Lisboa', 'LIS', 'AMS', 'Amesterdao', 'Utreque', 'Amesterdao', 'AMS', 'LIS', 'Lisboa', 'Coimbra'], '10-20': ['Coimbra', 'Porto', 'Aveiro', 'Coimbra'] };
  const around = ['Lousa', 'Figueira', 'Condeixa', 'Condeixa', 'Mealhada', 'Cantanhede', 'Penacova'];
  let busy = 0;
  for (let day = 0; day < 363; day++) {
    const d = new Date(Date.UTC(2026, 0, 1 + day)), k = `${d.getUTCMonth()}-${d.getUTCDate()}`;
    if (away[k]) { chain(d.getUTCMonth(), d.getUTCDate(), away[k]); busy = 5; continue; }
    if (busy-- > 0) continue;
    const home = P.Coimbra, work = [40.1865, -8.4160], t = d.getTime();
    if (d.getUTCDay() % 6) { go(home, work, t + 3e7, 'IN_PASSENGER_VEHICLE'); go(work, home, t + 6.3e7, 'IN_PASSENGER_VEHICLE'); }
    if (rnd() < 0.5) { const q = near(home, 0.03); go(home, q, t + 6.8e7, 'WALKING'); go(q, home, t + 7.3e7, 'WALKING'); }
    if (d.getUTCDay() % 6 === 0 && rnd() < 0.6) { const q = near(P[around[Math.floor(rnd() * around.length)]], 0.02); go(home, q, t + 3.4e7, 'IN_PASSENGER_VEHICLE'); go(q, home, t + 5.5e7, 'IN_PASSENGER_VEHICLE'); }
  }
  return { semanticSegments: segs };
};
