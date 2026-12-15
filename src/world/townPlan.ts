import type { IslandDef } from '../data/islands';
import { coastDist } from './land';

/** Şehrin büyüklüğü ve yeri. Three.js'ten bağımsızdır: kale isabet alanı ve kasaba kurulumu aynı planı kullanır. */

export type TownSize = 'city' | 'large' | 'town' | 'village';

/** Dönemin büyük liman şehirleri: yüzlerce ev, sur, kale, fener. */
const CITIES = new Set([
  'istanbul', 'cezayir', 'venedik', 'tunus', 'iskenderiye', 'napoli', 'cenova', 'marsilya', 'barselona', 'lizbon',
  'palermo', 'izmir', 'selanik', 'valensiya', 'trablus', 'ostia', 'malta', 'rodos', 'kandiye', 'beyrut',
]);

export function townSize(def: IslandDef): TownSize {
  if (CITIES.has(def.id)) return 'city';
  if (def.services.shipyard) return 'large';
  if (def.services.market) return 'town';
  return 'village';
}

/** Evlerin yayıldığı yarıçap (birim). */
export const TOWN_RADIUS: Record<TownSize, number> = { city: 280, large: 205, town: 140, village: 85 };

const centers = new Map<string, { x: number; z: number }>();

/**
 * Şehir merkezi: demirleme noktasından karaya doğru yürünür, kıyının biraz gerisine kurulur.
 * Dar bir dilse ilk kara parçasının en geniş noktasında kalır, öteki kıyıya geçmez.
 */
export function townCenter(def: IslandDef): { x: number; z: number } {
  const hit = centers.get(def.id);
  if (hit) return hit;
  let cx = def.townX;
  let cz = def.townZ;
  const dx = def.townX - def.x;
  const dz = def.townZ - def.z;
  const len = Math.hypot(dx, dz) || 1;
  const inland = 40 + TOWN_RADIUS[townSize(def)] * 0.3;
  let best = -Infinity;
  let onLand = false;
  for (let t = 0; t < len + 600; t += 8) {
    const x = def.x + (dx / len) * t;
    const z = def.z + (dz / len) * t;
    const cd = coastDist(x, z);
    if (cd > 0) onLand = true;
    else if (onLand && cd < -10) break;
    if (onLand && cd > best) {
      best = cd;
      cx = x;
      cz = z;
    }
    if (cd >= inland) break;
  }
  const c = { x: cx, z: cz };
  centers.set(def.id, c);
  return c;
}
