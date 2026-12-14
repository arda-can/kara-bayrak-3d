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
  /** 1-5. */
  tier: number;
  branch: ShipBranch;
  /** Kürek sırası çizilir. */
  oars?: boolean;
}

/** Kollar: kürekli (hızlı, çevik, kalabalık tayfa, az top), savaş (dengeli), yük (geniş ambar, yavaş). */
export type ShipBranch = 'oar' | 'war' | 'cargo';
export const BRANCH_NAMES: Record<ShipBranch, string> = { oar: 'Kürekli', war: 'Savaş', cargo: 'Yük' };

// Hız (birim/sn): çok hızlı 42+, hızlı 36, orta 31, yavaş 24
// Dönüş (derece/sn): çok iyi 46+, iyi 38, orta 29, kötü 20
export const SHIPS: Record<ShipId, ShipDef> = {
  kayik: { id: 'kayik', name: 'Kayık (Fırkata)', tier: 1, branch: 'oar', hp: 80, cannonsPerSide: 2, maxSpeed: 44, turnRateDeg: 52, cargo: 12, crew: 24, price: 600, soldAt: null, length: 20, width: 6, masts: 1, oars: true },
  sloop: { id: 'sloop', name: 'Şalupa', tier: 1, branch: 'war', hp: 100, cannonsPerSide: 3, maxSpeed: 42, turnRateDeg: 46, cargo: 20, crew: 12, price: 0, soldAt: null, length: 22, width: 7.5, masts: 1 },
  tartane: { id: 'tartane', name: 'Tartane', tier: 1, branch: 'cargo', hp: 110, cannonsPerSide: 2, maxSpeed: 36, turnRateDeg: 36, cargo: 35, crew: 10, price: 900, soldAt: null, length: 24, width: 8, masts: 1 },
  kalyata: { id: 'kalyata', name: 'Kalyata', tier: 2, branch: 'oar', hp: 160, cannonsPerSide: 4, maxSpeed: 41, turnRateDeg: 46, cargo: 25, crew: 50, price: 1800, soldAt: null, length: 28, width: 7.5, masts: 2, oars: true },
  brigantine: { id: 'brigantine', name: 'Brigantin', tier: 2, branch: 'war', hp: 220, cannonsPerSide: 6, maxSpeed: 36, turnRateDeg: 38, cargo: 45, crew: 30, price: 2500, soldAt: null, length: 30, width: 9.5, masts: 2 },
  pinas: { id: 'pinas', name: 'Pinas', tier: 2, branch: 'cargo', hp: 240, cannonsPerSide: 5, maxSpeed: 31, turnRateDeg: 30, cargo: 80, crew: 26, price: 3200, soldAt: null, length: 32, width: 10, masts: 2 },
  sebek: { id: 'sebek', name: 'Şebek', tier: 3, branch: 'oar', hp: 300, cannonsPerSide: 7, maxSpeed: 38, turnRateDeg: 40, cargo: 50, crew: 80, price: 5200, soldAt: null, length: 34, width: 9, masts: 3, oars: true },
  corvette: { id: 'corvette', name: 'Korvet', tier: 3, branch: 'war', hp: 340, cannonsPerSide: 9, maxSpeed: 34, turnRateDeg: 34, cargo: 65, crew: 45, price: 6500, soldAt: null, length: 35, width: 10.5, masts: 3 },
  carrack: { id: 'carrack', name: 'Karaka', tier: 3, branch: 'cargo', hp: 420, cannonsPerSide: 8, maxSpeed: 26, turnRateDeg: 24, cargo: 120, crew: 45, price: 8000, soldAt: null, length: 38, width: 13, masts: 3 },
  kadirga: { id: 'kadirga', name: 'Kadırga', tier: 4, branch: 'oar', hp: 520, cannonsPerSide: 9, maxSpeed: 36, turnRateDeg: 32, cargo: 70, crew: 160, price: 12000, soldAt: null, length: 44, width: 9.5, masts: 2, oars: true },
  frigate: { id: 'frigate', name: 'Fırkateyn', tier: 4, branch: 'war', hp: 600, cannonsPerSide: 13, maxSpeed: 31, turnRateDeg: 29, cargo: 90, crew: 70, price: 16000, soldAt: null, length: 40, width: 11.5, masts: 3 },
  galleon: { id: 'galleon', name: 'Kalyon', tier: 4, branch: 'cargo', hp: 800, cannonsPerSide: 16, maxSpeed: 24, turnRateDeg: 20, cargo: 160, crew: 100, price: 25000, soldAt: null, length: 46, width: 14, masts: 3 },
  bastarda: { id: 'bastarda', name: 'Baştarda', tier: 5, branch: 'oar', hp: 1100, cannonsPerSide: 16, maxSpeed: 33, turnRateDeg: 26, cargo: 110, crew: 280, price: 52000, soldAt: null, length: 56, width: 11, masts: 3, oars: true },
  manowar: { id: 'manowar', name: 'Mavna (Galeas)', tier: 5, branch: 'war', hp: 1500, cannonsPerSide: 24, maxSpeed: 25, turnRateDeg: 17, cargo: 200, crew: 200, price: 62000, soldAt: null, length: 58, width: 16, masts: 3, oars: true },
  flagship: { id: 'flagship', name: 'Büyük Kalyon', tier: 5, branch: 'cargo', hp: 2400, cannonsPerSide: 30, maxSpeed: 20, turnRateDeg: 13, cargo: 320, crew: 240, price: 140000, soldAt: null, length: 70, width: 20, masts: 3 },
};

const BRANCH_IDX: Record<ShipBranch, number> = { oar: 0, war: 1, cargo: 2 };
/** Tüm gemiler: kademe, sonra kol sırasıyla. */
export const SHIP_ORDER: readonly ShipId[] = (Object.keys(SHIPS) as ShipId[]).sort((a, b) => SHIPS[a].tier - SHIPS[b].tier || BRANCH_IDX[SHIPS[a].branch] - BRANCH_IDX[SHIPS[b].branch]);

/** Bir kolun gemileri (küçükten büyüğe). */
export function branchLine(b: ShipBranch): ShipId[] {
  return SHIP_ORDER.filter((id) => SHIPS[id].branch === b);
}

/** Tersane geliştirme ücreti çarpanı: kademeye göre (büyük geminin geliştirmesi pahalı). */
const TIER_MULT = [0, 1, 1.5, 2.5, 4, 6];
export const UPGRADE_COST_MULT: Record<ShipId, number> = Object.fromEntries(
  (Object.keys(SHIPS) as ShipId[]).map((id) => [id, id === 'flagship' ? 9 : TIER_MULT[SHIPS[id].tier] * (SHIPS[id].branch === 'oar' ? 0.9 : SHIPS[id].branch === 'cargo' ? 1.1 : 1)]),
) as Record<ShipId, number>;

export const STARTING_SHIP: ShipId = 'sloop';
/** Yeni gemi alınca eski geminin fiyatının bu oranı iade edilir; geliştirmeler yeni gemiye taşınmaz. */
export const SHIP_TRADE_IN_FRAC = 0.5;
