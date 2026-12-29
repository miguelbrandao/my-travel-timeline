// Generates data/places.js and data/borders.js. Only needed to update the map data.
// Usage: node tools/build-data.mjs <folder with cities1000.txt, pp.geojson and bl.geojson>
//   cities1000.txt  https://download.geonames.org/export/dump/cities1000.zip  (CC BY 4.0)
//   pp.geojson      Natural Earth ne_10m_populated_places                     (public domain)
//   bl.geojson      Natural Earth ne_10m_admin_0_boundary_lines_land          (public domain)
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const src = process.argv[2];
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const mx = lon => (lon + 180) / 360;
const my = lat => 0.5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / (2 * Math.PI);

// European Portuguese names where Natural Earth uses the Brazilian or another form.
const FIX = { 'Amsterdã': 'Amesterdão', 'Moscou': 'Moscovo', 'Copenhague': 'Copenhaga', 'Helsinque': 'Helsínquia', 'Teerã': 'Teerão', 'Bagdá': 'Bagdade', 'Cingapura': 'Singapura',
  'Nova York': 'Nova Iorque', 'Madri': 'Madrid', 'Bangcoc': 'Banguecoque', 'Zagrebe': 'Zagreb', 'Tallinn': 'Taline', 'Tallin': 'Taline', 'Vilnius': 'Vílnius', 'Nairóbi': 'Nairobi',
  'Islamabade': 'Islamabad', 'Stuttgart': 'Estugarda', 'Frankfurt am Main': 'Frankfurt', 'Nur-Sultã': 'Astana', 'Colônia': 'Colónia', 'Tel Aviv': 'Telavive' };
const byId = new Map(), byName = new Map();
for (const f of JSON.parse(readFileSync(join(src, 'pp.geojson'))).features) {
  const p = f.properties;
  if (!p.NAME_PT) continue;
  const e = { name: p.NAME_PT, lat: p.LATITUDE, lon: p.LONGITUDE }, id = p.GEONAMESID ?? p.GEONAMEID;
  if (id > 0) byId.set(id, e);
  for (const n of new Set([p.NAME, p.NAMEASCII, p.NAME_EN])) if (n) (byName.get(n) ?? byName.set(n, []).get(n)).push(e);
}
let places = [];
for (const line of readFileSync(join(src, 'cities1000.txt'), 'utf8').split('\n')) {
  const c = line.split('\t');
  if (c.length < 15 || ['PPLX', 'PPLH', 'PPLQ', 'PPLW'].includes(c[7])) continue;
  const lat = +c[4], lon = +c[5], pop = +c[14];
  if (Math.abs(lat) > 84) continue;
  const m = [byId.get(+c[0]), ...(byName.get(c[1]) ?? []), ...(byName.get(c[2]) ?? [])].find(e => e && Math.hypot(e.lat - lat, e.lon - lon) < 0.4);
  const ptName = m && m.name.replace(/\s*\(.*\)$/, ''), pt = FIX[ptName] ?? ptName;
  places.push({ name: c[1], pt: pt && pt !== c[1] ? '|' + pt : '', lat, lon, pop, rank: pop * (c[7] === 'PPLC' ? 4 : c[7] === 'PPLA' ? 1.5 : 1), x: mx(lon), y: my(lat), z: 99 });
}
places.sort((a, b) => b.rank - a.rank);
// Minimum zoom of each name: greedy selection by population, with DX×DY px between names.
const DX = 260, DY = 120;
// Minimum population by zoom, so isolated villages do not show up in continental shots.
const minPop = z => z <= 3 ? 3e6 : z <= 4 ? 1e6 : z <= 5 ? 4e5 : z <= 6 ? 1.5e5 : z <= 7 ? 5e4 : z <= 8 ? 1.5e4 : z <= 9 ? 6e3 : z <= 10 ? 2500 : 0;
for (let z = 2; z <= 13; z += 0.5) {
  const s = 256 * 2 ** z, grid = new Map();
  const key = (i, j) => i * 1e7 + j;
  const put = p => { const k = key(Math.floor(p.x * s / DX), Math.floor(p.y * s / DY)); (grid.get(k) ?? grid.set(k, []).get(k)).push(p); };
  for (const p of places) if (p.z < 99) put(p);
  for (const p of places) {
    if (p.z < 99) continue;
    if (p.rank < minPop(z)) break;
    const i = Math.floor(p.x * s / DX), j = Math.floor(p.y * s / DY);
    let ok = true;
    for (let a = i - 1; ok && a <= i + 1; a++) for (let b = j - 1; ok && b <= j + 1; b++)
      for (const q of grid.get(key(a, b)) ?? []) if (Math.abs(q.x - p.x) * s < DX && Math.abs(q.y - p.y) * s < DY) { ok = false; break; }
    if (ok) { p.z = z; put(p); }
  }
}
places = places.filter(p => p.z < 99).sort((a, b) => a.z - b.z || b.rank - a.rank);
const txt = places.map(p => `${p.name.replace(/[|\n]/g, ' ')}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}|${p.pop}|${p.z}${p.pt}`).join('\n');
writeFileSync(join(out, 'places.js'), `// GeoNames (CC BY 4.0) + Natural Earth. name|lat|lon|population|minimum zoom[|Portuguese name]\nwindow.PLACES=${JSON.stringify(txt)};\n`);

const lines = [];
for (const f of JSON.parse(readFileSync(join(src, 'bl.geojson'))).features) {
  const g = f.geometry; if (!g) continue;
  for (const l of g.type === 'LineString' ? [g.coordinates] : g.coordinates) {
    const o = []; let px = 1e9, py = 1e9;
    l.forEach(([x, y], i) => { if (i === 0 || i === l.length - 1 || Math.hypot(x - px, y - py) > 0.012) { o.push(+x.toFixed(3), +y.toFixed(3)); px = x; py = y; } });
    lines.push(o);
  }
}
writeFileSync(join(out, 'borders.js'), `// Natural Earth (public domain)\nwindow.BORDERS=${JSON.stringify(lines)};\n`);
console.log(places.length, 'places;', lines.length, 'borders');
