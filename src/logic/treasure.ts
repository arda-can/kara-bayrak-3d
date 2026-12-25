import { ISLANDS, type IslandDef } from '../data/islands';
import { TREASURE_RELICS, type RelicId } from '../data/relics';
import { BEACH_W, coastDist, nearestSea, rawSdf, seaward } from '../world/land';
import { GEO, GRID_H, GRID_W, HALF_H, HALF_W, xToLon, zToLat } from '../world/geo';
import { namLevel } from './crew';
import type { Loot } from './loot';
import { dist } from './mathx';
import type { PlayerState } from './player';
import { pick, randInt, randRange, type Rng } from './rng';

/** Hazine haritaları: yağmada bulunan 3 parça birleşince ıssız bir koyda gömülü hazine işaretlenir. */

export const MAP_PIECES = 3;

export interface Treasure {
  /** Kumsaldaki çarpı işareti (karada). */
  x: number;
  z: number;
  /** Demirlenecek nokta (denizde). */
  sx: number;
  sz: number;
  hint: string;
}

/** Haritanın bir parçasını bulma olasılığı. */
export const PIECE_CHANCE = { merchant: 0.3, navy: 0.35, corsair: 0.5, sink: 0.12 } as const;
/** Kazı alanı: demirleme noktasına uzaklık, süre ve vazgeçme uzaklığı. */
export const DIG_RANGE = 85;
export const DIG_SECONDS = 7;
export const DIG_LEAVE = 190;
/** Kazarken başka bir korsanın çıkagelme olasılığı. */
export const AMBUSH_CHANCE = 0.35;

let reach: Uint8Array | null = null;

const cellOf = (x: number, z: number): number => {
  const gx = Math.floor((x + HALF_W) / GEO.cell);
  const gz = Math.floor((z + HALF_H) / GEO.cell);
  return gx < 0 || gz < 0 || gx >= GRID_W || gz >= GRID_H ? -1 : gz * GRID_W + gx;
};

/** Cezayir'den gemiyle varılabilen deniz hücreleri (göller ve kapalı koylar hariç). Bir kez hesaplanır. */
function reachable(x: number, z: number): boolean {
  if (!reach) {
    const sdf = rawSdf();
    const r = new Uint8Array(sdf.length);
    const q = new Int32Array(sdf.length);
    let h = 0;
    let t = 0;
    const start = cellOf(ISLANDS[0].x, ISLANDS[0].z);
    q[t++] = start;
    r[start] = 1;
    while (h < t) {
      const i = q[h++];
      const cx = i % GRID_W;
      const visit = (j: number) => {
        if (j < 0 || j >= sdf.length || r[j] || sdf[j] > -14) return;
        r[j] = 1;
        q[t++] = j;
      };
      if (cx > 0) visit(i - 1);
      if (cx < GRID_W - 1) visit(i + 1);
      visit(i - GRID_W);
      visit(i + GRID_W);
    }
    reach = r;
  }
  const c = cellOf(x, z);
  return c >= 0 && reach[c] === 1;
}

const DIRS = ['kuzeyinde', 'kuzeydoğusunda', 'doğusunda', 'güneydoğusunda', 'güneyinde', 'güneybatısında', 'batısında', 'kuzeybatısında'];

/** 1 deniz mili ≈ 14,8 birim (1 birim = 125 m). */
export const milesOf = (units: number): number => Math.round((units * 0.125) / 1.852);

export function treasureHint(x: number, z: number, ports: readonly IslandDef[]): string {
  let best = ports[0];
  let bd = Infinity;
  for (const p of ports) {
    if (p.hidden) continue;
    const d = dist(p.x, p.z, x, z);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  // Kuzey -Z, doğu +X
  const a = Math.atan2(x - best.x, -(z - best.z));
  const dir = DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
  return `${best.name} limanının ${milesOf(bd)} mil ${dir}, ıssız bir koy`;
}

/** Limanlardan uzak, gemiyle varılabilen bir kumsal. */
export function placeTreasure(rng: Rng, from: { x: number; z: number }, ports: readonly IslandDef[]): Treasure | null {
  for (let i = 0; i < 1500; i++) {
    const a = randRange(rng, 0, Math.PI * 2);
    const r = randRange(rng, 1300, i < 700 ? 4200 : 9000);
    let x = from.x + Math.sin(a) * r;
    let z = from.z + Math.cos(a) * r;
    // Kıyıya yakın noktayı kumsala kaydır (kumsal şeridi ince: rastgele nokta nadiren denk gelir)
    let d = coastDist(x, z);
    if (Math.abs(d) > 700) continue;
    for (let k = 0; k < 6 && (d < BEACH_W * 0.5 || d > BEACH_W); k++) {
      const n = seaward(x, z);
      const step = d - BEACH_W * 0.75;
      x += n.x * step;
      z += n.z * step;
      d = coastDist(x, z);
    }
    if (Math.abs(x) > HALF_W - 600 || Math.abs(z) > HALF_H - 600) continue;
    // Karadeniz boş: oyunun limanı yok
    if (xToLon(x) > 27.3 && zToLat(z) > 41.1) continue;
    if (d < BEACH_W * 0.5 || d > BEACH_W) continue;
    const s = nearestSea(x, z, 42);
    if (dist(s.x, s.z, x, z) > 80 || !reachable(s.x, s.z)) continue;
    if (ports.some((p) => dist(p.x, p.z, s.x, s.z) < 520)) continue;
    return { x, z, sx: s.x, sz: s.z, hint: treasureHint(x, z, ports) };
  }
  return null;
}

/** Hazinenin içi: namla artan altın, birkaç değerli mal ve henüz bulunmamış bir yadigâr. */
export function treasureLoot(p: PlayerState, rng: Rng): { loot: Loot; relic: RelicId | null } {
  const lv = namLevel(p.nam);
  const loot: Loot = { gold: randInt(rng, 550, 850) + lv * 90, goods: {} };
  const goods = ['silver', 'amber', 'coral', 'velvet'] as const;
  loot.goods[pick(rng, goods)] = randInt(rng, 2, 4);
  const left = TREASURE_RELICS.filter((r) => !p.relics.includes(r));
  return { loot, relic: left.length ? pick(rng, left) : null };
}

/** Harita parçası ekler; üç parça tamamlanmış ve etkin hazine yoksa yenisini işaretler. */
export function addPieces(p: PlayerState, n: number): number {
  const before = p.mapPieces;
  p.mapPieces = Math.min(MAP_PIECES, p.mapPieces + n);
  return p.mapPieces - before;
}

export function tryAssemble(p: PlayerState, rng: Rng, from: { x: number; z: number }, ports: readonly IslandDef[]): Treasure | null {
  if (p.treasure || p.mapPieces < MAP_PIECES) return null;
  const t = placeTreasure(rng, from, ports);
  if (!t) return null;
  p.treasure = t;
  p.mapPieces = 0;
  return t;
}

export function normalizeTreasure(raw: unknown): Treasure | null {
  const t = raw as Partial<Treasure> | null;
  if (!t || typeof t !== 'object') return null;
  const ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (!ok(t.x) || !ok(t.z) || !ok(t.sx) || !ok(t.sz) || typeof t.hint !== 'string') return null;
  return { x: t.x!, z: t.z!, sx: t.sx!, sz: t.sz!, hint: t.hint };
}
