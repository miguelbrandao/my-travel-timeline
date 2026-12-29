/* Google Maps Timeline parsing, animation schedule and camera. No DOM: also runs in Node. */
(function (root) {
  'use strict';
  const RAD = Math.PI / 180;
  const mercX = lon => (lon + 180) / 360;
  const mercY = lat => {
    const l = Math.max(-85.05, Math.min(85.05, lat)) * RAD;
    return 0.5 - Math.asinh(Math.tan(l)) / (2 * Math.PI);
  };
  const invLat = y => Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) / RAD;

  function km(a, b) {
    const dLat = (b.lat - a.lat) * RAD, dLon = (b.lon - a.lon) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /* ---------- file parsing ---------- */

  // Accepts "41.1°, -8.6°" (Android), "geo:41.1,-8.6" (iPhone), {latLng}, {latitudeE7,longitudeE7}.
  function point(v) {
    if (!v) return null;
    if (typeof v === 'object') {
      if (v.latLng) return point(v.latLng);
      if (v.latitudeE7 != null) return valid(v.latitudeE7 / 1e7, v.longitudeE7 / 1e7);
      if (v.latE7 != null) return valid(v.latE7 / 1e7, v.lngE7 / 1e7);
      return null;
    }
    if (String(v).length > 128) return null;                              // keeps the regex cheap on junk input
    const m = String(v).match(/([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)[^\d+-]+([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)/i);
    return m ? valid(+m[1], +m[2]) : null;
  }
  function valid(lat, lon) {
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    if (lat === 0 && lon === 0) return null;
    return { lat, lon };
  }

  // Date where the trip happened when the file has the UTC offset; otherwise in the browser's time zone.
  function localDate(iso, ms) {
    const l = /^(\d{4})-(\d\d)-(\d\d)T.*[+-]\d\d:?\d\d$/.exec(iso);
    if (l) return { y: +l[1], m: +l[2] - 1, d: +l[3] };
    const t = new Date(ms);
    return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() };
  }

  const isFlight = type => /FLYING|FLIGHT|AIRPLANE/i.test(type || '');

  // Merges one or more files into a single chronological list of trips.
  function parse(jsons) {
    const acts = [], pts = [], paths = [];
    let recognised = false;
    for (const json of jsons) {
      if (json && Array.isArray(json.locations) && !json.timelineObjects) throw new Error('RECORDS');
      const segs = Array.isArray(json) ? json : json && (json.semanticSegments || json.timelineObjects);
      if (!Array.isArray(segs)) continue;
      for (const s of segs) {
        if (!s || typeof s !== 'object') continue;
        if (s.startTime || s.activitySegment || s.placeVisit) recognised = true;
        if (s.activitySegment) { oldActivity(s.activitySegment, acts, pts); continue; }
        const t0 = Date.parse(s.startTime), t1 = Date.parse(s.endTime);
        if (s.activity) {
          const a = s.activity;
          acts.push({ t0, t1, iso: s.startTime, a: point(a.start), b: point(a.end),
            dist: parseFloat(a.distanceMeters), type: (a.topCandidate && a.topCandidate.type) || '' });
        }
        if (Array.isArray(s.timelinePath)) {
          const mine = [];
          for (const p of s.timelinePath) {
            const q = point(p && p.point);
            if (!q) continue;
            q.t = p.time ? Date.parse(p.time) : t0 + 60000 * parseFloat(p.durationMinutesOffsetFromStartTime || 0);
            if (!isFinite(q.t)) continue;
            pts.push(q); mine.push(q);
          }
          if (mine.length > 1) paths.push({ iso: s.startTime, mine });
        }
      }
    }
    if (!recognised) throw new Error('FORMAT');
    pts.sort((a, b) => a.t - b.t);

    // Some files only have paths and no activities: each path then counts as one trip.
    if (!acts.length) for (const p of paths) {
      p.mine.sort((a, b) => a.t - b.t);
      const f = p.mine[0], l = p.mine[p.mine.length - 1];
      acts.push({ t0: f.t, t1: l.t, iso: p.iso, a: f, b: l, dist: NaN, type: '' });
    }

    const trips = [], seen = new Set();
    let ignored = 0, budget = 3e6;
    const usable = acts.filter(a => a.a && a.b && isFinite(a.t0) && isFinite(a.t1)).sort((a, b) => a.t0 - b.t0);
    ignored += acts.length - usable.length;
    for (const a of usable) {
      const id = a.t0 + '|' + a.t1;
      if (seen.has(id)) continue;
      seen.add(id);
      const direct = km(a.a, a.b), hours = Math.max((a.t1 - a.t0) / 3.6e6, 1 / 60), speed = direct / hours;
      if (direct > 50 && speed > 1300) { ignored++; continue; }           // impossible GPS jump
      const flight = isFlight(a.type) || (direct > 300 && speed > 300);
      // shortcut: past 3M points (overlapping activities copy them), trips become straight lines; share points if real files hit it
      const mid = flight || budget <= 0 ? [] : between(pts, a.t0, a.t1);
      budget -= mid.length;
      let path = flight ? greatCircle(a.a, a.b) : [a.a, ...clean({ ...a.a, t: a.t0 }, mid, { ...a.b, t: a.t1 }), a.b];
      let len = 0;
      for (let i = 1; i < path.length; i++) len += km(path[i - 1], path[i]);
      let dist = a.dist / 1000;
      if (!(dist > 0) || dist < direct * 0.9) dist = Math.max(len, direct);
      if (dist < 0.05) continue;
      trips.push({ t0: a.t0, t1: a.t1, date: localDate(a.iso, a.t0), km: dist, type: a.type, flight, path });
    }
    return { trips, ignored };
  }

  // Old Google Takeout format (Semantic Location History).
  function oldActivity(s, acts, pts) {
    const d = s.duration || {};
    const i0 = d.startTimestamp || new Date(+d.startTimestampMs || NaN).toJSON();
    const i1 = d.endTimestamp || new Date(+d.endTimestampMs || NaN).toJSON();
    const t0 = Date.parse(i0), t1 = Date.parse(i1);
    acts.push({ t0, t1, iso: i0 || '', a: point(s.startLocation), b: point(s.endLocation), dist: parseFloat(s.distance), type: s.activityType || '' });
    const raw = s.simplifiedRawPath && s.simplifiedRawPath.points, way = s.waypointPath && s.waypointPath.waypoints;
    const list = [raw, way].find(l => Array.isArray(l) && l.length) || [];
    list.forEach((p, i) => {
      const q = point(p);
      if (!q) return;
      q.t = p.timestamp ? Date.parse(p.timestamp) : +p.timestampMs || t0 + (t1 - t0) * (i + 1) / (list.length + 1);
      if (isFinite(q.t)) pts.push(q);
    });
  }

  function between(pts, t0, t1) {
    let lo = 0, hi = pts.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pts[m].t < t0) lo = m + 1; else hi = m; }
    const out = [];
    for (let i = lo; i < pts.length && pts[i].t <= t1; i++) out.push(pts[i]);
    return out;
  }

  // Drops GPS spikes: points that force a long detour and come straight back.
  function clean(a, mid, b) {
    const out = [];
    let prev = a;
    for (let i = 0; i < mid.length; i++) {
      const p = mid[i], next = mid[i + 1] || b;
      const detour = km(prev, p) + km(p, next), straight = km(prev, next);
      if (detour > 3 * straight + 5 && prev.t && next.t && detour / Math.max((next.t - prev.t) / 3.6e6, 1 / 3600) > 250) continue;
      out.push(p); prev = p;
    }
    return out;
  }

  function greatCircle(a, b) {
    const v = p => [Math.cos(p.lat * RAD) * Math.cos(p.lon * RAD), Math.cos(p.lat * RAD) * Math.sin(p.lon * RAD), Math.sin(p.lat * RAD)];
    const A = v(a), B = v(b), w = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
    if (w < 1e-6 || Math.PI - w < 1e-3) return [a, b];
    const out = [];
    for (let i = 0; i <= 64; i++) {
      const f = i / 64, p = Math.sin((1 - f) * w) / Math.sin(w), q = Math.sin(f * w) / Math.sin(w);
      const x = p * A[0] + q * B[0], y = p * A[1] + q * B[1], z = p * A[2] + q * B[2];
      out.push({ lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD });
    }
    return out;
  }

  /* ---------- projected geometry ---------- */

  // Converts to Mercator [0,1] without antimeridian jumps, and prepares simplified versions.
  function project(trips) {
    let last = null;
    return trips.map(t => {
      const n = t.path.length, xy = new Float64Array(n * 2), cum = new Float64Array(n);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < n; i++) {
        let x = mercX(t.path[i].lon); const y = mercY(t.path[i].lat);
        const ref = i ? xy[2 * i - 2] : last;
        if (ref != null) x += Math.round(ref - x);
        xy[2 * i] = x; xy[2 * i + 1] = y;
        if (i) cum[i] = cum[i - 1] + Math.hypot(x - xy[2 * i - 2], y - xy[2 * i - 1]);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      last = xy[2 * n - 2];
      return { ...t, path: null, xy, cum, box: [x0, y0, x1, y1],
        lods: [{ z: 5, xy: thin(xy, 5) }, { z: 8, xy: thin(xy, 8) }, { z: 11, xy: thin(xy, 11) }] };
    });
  }
  function thin(xy, z) {
    const tol = 1 / (256 * 2 ** z), n = xy.length / 2, out = [xy[0], xy[1]];
    for (let i = 1; i < n; i++) {
      const k = out.length;
      if (i === n - 1 || Math.hypot(xy[2 * i] - out[k - 2], xy[2 * i + 1] - out[k - 1]) > tol) out.push(xy[2 * i], xy[2 * i + 1]);
    }
    return Float64Array.from(out);
  }

  function pointAt(trip, p) {
    const { xy, cum } = trip, n = cum.length, goal = cum[n - 1] * p;
    let lo = 1, hi = n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < goal) lo = m + 1; else hi = m; }
    const span = cum[lo] - cum[lo - 1], f = span > 0 ? Math.min(1, Math.max(0, (goal - cum[lo - 1]) / span)) : 1;
    return { i: lo, x: xy[2 * lo - 2] + (xy[2 * lo] - xy[2 * lo - 2]) * f, y: xy[2 * lo - 1] + (xy[2 * lo + 1] - xy[2 * lo - 1]) * f };
  }

  /* ---------- schedule ---------- */

  const INTRO = 0.6, OUTRO = 3.4, LONG = 300;

  function schedule(trips, duration) {
    const run = duration - INTRO - OUTRO;
    const longs = trips.filter(t => t.km > LONG).length;
    const rest = trips.length - longs;
    const each = longs ? Math.min(1.6, run * (rest ? 0.45 : 1) / longs) : 0;
    const weight = t => 0.3 + (t.km <= 60 ? t.km : 60 * Math.sqrt(t.km / 60));
    let sum = 0;
    for (const t of trips) if (t.km <= LONG) sum += weight(t);
    // A few trips should not drag on: at most ~2.5 s each.
    const left = Math.min(run - each * longs, rest * 2.5);
    let at = INTRO, acc = 0;
    for (const t of trips) {
      t.s = at; at += t.km > LONG ? each : left * weight(t) / sum; t.e = at;
      t.before = acc; acc += t.km;
    }
    return { duration: at + OUTRO, runEnd: at, total: acc };
  }

  // Index of the active trip at time s.
  function active(trips, s) {
    let lo = 0, hi = trips.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (trips[m].e <= s) lo = m + 1; else hi = m; }
    return lo;
  }
  function progress(t, s) {
    const p = Math.min(1, Math.max(0, (s - t.s) / Math.max(t.e - t.s, 1e-6)));
    return t.km > LONG ? p * p * (3 - 2 * p) : p;
  }

  /* ---------- camera ---------- */

  // Usable screen area (outside the title and margins), as fractions of W×H.
  const SAFE = { x0: 0.12, x1: 0.88, y0: 0.23, y1: 0.93 };

  function camera(trips, plan, W, H, fps = 30) {
    const n = Math.ceil(plan.duration * fps) + 1;
    const cx = new Float64Array(n), cy = new Float64Array(n), ls = new Float64Array(n);
    const sw = (SAFE.x1 - SAFE.x0) * W, sh = (SAFE.y1 - SAFE.y0) * H;
    const all = [1e9, 1e9, -1e9, -1e9];
    const grow = (b, c) => { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[2]); b[3] = Math.max(b[3], c[3]); };
    for (const t of trips) grow(all, t.box);
    const fit = (b, i) => {
      const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2;
      const minW = 16 / (40075 * Math.cos(invLat(y) * RAD));                 // never narrower than ~16 km
      cx[i] = x; cy[i] = y;
      ls[i] = Math.log(Math.min(sw / Math.max(b[2] - b[0], minW), sh / Math.max(b[3] - b[1], minW)));
    };
    let from = 0;
    for (let i = 0; i < n; i++) {
      const s = i / fps;
      if (s >= plan.runEnd + 0.25) { fit(all, i); continue; }
      const a = Math.min(s - 1.3, plan.runEnd - 0.4), z = Math.max(s + 1, INTRO + 0.5);
      while (from < trips.length - 1 && trips[from].e < a) from++;
      const b = [1e9, 1e9, -1e9, -1e9];
      for (let k = from; k < trips.length && (trips[k].s <= z || k === from); k++) grow(b, trips[k].box);
      fit(b, i);
    }
    const smooth = (v, sec) => {
      const sig = sec * fps, r = Math.ceil(sig * 2.5), out = new Float64Array(n), w = [];
      for (let k = -r; k <= r; k++) w.push(Math.exp(-k * k / (2 * sig * sig)));
      for (let i = 0; i < n; i++) {
        let a = 0, b = 0;
        for (let k = -r; k <= r; k++) { const j = Math.min(n - 1, Math.max(0, i + k)); a += v[j] * w[k + r]; b += w[k + r]; }
        out[i] = a / b;
      }
      return out;
    };
    const X = smooth(cx, 0.5), Y = smooth(cy, 0.5);
    let L = smooth(ls, 0.5);
    // Keeps the marker inside the usable area by zooming out where needed.
    const need = L.slice();
    for (let i = 0; i < n; i++) {
      const s = i / fps;
      if (s > plan.runEnd) break;
      const t = trips[active(trips, s)], h = pointAt(t, progress(t, s));
      const dx = Math.abs(h.x - X[i]) || 1e-12, dy = Math.abs(h.y - Y[i]) || 1e-12;
      need[i] = Math.min(L[i], Math.log(Math.min(sw / 2 / dx, sh / 2 / dy)));
    }
    const r = Math.round(fps * 0.3), low = need.slice();
    for (let i = 0; i < n; i++) for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) low[i] = Math.min(low[i], need[k]);
    L = smooth(low, 0.12);
    const minScale = W;                                                      // at most, the whole world
    return {
      fps, n,
      at(s) {
        const f = Math.min(n - 1.001, Math.max(0, s * fps)), i = Math.floor(f), u = f - i;
        const scale = Math.max(minScale, Math.exp(L[i] + (L[i + 1] - L[i]) * u));
        const x = X[i] + (X[i + 1] - X[i]) * u;
        let y = Y[i] + (Y[i + 1] - Y[i]) * u;
        const midY = (SAFE.y0 + SAFE.y1) / 2 * H;
        let left = x * scale - W / 2, top = y * scale - midY;
        top = scale >= H ? Math.min(scale - H, Math.max(0, top)) : (scale - H) / 2;
        return { scale, left, top, z: Math.log2(scale / 256) };
      }
    };
  }

  root.Core = { parse, project, schedule, camera, active, progress, pointAt, mercX, mercY, invLat, km, point, SAFE };
  if (typeof module !== 'undefined') module.exports = root.Core;
})(typeof window !== 'undefined' ? window : globalThis);
