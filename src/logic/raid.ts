import type { IslandDef } from '../data/islands';
import type { GoodId, IslandId } from '../data/types';
import { GOOD_IDS } from '../data/goods';
import type { Rng } from './rng';
import { randRange } from './rng';
import { townSize } from '../world/townPlan';

/** Kıyı kaleleri ve karaya akın. Three.js'ten bağımsızdır, test edilir. */

export interface FortSpec {
  hp: number;
  cannons: number;
  damage: number;
  range: number;
  reloadSec: number;
}

/**
 * Kale gücü: başkentler (büyük şehirler) en güçlü, kale tarzı limanlar güçlü, tersaneli limanlar orta, köyler kalesiz.
 * Başkent kalesi büyük gemiye de diş geçirir: Büyük Kalyon'u 3-4 dakikada batırır.
 */
export function fortSpec(isl: IslandDef): FortSpec | null {
  if (isl.owner === 'none' || isl.owner === 'corsair') return null;
  const city = townSize(isl) === 'city';
  if (city) return { hp: 1600, cannons: 10, damage: 11, range: 380, reloadSec: 5 };
  if (isl.style === 'fortress') return { hp: 800, cannons: 6, damage: 8, range: 340, reloadSec: 5 };
  if (isl.services.shipyard) return { hp: 500, cannons: 5, damage: 7, range: 310, reloadSec: 5.5 };
  return null;
}

/** Garnizon (savunan asker sayısı). Kale susturulunca yarıya iner. */
export function garrison(isl: IslandDef, fortSilenced: boolean): number {
  let g = 15;
  if (isl.services.market) g += 10;
  if (isl.services.shipyard) g += 25;
  if (isl.style === 'fortress') g += 40;
  if (fortSpec(isl) && fortSilenced) g = Math.round(g * 0.5);
  return g;
}

/** Kasabanın zenginliği: yağmada altın. */
export function townWealth(isl: IslandDef): number {
  let w = 250;
  if (isl.services.market) w += 300;
  if (isl.services.shipyard) w += 600;
  if (isl.style === 'fortress') w += 400;
  return w;
}

/** Karaya çıkan asker: tayfanın 2/3'ü, gemide en az 4 kişi kalır. */
export function raidParty(crew: number): number {
  return Math.max(0, Math.min(Math.floor(crew * 0.67), crew - 4));
}

/** Akının süresi (sn): askerler kayıklarla kıyıya çıkar, yağmalar, döner. */
export const RAID_SECONDS = 9;
/** Aynı kasaba bu kadar gün yeniden yağmalanamaz; kale bu kadar gün susar. */
export const RAID_COOLDOWN_DAYS = 3;
export const FORT_SILENCED_DAYS = 2;

export interface RaidResult {
  success: boolean;
  /** Ölen asker. */
  lost: number;
  gold: number;
  goods: Partial<Record<GoodId, number>>;
}

/**
 * Akın sonucu: başarı olasılığı = gönderilen / (gönderilen + garnizon * 0.8).
 * Başarısız akında kayıp ağır, ganimet yok.
 */
export function resolveRaid(isl: IslandDef, sent: number, fortSilenced: boolean, rng: Rng): RaidResult {
  const def = garrison(isl, fortSilenced);
  if (sent <= 0) return { success: false, lost: 0, gold: 0, goods: {} };
  const p = sent / (sent + def * 0.8);
  const success = rng() < p;
  const lossFrac = success ? randRange(rng, 0.05, 0.2) * (def / (def + sent)) * 2 : randRange(rng, 0.3, 0.55);
  const lost = Math.min(sent, Math.round(sent * Math.min(0.9, lossFrac)));
  if (!success) return { success, lost, gold: 0, goods: {} };
  // Daha kalabalık akın daha çok taşır
  const carry = Math.min(1.4, 0.6 + sent / 60);
  const gold = Math.round(townWealth(isl) * randRange(rng, 0.7, 1.3) * carry);
  const goods: Partial<Record<GoodId, number>> = {};
  const cheap = cheapestGoods(isl, 2);
  for (const g of cheap) goods[g] = Math.round(randRange(rng, 3, 9) * carry);
  return { success, lost, gold, goods };
}

/** Kasabanın en ucuz (bol) malları: yağmada bunlar alınır. */
export function cheapestGoods(isl: IslandDef, n: number): GoodId[] {
  if (!isl.prices) return GOOD_IDS.slice(0, n);
  const prices = isl.prices as Record<GoodId, number>;
  return [...GOOD_IDS].sort((a, b) => (prices[a] ?? 1e9) - (prices[b] ?? 1e9)).slice(0, n);
}

export interface RaidMemory {
  /** Ada -> son yağma günü. */
  raided: Partial<Record<IslandId, number>>;
  /** Ada -> kalenin susturulduğu son gün. */
  silenced: Partial<Record<IslandId, number>>;
}

export function fortSilenced(mem: RaidMemory, id: IslandId, day: number): boolean {
  const d = mem.silenced[id];
  return d !== undefined && day - d < FORT_SILENCED_DAYS;
}

export function canRaidAgain(mem: RaidMemory, id: IslandId, day: number): boolean {
  const d = mem.raided[id];
  return d === undefined || day - d >= RAID_COOLDOWN_DAYS;
}

/**
 * Kalenin ateşinin hedefe varması için gereken ilk hız (düz menzil t = d / hız).
 * h0: namlu yüksekliği, hedef yüksekliği 3.
 */
export function fortShotVy(dist: number, speed: number, gravity: number, h0: number): number {
  const t = Math.max(0.2, dist / speed);
  return (0.5 * gravity * t * t - (h0 - 3)) / t;
}
