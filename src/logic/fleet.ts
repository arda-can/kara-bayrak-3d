import { SHIPS } from '../data/ships';
import type { Faction, ShipId } from '../data/types';
import { clamp } from './mathx';
import type { PlayerState } from './player';
import type { Rng } from './rng';

/**
 * Filo: teslim alınıp yağmalanan gemiye levent koyup yanına katmak. Filo gemileri oyuncunun arkasında
 * yüzer, yalnızca oyuncunun dövüştüğü ya da ona saldıran gemilere ateş eder. Three.js'ten bağımsızdır.
 */

export interface FleetShip {
  /** Kayıt içinde benzersiz. */
  id: number;
  cls: ShipId;
  name: string;
  /** Gövde ve yelken renkleri: ele geçirildiği tarafın gemisi gibi görünür. */
  look: Faction;
  hp: number;
  maxHp: number;
  /** Gemiyi yürüten leventler (ücretleri günlük ödenir). */
  crew: number;
}

/** Filo hakkı: nam seviyesi → en çok gemi. */
const SLOTS: readonly [level: number, ships: number][] = [[12, 3], [7, 2], [3, 1]];
export const FLEET_MIN_LEVEL = 3;
export const MAX_FLEET = 3;

export function fleetSlots(level: number): number {
  return SLOTS.find(([l]) => level >= l)?.[1] ?? 0;
}

/** Bir sonraki filo hakkının geldiği nam seviyesi (hepsi açıldıysa null). */
export function nextSlotLevel(level: number): number | null {
  return [...SLOTS].reverse().find(([l]) => level < l)?.[0] ?? null;
}

/** Ele geçirilen geminin eski adı ne olursa olsun yeni bir ad alır. */
export const SHIP_NAMES = ['Karayel', 'Poyraz', 'Yıldırım', 'Şahin', 'Mahmuz', 'Kasırga', 'Hilal', 'Ejder', 'Turna', 'Deniz Kurdu', 'Lodos', 'Kılıç Balığı', 'Akrep', 'Fırtına Kuşu', 'Yakamoz', 'Tufan'] as const;

/** Gemiyi yürütmek için gereken levent. */
export function prizeCrew(cls: ShipId): number {
  return Math.max(4, Math.round(SHIPS[cls].crew * 0.22));
}

export function fleetCrew(p: Pick<PlayerState, 'fleet'>): number {
  return p.fleet.reduce((n, s) => n + s.crew, 0);
}

export type CaptureBlock = 'nam' | 'slots' | 'crew';

/** Gemi filoya katılabilir mi? Oyuncunun gemisinde kadronun en az %40'ı kalmalı. */
export function captureBlock(p: PlayerState, level: number, maxCrew: number, cls: ShipId): CaptureBlock | null {
  const slots = fleetSlots(level);
  if (slots === 0) return 'nam';
  if (p.fleet.length >= slots) return 'slots';
  if (p.crew - prizeCrew(cls) < Math.ceil(maxCrew * 0.4)) return 'crew';
  return null;
}

/** Leventler karşı gemiye geçer; gemi yaralı hâliyle (en az %30 can) filoya yazılır. */
export function capture(p: PlayerState, cls: ShipId, look: Faction, hpFrac: number, rng: Rng): FleetShip {
  const crew = prizeCrew(cls);
  p.crew -= crew;
  const free = SHIP_NAMES.filter((n) => !p.fleet.some((s) => s.name === n));
  const maxHp = fleetMaxHp(cls);
  const ship: FleetShip = {
    id: p.fleet.reduce((m, s) => Math.max(m, s.id), 0) + 1,
    cls,
    name: free[Math.floor(rng() * free.length)],
    look,
    hp: Math.round(maxHp * clamp(hpFrac, 0.3, 1)),
    maxHp,
    crew,
  };
  p.fleet.push(ship);
  return ship;
}

export function fleetMaxHp(cls: ShipId): number {
  return Math.round(SHIPS[cls].hp * 0.8);
}

/** Savaş gücü: aynı sınıftan oyuncu gemisinin yaklaşık üçte biri. */
export function fleetCombat(cls: ShipId): { cannons: number; damage: number; reloadSec: number } {
  return { cannons: Math.max(2, Math.round(SHIPS[cls].cannonsPerSide * 0.65)), damage: 5, reloadSec: 5.5 };
}

/** Limanda satış değeri: tersane fiyatının küçük bir payı (kaçak mal, belgesi yok). */
export function saleValue(s: FleetShip): number {
  return Math.round((130 + SHIPS[s.cls].price * 0.045) * (0.4 + 0.6 * (s.hp / s.maxHp)));
}

/** Gemiyi satar; leventler sığdığı kadar oyuncunun gemisine döner. */
export function sellFleetShip(p: PlayerState, id: number, maxCrew: number): { gold: number; back: number } | null {
  const s = p.fleet.find((x) => x.id === id);
  if (!s) return null;
  const gold = saleValue(s);
  const back = Math.min(s.crew, Math.max(0, maxCrew - p.crew));
  p.gold += gold;
  p.crew += back;
  p.fleet = p.fleet.filter((x) => x !== s);
  return { gold, back };
}

export function fleetRepairCost(s: FleetShip, perHp: number): number {
  return Math.ceil((s.maxHp - s.hp) * perHp * 0.6);
}

/** Altının yettiği kadar onarır. */
export function repairFleetShip(p: PlayerState, id: number, perHp: number): { repaired: number; cost: number } {
  const s = p.fleet.find((x) => x.id === id);
  if (!s || s.hp >= s.maxHp) return { repaired: 0, cost: 0 };
  const full = fleetRepairCost(s, perHp);
  const cost = Math.min(full, p.gold);
  const repaired = cost >= full ? s.maxHp - s.hp : Math.floor(cost / (perHp * 0.6));
  if (repaired <= 0) return { repaired: 0, cost: 0 };
  s.hp = Math.min(s.maxHp, s.hp + repaired);
  p.gold -= cost;
  return { repaired, cost };
}

/** Kayıttan gelen filoyu temizler: bozuk gemi atılır, fazlası kesilir. */
export function normalizeFleet(raw: unknown): FleetShip[] {
  if (!Array.isArray(raw)) return [];
  const looks: Faction[] = ['merchant', 'navy', 'pirate'];
  const out: FleetShip[] = [];
  for (const r of raw as Partial<FleetShip>[]) {
    if (out.length >= MAX_FLEET) break;
    if (!r || typeof r !== 'object' || typeof r.cls !== 'string' || !(r.cls in SHIPS)) continue;
    const cls = r.cls as ShipId;
    const maxHp = fleetMaxHp(cls);
    out.push({
      id: out.length + 1,
      cls,
      name: typeof r.name === 'string' && r.name ? r.name.slice(0, 24) : SHIP_NAMES[out.length],
      look: looks.includes(r.look as Faction) ? (r.look as Faction) : 'merchant',
      maxHp,
      hp: typeof r.hp === 'number' && Number.isFinite(r.hp) ? clamp(Math.round(r.hp), 1, maxHp) : maxHp,
      crew: prizeCrew(cls),
    });
  }
  return out;
}
