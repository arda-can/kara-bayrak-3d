import type { IslandId, ShipId } from './types';

export interface ShipDef {
  id: ShipId;
  name: string;
  hp: number;
  cannonsPerSide: number;
  /** Tam yelken, rüzgâr arkadan: birim/sn. */
  maxSpeed: number;
  /** Derece/sn. */
  turnRateDeg: number;
  cargo: number;
  crew: number;
  price: number;
  /** Satıldığı ada (Faz 2). null = satın alınamaz (başlangıç gemisi). */
  soldAt: IslandId | null;
  /** Model ve isabet kutusu ölçüleri. */
  length: number;
  width: number;
  masts: number;
}

// Hız (birim/sn): çok hızlı 42, hızlı 36, orta 31, yavaş 24
// Dönüş (derece/sn): çok iyi 46, iyi 38, orta 29, kötü 20
export const SHIPS: Record<ShipId, ShipDef> = {
  sloop: {
    id: 'sloop',
    name: 'Şalupa',
    hp: 100,
    cannonsPerSide: 3,
    maxSpeed: 42,
    turnRateDeg: 46,
    cargo: 20,
    crew: 12,
    price: 0,
    soldAt: null,
    length: 22,
    width: 7.5,
    masts: 1,
  },
  brigantine: {
    id: 'brigantine',
    name: 'Brigantin',
    hp: 220,
    cannonsPerSide: 6,
    maxSpeed: 36,
    turnRateDeg: 38,
    cargo: 45,
    crew: 30,
    price: 2500,
    soldAt: 'cezayir',
    length: 30,
    width: 9.5,
    masts: 2,
  },
  frigate: {
    id: 'frigate',
    name: 'Fırkateyn',
    hp: 450,
    cannonsPerSide: 11,
    maxSpeed: 31,
    turnRateDeg: 29,
    cargo: 80,
    crew: 60,
    price: 9000,
    soldAt: 'istanbul',
    length: 38,
    width: 11.5,
    masts: 3,
  },
  galleon: {
    id: 'galleon',
    name: 'Kalyon',
    hp: 800,
    cannonsPerSide: 16,
    maxSpeed: 24,
    turnRateDeg: 20,
    cargo: 150,
    crew: 100,
    price: 25000,
    soldAt: 'istanbul',
    length: 46,
    width: 14,
    masts: 3,
  },
  manowar: {
    id: 'manowar',
    name: 'Hat Gemisi',
    hp: 1400,
    cannonsPerSide: 22,
    maxSpeed: 22,
    turnRateDeg: 16,
    cargo: 230,
    crew: 160,
    price: 60000,
    soldAt: 'istanbul',
    length: 58,
    width: 17,
    masts: 3,
  },
  flagship: {
    id: 'flagship',
    name: 'Amiral Gemisi',
    hp: 2400,
    cannonsPerSide: 30,
    maxSpeed: 20,
    turnRateDeg: 13,
    cargo: 320,
    crew: 240,
    price: 140000,
    soldAt: 'istanbul',
    length: 70,
    width: 20,
    masts: 3,
  },
};

/** Gemi sırası: küçükten büyüğe. Yalnızca daha büyük gemiye geçilebilir. */
export const SHIP_ORDER: readonly ShipId[] = ['sloop', 'brigantine', 'frigate', 'galleon', 'manowar', 'flagship'];

/** Tersane geliştirme ücreti çarpanı: büyük geminin geliştirmesi daha pahalıdır. */
export const UPGRADE_COST_MULT: Record<ShipId, number> = { sloop: 1, brigantine: 1.5, frigate: 2.5, galleon: 4, manowar: 6, flagship: 9 };

export const STARTING_SHIP: ShipId = 'sloop';
/** Yeni gemi alınca eski geminin fiyatının bu oranı iade edilir; geliştirmeler yeni gemiye taşınmaz. */
export const SHIP_TRADE_IN_FRAC = 0.5;
