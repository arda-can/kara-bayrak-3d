import { CONFIG } from '../data/config';
import { GOOD_IDS } from '../data/goods';
import type { IslandDef } from '../data/islands';
import type { GoodId } from '../data/types';
import { clamp, moveToward } from './mathx';
import type { PlayerState } from './player';
import { hash01 } from './rng';

/**
 * pressure: "ada:mal" anahtarıyla fiyat baskısı. Pozitif = oyuncu çok sattı (fiyat düşük),
 * negatif = oyuncu çok aldı (fiyat yüksek). Günler geçtikçe sıfıra döner.
 */
export interface MarketState {
  pressure: Record<string, number>;
  lastDay: number;
}

export function createMarket(day = 1): MarketState {
  return { pressure: {}, lastDay: day };
}

const key = (island: IslandDef, good: GoodId) => `${island.id}:${good}`;

export function cargoUsed(cargo: Record<GoodId, number>): number {
  let n = 0;
  for (const g of GOOD_IDS) n += cargo[g] ?? 0;
  return n;
}

/** Günlük dalgalanma çarpanı: 1 ± %20, (ada, mal, gün) için deterministik. */
export function dailyFactor(island: IslandDef, good: GoodId, day: number): number {
  return 1 + (hash01('price', island.id, good, day) * 2 - 1) * CONFIG.economy.fluctuation;
}

function midPrice(island: IslandDef, good: GoodId, day: number, market: MarketState): number | null {
  if (!island.services.market || !island.prices) return null;
  const base = island.prices[good];
  if (base === undefined) return null;
  const pressure = market.pressure[key(island, good)] ?? 0;
  return base * dailyFactor(island, good, day) * (1 - pressure);
}

/** Oyuncunun 1 birim için ödeyeceği fiyat. Pazar yoksa null. */
export function buyPrice(island: IslandDef, good: GoodId, day: number, market: MarketState): number | null {
  const mid = midPrice(island, good, day, market);
  return mid === null ? null : Math.max(1, Math.round(mid));
}

/** Oyuncunun 1 birim satınca alacağı fiyat. Pazar yoksa null. */
export function sellPrice(island: IslandDef, good: GoodId, day: number, market: MarketState): number | null {
  const mid = midPrice(island, good, day, market);
  return mid === null ? null : Math.max(1, Math.floor(mid * CONFIG.economy.sellSpread));
}

function addPressure(market: MarketState, island: IslandDef, good: GoodId, delta: number): void {
  const k = key(island, good);
  const max = CONFIG.economy.pressureMax;
  market.pressure[k] = clamp((market.pressure[k] ?? 0) + delta, -max, max);
}

export type TradeFail = 'noMarket' | 'gold' | 'cargoFull' | 'noStock' | 'invalid';
export interface TradeResult {
  ok: boolean;
  /** Gerçekleşen miktar (istenenden az olabilir). */
  qty: number;
  total: number;
  reason?: TradeFail;
}

/** Altın ve ambar yettiği kadar satın alır; her birim fiyatı biraz yükseltir. */
export function buyGoods(
  player: PlayerState,
  market: MarketState,
  island: IslandDef,
  good: GoodId,
  qty: number,
  day: number,
  capacity: number,
): TradeResult {
  if (!(qty > 0)) return { ok: false, qty: 0, total: 0, reason: 'invalid' };
  if (buyPrice(island, good, day, market) === null) return { ok: false, qty: 0, total: 0, reason: 'noMarket' };
  let bought = 0;
  let total = 0;
  let reason: TradeFail | undefined;
  for (let i = 0; i < Math.floor(qty); i++) {
    if (cargoUsed(player.cargo) >= capacity) {
      reason = 'cargoFull';
      break;
    }
    const price = buyPrice(island, good, day, market)!;
    if (player.gold < price) {
      reason = 'gold';
      break;
    }
    player.gold -= price;
    player.cargo[good] += 1;
    addPressure(market, island, good, -CONFIG.economy.pressurePerUnit);
    bought++;
    total += price;
  }
  return { ok: bought > 0, qty: bought, total, reason: bought > 0 ? undefined : reason };
}

/** Eldeki kadarını satar; her birim fiyatı biraz düşürür. */
export function sellGoods(
  player: PlayerState,
  market: MarketState,
  island: IslandDef,
  good: GoodId,
  qty: number,
  day: number,
): TradeResult {
  if (!(qty > 0)) return { ok: false, qty: 0, total: 0, reason: 'invalid' };
  if (sellPrice(island, good, day, market) === null) return { ok: false, qty: 0, total: 0, reason: 'noMarket' };
  const n = Math.min(Math.floor(qty), player.cargo[good] ?? 0);
  if (n <= 0) return { ok: false, qty: 0, total: 0, reason: 'noStock' };
  let total = 0;
  for (let i = 0; i < n; i++) {
    const price = sellPrice(island, good, day, market)!;
    player.gold += price;
    player.cargo[good] -= 1;
    addPressure(market, island, good, CONFIG.economy.pressurePerUnit);
    total += price;
  }
  return { ok: true, qty: n, total };
}

/** Gün ilerledikçe fiyat baskısı sıfıra doğru toparlanır. */
export function advanceMarket(market: MarketState, day: number): void {
  const days = day - market.lastDay;
  if (days <= 0) return;
  const recover = CONFIG.economy.pressureRecoveryPerDay * days;
  for (const k of Object.keys(market.pressure)) {
    const v = moveToward(market.pressure[k], 0, recover);
    if (v === 0) delete market.pressure[k];
    else market.pressure[k] = v;
  }
  market.lastDay = day;
}
