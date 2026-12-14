import type { IslandDef } from '../data/islands';
import { SHIPS, SHIP_ORDER, SHIP_TRADE_IN_FRAC } from '../data/ships';
import type { ShipId } from '../data/types';
import { cargoUsed } from './economy';
import { emptyUpgrades, type PlayerState } from './player';
import { computeStats } from './upgrades';

export type ShipBuyBlock = 'notSold' | 'notLarger' | 'gold' | 'cargo';

export interface ShipOffer {
  id: ShipId;
  /** Eski gemiden iade edilecek tutar. */
  tradeIn: number;
  /** Ödenecek net tutar (fiyat - iade). */
  net: number;
  ok: boolean;
  reason?: ShipBuyBlock;
}

/** Eski geminin iadesi: fiyatının yarısı (başlangıç şalupasının fiyatı 0'dır). */
export function tradeInValue(shipId: ShipId): number {
  return Math.floor(SHIPS[shipId].price * SHIP_TRADE_IN_FRAC);
}

/** Bu adada satılan, oyuncunun gemisiyle aynı ya da üst kademedeki gemiler (küçükten büyüğe) ve satın alınabilirlikleri. */
export function shipOffers(player: PlayerState, island: IslandDef): ShipOffer[] {
  const sold = island.services.shipSales ?? [];
  const cur = SHIPS[player.shipId].tier;
  return SHIP_ORDER.filter((id) => sold.includes(id)).map((id) => {
    const tradeIn = tradeInValue(player.shipId);
    const net = Math.max(0, SHIPS[id].price - tradeIn);
    // Aynı kademede başka kola ya da daha yüksek kademeye geçilebilir; küçülmek yok
    if (id === player.shipId || SHIPS[id].tier < cur) return { id, tradeIn, net, ok: false, reason: 'notLarger' as const };
    // Geliştirmeler sıfırlanacağı için yeni geminin ambarı taban değerdir; taşınan yük sığmalı
    if (cargoUsed(player.cargo) > computeStats(id, emptyUpgrades()).cargo) return { id, tradeIn, net, ok: false, reason: 'cargo' as const };
    if (player.gold < net) return { id, tradeIn, net, ok: false, reason: 'gold' as const };
    return { id, tradeIn, net, ok: true };
  });
}

/**
 * Gemi satın alır: eski gemi %50 iadeyle verilir, geliştirmeler yeni gemiye taşınmaz,
 * yeni gemi tam canla gelir. Ambar yeni gemide her zaman daha geniştir; yük korunur.
 */
export function buyShip(player: PlayerState, id: ShipId, island: IslandDef): ShipOffer {
  const offers = shipOffers(player, island);
  const offer = offers.find((o) => o.id === id);
  if (!offer) return { id, tradeIn: 0, net: 0, ok: false, reason: 'notSold' };
  if (!offer.ok) return offer;
  player.gold -= offer.net;
  player.shipId = id;
  player.upgrades = emptyUpgrades();
  const stats = computeStats(id, player.upgrades);
  player.hp = stats.maxHp;
  player.crew = stats.crew;
  return offer;
}
