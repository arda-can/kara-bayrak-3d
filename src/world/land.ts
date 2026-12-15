/**
 * Akdeniz kara alanı: kara maskesinden (Natural Earth) üretilen işaretli uzaklık alanı.
 * coastDist > 0 karada (kıyıdan içeri uzaklık), < 0 denizde. Çarpışma, yapay zekâ,
 * okyanus rengi, arazi yüksekliği ve haritalar hep bu tek kaynaktan beslenir.
 * Three.js'ten bağımsızdır (testlerde ve simülatörde kullanılır).
 */
import MASK from '../data/med/landmask.json';
import { GEO, GRID_H, GRID_W, HALF_H, HALF_W, latToZ, lonToX, xToGx, zToGz } from './geo';

const CELL = GEO.cell;
const INF = 1e20;

let mask: Uint8Array | null = null;
let sdf: Float32Array | null = null;

function decodeMask(): Uint8Array {
  const bin = atob(MASK.rle);
  const runs = new Uint16Array(bin.length / 2);
  for (let i = 0; i < runs.length; i++) runs[i] = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
  if (MASK.w !== GRID_W || MASK.h !== GRID_H) throw new Error('Kara maskesi ızgarası geo.ts ile uyumsuz; scripts/build-med.ts yeniden çalıştırılmalı');
  const m = new Uint8Array(GRID_W * GRID_H);
  let i = 0;
  for (let r = 0; r < GRID_H; r++) {
    const n = runs[i++];
    let c = 0;
    let v = 0;
    for (let k = 0; k < n; k++) {
      const len = runs[i++];
      if (v) m.fill(1, r * GRID_W + c, r * GRID_W + c + len);
      c += len;
      v ^= 1;
    }
  }
  return m;
}

/** Felzenszwalb–Huttenlocher 1B kare uzaklık dönüşümü. */
function edt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** target değerindeki hücrelere kare uzaklık (hücre biriminde). */
function edt2d(m: Uint8Array, target: number): Float32Array {
  const w = GRID_W;
  const h = GRID_H;
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = m[i] === target ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float32Array(n);
  const d = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[y * w + x] = d[x];
  }
  return g;
}

/**
 * 2 km'lik ızgarada kaybolan dar boğazlar elle açılır (boylam, enlem çizgisi + yarıçap, hücre).
 * Oyun ölçeği sıkıştırılmış olduğundan (gemiler km boyunda) kanallar gemilerin geçebileceği
 * kadar geniş tutulur.
 */
export const STRAITS: { name: string; r: number; path: [number, number][] }[] = [
  {
    name: 'Çanakkale Boğazı',
    r: 3.2,
    path: [[26.12, 39.99], [26.22, 40.05], [26.33, 40.10], [26.40, 40.15], [26.46, 40.21], [26.55, 40.28], [26.63, 40.33], [26.71, 40.38], [26.80, 40.42], [26.90, 40.46]],
  },
  {
    name: 'İstanbul Boğazı',
    r: 2.0,
    path: [[28.96, 40.98], [29.01, 41.03], [29.04, 41.08], [29.06, 41.13], [29.08, 41.18], [29.12, 41.23], [29.16, 41.28]],
  },
];

function carveStraits(m: Uint8Array): void {
  for (const st of STRAITS) {
    for (let i = 0; i + 1 < st.path.length; i++) {
      const ax = xToGx(lonToX(st.path[i][0]));
      const az = zToGz(latToZ(st.path[i][1]));
      const bx = xToGx(lonToX(st.path[i + 1][0]));
      const bz = zToGz(latToZ(st.path[i + 1][1]));
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 4);
      for (let k = 0; k <= n; k++) {
        const cx = ax + ((bx - ax) * k) / n;
        const cz = az + ((bz - az) * k) / n;
        const R = Math.ceil(st.r);
        for (let dz = -R; dz <= R; dz++) {
          for (let dx = -R; dx <= R; dx++) {
            const gx = Math.floor(cx) + dx;
            const gz = Math.floor(cz) + dz;
            if (gx < 0 || gz < 0 || gx >= GRID_W || gz >= GRID_H) continue;
            if (Math.hypot(gx + 0.5 - cx, gz + 0.5 - cz) <= st.r) m[gz * GRID_W + gx] = 0;
          }
        }
      }
    }
  }
}

/** Alanı bir kez hazırlar (~0,2 sn). İlk sorguda kendiliğinden çağrılır. */
export function initLand(): void {
  if (sdf) return;
  mask = decodeMask();
  carveStraits(mask);
  const toLand = edt2d(mask, 1);
  const toSea = edt2d(mask, 0);
  sdf = new Float32Array(mask.length);
  for (let i = 0; i < sdf.length; i++) {
    sdf[i] = mask[i] ? (Math.sqrt(toSea[i]) - 0.5) * CELL : -(Math.sqrt(toLand[i]) - 0.5) * CELL;
  }
  // Izgara uzaklığı çapraz kıyılarda merdiven gibi kırılır: iki kez yumuşat (yuvarlak kıyılar)
  blur(sdf);
  blur(sdf);
}

/** Ayrılabilir 5'li binom bulanıklığı [1,4,6,4,1]/16, yerinde. */
function blur(a: Float32Array): void {
  const w = GRID_W;
  const h = GRID_H;
  const row = new Float32Array(Math.max(w, h));
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) row[x] = a[o + x];
    for (let x = 0; x < w; x++) {
      const m2 = row[Math.max(0, x - 2)];
      const m1 = row[Math.max(0, x - 1)];
      const p1 = row[Math.min(w - 1, x + 1)];
      const p2 = row[Math.min(w - 1, x + 2)];
      a[o + x] = (m2 + 4 * m1 + 6 * row[x] + 4 * p1 + p2) / 16;
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) row[y] = a[y * w + x];
    for (let y = 0; y < h; y++) {
      const m2 = row[Math.max(0, y - 2)];
      const m1 = row[Math.max(0, y - 1)];
      const p1 = row[Math.min(h - 1, y + 1)];
      const p2 = row[Math.min(h - 1, y + 2)];
      a[y * w + x] = (m2 + 4 * m1 + 6 * row[y] + 4 * p1 + p2) / 16;
    }
  }
}

export function landMask(): Uint8Array {
  initLand();
  return mask!;
}

export function rawSdf(): Float32Array {
  initLand();
  return sdf!;
}

/** Izgara değerinin çift doğrusal örneklemesi (birim). Dünya dışı = açık deniz. */
export function gridDist(x: number, z: number): number {
  initLand();
  const gx = (x + HALF_W) / CELL - 0.5;
  const gz = (z + HALF_H) / CELL - 0.5;
  if (gx < 0 || gz < 0 || gx > GRID_W - 1 || gz > GRID_H - 1) return -2000;
  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const x1 = Math.min(x0 + 1, GRID_W - 1);
  const z1 = Math.min(z0 + 1, GRID_H - 1);
  const fx = gx - x0;
  const fz = gz - z0;
  const s = sdf!;
  const a = s[z0 * GRID_W + x0] + (s[z0 * GRID_W + x1] - s[z0 * GRID_W + x0]) * fx;
  const b = s[z1 * GRID_W + x0] + (s[z1 * GRID_W + x1] - s[z1 * GRID_W + x0]) * fx;
  return a + (b - a) * fz;
}

/**
 * Kıyı çizgisine doğal kıvrım veren ayrıntı. Okyanus shader'ında aynı formül
 * kullanılır (ocean.ts COAST_GLSL) ki köpük kıyıyla örtüşsün.
 */
export function coastDetail(x: number, z: number): number {
  return 5 * (Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.4) + 0.6 * Math.sin(x * 0.047 + z * 0.039 + 2.1));
}

/** İşaretli kıyı uzaklığı (birim): > 0 kara, < 0 deniz. */
export function coastDist(x: number, z: number): number {
  return gridDist(x, z) + coastDetail(x, z);
}

export const isWater = (x: number, z: number, margin = 0): boolean => coastDist(x, z) < -margin;

// ---------------------------------------------------------------- arazi yüksekliği

function hash2(ix: number, iz: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** 0..1 yumuşak gürültü (3 kat). */
export function fbm(x: number, z: number): number {
  return (vnoise(x, z) * 0.57 + vnoise(x * 2.03 + 17.1, z * 2.03 - 9.4) * 0.29 + vnoise(x * 4.1 - 3.3, z * 4.1 + 5.7) * 0.14);
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const BEACH_W = 16;
export const BEACH_H = 1.8;

/**
 * Arazi yüksekliği: kıyıda kumsal, içeride kubbe gibi yuvarlak tepeler, iç kesimde dağlar.
 * Görsel olarak abartılı (1 birim = 125 m ama tepeler birkaç on birim).
 */
export function terrainHeight(x: number, z: number): number {
  const d = coastDist(x, z);
  if (d <= 0) return Math.max(-16, d * 0.3);
  const beach = BEACH_H * smooth(0, BEACH_W, d);
  if (d <= BEACH_W * 0.6) return beach;
  const n = fbm(x * 0.0042, z * 0.0042);
  const ridge = fbm(x * 0.0013 + 40, z * 0.0013 - 20);
  const amp = 18 + 70 * smooth(60, 700, d) * (0.4 + ridge) + 90 * smooth(500, 1600, d) * ridge;
  // Her yerde yumuşak tepecikler, yer yer kubbe gibi büyük tepeler
  const hills = amp * smooth(BEACH_W * 0.6, 150, d) * (0.12 + Math.pow(n, 1.4));
  return beach + hills;
}

// ---------------------------------------------------------------- sorgular

/** Kara alanının (yaklaşık) dışa bakan normali: denize doğru birim vektör. */
export function seaward(x: number, z: number): { x: number; z: number } {
  const e = 8;
  const gx = gridDist(x + e, z) - gridDist(x - e, z);
  const gz = gridDist(x, z + e) - gridDist(x, z - e);
  const len = Math.hypot(gx, gz) || 1;
  return { x: -gx / len, z: -gz / len };
}

/** İki nokta arası düz çizgi denizden mi geçiyor (kıyıdan margin kadar açıkta)? */
export function seaLineClear(ax: number, az: number, bx: number, bz: number, margin = 30, step = 24): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / step));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (coastDist(ax + (bx - ax) * t, az + (bz - az) * t) > -margin) return false;
  }
  return true;
}

/** Verilen noktaya en yakın (margin kadar açıkta) deniz noktası. */
export function nearestSea(x: number, z: number, margin = 40): { x: number; z: number } {
  if (isWater(x, z, margin)) return { x, z };
  for (let r = 16; r < 4000; r += 16) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 24));
    let best: { x: number; z: number } | null = null;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      const d = coastDist(px, pz);
      if (d < -margin && d < bestD) {
        bestD = d;
        best = { x: px, z: pz };
      }
    }
    if (best) return best;
  }
  return { x, z };
}

/** Verilen noktaya en yakın kara noktası (kıyıdan inland kadar içeride). */
export function nearestLand(x: number, z: number, inland = 20): { x: number; z: number } | null {
  if (coastDist(x, z) > inland) return { x, z };
  for (let r = 16; r < 1500; r += 16) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 24));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      if (coastDist(px, pz) > inland) return { x: px, z: pz };
    }
  }
  return null;
}

/**
 * Eski çarpışma (tek çember, yarıçap boyun 0,32'si): yalnızca karşılaştırma ve analiz betikleri kullanır.
 * Oyun collideShip kullanır. true = çarpışma oldu.
 */
export function resolveLandCollision(k: { x: number; z: number }, radius: number): boolean {
  const d = coastDist(k.x, k.z) + radius;
  if (d <= 0) return false;
  const n = seaward(k.x, k.z);
  k.x += n.x * (d + 0.5);
  k.z += n.z * (d + 0.5);
  return true;
}

/** Gövde çemberlerinin boyuna konumları (boyun oranı): baş, orta, kıç. */
const HULL_POINTS = [0.36, 0, -0.36] as const;

/**
 * Gemi ile kara çarpışması: gövde baştan kıça üç çemberle temsil edilir (yarıçap ≈ yarı genişlik).
 * Uzun gemi kıyıya yan yanaşabilir ve dar geçitlerden geçer; burnu karaya değince yalnızca burun itilir.
 * Karaya giren çemberler denize itilir. Dönen değer: en derin temasın denize bakan normali (temas yoksa null).
 */
export function resolveShipLand(k: { x: number; z: number; heading: number }, length: number, width: number): { x: number; z: number } | null {
  const r = Math.max(3, width * 0.55);
  const fx = Math.sin(k.heading);
  const fz = Math.cos(k.heading);
  let hit: { x: number; z: number } | null = null;
  let worst = 0;
  for (const s of HULL_POINTS) {
    const px = k.x + fx * s * length;
    const pz = k.z + fz * s * length;
    const d = coastDist(px, pz) + r;
    if (d <= 0) continue;
    const n = seaward(px, pz);
    k.x += n.x * (d + 0.3);
    k.z += n.z * (d + 0.3);
    if (d > worst) {
      worst = d;
      hit = n;
    }
  }
  return hit;
}

/**
 * Karaya sürtünen geminin hızı: burnu karaya ne kadar dikse o kadar yavaşlar.
 * Kıyı boyunca sıyırarak giden gemi hızını büyük ölçüde korur (eskiden her temasta 5'e düşüyordu).
 */
export function groundedSpeed(speed: number, heading: number, n: { x: number; z: number }, maxSpeed: number): number {
  const into = Math.max(0, -(Math.sin(heading) * n.x + Math.cos(heading) * n.z));
  return Math.min(speed, maxSpeed * (1 - into) + 3);
}

/** Bu kadar saniye kıyıya dayanıp ilerleyemeyen gemi "sıkışmış" sayılır. */
export const STUCK_SEC = 2.5;

export interface HullState {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Karaya değdikten sonra kalan güçlü dönüş süresi (sn). */
  aground?: number;
  /** Kıyıya dayalı, ilerleyemeden geçen süre (sn). */
  stuckT?: number;
  /** Sıkışma kurtarması: baş ve kıç kıyıdan geçebilir, yalnızca orta çember çarpışır. */
  free?: boolean;
}

/** Gövdenin üç çemberi de suda mı? */
function hullClear(k: HullState, length: number, width: number): boolean {
  const r = Math.max(3, width * 0.55);
  const fx = Math.sin(k.heading);
  const fz = Math.cos(k.heading);
  return HULL_POINTS.every((s) => coastDist(k.x + fx * s * length, k.z + fz * s * length) + r <= 0);
}

/**
 * Gemi gövdesini karadan çıkarır ve sürtünmeye göre hızını düşürür. true = karaya değdi.
 * Gövde boyundan dar bir geçitte enine kalan gemi dönemez: STUCK_SEC boyunca ilerleyemezse baş ve kıç
 * geçici olarak kıyıdan geçebilir (orta çember yine çarpışır), gövde tamamen suya çıkınca normale döner.
 */
export function collideShip(k: HullState, length: number, width: number, maxSpeed: number, dt = 1 / 60): boolean {
  const n = resolveShipLand(k, k.free ? 0 : length, width);
  if (k.free && hullClear(k, length, width)) k.free = false;
  if (!n) {
    // Kıyıya dayanan gemide temas kare kare açılıp kapanır: kısa boşluklar sayacı sıfırlamasın
    k.stuckT = k.aground && k.speed < 4 ? (k.stuckT ?? 0) + dt : 0;
    return false;
  }
  k.speed = groundedSpeed(k.speed, k.heading, n, maxSpeed);
  k.aground = 0.6;
  k.stuckT = k.speed < 4 ? (k.stuckT ?? 0) + dt : 0;
  if (k.stuckT > STUCK_SEC) {
    k.free = true;
    k.stuckT = 0;
  }
  return true;
}

/** Kara parçalarını (bağlı bileşen) sayar; minCells altındakileri atlar. Test/denetim için. */
export function countLandmasses(minCells = 1): { count: number; sizes: number[] } {
  const m = landMask();
  const seen = new Uint8Array(m.length);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    let size = 0;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      size++;
      const x = c % GRID_W;
      const y = (c - x) / GRID_W;
      if (x > 0 && m[c - 1] && !seen[c - 1]) (seen[c - 1] = 1), stack.push(c - 1);
      if (x < GRID_W - 1 && m[c + 1] && !seen[c + 1]) (seen[c + 1] = 1), stack.push(c + 1);
      if (y > 0 && m[c - GRID_W] && !seen[c - GRID_W]) (seen[c - GRID_W] = 1), stack.push(c - GRID_W);
      if (y < GRID_H - 1 && m[c + GRID_W] && !seen[c + GRID_W]) (seen[c + GRID_W] = 1), stack.push(c + GRID_W);
    }
    if (size >= minCells) sizes.push(size);
  }
  sizes.sort((a, b) => b - a);
  return { count: sizes.length, sizes };
}
