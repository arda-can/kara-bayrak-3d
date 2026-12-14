import { CONFIG, HALF_H, HALF_W } from '../data/config';
import { coastDist, nearestSea, seaLineClear, seaward } from '../world/land';
import type { IslandDef } from '../data/islands';
import { clamp, dist } from '../logic/mathx';
import { randRange, type Rng } from '../logic/rng';

/** Büyüyen dünyadaki hedef gemi sayısı; oyuncu ilerledikçe üst sınıra çıkar. */
export function desiredEnemyCount(plundered: number): number {
  const s = CONFIG.spawn;
  return clamp(s.minEnemies + Math.floor(plundered / s.plunderPerExtraEnemy), s.minEnemies, s.maxEnemies);
}

/** Donanma gemisi doğma olasılığı: ilerledikçe yavaşça artar. */
export function navyChance(plundered: number): number {
  const s = CONFIG.spawn;
  return Math.min(s.navyChanceMax, s.navyChanceBase + plundered * s.navyChancePerPlunder);
}

/** Nokta denizde ve kıyıdan en az margin kadar açıkta mı? (Akdeniz kara alanı.) */
export function isClearOfIslands(_islands: readonly IslandDef[], x: number, z: number, margin: number): boolean {
  return coastDist(x, z) < -margin;
}

export interface SpawnPoint {
  x: number;
  z: number;
  heading: number;
}

export interface SpawnOptions {
  maxPlayerDist?: number;
  occupied?: readonly { x: number; z: number }[];
}

/**
 * Oyuncunun çevresinde (min..max halkasında), denizde, kıyıdan ve diğer gemilerden açık
 * bir doğma noktası seçer. Uygun nokta bulunamazsa null. Yön açık denize doğrudur.
 */
export function pickSpawnPoint(
  rng: Rng,
  _islands: readonly IslandDef[],
  px: number,
  pz: number,
  minPlayerDist: number = CONFIG.spawn.minPlayerDist,
  tries = 40,
  options: SpawnOptions = {},
): SpawnPoint | null {
  const maxD = Math.min(options.maxPlayerDist ?? 5000, 5000);
  if (maxD <= minPlayerDist) return null;
  const bx = HALF_W - CONFIG.world.borderZone;
  const bz = HALF_H - CONFIG.world.borderZone;
  for (let n = 0; n < tries; n++) {
    const a = randRange(rng, -Math.PI, Math.PI);
    // Alan eşit dağılsın: yarıçapın karesi düzgün
    const r = Math.sqrt(randRange(rng, minPlayerDist * minPlayerDist, maxD * maxD));
    const x = px + Math.sin(a) * r;
    const z = pz + Math.cos(a) * r;
    if (Math.abs(x) > bx || Math.abs(z) > bz) continue;
    if (coastDist(x, z) > -70) continue;
    if (options.occupied?.some((p) => dist(p.x, p.z, x, z) < CONFIG.spawn.shipSpacing)) continue;
    const n2 = seaward(x, z);
    const heading = Math.atan2(n2.x, n2.z) + randRange(rng, -1.2, 1.2);
    return { x, z, heading };
  }
  return null;
}

/** Dolaşan gemi için bir sonraki hedef: düz çizgiyle denizden ulaşılabilen açık bir nokta. */
export function pickWaypoint(rng: Rng, _islands: readonly IslandDef[], x: number, z: number): { x: number; z: number } {
  const bx = HALF_W - CONFIG.world.borderZone - 100;
  const bz = HALF_H - CONFIG.world.borderZone - 100;
  for (let n = 0; n < 30; n++) {
    const a = randRange(rng, -Math.PI, Math.PI);
    const r = randRange(rng, 350, 1400);
    const wx = x + Math.sin(a) * r;
    const wz = z + Math.cos(a) * r;
    if (Math.abs(wx) > bx || Math.abs(wz) > bz) continue;
    if (coastDist(wx, wz) > -100) continue;
    if (!seaLineClear(x, z, wx, wz, 40)) continue;
    return { x: wx, z: wz };
  }
  // Bulunamazsa açık denize doğru
  const n2 = seaward(x, z);
  return nearestSea(x + n2.x * 300, z + n2.z * 300, 60);
}
