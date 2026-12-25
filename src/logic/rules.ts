import { CONFIG } from '../data/config';
import type { IslandDef } from '../data/islands';
import { dist } from './mathx';
import { emptyCargo, type PlayerState } from './player';
import { cargoUsed } from './economy';
import { computeStats } from './upgrades';
import { RELIC_FX, relicMult } from '../data/relics';
import { fleetCrew } from './fleet';

/** Oyun günü (1'den başlar). 1 gün = 3 gerçek dakika. */
export function dayOf(timeSec: number): number {
  return Math.floor(Math.max(0, timeSec) / CONFIG.time.dayLengthSec) + 1;
}

/**
 * Teslim kuralı: can %20'nin veya mürettebat %25'in altına inerse
 * (ve gemi hâlâ su üstündeyse) beyaz bayrak çeker.
 */
export function shouldSurrender(
  hp: number,
  maxHp: number,
  crew: number,
  maxCrew: number,
  hpFrac: number = CONFIG.surrender.hpFrac,
  crewFrac: number = CONFIG.surrender.crewFrac,
): boolean {
  if (hp <= 0) return false;
  if (hp / maxHp < hpFrac) return true;
  if (maxCrew > 0 && crew / maxCrew < crewFrac) return true;
  return false;
}

export interface DeathPenalty {
  goldLost: number;
  cargoLost: number;
}

/**
 * Ölüm cezası: yükün tamamı ve altının %30'u kaybolur, gemi %50 canla döner.
 * Yeniden doğma yeri player.lastPort'tur.
 */
export function applyDeathPenalty(player: PlayerState): DeathPenalty {
  const goldLost = Math.floor(player.gold * CONFIG.death.goldLossFrac * relicMult(player.relics, 'muska', RELIC_FX.deathGold));
  const cargoLost = cargoUsed(player.cargo);
  player.gold -= goldLost;
  player.cargo = emptyCargo();
  player.hp = Math.ceil(computeStats(player.shipId, player.upgrades).maxHp * CONFIG.death.respawnHpFrac);
  const maxCrew = computeStats(player.shipId, player.upgrades).crew;
  player.crew = Math.max(player.crew, Math.ceil(maxCrew * 0.5));
  player.stats.deaths += 1;
  return { goldLost, cargoLost };
}

/**
 * Günlük tayfa ücreti (filodaki leventler dahil; adam başı CONFIG.crew.wagePerDay, seyirdeki kumanya ile aynı oran).
 * Altın yetmezse ödenemeyen adamların yarısı gemiyi terk eder.
 */
export function payWages(player: PlayerState, days = 1): { paid: number; deserted: number } {
  const due = Math.ceil((player.crew + fleetCrew(player)) * CONFIG.crew.wagePerDay * days * relicMult(player.relics, 'kazan', RELIC_FX.wageMult));
  if (due <= 0) return { paid: 0, deserted: 0 };
  if (player.gold >= due) {
    player.gold -= due;
    return { paid: due, deserted: 0 };
  }
  const paid = player.gold;
  player.gold = 0;
  // Ödenmeyenlerin yarısı kaçar, ama gemi yürüyecek kadar (kadronun yarısı) kalır: parasız oyuncu batağa saplanmasın
  const floor = Math.ceil(computeStats(player.shipId, player.upgrades).crew * 0.5);
  const unpaidMen = Math.ceil(((due - paid) / due) * player.crew);
  const deserted = Math.max(0, Math.min(player.crew - floor, Math.ceil(unpaidMen / 2)));
  player.crew -= deserted;
  return { paid, deserted };
}

/** Konum, adanın liman bölgesinde mi? */
export function inPortZone(island: IslandDef, x: number, z: number, extra = 0): boolean {
  return dist(island.x, island.z, x, z) <= island.radius + CONFIG.port.dockRange + extra;
}

/** Liman menüsü açılmalı mı: bölgede, yeterince yavaş ve liman kilidi yok. */
export function canDock(island: IslandDef, x: number, z: number, speed: number): boolean {
  return inPortZone(island, x, z) && Math.abs(speed) <= CONFIG.port.maxDockSpeed;
}
