/* Draws one instant of the animation on a 1080×1920 canvas. */
(function () {
  'use strict';
  const W = 1080, H = 1920;
  const COLORS = ['#ff7a2f', '#3ddc5a', '#e85be8', '#4d6bff', '#ffd23f', '#ff4b3e', '#3fd8e8', '#b4f03c', '#a04dff', '#2fe0a0', '#ff5c9a', '#3f9dff'];
  const ACCENT = '#ffd23f';
  const LAYERS = {
    // Wide shots. "dim" darkens the imagery so the lines stand out.
    bm: { max: 8, dim: 'rgba(3,8,18,.52)', url: (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/${z}/${y}/${x}.jpg` },
    // Close shots.
    s2: { max: 14, dim: 'rgba(3,8,18,.34)', url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg` }
  };
  const CREDIT = 'NASA Blue Marble  /  Sentinel-2 cloudless – s2maps.eu by EOX (Copernicus 2016–2017)  /  GeoNames';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const group = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, T.thousands);

  /* ---------- satellite imagery ---------- */

  const tiles = new Map();          // "layer/z/x/y" -> ImageBitmap, or null if it failed
  let version = 0;
  const id = (l, z, x, y) => `${l}/${z}/${x}/${y}`;

  const MAX_TILES = 2500;           // about 600 MB decoded
  let coarser = 0;                  // levels of detail given up when a year would need more tiles than that

  // Imagery levels to use at a given zoom, each with its opacity.
  function levels(z) {
    const out = [], s2 = clamp(z - 7, 0, 1);
    const add = (l, a) => {
      const m = LAYERS[l].max, d = z - coarser, f = clamp(Math.floor(d), 0, m), u = clamp((d - f - 0.8) / 0.2, 0, 1);
      out.push([l, f, a]);
      if (u > 0 && f < m) out.push([l, f + 1, a * u]);
    };
    if (s2 < 1) add('bm', 1);
    if (s2 > 0) add('s2', s2);
    return out;
  }
  function range(v, z) {
    const n = 2 ** z, ts = v.scale / n;
    return { n, ts, i0: Math.floor(v.left / ts), i1: Math.floor((v.left + W) / ts), j0: Math.max(0, Math.floor(v.top / ts)), j1: Math.min(n - 1, Math.floor((v.top + H) / ts)) };
  }
  function needed(cam, duration) {
    const set = new Set();
    for (let i = 0; i <= Math.ceil(duration * cam.fps); i++) {
      const v = cam.at(i / cam.fps);
      for (const [l, z] of levels(v.z)) {
        const r = range(v, z);
        for (let i = r.i0; i <= r.i1; i++) for (let j = r.j0; j <= r.j1; j++) set.add(id(l, z, ((i % r.n) + r.n) % r.n, j));
      }
    }
    return set;
  }
  // Sentinel-2 has a coastal strip of sea in another shade: evens out the water to hide the seam.
  const pad = document.createElement('canvas'); pad.width = pad.height = 256;
  const pg = pad.getContext('2d', { willReadFrequently: true });
  function evenSea(b) {
    pg.drawImage(b, 0, 0, 256, 256); b.close();
    const im = pg.getImageData(0, 0, 256, 256), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      const w = clamp((B - Math.max(R, G) * 1.02) / 6, 0, 1) * clamp((95 - G) / 25, 0, 1) * 0.92;
      if (w > 0) { d[i] = R + (13 - R) * w; d[i + 1] = G + (38 - G) * w; d[i + 2] = B + (72 - B) * w; }
    }
    pg.putImageData(im, 0, 0);
    return createImageBitmap(pad);
  }
  async function fetchTile(key) {
    const [l, z, x, y] = key.split('/');
    for (let k = 0; k < 3; k++) {
      try {
        const r = await fetch(LAYERS[l].url(z, x, y), { signal: AbortSignal.timeout(15000), referrerPolicy: 'no-referrer' });
        if (r.ok) { const b = await createImageBitmap(await r.blob()); return l === 's2' ? evenSea(b) : b; }
        if (r.status === 404) return null;
      } catch (e) { /* try again */ }
      await new Promise(f => setTimeout(f, 400 * (k + 1)));
    }
    return null;
  }
  // Loads everything before playback. Returns the number of missing tiles, or null if cancelled.
  async function preload(cam, duration, onProgress, cancelled) {
    coarser = 0;
    let want = needed(cam, duration);
    while (want.size > MAX_TILES && coarser < 3) { coarser++; want = needed(cam, duration); }
    if (tiles.size > MAX_TILES) for (const [k, b] of tiles) if (!want.has(k)) { if (b) b.close(); tiles.delete(k); }
    const todo = [...want].filter(k => !tiles.get(k));
    // Random order, so the tile servers cannot tell in which order the places were visited.
    for (let i = todo.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [todo[i], todo[j]] = [todo[j], todo[i]]; }
    let done = 0, bad = 0;
    const worker = async () => {
      while (todo.length && !cancelled()) {
        const k = todo.shift(), b = await fetchTile(k);
        if (tiles.get(k)) { if (b) b.close(); }                          // another load got there first
        else if (b || !cancelled()) { tiles.set(k, b); version++; }
        if (cancelled()) return;
        done++;
        if (!b) bad++;
        onProgress(done / (done + todo.length));
      }
    };
    await Promise.all(Array.from({ length: 8 }, worker));
    return cancelled() ? null : bad;
  }

  // Joins one level's tiles in a single canvas, so the camera moves without jitter or seams.
  const mosaics = new Map();
  function mosaic(l, z, r) {
    const k = l + z, sig = [r.i0, r.i1, r.j0, r.j1, version].join();
    let m = mosaics.get(k);
    if (m && m.sig === sig) return m.c;
    if (!m) {
      if (mosaics.size > 5) mosaics.delete(mosaics.keys().next().value);
      mosaics.set(k, m = { c: document.createElement('canvas') });
    }
    m.sig = sig;
    m.c.width = (r.i1 - r.i0 + 1) * 256; m.c.height = (r.j1 - r.j0 + 1) * 256;
    const g = m.c.getContext('2d');
    g.fillStyle = '#0b1a30'; g.fillRect(0, 0, m.c.width, m.c.height);
    for (let i = r.i0; i <= r.i1; i++) for (let j = r.j0; j <= r.j1; j++) {
      const x = ((i % r.n) + r.n) % r.n, dx = (i - r.i0) * 256, dy = (j - r.j0) * 256;
      for (let up = 0; up <= Math.min(4, z); up++) {                  // if missing, use the parent tile
        const b = tiles.get(id(l, z - up, x >> up, j >> up));
        if (!b) continue;
        const q = 256 / 2 ** up;
        g.drawImage(b, (x % 2 ** up) * q, (j % 2 ** up) * q, q, q, dx, dy, 256, 256);
        break;
      }
    }
    g.fillStyle = LAYERS[l].dim; g.fillRect(0, 0, m.c.width, m.c.height);
    return m.c;
  }

  /* ---------- names and borders ---------- */

  const places = window.PLACES.split('\n').map(l => {
    const [name, lat, lon, pop, z, pt] = l.split('|');
    return { en: name, pt: pt || name, lat: +lat, lon: +lon, pop: +pop, z: +z, x: Core.mercX(+lon), y: Core.mercY(+lat) };
  });
  const borders = window.BORDERS.map(l => {
    const xy = new Float64Array(l.length);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < l.length; i += 2) {
      const x = xy[i] = Core.mercX(l[i]), y = xy[i + 1] = Core.mercY(l[i + 1]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { xy, box: [x0, y0, x1, y1] };
  });
  let cells = null;
  // Most visited places: shown in capitals and always placed first.
  function visited(trips) {
    if (!cells) {
      cells = new Map();
      for (const p of places) { const k = Math.floor(p.lat * 4) + ',' + Math.floor(p.lon * 4); (cells.get(k) || cells.set(k, []).get(k)).push(p); }
    }
    // Near an airport, count the city it serves, not the airport's own town.
    const airports = new Set(), cell = d => Math.floor(d * 20);         // ~5 km cells around each flight end
    for (const t of trips) if (t.flight) for (const [x, y] of [t.xy.slice(0, 2), t.xy.slice(-2)]) {
      const i = cell(Core.invLat(y)), j = cell(((x % 1) + 1) % 1 * 360 - 180);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) airports.add((i + a) + ',' + (j + b));
    }
    const spots = new Map();
    for (const t of trips) {
      const lon = ((t.xy[t.xy.length - 2] % 1) + 1) % 1 * 360 - 180, lat = Core.invLat(t.xy[t.xy.length - 1]);
      const k = lat.toFixed(2) + ',' + lon.toFixed(2);
      spots.set(k, (spots.get(k) || 0) + 1);
    }
    const score = new Map();
    for (const [k, n] of spots) {
      const [lat, lon] = k.split(',').map(Number), a = Math.floor(lat * 4), b = Math.floor(lon * 4);
      let best = null, bs = 0;
      const reach = airports.has(cell(lat) + ',' + cell(lon)) ? 15 : 4, m = reach > 4 ? 2 : 1;
      for (let i = a - m; i <= a + m; i++) for (let j = b - m; j <= b + m; j++) for (const p of cells.get(i + ',' + j) || []) {
        const v = Math.max(p.pop, 500) * Math.exp(-Core.km({ lat, lon }, p) / reach);
        if (v > bs) { bs = v; best = p; }
      }
      if (best && bs > 50) score.set(best, (score.get(best) || 0) + n);
    }
    const top = [...score].sort((a, b) => b[1] - a[1]).slice(0, 12);
    return new Map(top.map(([p], i) => [p, i]));
  }

  /* ---------- scene ---------- */

  function create(canvas) {
    const g = canvas.getContext('2d', { alpha: false });
    let scene = null, fade = new Map(), lastS = -1;

    function setScene(s) { scene = { ...s, top: visited(s.trips) }; fade = new Map(); lastS = -1; }

    function line(v, xy, to, endX, endY) {
      g.beginPath();
      g.moveTo(xy[0] * v.scale - v.left, xy[1] * v.scale - v.top);
      for (let i = 2; i < to; i += 2) g.lineTo(xy[i] * v.scale - v.left, xy[i + 1] * v.scale - v.top);
      if (endX != null) g.lineTo(endX * v.scale - v.left, endY * v.scale - v.top);
      g.stroke();
    }
    const visible = (v, b, pad) => b[2] * v.scale - v.left > -pad && b[0] * v.scale - v.left < W + pad && b[3] * v.scale - v.top > -pad && b[1] * v.scale - v.top < H + pad;

    function draw(s) {
      if (!scene) return;
      const { trips, plan, cam } = scene, v = cam.at(s);
      const dt = s - lastS, snap = dt < 0 || dt > 0.3; lastS = s;
      g.globalAlpha = 1; g.fillStyle = '#050b16'; g.fillRect(0, 0, W, H);
      g.imageSmoothingQuality = 'high';
      for (const [l, z, a] of levels(v.z)) {
        const r = range(v, z);
        if (r.j1 < r.j0) continue;
        const c = mosaic(l, z, r);
        g.globalAlpha = a;
        g.drawImage(c, r.i0 * r.ts - v.left, r.j0 * r.ts - v.top, (r.i1 - r.i0 + 1) * r.ts, (r.j1 - r.j0 + 1) * r.ts);
      }
      g.globalAlpha = 1;
      const wraps = [];                                                 // visible copies of the world
      for (let k = Math.floor(v.left / v.scale); k <= Math.floor((v.left + W) / v.scale); k++) wraps.push({ ...v, left: v.left - k * v.scale });

      g.lineJoin = g.lineCap = 'round';
      g.strokeStyle = 'rgba(225,235,245,.3)'; g.lineWidth = 1.6;
      for (const u of wraps) for (const b of borders) if (visible(u, b.box, 2)) line(u, b.xy, b.xy.length);

      labels(v, wraps, snap ? 1 : clamp(dt / 0.25, 0, 1));

      const cur = Core.active(trips, s), started = s >= trips[0].s, over = s >= plan.runEnd;
      const lw = 6.5;
      g.lineWidth = lw;
      const last = over ? trips.length : cur;
      for (let i = 0; i < last; i++) {
        const t = trips[i];
        const lod = t.lods.find(q => v.z <= q.z);
        g.strokeStyle = COLORS[i % COLORS.length];
        const xy = lod ? lod.xy : t.xy;
        for (const u of wraps) if (visible(u, t.box, lw)) line(u, xy, xy.length);
      }
      let total = plan.total, trip = trips[trips.length - 1];
      if (!over) {
        const t = trip = trips[cur], p = Core.progress(t, s), h = Core.pointAt(t, p), col = COLORS[cur % COLORS.length];
        total = t.before + t.km * p;
        g.strokeStyle = col;
        if (started) line(v, t.xy, h.i * 2, h.x, h.y);
        const x = h.x * v.scale - v.left, y = h.y * v.scale - v.top;
        g.beginPath(); g.arc(x, y, 15, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 6; g.stroke();
        if (started) text(`+${group(Math.max(1, t.km * p))} km`, x, y + 56, '700 34px Lato', 'center', 1);
      }

      header(total, over, trip.date, last);
      text(CREDIT, W / 2, H - 40, '700 19px Lato', 'center', 0.7);
    }

    // Title, distance and one bar per month that grows with the trips.
    function header(total, over, date, done) {
      const { trips, plan, title, year } = scene, x = 80, w = W - 2 * x;
      const shade = g.createLinearGradient(0, 0, 0, 680);
      shade.addColorStop(0, 'rgba(3,8,18,.8)'); shade.addColorStop(0.6, 'rgba(3,8,18,.58)'); shade.addColorStop(1, 'rgba(3,8,18,0)');
      g.fillStyle = shade; g.fillRect(0, 0, W, 680);

      const width = (str, font) => { g.font = font; return g.measureText(str).width; };
      const lato = (weight, px) => `${weight} ${px}px Lato`;
      text(title, x, 208, lato(700, 48 * Math.min(1, w / width(title, lato(700, 48)))), 'left', 1);
      // Sized for the final values, so the number never changes size while it counts.
      const end = T.trips(trips.length, group(trips.length)) + (title.includes(year) ? '' : `  ·  ${year}`);
      const room = w - width(end, lato(700, 40)) - 130, size = Math.min(136, 136 * room / width(group(plan.total), lato(900, 136)));
      text(group(total), x - 4, 346, lato(900, size), 'left', 1);
      text('km', x + width(group(total), lato(900, size)) + 12, 346, lato(700, size * 0.44), 'left', 1);
      text(over ? end : `${T.months[date.m]} ${date.y}`, x + w, 346, lato(700, 40), 'right', 1);

      const all = new Array(12).fill(0), now = new Array(12).fill(0);
      trips.forEach((t, i) => { all[t.date.m] += t.km; if (i < done) now[t.date.m] += t.km; });
      if (!over) now[date.m] += total - trips[done].before;
      const base = 496, tall = 112, step = w / 12, max = Math.max(...all);
      for (let m = 0; m < 12; m++) {
        const left = x + m * step + 4, bar = step - 8, h = now[m] ? Math.max(6, tall * now[m] / max) : 0, on = !over && m === date.m;
        g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(left, base - 4, bar, 4);
        g.fillStyle = on || over ? ACCENT : 'rgba(255,255,255,.88)';
        g.beginPath(); g.roundRect(left, base - h, bar, h, [5, 5, 0, 0]); g.fill();
        text(T.months[m][0].toUpperCase(), left + bar / 2, base + 36, lato(700, 27), 'center', on ? 1 : 0.82, on ? ACCENT : '#fff');
      }
    }

    function text(str, x, y, font, align, alpha, fill = '#fff') {
      g.font = font; g.textAlign = align; g.globalAlpha = alpha;
      g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 8; g.shadowOffsetY = 2;
      g.fillStyle = fill; g.fillText(str, x, y);
      g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0; g.globalAlpha = 1;
    }

    function labels(v, wraps, step) {
      const taken = [], show = new Set();
      const consider = p => {
        for (const u of wraps) {
          const x = p.x * u.scale - u.left, y = p.y * u.scale - u.top;
          if (x < 10 || x > W - 40 || y < 575 || y > H - 90) continue;
          const major = scene.top.has(p), name = label(p, major);
          if (p.measured !== name) { g.font = font(major); p.w = g.measureText(name).width; p.measured = name; }
          const side = x + p.w + 24 > W ? -1 : 1;
          const box = side > 0 ? [x - 14, y - 26, x + p.w + 34, y + 26] : [x - p.w - 34, y - 26, x + 14, y + 26];
          if (taken.some(b => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) return;
          taken.push(box); show.add(p);
          const f = fade.get(p);
          fade.set(p, { a: f ? f.a : 0, x, y, side });
          return;
        }
      };
      for (const p of scene.top.keys()) consider(p);
      for (const p of places) { if (p.z > v.z) break; if (!scene.top.has(p)) consider(p); }
      for (const [p, f] of fade) {
        f.a = show.has(p) ? Math.min(1, f.a + step) : f.a - step;
        if (f.a <= 0) { fade.delete(p); continue; }
        if (!show.has(p)) { const u = wraps[0]; f.x = p.x * u.scale - u.left; f.y = p.y * u.scale - u.top; }
        const major = scene.top.has(p);
        g.globalAlpha = f.a * 0.9; g.fillStyle = '#fff';
        g.beginPath(); g.arc(f.x, f.y, major ? 5 : 3, 0, 7); g.fill();
        text(label(p, major), f.x + f.side * 14, f.y + 9, font(major), f.side > 0 ? 'left' : 'right', f.a * (major ? 1 : 0.8));
      }
    }
    const label = (p, major) => major ? p[LANG].toUpperCase() : p[LANG];
    const font = major => major ? '700 31px Lato' : '700 25px Lato';

    return { setScene, draw, setTitle: t => { if (scene) scene.title = t; } };
  }

  window.Renderer = { create, preload, W, H, group };
})();
