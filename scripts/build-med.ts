/**
 * Natural Earth (kamu malı) kara poligonlarından Akdeniz kara maskesini üretir.
 * Kullanım: npx tsx scripts/build-med.ts <ne_10m_land.geojson> <ne_10m_minor_islands.geojson>
 * Çıktı: src/data/med/landmask.json  (satır başına RLE, base64 Uint16)
 * Veri kaynağı: https://www.naturalearthdata.com/ (public domain)
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { GEO, GRID_H, GRID_W, latToZ, lonToX, xToGx, zToGz } from '../src/world/geo';

type Ring = [number, number][];
type Poly = Ring[];

function polygons(file: string): Poly[] {
  const fc = JSON.parse(readFileSync(file, 'utf8')) as {
    features: { bbox?: number[]; geometry: { type: string; coordinates: unknown } }[];
  };
  const out: Poly[] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    if (!g) continue;
    const list = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as Ring[][];
    for (const p of list) {
      // Akdeniz kutusuna değmeyen poligonları at
      let hit = false;
      for (const [lon, lat] of p[0]) {
        if (lon >= GEO.lon0 - 1 && lon <= GEO.lon1 + 1 && lat >= GEO.lat0 - 1 && lat <= GEO.lat1 + 1) {
          hit = true;
          break;
        }
      }
      if (hit) out.push(p);
    }
  }
  return out;
}

const mask = new Uint8Array(GRID_W * GRID_H);

/** Çift-tek kuralıyla tarama satırı doldurma (hücre merkezleri). */
function fill(poly: Poly): number {
  const rows = new Map<number, number[]>();
  for (const ring of poly) {
    const pts = ring.map(([lon, lat]) => [xToGx(lonToX(lon)), zToGz(latToZ(lat))] as const);
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      if (y1 === y2) continue;
      const ya = Math.min(y1, y2);
      const yb = Math.max(y1, y2);
      const r0 = Math.max(0, Math.ceil(ya - 0.5));
      const r1 = Math.min(GRID_H - 1, Math.floor(yb - 0.5 - 1e-9));
      for (let r = r0; r <= r1; r++) {
        const yc = r + 0.5;
        if (yc < ya || yc >= yb) continue;
        const x = x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1);
        let a = rows.get(r);
        if (!a) rows.set(r, (a = []));
        a.push(x);
      }
    }
  }
  let cells = 0;
  for (const [r, xs] of rows) {
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const c0 = Math.max(0, Math.ceil(xs[i] - 0.5));
      const c1 = Math.min(GRID_W - 1, Math.floor(xs[i + 1] - 0.5));
      for (let c = c0; c <= c1; c++) {
        if (!mask[r * GRID_W + c]) cells++;
        mask[r * GRID_W + c] = 1;
      }
    }
  }
  return cells;
}

const [landFile, minorFile] = process.argv.slice(2);
if (!landFile) throw new Error('Kullanım: tsx scripts/build-med.ts <land.geojson> [minor_islands.geojson]');
const polys = [...polygons(landFile), ...(minorFile ? polygons(minorFile) : [])];
let filled = 0;
for (const p of polys) filled += fill(p);

// Satır RLE: her satır su ile başlar; [koşu sayısı, koşu1, koşu2, ...]
const runs: number[] = [];
for (let r = 0; r < GRID_H; r++) {
  const row: number[] = [];
  let cur = 0;
  let len = 0;
  for (let c = 0; c < GRID_W; c++) {
    const v = mask[r * GRID_W + c];
    if (v === cur) len++;
    else {
      row.push(len);
      cur = v;
      len = 1;
    }
  }
  row.push(len);
  runs.push(row.length, ...row);
}
const buf = Buffer.from(new Uint16Array(runs).buffer);
const outDir = path.resolve('src/data/med');
mkdirSync(outDir, { recursive: true });
writeFileSync(
  path.join(outDir, 'landmask.json'),
  JSON.stringify({
    source: 'Natural Earth 1:10m land + minor islands (public domain), naturalearthdata.com',
    w: GRID_W,
    h: GRID_H,
    cell: GEO.cell,
    rle: buf.toString('base64'),
  }),
);
console.log(`poligon ${polys.length}, ızgara ${GRID_W}x${GRID_H}, kara hücresi ${filled} (%${((filled / mask.length) * 100).toFixed(1)}), RLE ${(buf.length / 1024).toFixed(0)} kB`);
