import type { AmmoId } from '../data/types';
import type { Rng } from './rng';

/** Mürettebat, mühimmat türleri ve Nam (şöhret) seviyesi. Three.js'ten bağımsızdır, test edilir. */

export interface AmmoDef {
  id: AmmoId;
  name: string;
  short: string;
  /** Gövde hasarı çarpanı. */
  hull: number;
  /** Hasar başına öldürülen adam. */
  crewPerDmg: number;
  /** Hasar başına yelken/direk hasarı (0..1 ölçeğinde). */
  sailPerDmg: number;
  /** Menzil çarpanı. */
  range: number;
  /** Ek sapma (± derece). */
  spreadDeg: number;
  /** Salvo başına harcanan barut fıçısı. */
  powder: number;
  desc: string;
}

export const AMMO: Record<AmmoId, AmmoDef> = {
  ball: { id: 'ball', name: 'Gülle', short: 'Gülle', hull: 1, crewPerDmg: 0.06, sailPerDmg: 0.002, range: 1, spreadDeg: 0, powder: 0, desc: 'Gövdeyi deler.' },
  chain: { id: 'chain', name: 'Zincirli Gülle', short: 'Zincir', hull: 0.35, crewPerDmg: 0.04, sailPerDmg: 0.025, range: 0.8, spreadDeg: 1.5, powder: 1, desc: 'Yelken ve direkleri parçalar, hedef yavaşlar. Barut harcar.' },
  grape: { id: 'grape', name: 'Saçma', short: 'Saçma', hull: 0.3, crewPerDmg: 0.45, sailPerDmg: 0.004, range: 0.55, spreadDeg: 5, powder: 1, desc: 'Güvertedeki adamları biçer, teslim ettirir. Barut harcar.' },
};
export const AMMO_ORDER: AmmoId[] = ['ball', 'chain', 'grape'];

/** Sıradaki mühimmat türü. */
export function nextAmmo(cur: AmmoId): AmmoId {
  return AMMO_ORDER[(AMMO_ORDER.indexOf(cur) + 1) % AMMO_ORDER.length];
}

/** Olasılıklı yuvarlama: 2.3 → %30 ihtimalle 3, yoksa 2. */
export function probRound(v: number, rng: Rng): number {
  const f = Math.floor(v);
  return f + (rng() < v - f ? 1 : 0);
}

/** Bir isabette ölen adam sayısı (mevcut mürettebattan fazla olamaz). */
export function crewLoss(damage: number, ammo: AmmoId, crew: number, rng: Rng): number {
  return Math.min(crew, Math.max(0, probRound(damage * AMMO[ammo].crewPerDmg, rng)));
}

/** Yelken hasarı 0..MAX_SAIL_DMG; hız (1 - sailDmg) ile çarpılır. */
export const MAX_SAIL_DMG = 0.6;
export function addSailDamage(cur: number, damage: number, ammo: AmmoId): number {
  return Math.min(MAX_SAIL_DMG, cur + damage * AMMO[ammo].sailPerDmg);
}

/**
 * Az adamla toplar yavaş dolar: tam kadronun %60'ı yeter,
 * altında dolma süresi orantılı uzar (en fazla ~3 kat).
 */
export function crewReloadMult(crew: number, maxCrew: number): number {
  if (maxCrew <= 0) return 1;
  const r = crew / maxCrew;
  if (r >= 0.6) return 1;
  return 1 / Math.max(0.33, r / 0.6);
}

/** Çok az adamla yelkenler de ağır trim edilir: %30'un altında hız düşer (en az %55). */
export function crewSpeedMult(crew: number, maxCrew: number): number {
  if (maxCrew <= 0) return 1;
  const r = crew / maxCrew;
  if (r >= 0.3) return 1;
  return 0.55 + 0.45 * (r / 0.3);
}

/** Adam başı ücret (meyhanede). */
export const RECRUIT_PRICE = 6;

export interface RecruitResult {
  hired: number;
  cost: number;
}

/** Meyhaneden adam alır: altın ve boş ranza ile sınırlı. */
export function recruit(p: { gold: number; crew: number }, want: number, maxCrew: number, price = RECRUIT_PRICE): RecruitResult {
  const room = Math.max(0, maxCrew - p.crew);
  const afford = Math.floor(p.gold / price);
  const hired = Math.max(0, Math.min(want, room, afford));
  p.crew += hired;
  p.gold -= hired * price;
  return { hired, cost: hired * price };
}

// ---------------- Nam ----------------

export const MAX_NAM_LEVEL = 20;

/** Seviyeye ulaşmak için gereken toplam nam puanı. */
export function namThreshold(level: number): number {
  if (level <= 1) return 0;
  return Math.round(20 * Math.pow(level - 1, 1.75));
}

export function namLevel(nam: number): number {
  let l = 1;
  while (l < MAX_NAM_LEVEL && nam >= namThreshold(l + 1)) l++;
  return l;
}

/** 0..1: sonraki seviyeye ilerleme. */
export function namProgress(nam: number): number {
  const l = namLevel(nam);
  if (l >= MAX_NAM_LEVEL) return 1;
  const a = namThreshold(l);
  const b = namThreshold(l + 1);
  return (nam - a) / (b - a);
}

/** Nam kazanımları. */
export const NAM_GAIN = { plunder: 10, sinkMerchant: 5, sinkArmed: 14, sinkBoss: 60 } as const;

/** Bu seviyeden itibaren tüccarlar seni görünce kaçar; altında umursamaz, yalnızca saldırırsan kaçarlar. */
export const MERCHANT_FEAR_LEVEL = 4;

export function merchantsFear(level: number): boolean {
  return level >= MERCHANT_FEAR_LEVEL;
}

/** Unvanlar (seviye aralıkları). */
const TITLES: [number, string][] = [
  [1, 'Acemi Tayfa'],
  [3, 'Kayıkçı'],
  [5, 'Leventler Reisi'],
  [8, 'Korsan Reis'],
  [11, 'Namlı Reis'],
  [14, 'Deniz Kurdu'],
  [17, 'Akdeniz Belası'],
  [20, 'Kaptan-ı Derya'],
];
export function namTitle(level: number): string {
  let t = TITLES[0][1];
  for (const [l, name] of TITLES) if (level >= l) t = name;
  return t;
}
