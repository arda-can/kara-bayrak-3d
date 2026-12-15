import { CONFIG, HALF_H, HALF_W } from '../data/config';
import { clamp, wrapAngle } from './mathx';
import { windMultiplier } from './wind';

/** Yön kuralı: ileri = (sin heading, cos heading). heading artınca gemi iskeleye (sola) döner. */
export interface Kinematics {
  x: number;
  z: number;
  heading: number;
  speed: number;
  /** Yelken kademesi: 0 dur, 1 yarım, 2 tam. */
  sail: number;
  /** Karaya değdikten sonra kalan süre (sn): bu sürede gemi dururken de güçlü döner. */
  aground?: number;
  /** Kıyıda sıkışma sayacı ve kurtarma (bkz. world/land.ts collideShip). */
  stuckT?: number;
  free?: boolean;
}

export interface Handling {
  maxSpeed: number;
  /** rad/sn */
  turnRate: number;
  /** Rüzgâr çarpanının alt sınırı (kürekli gemiler: kürekçiler). */
  windFloor?: number;
}

export const MAX_SAIL = CONFIG.sailing.sailFactors.length - 1;

export function changeSail(level: number, delta: number): number {
  return clamp(Math.round(level + delta), 0, MAX_SAIL);
}

export function targetSpeed(k: Kinematics, h: Handling, windDir: number, mult = 1): number {
  const sailFactor = CONFIG.sailing.sailFactors[clamp(k.sail, 0, MAX_SAIL)];
  return h.maxSpeed * sailFactor * Math.max(windMultiplier(k.heading, windDir), h.windFloor ?? 0) * mult;
}

/** Bir fizik adımı: hız hedefe yaklaşır, dümen yönü çevirir, gemi ilerler. */
export function stepKinematics(
  k: Kinematics,
  rudder: number,
  h: Handling,
  windDir: number,
  dt: number,
  mult = 1,
): void {
  const target = targetSpeed(k, h, windDir, mult);
  if (k.speed < target) {
    k.speed = Math.min(target, k.speed + (h.maxSpeed / CONFIG.sailing.accelTime) * dt);
  } else {
    k.speed = Math.max(target, k.speed - (h.maxSpeed / CONFIG.sailing.decelTime) * dt);
  }

  const min = k.aground ? CONFIG.sailing.groundTurnFactor : CONFIG.sailing.minTurnFactor;
  if (k.aground) k.aground = Math.max(0, k.aground - dt);
  const speedFrac = h.maxSpeed > 0 ? clamp(k.speed / (h.maxSpeed * 0.5), 0, 1) : 0;
  const turnFactor = min + (1 - min) * speedFrac;
  k.heading = wrapAngle(k.heading + clamp(rudder, -1, 1) * h.turnRate * turnFactor * dt);

  k.x += Math.sin(k.heading) * k.speed * dt;
  k.z += Math.cos(k.heading) * k.speed * dt;
}

/**
 * Harita sınırı: kenar bölgesinde akıntı merkeze doğru iter, sınırın dışına çıkılamaz.
 * Dönen değer 0..1: sınır bölgesinin ne kadar içinde olunduğu (sis yoğunluğu için).
 */
export function applyWorldBounds(k: { x: number; z: number }, dt: number): number {
  const zone = CONFIG.world.borderZone;
  let depth = 0;
  for (const axis of ['x', 'z'] as const) {
    const half = axis === 'x' ? HALF_W : HALF_H;
    const inner = half - zone;
    const v = k[axis];
    const over = Math.abs(v) - inner;
    if (over > 0) {
      const f = clamp(over / zone, 0, 1);
      depth = Math.max(depth, f);
      k[axis] = clamp(v - Math.sign(v) * CONFIG.world.borderPush * f * dt, -half, half);
    }
  }
  return depth;
}

/** Daire engelden (ada) dışarı iter. Çarpışma olduysa true. */
export function resolveCircleCollision(
  k: { x: number; z: number; speed?: number },
  cx: number,
  cz: number,
  radius: number,
): boolean {
  const dx = k.x - cx;
  const dz = k.z - cz;
  const d = Math.hypot(dx, dz);
  if (d >= radius) return false;
  if (d < 1e-6) {
    k.x = cx + radius;
    return true;
  }
  k.x = cx + (dx / d) * radius;
  k.z = cz + (dz / d) * radius;
  return true;
}
