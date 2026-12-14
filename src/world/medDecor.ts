import * as THREE from 'three';
import { randRange, type Rng } from '../logic/rng';
import type { GeoBuilder } from '../render/geoBuilder';
import { shade } from './decor';

/** Akdeniz bitkileri ve yapıları: yumuşak, toparlak hatlı alçak poli parçalar. */

const g = {
  trunk: new THREE.CylinderGeometry(0.35, 0.6, 1, 5),
  blob: new THREE.IcosahedronGeometry(1, 1),
  cone: new THREE.ConeGeometry(1, 1, 7),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 10),
  dome: new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  cone4: new THREE.ConeGeometry(1, 1, 4),
};

export const MED = {
  trunk: 0x6b4f33,
  olive: 0x8a9a5b,
  cypress: 0x2f5a35,
  pine: 0x4f7d3c,
  palm: 0x5c9a3a,
  stone: 0xc9bfa8,
  darkStone: 0x8b8478,
};

/** Servi: ince, uzun, koyu yeşil. */
export function cypress(b: GeoBuilder, rng: Rng, x: number, y: number, z: number, s = 1): void {
  const h = randRange(rng, 10, 15) * s;
  b.put(g.trunk, MED.trunk, [x, y + 1, z], [0, 0, 0], [0.8 * s, 2, 0.8 * s]);
  b.put(g.blob, MED.cypress, [x, y + h * 0.5 + 1, z], [0, rng() * 3, 0], [1.6 * s, h * 0.5, 1.6 * s]);
}

/** Zeytin: kısa gövde, grimsi yeşil yuvarlak taç. */
export function olive(b: GeoBuilder, rng: Rng, x: number, y: number, z: number, s = 1): void {
  const h = randRange(rng, 2.5, 3.5) * s;
  b.put(g.trunk, MED.trunk, [x, y + h / 2, z], [0, 0, (rng() - 0.5) * 0.3], [1.1 * s, h, 1.1 * s]);
  const r = randRange(rng, 2.8, 3.8) * s;
  b.put(g.blob, MED.olive, [x, y + h + r * 0.5, z], [rng(), rng(), 0], [r, r * 0.7, r]);
  b.put(g.blob, shade(MED.olive, 1.1), [x + r * 0.45, y + h + r * 0.75, z - r * 0.3], [rng(), rng(), 0], [r * 0.6, r * 0.5, r * 0.6]);
}

/** Fıstık çamı: uzun çıplak gövde, şemsiye gibi yassı taç. */
export function umbrellaPine(b: GeoBuilder, rng: Rng, x: number, y: number, z: number, s = 1): void {
  const h = randRange(rng, 8, 11) * s;
  b.put(g.trunk, MED.trunk, [x, y + h / 2, z], [0, 0, (rng() - 0.5) * 0.15], [0.9 * s, h, 0.9 * s]);
  const r = randRange(rng, 4.5, 6) * s;
  b.put(g.blob, MED.pine, [x, y + h + 0.8, z], [0, rng() * 3, 0], [r, r * 0.38, r]);
}

/** Hurma: kıyıda, güney sahillerinde. */
export function datePalm(b: GeoBuilder, rng: Rng, x: number, y: number, z: number, s = 1): void {
  const h = randRange(rng, 8, 12) * s;
  b.put(g.trunk, 0x8a6a44, [x, y + h / 2, z], [0, 0, (rng() - 0.5) * 0.2], [0.7 * s, h, 0.7 * s]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng();
    b.put(g.cone4, MED.palm, [x + Math.sin(a) * 2 * s, y + h - 0.6, z + Math.cos(a) * 2 * s], [Math.cos(a) * 1.1, a, -Math.sin(a) * 1.1], [0.9 * s, 4.5 * s, 0.25 * s]);
  }
}

/** Yuvarlatılmış kaya. */
export function boulder(b: GeoBuilder, rng: Rng, x: number, y: number, z: number, r: number, color = MED.stone): void {
  b.put(g.blob, color, [x, y + r * 0.2, z], [rng() * 3, rng() * 3, 0], [r, r * randRange(rng, 0.55, 0.85), r * randRange(rng, 0.8, 1.1)]);
}

// ---------------------------------------------------------------- yapılar

/** Kırma çatılı ev (İtalyan / İber / Rum). */
export function roofHouse(b: GeoBuilder, rng: Rng, x: number, y: number, z: number, yaw: number, wall: number, roof: number, s = 1): void {
  const w = randRange(rng, 6, 9) * s;
  const d = randRange(rng, 5.5, 7.5) * s;
  const h = randRange(rng, 4.5, 7) * s * (rng() < 0.25 ? 1.5 : 1);
  b.put(g.box, MED.darkStone, [x, y - 1.5, z], [0, yaw, 0], [w + 0.4, 3.4, d + 0.4]);
  b.put(g.box, wall, [x, y + h / 2, z], [0, yaw, 0], [w, h, d]);
  b.put(g.cone4, roof, [x, y + h + 1.2, z], [0, yaw + Math.PI / 4, 0], [Math.max(w, d) * 0.74, 2.6 * s, Math.max(w, d) * 0.74]);
  // Pencere
  b.put(g.box, 0x4a3a2a, [x + Math.sin(yaw) * (d / 2 + 0.05), y + h * 0.6, z + Math.cos(yaw) * (d / 2 + 0.05)], [0, yaw, 0], [1.1 * s, 1.3 * s, 0.2]);
}

/** Düz damlı ev (Mağrip / Osmanlı kıyıları). */
export function flatHouse(b: GeoBuilder, rng: Rng, x: number, y: number, z: number, yaw: number, wall: number, s = 1): void {
  const w = randRange(rng, 6, 9) * s;
  const d = randRange(rng, 6, 9) * s;
  const h = randRange(rng, 4, 6.5) * s;
  b.put(g.box, MED.darkStone, [x, y - 1.5, z], [0, yaw, 0], [w + 0.4, 3.4, d + 0.4]);
  b.put(g.box, wall, [x, y + h / 2, z], [0, yaw, 0], [w, h, d]);
  b.put(g.box, shade(wall, 0.92), [x, y + h + 0.3, z], [0, yaw, 0], [w + 0.3, 0.6, d + 0.3]);
  b.put(g.box, 0x3a3a3a, [x + Math.sin(yaw) * (d / 2 + 0.05), y + 1.4, z + Math.cos(yaw) * (d / 2 + 0.05)], [0, yaw, 0], [1.3 * s, 2.4 * s, 0.2]);
}

/** Cami: küp gövde, kubbe, minare. */
export function mosque(b: GeoBuilder, x: number, y: number, z: number, s = 1, wall = 0xf1ead8, dome = 0x8e9aa5): void {
  const w = 14 * s;
  b.put(g.box, MED.darkStone, [x, y - 1.5, z], [0, 0, 0], [w + 1, 3.4, w + 1]);
  b.put(g.box, wall, [x, y + 4.5 * s, z], [0, 0, 0], [w, 9 * s, w]);
  b.put(g.cyl, wall, [x, y + 9.6 * s, z], [0, 0, 0], [5.6 * s, 1.4 * s, 5.6 * s]);
  b.put(g.dome, dome, [x, y + 10.2 * s, z], [0, 0, 0], [5.6 * s, 5 * s, 5.6 * s]);
  const mx = x + w * 0.62;
  const mz = z - w * 0.62;
  b.put(g.cyl, wall, [mx, y + 11 * s, mz], [0, 0, 0], [1.1 * s, 22 * s, 1.1 * s]);
  b.put(g.cyl, shade(wall, 0.9), [mx, y + 17 * s, mz], [0, 0, 0], [1.6 * s, 0.8 * s, 1.6 * s]);
  b.put(g.cone, dome, [mx, y + 24 * s, mz], [0, 0, 0], [1.2 * s, 4 * s, 1.2 * s]);
}

/** Kare minare (Mağrip). */
export function squareMinaret(b: GeoBuilder, x: number, y: number, z: number, s = 1, wall = 0xe9dcc0): void {
  b.put(g.box, wall, [x, y + 9 * s, z], [0, 0, 0], [3.6 * s, 18 * s, 3.6 * s]);
  b.put(g.box, shade(wall, 0.9), [x, y + 19 * s, z], [0, 0, 0], [2.4 * s, 3 * s, 2.4 * s]);
  b.put(g.dome, 0x3f7f5a, [x, y + 20.5 * s, z], [0, 0, 0], [1.2 * s, 1.4 * s, 1.2 * s]);
}

/** Çan kulesi (İtalyan/İber kilisesi) ve yanında kilise gövdesi. */
export function church(b: GeoBuilder, x: number, y: number, z: number, yaw: number, s = 1, wall = 0xe8d6b0, roof = 0xa8492b): void {
  b.put(g.box, MED.darkStone, [x, y - 1.5, z], [0, yaw, 0], [9 * s, 3.4, 18 * s]);
  b.put(g.box, wall, [x, y + 5 * s, z], [0, yaw, 0], [8.5 * s, 10 * s, 17 * s]);
  // Beşik çatı: uzun ekseni boyunca 45° döndürülmüş kutu
  b.put(g.box, roof, [x, y + 10 * s, z], [0, yaw, Math.PI / 4], [6.2 * s, 6.2 * s, 17.4 * s]);
  const tx = x + Math.cos(yaw) * 7 * s;
  const tz = z - Math.sin(yaw) * 7 * s;
  b.put(g.box, wall, [tx, y + 10 * s, tz], [0, yaw, 0], [4.2 * s, 20 * s, 4.2 * s]);
  b.put(g.box, 0x3a2e24, [tx, y + 17 * s, tz], [0, yaw, 0], [4.3 * s, 2 * s, 1.4 * s]);
  b.put(g.cone4, roof, [tx, y + 22 * s, tz], [0, yaw + Math.PI / 4, 0], [3.4 * s, 4 * s, 3.4 * s]);
}

/** Yuvarlak kale burcu. */
export function bastion(b: GeoBuilder, x: number, y: number, z: number, r: number, h: number, color = MED.stone): void {
  b.put(g.cyl, shade(color, 0.85), [x, y + h / 2 - 2, z], [0, 0, 0], [r * 1.1, h + 4, r * 1.1]);
  b.put(g.cyl, color, [x, y + h + 0.6, z], [0, 0, 0], [r * 1.2, 1.4, r * 1.2]);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    b.put(g.box, color, [x + Math.sin(a) * r * 1.1, y + h + 1.9, z + Math.cos(a) * r * 1.1], [0, a, 0], [1.6, 1.4, 1.2]);
  }
}

/** Sur duvarı. */
export function rampart(b: GeoBuilder, ax: number, ay: number, az: number, bx: number, by: number, bz: number, h: number, color = MED.stone): void {
  const len = Math.hypot(bx - ax, bz - az);
  const yaw = Math.atan2(bx - ax, bz - az);
  const y = Math.min(ay, by);
  b.put(g.box, color, [(ax + bx) / 2, y + h / 2 - 2, (az + bz) / 2], [0, yaw, 0], [2.6, h + 4 + Math.abs(ay - by), len]);
  const n = Math.max(2, Math.floor(len / 3.6));
  for (let i = 0; i < n; i += 2) {
    const t = (i + 0.5) / n;
    b.put(g.box, color, [ax + (bx - ax) * t, Math.max(ay, by) + h - 1 + 0.6, az + (bz - az) * t], [0, yaw, 0], [2.8, 1.2, 1.6]);
  }
}

/** İskele: a (kıyı) → b (deniz). */
export function pier(b: GeoBuilder, ax: number, az: number, bx: number, bz: number): void {
  const len = Math.hypot(bx - ax, bz - az);
  const yaw = Math.atan2(bx - ax, bz - az);
  b.put(g.box, 0x9b7a4d, [(ax + bx) / 2, 2.4, (az + bz) / 2], [0, yaw, 0], [6, 0.7, len]);
  for (let i = 0; i <= Math.floor(len / 8); i++) {
    const t = i / Math.max(1, Math.floor(len / 8));
    for (const side of [-1, 1]) {
      const px = ax + (bx - ax) * t + Math.cos(yaw) * 3 * side;
      const pz = az + (bz - az) * t - Math.sin(yaw) * 3 * side;
      b.put(g.cyl, 0x5c4326, [px, -0.6, pz], [0, 0, 0], [0.4, 6, 0.4]);
    }
  }
}

/** Bayrak direği. */
export function banner(b: GeoBuilder, x: number, y: number, z: number, h: number, color: number): void {
  b.put(g.cyl, 0xd9d2bf, [x, y + h / 2, z], [0, 0, 0], [0.18, h, 0.18]);
  b.put(g.box, color, [x + 1.5, y + h - 1, z], [0, 0, 0], [3, 1.8, 0.12]);
}

/** Yel değirmeni (Rum adaları). */
export function windmill(b: GeoBuilder, rng: Rng, x: number, y: number, z: number): void {
  b.put(g.cyl, 0xf4f0e6, [x, y + 4, z], [0, 0, 0], [3, 8, 3]);
  b.put(g.cone, 0x8a5a3a, [x, y + 9.5, z], [0, 0, 0], [3.3, 3, 3.3]);
  const a0 = rng() * Math.PI;
  for (let i = 0; i < 4; i++) {
    const a = a0 + (i * Math.PI) / 2;
    b.put(g.box, 0xe8e0cc, [x + 3.4, y + 8 + Math.sin(a) * 3, z + Math.cos(a) * 3], [a, 0, 0], [0.2, 6, 1.4]);
  }
}
