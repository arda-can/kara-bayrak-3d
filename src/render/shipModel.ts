import * as THREE from 'three';
import type { Faction } from '../data/types';
import { GeoBuilder, type Vec3 } from './geoBuilder';

export interface ShipModelSpec {
  length: number;
  width: number;
  masts: number;
  cannonsPerSide: number;
  /** Kadırga tipi: iki yanda kürek sırası. */
  oars?: boolean;
  /** Latin donanımı: her direkte eğik seren ve üçgen yelken. */
  lateen?: boolean;
}

interface FactionLook {
  hull: number;
  /** Su altı (zehirli boya) rengi. */
  bottom: number;
  trim: number;
  sail: number;
  flag: number;
}

// Oyuncu kara bayraklı, ticaret beyaz-sarı, donanma mavi
export const FACTION_LOOKS: Record<Faction, FactionLook> = {
  player: { hull: 0x4a3326, bottom: 0x20140e, trim: 0x15151a, sail: 0xe9dfc6, flag: 0x101014 },
  merchant: { hull: 0xa9743a, bottom: 0x3b2614, trim: 0xf2c230, sail: 0xfff8e4, flag: 0xf2c230 },
  navy: { hull: 0x27457a, bottom: 0x151f33, trim: 0xf4f6fb, sail: 0xf2f6ff, flag: 0x1d4ed8 },
  pirate: { hull: 0x2d2d30, bottom: 0x131315, trim: 0x8b1e1e, sail: 0xd9c9c9, flag: 0x8b1e1e },
  ghost: { hull: 0x2f4f4f, bottom: 0x14201f, trim: 0x7fffd4, sail: 0xa8e6cf, flag: 0x7fffd4 },
};

export const WHITE_FLAG = 0xffffff;

const WOOD = 0x6b4f2e;
const DARK = 0x3d2b1a;
const DECK = 0xc9a36b;
const ROPE = 0x2b2118;

export interface ShipView {
  /** Dünya konumu ve yönü. */
  root: THREE.Group;
  /** Yalpa ve baş-kıç eğimi. */
  tilt: THREE.Group;
  /** Kare yelkenler (rüzgâra göre şişer, kademeye göre toplanır). */
  sails: THREE.Mesh[];
  sailPivots: THREE.Group[];
  /** Baş-kıç yelkenleri (flok, kıç yelkeni): scale.x ile hangi yana şiştiği ayarlanır. */
  jibs: THREE.Mesh[];
  flagPivot: THREE.Group;
  flagMat: THREE.MeshLambertMaterial;
  deckY: number;
  /** Yelkenlerin yırtıklığı: 0 sağlam, 1 delikli, 2 lime lime. */
  setTorn(level: 0 | 1 | 2): void;
  dispose(): void;
}

// ---------------------------------------------------------------- dokular

const texCache = new Map<string, THREE.CanvasTexture>();
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

function drawSkull(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, skull: string, eye: string): void {
  ctx.fillStyle = skull;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(cx - r * 0.55, cy + r * 0.6, r * 1.1, r * 0.8);
  ctx.fillStyle = eye;
  ctx.beginPath();
  ctx.arc(cx - r * 0.38, cy - r * 0.08, r * 0.24, 0, Math.PI * 2);
  ctx.arc(cx + r * 0.38, cy - r * 0.08, r * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.12);
  ctx.lineTo(cx - r * 0.14, cy + r * 0.45);
  ctx.lineTo(cx + r * 0.14, cy + r * 0.45);
  ctx.fill();
  for (let i = -1; i <= 1; i++) ctx.fillRect(cx + i * r * 0.3 - 1, cy + r * 0.95, 2, r * 0.45);
}

/** Yelkendeki gülle delikleri ve yırtıklar (saydam: malzemenin alphaTest'i atar). Sol alt köşe dolu kalır: flok rengini oradan alır. */
function tearSail(ctx: CanvasRenderingContext2D, S: number, level: 1 | 2): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const hole = (x: number, y: number, r: number) => {
    ctx.beginPath();
    for (let i = 0; i <= 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const q = r * (0.6 + Math.random() * 0.7);
      ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 1.25);
    }
    ctx.fill();
  };
  const n = level === 1 ? 6 : 13;
  for (let i = 0; i < n; i++) hole(16 + Math.random() * (S - 26), 12 + Math.random() * (S - 40), (level === 1 ? 3 : 4) + Math.random() * (level === 1 ? 5 : 9));
  // Alt kenardan yukarı yırtıklar
  for (let i = 0; i < (level === 1 ? 2 : 5); i++) {
    const x = 18 + Math.random() * (S - 34);
    const w = 4 + Math.random() * (level === 1 ? 5 : 12);
    ctx.beginPath();
    ctx.moveTo(x - w, S + 1);
    ctx.lineTo(x + (Math.random() - 0.5) * 10, S - (level === 1 ? 24 : 34) - Math.random() * 34);
    ctx.lineTo(x + w, S + 1);
    ctx.fill();
  }
  ctx.restore();
}

function sailTexture(faction: Faction, withSkull: boolean, torn: 0 | 1 | 2 = 0): THREE.CanvasTexture {
  const key = `${faction}-${withSkull}-${torn}`;
  const cached = texCache.get(key);
  if (cached) return cached;
  const look = FACTION_LOOKS[faction];
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const ctx = cv.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, hex(look.sail));
  grad.addColorStop(1, hex(look.sail));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);
  // Hafif lekeler ve kumaş şeritleri
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(110, 85, 45, ${0.03 + Math.random() * 0.05})`;
    ctx.fillRect(Math.random() * S, Math.random() * S, 10 + Math.random() * 26, 6 + Math.random() * 18);
  }
  ctx.strokeStyle = 'rgba(80, 60, 30, 0.22)';
  ctx.lineWidth = 1.2;
  for (let x = 16; x < S; x += 21) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, S);
    ctx.stroke();
  }
  for (const y of [38, 76]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  // Alt kenar bandı (taraf rengi) ve yamalar
  ctx.fillStyle = hex(look.trim);
  ctx.fillRect(0, S - 11, S, 11);
  ctx.fillRect(0, 0, S, 5);
  if (faction === 'navy') {
    ctx.fillStyle = hex(look.flag);
    ctx.fillRect(0, S - 22, S, 6);
  }
  if (faction === 'merchant') {
    ctx.fillStyle = 'rgba(160, 110, 40, 0.85)';
    ctx.fillRect(14, 50, 22, 16);
    ctx.fillRect(86, 84, 24, 14);
  }
  if (withSkull) {
    ctx.fillStyle = 'rgba(15,15,20,0.12)';
    ctx.fillRect(0, 0, S, S);
    drawSkull(ctx, 64, 46, 17, '#14141a', hex(look.sail));
    ctx.strokeStyle = '#14141a';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(34, 76);
    ctx.lineTo(94, 102);
    ctx.moveTo(94, 76);
    ctx.lineTo(34, 102);
    ctx.stroke();
    ctx.fillStyle = '#14141a';
    for (const [x, y] of [[32, 74], [96, 104], [96, 74], [32, 104]]) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (torn) tearSail(ctx, S, torn);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  texCache.set(key, tex);
  return tex;
}

function flagTexture(): THREE.CanvasTexture {
  const cached = texCache.get('flag-player');
  if (cached) return cached;
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#101014';
  ctx.fillRect(0, 0, 128, 64);
  drawSkull(ctx, 64, 28, 14, '#f3ead2', '#101014');
  ctx.strokeStyle = '#f3ead2';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(38, 44);
  ctx.lineTo(90, 62);
  ctx.moveTo(90, 44);
  ctx.lineTo(38, 62);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set('flag-player', tex);
  return tex;
}

// ---------------------------------------------------------------- gövde

function lighten(c: number, f: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const bl = Math.min(255, Math.round((c & 255) * f));
  return (r << 16) | (g << 8) | bl;
}

const SHIRTS = [0xf2ece0, 0xb3261e, 0x2e5c9a, 0xd9c27a, 0x5a7d3a, 0xe8e2d4];
const crewBody = new THREE.BoxGeometry(1, 1, 1);
const crewHead = new THREE.IcosahedronGeometry(1, 0);

/** Güvertede tayfa figürleri (görsel; sayı gemi boyuna göre). */
function deckCrew(b: GeoBuilder, d: Dims, count: number): void {
  const s = d.s;
  for (let i = 0; i < count; i++) {
    const t = -0.55 + (i + 0.5) / count * 1.1 + (Math.random() - 0.5) * 0.08;
    const wd = halfWidth(d, t) * 0.62;
    const x = (Math.random() * 2 - 1) * wd;
    const z = t * (d.L / 2);
    const y = sheerAt(d, t) + 0.02;
    const shirt = SHIRTS[Math.floor(Math.random() * SHIRTS.length)];
    b.put(crewBody, 0x3a2f28, [x, y + 0.45 * s, z], [0, Math.random() * 3, 0], [0.42 * s, 0.9 * s, 0.32 * s]);
    b.put(crewBody, shirt, [x, y + 1.25 * s, z], [0, Math.random() * 3, 0], [0.56 * s, 0.8 * s, 0.38 * s]);
    b.put(crewHead, 0xd9a77a, [x, y + 1.9 * s, z], [0, 0, 0], [0.26 * s, 0.28 * s, 0.26 * s]);
  }
}

/** Güverte tahtası çizgileri. */
function deckPlanks(b: GeoBuilder, d: Dims): void {
  const s = d.s;
  for (const f of [-0.6, -0.3, 0, 0.3, 0.6]) {
    b.put(new THREE.BoxGeometry(0.07 * s, 0.03, d.L * 0.72), 0x8a6a3e, [f * d.W * 0.4, d.deckY + 0.03, -d.L * 0.02]);
  }
}

interface Dims {
  L: number;
  W: number;
  H: number;
  deckY: number;
  s: number;
  rail: number;
}

const halfWidth = (d: Dims, t: number) =>
  (d.W / 2) * (t >= 0 ? Math.pow(Math.max(0, 1 - Math.pow(t, 2.2)), 0.6) : 0.62 + 0.38 * (1 - Math.pow(-t, 2.4)));
const sheerAt = (d: Dims, t: number) => d.deckY + (t >= 0 ? 0.3 : 0.22) * d.H * t * t;
const keelAt = (d: Dims, t: number) => d.deckY - d.H + 0.55 * d.H * Math.pow(Math.abs(t), 2.5);

// Enine kesit anahtarları: omurga → su hattı → küpeşte
const KEYS = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'r0', 'r1', 'r2', 'dk'] as const;
type Key = (typeof KEYS)[number];
const FRAC = [0, 0.3, 0.42, 0.74, 0.86, 1.0];
const MULT = [0, 0.58, 0.9, 1.0, 1.0, 0.97];

function sectionPoint(d: Dims, t: number, key: Key): [number, number] {
  const wd = halfWidth(d, t);
  const keel = keelAt(d, t);
  const sheer = sheerAt(d, t);
  const i = KEYS.indexOf(key);
  if (i <= 5) return [MULT[i] * wd, keel + FRAC[i] * (sheer - keel)];
  switch (key) {
    case 'r0':
      return [0.95 * wd, sheer + d.rail];
    case 'r1':
      return [0.84 * wd, sheer + d.rail];
    case 'r2':
      return [0.84 * wd, sheer];
    default:
      return [0, sheer];
  }
}

const STATIONS = 16;

function loft(b: GeoBuilder, d: Dims, chain: Key[], color: number): void {
  const pos: number[] = [];
  const P = (s: number, k: Key, side: number): Vec3 => {
    const t = -1 + (2 * s) / STATIONS;
    const [x, y] = sectionPoint(d, t, k);
    return [side * x, y, t * (d.L / 2)];
  };
  for (let s = 0; s < STATIONS; s++) {
    for (let c = 0; c < chain.length - 1; c++) {
      for (const side of [1, -1]) {
        const p00 = P(s, chain[c], side);
        const p01 = P(s, chain[c + 1], side);
        const p10 = P(s + 1, chain[c], side);
        const p11 = P(s + 1, chain[c + 1], side);
        pos.push(...p00, ...p01, ...p10, ...p01, ...p11, ...p10);
      }
    }
  }
  b.tris(pos, color);
}

/** Tek bir nokta kümesini merkezden yelpaze gibi üçgenleyip (düz poligon) ekler. */
function fan(b: GeoBuilder, pts: Vec3[], color: number): void {
  const c: Vec3 = [0, 0, 0];
  for (const p of pts) {
    c[0] += p[0] / pts.length;
    c[1] += p[1] / pts.length;
    c[2] += p[2] / pts.length;
  }
  const pos: number[] = [];
  for (let i = 0; i < pts.length; i++) pos.push(...c, ...pts[i], ...pts[(i + 1) % pts.length]);
  b.tris(pos, color);
}

function buildHull(b: GeoBuilder, d: Dims, look: FactionLook, spec: ShipModelSpec): void {
  loft(b, d, ['k0', 'k1', 'k2'], look.bottom);
  loft(b, d, ['k2', 'k3'], look.hull);
  loft(b, d, ['k3', 'k4'], look.trim);
  loft(b, d, ['k4', 'k5'], look.hull);
  loft(b, d, ['k5', 'r0'], lighten(look.hull, 1.3));
  loft(b, d, ['r0', 'r1'], look.trim);
  loft(b, d, ['r1', 'r2'], WOOD);
  loft(b, d, ['r2', 'dk'], DECK);

  // Kıç aynalığı
  const t0 = -1;
  const outline: Vec3[] = [];
  const keysUp: Key[] = ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'r0'];
  const zS = -d.L / 2;
  for (const k of keysUp) {
    const [x, y] = sectionPoint(d, t0, k);
    outline.push([x, y, zS]);
  }
  for (const k of [...keysUp].reverse()) {
    const [x, y] = sectionPoint(d, t0, k);
    if (x !== 0) outline.push([-x, y, zS]);
  }
  fan(b, outline, look.hull);
  // Kıç camları ve şerit
  const yWin = sectionPoint(d, t0, 'k4')[1] - 0.2 * d.s;
  for (const x of [-0.24, 0, 0.24]) {
    b.put(new THREE.BoxGeometry(d.W * 0.16, 0.9 * d.s, 0.2), 0xffe08a, [x * d.W, yWin, zS - 0.06]);
  }
  b.put(new THREE.BoxGeometry(d.W * 1.15, 0.35 * d.s, 0.25), look.trim, [0, sectionPoint(d, t0, 'k3')[1], zS - 0.08]);

  // Toplar: bordadaki lombozlar ve namlular
  const n = spec.cannonsPerSide;
  const rows = n > 20 ? 3 : n > 8 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const tt = n === 1 ? 0 : i / (n - 1) - 0.5;
    const z = tt * d.L * 0.6;
    const t = z / (d.L / 2);
    const wd = halfWidth(d, t);
    const row = i % rows;
    const keel = keelAt(d, t);
    const sheer = sheerAt(d, t);
    const y = keel + (rows === 1 ? 0.8 : rows === 2 ? (row ? 0.93 : 0.66) : [0.6, 0.78, 0.94][row]) * (sheer - keel);
    for (const side of [-1, 1]) {
      b.put(new THREE.BoxGeometry(0.25, 0.8 * d.s, 1.0 * d.s), 0x17191e, [side * (wd + 0.03), y, z]);
      b.put(new THREE.BoxGeometry(1.3 * d.s, 0.46 * d.s, 0.46 * d.s), 0x2b2e35, [side * (wd + 0.5 * d.s), y, z]);
    }
  }
}

// ---------------------------------------------------------------- yelkenler

function squareSail(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 6, 6);
  g.translate(0, -h / 2, 0); // üst kenar (seren) y=0'da; aşağı sarkar
  const pos = g.attributes.position;
  const bulge = w * 0.2;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / (w / 2); // -1..1
    const v = -pos.getY(i) / h; // 0 üst, 1 alt
    // Alt kenar biraz yukarı kıvrılır (roach), yan kenarlar alt tarafta genişler
    pos.setX(i, u * (w / 2) * (0.86 + 0.14 * v));
    pos.setY(i, -v * h + 0.06 * h * (1 - u * u) * v);
    pos.setZ(i, bulge * (1 - u * u) * (0.25 + 0.75 * Math.sin(Math.PI * (0.12 + 0.88 * v) * 0.9)));
  }
  g.computeVertexNormals();
  return g;
}

/** YZ düzleminde poligon yelken; merkezden x yönünde şişer (scale.x ile yön değiştirir). */
function foreAftSail(pts: [number, number][], bulge: number): THREE.BufferGeometry {
  const cy = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const pos: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const c = pts[(i + 1) % pts.length];
    pos.push(0, cy, cz, 0, a[0], a[1], 0, c[0], c[1]);
  }
  // Merkez noktasını x'e çek
  for (let i = 0; i < pos.length; i += 9) pos[i] = bulge;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------- gemi

/** Gemi modelini kodla, basit geometrilerden kurar. Baş +Z yönündedir. */
export function buildShipModel(spec: ShipModelSpec, faction: Faction): ShipView {
  const look = FACTION_LOOKS[faction];
  const L = spec.length;
  const W = spec.width;
  const s = L / 22;
  const H = L * 0.2;
  const d: Dims = { L, W, H, deckY: H * 0.6, s, rail: 0.55 * s };
  const deckY = d.deckY;

  const b = new GeoBuilder();
  buildHull(b, d, look, spec);

  // Kürek sırası (kadırga, kalyata, baştarda…)
  if (spec.oars) {
    const n = Math.max(6, Math.round(L / 3));
    for (let i = 0; i < n; i++) {
      const t = -0.5 + (i + 0.5) / n;
      const hw = halfWidth(d, t * 0.95);
      const y = sheerAt(d, t * 0.95) - 0.25 * s;
      const z = t * (L / 2) * 0.95;
      for (const side of [-1, 1]) {
        b.beam([side * hw, y, z], [side * (hw + L * 0.2), 0.25, z - L * 0.03], 0.18 * s, WOOD);
      }
    }
  }

  deckPlanks(b, d);
  deckCrew(b, d, Math.max(3, Math.min(12, Math.round(L / 3.5))));

  // Kıç kasarası (tek direklilerde alçak)
  {
    const tq = -0.68;
    const wd = halfWidth(d, tq) * 0.92;
    const base = sheerAt(d, tq);
    const qh = H * (spec.masts >= 2 ? 0.55 : 0.32);
    const len = L * 0.28;
    const zc = tq * (L / 2) + len * 0.1;
    b.put(new THREE.BoxGeometry(wd * 2, qh, len), look.hull, [0, base + qh / 2, zc]);
    b.put(new THREE.BoxGeometry(wd * 2.1, 0.4 * s, len * 1.04), look.trim, [0, base + qh + 0.15 * s, zc]);
    b.put(new THREE.BoxGeometry(wd * 1.9, 0.5 * s, len * 0.94), DECK, [0, base + qh + 0.55 * s, zc]);
    for (const x of [-0.5, 0.5]) {
      b.put(new THREE.BoxGeometry(wd * 0.5, 0.9 * s, 0.2), 0xffe08a, [x * wd, base + qh * 0.55, zc + len / 2 + 0.06]);
    }
    // Dümen kolu
    b.put(new THREE.CylinderGeometry(0.55 * s, 0.55 * s, 0.14, 8), WOOD, [0, base + qh + 1.1 * s, zc - len * 0.1], [Math.PI / 2, 0, 0]);
  }
  // Baş kasarası
  if (spec.masts >= 3) {
    const tq = 0.7;
    const wd = halfWidth(d, tq) * 0.9;
    const base = sheerAt(d, tq);
    const fh = H * 0.3;
    b.put(new THREE.BoxGeometry(wd * 2, fh, L * 0.13), look.hull, [0, base + fh / 2, tq * (L / 2)]);
    b.put(new THREE.BoxGeometry(wd * 2.1, 0.35 * s, L * 0.135), look.trim, [0, base + fh + 0.1 * s, tq * (L / 2)]);
  }

  // Dümen kürek ve fenerler (kıç)
  const sternY = sectionPoint(d, -1, 'k0')[1];
  b.put(new THREE.BoxGeometry(0.5 * s, d.H * 0.55, 1.6 * s), DARK, [0, sternY + d.H * 0.1, -L / 2 - 0.55 * s]);
  for (const x of [-1, 1]) {
    const [px, py] = sectionPoint(d, -0.9, 'r0');
    b.beam([x * px * 0.95, py, -L / 2 + 1.1 * s], [x * px * 0.95, py + 2.4 * s, -L / 2 + 1.1 * s], 0.12 * s, DARK, 4);
    b.put(new THREE.BoxGeometry(0.6 * s, 0.8 * s, 0.6 * s), 0xffd36b, [x * px * 0.95, py + 2.8 * s, -L / 2 + 1.1 * s]);
  }

  // Cıvadra, baş figürü
  const bowY = sheerAt(d, 0.92) + 0.2 * s;
  const tipZ = L * 0.74;
  const tipY = deckY + L * 0.2;
  b.beam([0, bowY, L * 0.4], [0, tipY, tipZ], 0.2 * s, WOOD, 5);
  b.put(new THREE.IcosahedronGeometry(0.5 * s, 0), look.trim, [0, bowY - 0.1 * s, L * 0.485]);

  // Güverte eşyası: fıçılar ve sandıklar
  const barrelGeo = new THREE.CylinderGeometry(0.6 * s, 0.6 * s, 1.2 * s, 7);
  const spots: [number, number][] = [[0.3, 0.12], [-0.35, 0.05], [0.25, -0.22], [-0.3, 0.28]];
  spots.forEach(([ox, oz], i) => {
    b.put(i % 2 ? barrelGeo : new THREE.BoxGeometry(1.2 * s, 1.1 * s, 1.2 * s), i % 2 ? 0x8a5a2b : 0xb07a3a, [ox * W * 0.7, deckY + 0.9 * s, oz * L * 0.5]);
  });

  // Direkler
  const mastZ = spec.masts === 1 ? [L * 0.06] : spec.masts === 2 ? [L * 0.2, -L * 0.14] : [L * 0.27, 0, -L * 0.25];
  const mainIndex = spec.masts === 3 ? 1 : 0;
  const mastHeights = mastZ.map((_, i) => L * (spec.lateen ? (i === mainIndex ? 0.78 : 0.64) : i === mainIndex ? 0.95 : 0.78));
  /** Latin yelkenin seren boyu (direk sayısına göre, yelkenler üst üste binmesin). */
  const lateenSpan = L * (spec.masts === 1 ? 0.5 : spec.masts === 2 ? 0.36 : 0.27);

  const sailMat = new THREE.MeshLambertMaterial({
    map: sailTexture(faction, faction === 'player'),
    emissive: look.sail,
    emissiveIntensity: 0.22,
    side: THREE.DoubleSide,
    flatShading: true,
    alphaTest: 0.5, // yırtık yelken dokusundaki delikler
  });
  const sails: THREE.Mesh[] = [];
  const sailPivots: THREE.Group[] = [];
  const jibs: THREE.Mesh[] = [];
  const tilt = new THREE.Group();
  const lateenSails: [[number, number], [number, number], [number, number], number][] = [];

  mastZ.forEach((z, i) => {
    const mh = mastHeights[i];
    b.beam([0, deckY - 1.2 * s, z], [0, deckY + mh, z], 0.3 * s, WOOD, 6);
    b.put(new THREE.IcosahedronGeometry(0.42 * s, 0), look.trim, [0, deckY + mh + 0.2 * s, z]);
    // Gabya kovanı
    b.put(new THREE.CylinderGeometry(0.95 * s, 0.75 * s, 0.4 * s, 7), DARK, [0, deckY + mh * 0.6 - 0.1 * s, z]);

    const pivot = new THREE.Group();
    pivot.position.set(0, deckY, z);
    const course = { top: mh * 0.58, w: W * 1.95, h: mh * 0.4 };
    const topsl = { top: mh * 0.94, w: W * 1.5, h: mh * 0.3 };
    const layout = spec.lateen ? [] : spec.masts >= 3 && i === mainIndex ? [course, { top: mh * 0.82, w: W * 1.7, h: mh * 0.28 }, { top: mh * 0.97, w: W * 1.25, h: mh * 0.17 }] : [course, topsl];
    if (spec.lateen) {
      // Eğik seren: önde alçak, arkada yüksek; üçgen yelken rüzgâra göre bir yana şişer
      const sp = lateenSpan * (i === mainIndex ? 1.15 : 1);
      const tack: [number, number] = [deckY + mh * 0.16, z + sp * 0.56];
      const peak: [number, number] = [deckY + mh * 1.04, z - sp * 0.5];
      const clew: [number, number] = [deckY + mh * 0.13, z - sp * 0.36];
      b.beam([0, tack[0] - 0.4 * s, tack[1] + sp * 0.08], [0, peak[0] + 0.5 * s, peak[1] - sp * 0.05], 0.15 * s, WOOD, 5);
      lateenSails.push([tack, peak, clew, sp]);
    }
    const yards = new GeoBuilder();
    layout.forEach((sl, k) => {
      yards.beam([-sl.w * 0.53, sl.top, 0], [sl.w * 0.53, sl.top, 0], 0.16 * s, WOOD, 5);
      const sail = new THREE.Mesh(squareSail(sl.w, sl.h), sailMat);
      sail.position.set(0, sl.top, 0.3 * s);
      sail.castShadow = true;
      pivot.add(sail);
      sails.push(sail);
      void k;
    });
    if (layout.length > 0) pivot.add(yards.build());
    tilt.add(pivot);
    sailPivots.push(pivot);

    // Çarmıklar: küpeşteden direğe
    const [sx, sy] = sectionPoint(d, z / (L / 2), 'r0');
    for (const side of [-1, 1]) {
      for (const dz of [-0.05, 0.05]) {
        b.beam([side * sx, sy, z + dz * L], [0, deckY + mh * 0.58, z], 0.07 * s, ROPE, 3);
      }
    }
  });

  // Babalar: direk başlarını birbirine ve baş/kıça bağlar
  const topOf = (i: number): Vec3 => [0, deckY + mastHeights[i], mastZ[i]];
  b.beam(topOf(0), [0, tipY, tipZ], 0.08 * s, ROPE, 3);
  for (let i = 0; i < mastZ.length - 1; i++) b.beam(topOf(i), [0, deckY + mastHeights[i + 1] * 0.8, mastZ[i + 1]], 0.07 * s, ROPE, 3);
  const last = mastZ.length - 1;
  b.beam(topOf(last), [0, sheerAt(d, -0.95) + d.rail, -L * 0.47], 0.07 * s, ROPE, 3);

  // Flok (ve büyük gemilerde ikinci flok), kıç yelkeni
  const f0 = mastZ[0];
  const addJib = (pts: [number, number][], size: number) => {
    const m = new THREE.Mesh(foreAftSail(pts, size * 0.14), sailMat);
    m.castShadow = true;
    tilt.add(m);
    jibs.push(m);
  };
  for (const [tack, peak, clew, sp] of lateenSails) addJib([tack, peak, clew], sp * 0.9);
  if (!spec.lateen) addJib([[tipY, tipZ], [deckY + mastHeights[0] * 0.9, f0 + 0.2 * s], [deckY + mastHeights[0] * 0.3, f0 + L * 0.07]], L * 0.3);
  if (spec.masts >= 2 && !spec.lateen) {
    addJib([[deckY + L * 0.09, L * 0.5], [deckY + mastHeights[0] * 0.62, f0 + 0.2 * s], [deckY + mastHeights[0] * 0.16, f0 + L * 0.05]], L * 0.22);
    const mh = mastHeights[last];
    const zl = mastZ[last];
    addJib(
      [[deckY + mh * 0.66, zl - 0.2 * s], [deckY + mh * 0.5, zl - L * 0.18], [deckY + mh * 0.17, zl - L * 0.21], [deckY + mh * 0.15, zl - 0.2 * s]],
      L * 0.22,
    );
  }

  // Bayrak: ana direğin tepesinde, rüzgâr yönüne savrulur
  const flagMat = new THREE.MeshLambertMaterial({
    color: faction === 'player' ? 0xffffff : look.flag,
    map: faction === 'player' ? flagTexture() : null,
    emissive: faction === 'player' ? 0x222222 : look.flag,
    emissiveIntensity: 0.25,
    side: THREE.DoubleSide,
  });
  const fl = L * 0.22;
  const fh = L * 0.13;
  const flagGeo = new THREE.PlaneGeometry(fl, fh, 4, 1);
  flagGeo.rotateY(-Math.PI / 2);
  flagGeo.translate(0, 0, fl / 2);
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.castShadow = true;
  const flagPivot = new THREE.Group();
  flagPivot.position.set(0, deckY + mastHeights[mainIndex] + fh * 0.55, mastZ[mainIndex]);
  flagPivot.add(flag);
  tilt.add(flagPivot);

  const body = b.build(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }));
  tilt.add(body);

  const root = new THREE.Group();
  root.add(tilt);

  return {
    root,
    tilt,
    sails,
    sailPivots,
    jibs,
    flagPivot,
    flagMat,
    deckY,
    setTorn(level) {
      sailMat.map = sailTexture(faction, faction === 'player', level);
    },
    dispose() {
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
        }
      });
    },
  };
}

export interface BroadsideGuide {
  group: THREE.Group;
  port: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  starboard: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
}

/** Oyuncu gemisinin iki yanında borda menzilini gösteren soluk yelpaze. */
export function buildBroadsideGuide(range: number, fanDeg: number, width: number): BroadsideGuide {
  const fan = (fanDeg * Math.PI) / 180;
  const make = (center: number) => {
    const geo = new THREE.RingGeometry(width * 0.5 + 6, range, 12, 1, center - fan / 2, fan);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 2.4;
    m.renderOrder = 2;
    return m;
  };
  // Düzleme yatırınca halka açısı φ → (cos φ, 0, -sin φ). İskele = +X (φ=0), sancak = -X (φ=π)
  const port = make(0);
  const starboard = make(Math.PI);
  const group = new THREE.Group();
  group.add(port, starboard);
  return { group, port, starboard };
}
