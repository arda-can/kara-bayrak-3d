import { CONFIG } from '../data/config';
import { SHIPS } from '../data/ships';
import type { ShipId } from '../data/types';
import { DEG, moveToward, wrapAngle } from '../logic/mathx';
import { applyWorldBounds, stepKinematics, type Kinematics } from '../logic/sailing';
import { GEO, GRID_H, GRID_W, HALF_H, HALF_W, xToLon, zToLat } from '../world/geo';
import { coastDist, collideShip, resolveLandCollision, seaLineClear } from '../world/land';

/**
 * Seyir denetimi (test ve analiz için): limandan limana gövdenin sığdığı sudan en kısa yol ve o yolu
 * iyi bir oyuncu gibi izleyen gemi. Kara yüzünden 8 sn ilerleyemeyen gemi "takıldı" sayılır.
 * 'eski' kip, 2026-12-15 öncesi çarpışmayı (tek çember, temasta hız 5) karşılaştırma için taklit eder.
 */

const DT = 1 / 30;
const C = GEO.cell;

/** Izgara üzerinde 8 komşulu en kısa yol (gövdenin sığdığı su). */
export function seaRoute(a: { x: number; z: number }, b: { x: number; z: number }, clear: number): { x: number; z: number }[] | null {
  const gx = (x: number) => Math.round((x + HALF_W) / C - 0.5);
  const gz = (z: number) => Math.round((z + HALF_H) / C - 0.5);
  const wx = (i: number) => (i + 0.5) * C - HALF_W;
  const wz = (j: number) => (j + 0.5) * C - HALF_H;
  const [ax, az, bx, bz] = [gx(a.x), gz(a.z), gx(b.x), gz(b.z)];
  const pad = 110;
  const x0 = Math.max(0, Math.min(ax, bx) - pad);
  const x1 = Math.min(GRID_W - 1, Math.max(ax, bx) + pad);
  const z0 = Math.max(0, Math.min(az, bz) - pad);
  const z1 = Math.min(GRID_H - 1, Math.max(az, bz) + pad);
  const W = x1 - x0 + 1;
  const H = z1 - z0 + 1;
  const dist = new Float32Array(W * H).fill(Infinity);
  const prev = new Int32Array(W * H).fill(-1);
  const ok = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) ok[j * W + i] = coastDist(wx(i + x0), wz(j + z0)) < -clear ? 1 : 0;
  const idx = (i: number, j: number) => (j - z0) * W + (i - x0);
  const s = idx(ax, az);
  const t = idx(bx, bz);
  ok[s] = ok[t] = 1;
  // Dijkstra (ikili yığın yerine basit kova kuyruğu: maliyetler 1 ve √2)
  const open: number[] = [s];
  dist[s] = 0;
  const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  let head = 0;
  while (head < open.length) {
    const c = open[head++];
    if (c === t) break;
    const ci = c % W;
    const cj = (c - ci) / W;
    for (const [di, dj, w] of nb) {
      const ni = ci + di;
      const nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const n = nj * W + ni;
      if (!ok[n]) continue;
      const nd = dist[c] + w;
      if (nd < dist[n] - 1e-6) {
        dist[n] = nd;
        prev[n] = c;
        open.push(n);
      }
    }
  }
  if (!Number.isFinite(dist[t])) return null;
  const path: { x: number; z: number }[] = [];
  for (let c = t; c !== -1; c = prev[c]) path.push({ x: wx((c % W) + x0), z: wz(Math.floor(c / W) + z0) });
  return path.reverse();
}

export interface Stall {
  at: string;
  sec: number;
}

export function sailRoute(id: ShipId, path: { x: number; z: number }[], wind: number, mode: 'eski' | 'yeni' = 'yeni'): { time: number; stalls: Stall[]; done: boolean } {
  const s = SHIPS[id];
  const h = { maxSpeed: s.maxSpeed, turnRate: s.turnRateDeg * DEG, windFloor: s.oars ? CONFIG.wind.oarFloor : 0 };
  const k: Kinematics = { x: path[0].x, z: path[0].z, heading: Math.atan2(path[3].x - path[0].x, path[3].z - path[0].z), speed: s.maxSpeed * 0.5, sail: 2 };
  let rudder = 0;
  let wp = 0;
  const end = path[path.length - 1];
  const stalls: Stall[] = [];
  let lastProgress = 0;
  let best = 0;
  let stallStart = -1;
  const limit = (path.length * C) / (s.maxSpeed * 0.3) + 60;
  const margin = s.width * 0.6 + 2;
  let t = 0;
  for (; t < limit; t += DT) {
    // Rotada en yakın noktadan ileriye bak: görülebilen en uzak nokta (en fazla 30 hücre)
    let near = wp;
    let nd = Infinity;
    for (let i = wp; i < Math.min(path.length, wp + 40); i++) {
      const d = Math.hypot(path[i].x - k.x, path[i].z - k.z);
      if (d < nd) {
        nd = d;
        near = i;
      }
    }
    wp = near;
    let aim = Math.min(path.length - 1, wp + 2);
    for (let i = Math.min(path.length - 1, wp + 30); i > wp + 2; i -= 2) {
      if (seaLineClear(k.x, k.z, path[i].x, path[i].z, margin, 12)) {
        aim = i;
        break;
      }
    }
    const want = Math.atan2(path[aim].x - k.x, path[aim].z - k.z);
    const err = wrapAngle(want - k.heading);
    const target = Math.max(-1, Math.min(1, err * 2.5));
    rudder = moveToward(rudder, target, CONFIG.sailing.rudderRate * DT);
    stepKinematics(k, rudder, h, wind, DT);
    applyWorldBounds(k, DT);
    if (mode === 'eski') {
      if (resolveLandCollision(k, s.length * 0.32)) k.speed = Math.min(k.speed, 5);
    } else collideShip(k, s.length, s.width, s.maxSpeed, DT);
    if (wp > best) {
      best = wp;
      lastProgress = t;
      if (stallStart >= 0) {
        stalls[stalls.length - 1].sec = t - stallStart;
        stallStart = -1;
      }
    }
    if (stallStart < 0 && t - lastProgress > 8) {
      stallStart = lastProgress;
      stalls.push({ at: `${zToLat(k.z).toFixed(2)}K ${xToLon(k.x).toFixed(2)}D`, sec: -1 });
    }
    if (Math.hypot(end.x - k.x, end.z - k.z) < s.length) return { time: t, stalls, done: true };
  }
  return { time: t, stalls, done: false };
}

