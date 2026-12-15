import { CONFIG } from './config';
import type { EnemyTypeId, Faction, GoodId, Phase, ShipId } from './types';

/**
 * flee: oyuncuyu görünce kaçar.
 * retaliate: yalnızca saldırıya uğrarsa karşılık verir.
 * hunt / aggressive / boss: Faz 2-3 davranışları.
 */
export type EnemyBehavior = 'flee' | 'retaliate' | 'hunt' | 'aggressive' | 'boss';

export interface LootTableEntry {
  good: GoodId;
  min: number;
  max: number;
  /** 0..1 çıkma olasılığı. */
  chance: number;
}

export interface EnemyDef {
  id: EnemyTypeId;
  name: string;
  faction: Faction;
  phase: Phase;
  behavior: EnemyBehavior;
  /** Model ve ölçüler için kullanılan gemi sınıfı. */
  shipClass: ShipId;
  hp: number;
  crew: number;
  cannonsPerSide: number;
  /** Gülle başına hasar. */
  damage: number;
  reloadSec: number;
  maxSpeed: number;
  turnRateDeg: number;
  /** Nişan hatası (± derece). */
  accuracyDeg: number;
  detectRange: number;
  loseRange: number;
  loot: { gold: [number, number]; goods: LootTableEntry[] };
  /** Doğma ağırlığı (aynı gruptakiler arasında). */
  spawnWeight: number;
}

export const ENEMIES: Record<EnemyTypeId, EnemyDef> = {
  merchantSloop: {
    id: 'merchantSloop',
    name: 'Ticaret Şalupası',
    faction: 'merchant',
    phase: 1,
    behavior: 'flee',
    shipClass: 'sloop',
    hp: 60,
    crew: 8,
    cannonsPerSide: 1,
    damage: 0,
    reloadSec: 6,
    maxSpeed: 32,
    turnRateDeg: 40,
    accuracyDeg: 10,
    detectRange: 300,
    loseRange: 700,
    loot: {
      gold: [120, 280],
      goods: [
        { good: 'wheat', min: 4, max: 10, chance: 0.6 },
        { good: 'oil', min: 2, max: 6, chance: 0.5 },
        { good: 'wine', min: 2, max: 6, chance: 0.5 },
        { good: 'cheese', min: 2, max: 5, chance: 0.4 },
        { good: 'salt', min: 3, max: 8, chance: 0.4 },
        { good: 'fish', min: 3, max: 8, chance: 0.4 },
        { good: 'wool', min: 2, max: 5, chance: 0.3 },
      ],
    },
    spawnWeight: 1,
  },
  merchantGalleon: {
    id: 'merchantGalleon',
    name: 'Ticaret Kalyonu',
    faction: 'merchant',
    phase: 1,
    behavior: 'flee',
    shipClass: 'galleon',
    hp: 300,
    crew: 50,
    cannonsPerSide: 6,
    damage: 4,
    reloadSec: 6,
    maxSpeed: 24,
    turnRateDeg: 18,
    accuracyDeg: 8,
    detectRange: 330,
    loseRange: 750,
    loot: {
      gold: [600, 1200],
      goods: [
        { good: 'silk', min: 2, max: 6, chance: 0.5 },
        { good: 'pepper', min: 2, max: 6, chance: 0.5 },
        { good: 'velvet', min: 1, max: 4, chance: 0.35 },
        { good: 'sugar', min: 4, max: 10, chance: 0.5 },
        { good: 'glass', min: 1, max: 4, chance: 0.35 },
        { good: 'alum', min: 2, max: 6, chance: 0.4 },
        { good: 'cotton', min: 4, max: 10, chance: 0.5 },
        { good: 'silver', min: 1, max: 3, chance: 0.2 },
      ],
    },
    spawnWeight: 0.5,
  },
  navyPatrol: {
    id: 'navyPatrol',
    name: 'Donanma Devriyesi',
    faction: 'navy',
    phase: 1,
    behavior: 'retaliate',
    shipClass: 'brigantine',
    hp: 180,
    crew: 30,
    cannonsPerSide: 5,
    damage: 6,
    reloadSec: 5,
    maxSpeed: 34,
    turnRateDeg: 36,
    accuracyDeg: 5,
    detectRange: 400,
    loseRange: 850,
    loot: {
      gold: [300, 600],
      goods: [
        { good: 'powder', min: 3, max: 8, chance: 0.8 },
        { good: 'iron', min: 2, max: 6, chance: 0.5 },
        { good: 'rope', min: 2, max: 5, chance: 0.4 },
      ],
    },
    spawnWeight: 1,
  },
  navyFrigate: {
    id: 'navyFrigate',
    name: 'Donanma Fırkateyni',
    faction: 'navy',
    phase: 2,
    behavior: 'hunt',
    shipClass: 'frigate',
    hp: 420,
    crew: 60,
    cannonsPerSide: 10,
    damage: 8,
    reloadSec: 5,
    maxSpeed: 32,
    turnRateDeg: 28,
    accuracyDeg: 4,
    detectRange: 700,
    loseRange: 1300,
    loot: {
      gold: [350, 600],
      goods: [
        { good: 'powder', min: 5, max: 12, chance: 0.9 },
        { good: 'iron', min: 3, max: 8, chance: 0.6 },
        { good: 'timber', min: 3, max: 8, chance: 0.4 },
        { good: 'silver', min: 1, max: 3, chance: 0.25 },
      ],
    },
    spawnWeight: 1,
  },
  rivalPirate: {
    id: 'rivalPirate',
    name: 'Korsan Brigantini',
    faction: 'pirate',
    phase: 3,
    behavior: 'aggressive',
    shipClass: 'brigantine',
    hp: 240,
    crew: 34,
    cannonsPerSide: 6,
    damage: 8,
    reloadSec: 4.5,
    maxSpeed: 36,
    turnRateDeg: 40,
    accuracyDeg: 6,
    detectRange: 400,
    loseRange: 800,
    loot: {
      gold: [300, 700],
      goods: [
        { good: 'powder', min: 3, max: 8, chance: 0.7 },
        { good: 'silver', min: 1, max: 4, chance: 0.35 },
        { good: 'coral', min: 1, max: 4, chance: 0.35 },
        { good: 'wine', min: 2, max: 6, chance: 0.4 },
      ],
    },
    spawnWeight: 1,
  },
  corsairGalliot: {
    id: 'corsairGalliot',
    name: 'Kalyata',
    faction: 'pirate',
    phase: 3,
    behavior: 'retaliate',
    shipClass: 'kalyata',
    hp: 120,
    crew: 40,
    cannonsPerSide: 3,
    damage: 6,
    reloadSec: 4.5,
    maxSpeed: 38,
    turnRateDeg: 46,
    accuracyDeg: 7,
    detectRange: 380,
    loseRange: 760,
    loot: {
      gold: [150, 400],
      goods: [
        { good: 'powder', min: 2, max: 6, chance: 0.7 },
        { good: 'coral', min: 1, max: 3, chance: 0.3 },
        { good: 'wine', min: 2, max: 6, chance: 0.4 },
      ],
    },
    spawnWeight: 1,
  },
  merchantTartane: {
    id: 'merchantTartane',
    name: 'Ticaret Tartanası',
    faction: 'merchant',
    phase: 2,
    behavior: 'flee',
    shipClass: 'tartane',
    hp: 90,
    crew: 12,
    cannonsPerSide: 2,
    damage: 3,
    reloadSec: 6,
    maxSpeed: 30,
    turnRateDeg: 36,
    accuracyDeg: 9,
    detectRange: 300,
    loseRange: 700,
    loot: {
      gold: [200, 420],
      goods: [
        { good: 'oil', min: 3, max: 8, chance: 0.6 },
        { good: 'wine', min: 3, max: 8, chance: 0.5 },
        { good: 'cotton', min: 2, max: 6, chance: 0.4 },
        { good: 'timber', min: 3, max: 8, chance: 0.4 },
        { good: 'fish', min: 3, max: 8, chance: 0.3 },
        { good: 'salt', min: 3, max: 8, chance: 0.3 },
      ],
    },
    spawnWeight: 0.8,
  },
  merchantCarrack: {
    id: 'merchantCarrack',
    name: 'Ticaret Karakası',
    faction: 'merchant',
    phase: 2,
    behavior: 'flee',
    shipClass: 'carrack',
    hp: 260,
    crew: 45,
    cannonsPerSide: 5,
    damage: 4,
    reloadSec: 6,
    maxSpeed: 25,
    turnRateDeg: 22,
    accuracyDeg: 8,
    detectRange: 330,
    loseRange: 750,
    loot: {
      gold: [450, 900],
      goods: [
        { good: 'sugar', min: 4, max: 10, chance: 0.5 },
        { good: 'alum', min: 2, max: 6, chance: 0.4 },
        { good: 'cotton', min: 4, max: 10, chance: 0.5 },
        { good: 'madder', min: 2, max: 6, chance: 0.35 },
        { good: 'wool', min: 3, max: 8, chance: 0.4 },
        { good: 'glass', min: 1, max: 4, chance: 0.3 },
        { good: 'pepper', min: 1, max: 4, chance: 0.3 },
      ],
    },
    spawnWeight: 0.45,
  },
  navyGalley: {
    id: 'navyGalley',
    name: 'Donanma Kadırgası',
    faction: 'navy',
    phase: 2,
    behavior: 'retaliate',
    shipClass: 'kadirga',
    hp: 300,
    crew: 120,
    cannonsPerSide: 4,
    damage: 9,
    reloadSec: 5,
    maxSpeed: 36,
    turnRateDeg: 38,
    accuracyDeg: 5,
    detectRange: 450,
    loseRange: 900,
    loot: {
      gold: [350, 650],
      goods: [
        { good: 'powder', min: 3, max: 8, chance: 0.8 },
        { good: 'iron', min: 2, max: 6, chance: 0.5 },
        { good: 'wheat', min: 4, max: 10, chance: 0.5 },
      ],
    },
    spawnWeight: 1,
  },
  corsairPolaka: {
    id: 'corsairPolaka',
    name: 'Polaka',
    faction: 'pirate',
    phase: 3,
    behavior: 'retaliate',
    shipClass: 'polaka',
    hp: 200,
    crew: 40,
    cannonsPerSide: 6,
    damage: 7,
    reloadSec: 4.5,
    maxSpeed: 37,
    turnRateDeg: 42,
    accuracyDeg: 6,
    detectRange: 400,
    loseRange: 800,
    loot: {
      gold: [250, 600],
      goods: [
        { good: 'powder', min: 2, max: 6, chance: 0.7 },
        { good: 'coral', min: 1, max: 4, chance: 0.35 },
        { good: 'silk', min: 1, max: 3, chance: 0.25 },
        { good: 'wine', min: 2, max: 6, chance: 0.4 },
      ],
    },
    spawnWeight: 1,
  },
  ghostGalleon: {
    id: 'ghostGalleon',
    name: 'Hayalet Kalyon',
    faction: 'ghost',
    phase: 3,
    behavior: 'boss',
    shipClass: 'galleon',
    hp: 2400,
    crew: 150,
    cannonsPerSide: 18,
    damage: 10,
    reloadSec: 4,
    maxSpeed: 28,
    turnRateDeg: 22,
    accuracyDeg: 4,
    detectRange: 700,
    loseRange: 1400,
    loot: { gold: [15000, 15000], goods: [] },
    spawnWeight: 0,
  },
};

/** Etkin fazda doğabilen düşman tipleri. */
export function activeEnemies(phase: Phase = CONFIG.phase): EnemyDef[] {
  return Object.values(ENEMIES).filter((e) => e.phase <= phase && e.spawnWeight > 0);
}
