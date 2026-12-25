import { HALF_WORLD } from '../data/config';
import { GOOD_IDS } from '../data/goods';
import { ISLAND_BY_ID } from '../data/islands';
import { SHIPS } from '../data/ships';
import type { IslandId } from '../data/types';
import { UPGRADE_IDS } from '../data/upgrades';
import { CONFIG } from '../data/config';
import type { MarketState } from './economy';
import { clamp } from './mathx';
import { AMMO } from './crew';
import { GROUPS } from '../data/factions';
import { startRelations } from './relations';
import { createNewPlayer, type PlayerState } from './player';
import { computeStats } from './upgrades';
import type { WindState } from './wind';
import { normalizeHoldings } from './workshops';
import { normalizeQuestLog } from './quests';
import { MAP_PIECES, normalizeTreasure } from './treasure';
import { normalizeFleet } from './fleet';
import { RELICS, type RelicId } from '../data/relics';

/** Kayıt formatı değişince artır ve MIGRATIONS'a eski→yeni dönüşümü ekle. */
export const SAVE_VERSION = 1;
/** Akdeniz sürümünün kaydı; eski Karayip sürümü (/karayip/) 'karaBayrak.save' kullanır, ikisi karışmaz. */
export const SAVE_KEY = 'karaBayrak.akdeniz.save';

export interface SaveData {
  version: number;
  savedAt: number;
  player: PlayerState;
  pos: { x: number; z: number; heading: number };
  timeSec: number;
  wind: WindState;
  market: MarketState;
}

export type SavePayload = Omit<SaveData, 'version' | 'savedAt'>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** migrations[n]: sürüm n kaydını sürüm n+1'e çevirir. */
export type Migration = (old: any) => any;
export const MIGRATIONS: Record<number, Migration> = {};

export function serialize(payload: SavePayload, now: number = Date.now()): string {
  const data: SaveData = { version: SAVE_VERSION, savedAt: now, ...payload };
  return JSON.stringify(data);
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** Eksik veya bozuk alanları varsayılanlarla doldurur; kayıt asla oyunu çökertmez. */
function normalize(raw: any): SaveData {
  const def = createNewPlayer();
  const p = raw.player ?? {};
  const player: PlayerState = { ...def, ...p };
  if (!SHIPS[player.shipId]) player.shipId = def.shipId;
  player.upgrades = { ...def.upgrades };
  for (const u of UPGRADE_IDS) {
    player.upgrades[u] = clamp(Math.floor(num(p.upgrades?.[u], 0)), 0, CONFIG.upgrades.maxLevel);
  }
  player.cargo = { ...def.cargo };
  for (const g of GOOD_IDS) player.cargo[g] = Math.max(0, Math.floor(num(p.cargo?.[g], 0)));
  player.gold = Math.max(0, Math.floor(num(p.gold, def.gold)));
  const maxHp = computeStats(player.shipId, player.upgrades).maxHp;
  player.hp = clamp(num(p.hp, maxHp), 1, maxHp);
  const maxCrew = computeStats(player.shipId, player.upgrades).crew;
  player.crew = clamp(Math.floor(num(p.crew, maxCrew)), 0, maxCrew);
  player.nam = Math.max(0, num(p.nam, 0));
  if (!AMMO[player.ammo]) player.ammo = 'ball';
  player.rel = startRelations();
  for (const id of Object.keys(player.rel) as (keyof typeof player.rel)[]) {
    player.rel[id] = clamp(num(p.rel?.[id], player.rel[id]), -100, 100);
  }
  const dayMap = (o: unknown) => Object.fromEntries(
    Object.entries(o && typeof o === 'object' ? o : {}).filter(([id, v]) => !!ISLAND_BY_ID[id as IslandId] && typeof v === 'number' && Number.isFinite(v)),
  );
  player.raids = { raided: dayMap(p.raids?.raided), silenced: dayMap(p.raids?.silenced) };
  player.holdings = normalizeHoldings(p.holdings, (id) => !!ISLAND_BY_ID[id as IslandId]);
  player.group = typeof p.group === 'string' && p.group in GROUPS ? p.group : null;
  if (!ISLAND_BY_ID[player.lastPort]) player.lastPort = def.lastPort;
  const disc: IslandId[] = Array.isArray(p.discovered) ? p.discovered.filter((id: IslandId) => !!ISLAND_BY_ID[id]) : [];
  player.discovered = [...new Set<IslandId>([...def.discovered, ...disc])];
  player.stats = { ...def.stats, ...(p.stats ?? {}) };
  player.quests = normalizeQuestLog(p.quests);
  player.treasure = normalizeTreasure(p.treasure);
  player.relics = Array.isArray(p.relics) ? [...new Set<RelicId>(p.relics.filter((r: unknown) => typeof r === 'string' && r in RELICS))] : [];
  player.mapPieces = clamp(Math.floor(num(p.mapPieces, 0)), 0, MAP_PIECES);
  player.treasuresFound = Math.max(0, Math.floor(num(p.treasuresFound, 0)));

  player.fleet = normalizeFleet(p.fleet);

  const port = ISLAND_BY_ID[player.lastPort];
  return {
    version: SAVE_VERSION,
    savedAt: num(raw.savedAt, 0),
    player,
    pos: {
      x: clamp(num(raw.pos?.x, port.x), -HALF_WORLD, HALF_WORLD),
      z: clamp(num(raw.pos?.z, port.z + port.radius + 40), -HALF_WORLD, HALF_WORLD),
      heading: num(raw.pos?.heading, 0),
    },
    timeSec: Math.max(0, num(raw.timeSec, 0)),
    wind: {
      dir: num(raw.wind?.dir, 0),
      target: num(raw.wind?.target, num(raw.wind?.dir, 0)),
      timer: Math.max(0, num(raw.wind?.timer, CONFIG.wind.changeMinSec)),
    },
    market: {
      pressure:
        raw.market?.pressure && typeof raw.market.pressure === 'object'
          ? Object.fromEntries(
              Object.entries(raw.market.pressure).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)),
            ) as Record<string, number>
          : {},
      lastDay: Math.max(1, Math.floor(num(raw.market?.lastDay, 1))),
    },
  };
}

/**
 * JSON kaydı okur. Eski sürümleri göç zinciriyle güncel sürüme taşır.
 * Okunamayan, daha yeni sürümden gelen veya göçü olmayan kayıt için null döner.
 */
export function deserialize(
  json: string | null,
  migrations: Record<number, Migration> = MIGRATIONS,
  target: number = SAVE_VERSION,
): SaveData | null {
  if (!json) return null;
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || typeof raw.version !== 'number') return null;
  if (raw.version > target) return null;
  try {
    while (raw.version < target) {
      const m = migrations[raw.version];
      if (!m) return null;
      const from = raw.version;
      raw = m(raw);
      if (!raw || typeof raw !== 'object') return null;
      raw.version = from + 1;
    }
    return normalize(raw);
  } catch {
    return null;
  }
}

export function saveGame(storage: StorageLike, payload: SavePayload, now?: number): boolean {
  try {
    storage.setItem(SAVE_KEY, serialize(payload, now));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(storage: StorageLike): SaveData | null {
  try {
    return deserialize(storage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}

export function hasSave(storage: StorageLike): boolean {
  return loadGame(storage) !== null;
}

const PENDING_GOLD_KEY = 'karaBayrak.altinBekleyen';

/** Satın alınıp henüz oyuncuya geçmemiş altın (kayıttan ayrı tutulur, kayıt silinse de kaybolmaz). */
export function readPendingGold(storage: StorageLike): number {
  const v = Number(storage.getItem(PENDING_GOLD_KEY) ?? 0);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

export function writePendingGold(storage: StorageLike, gold: number): void {
  if (gold > 0) storage.setItem(PENDING_GOLD_KEY, String(Math.floor(gold)));
  else storage.removeItem(PENDING_GOLD_KEY);
}

export function clearSave(storage: StorageLike): void {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    /* yok say */
  }
}
