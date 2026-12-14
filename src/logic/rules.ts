import { CONFIG } from '../data/config';
import type { IslandDef } from '../data/islands';
import { dist } from './mathx';
import { emptyCargo, type PlayerState } from './player';
import { cargoUsed } from './economy';
import { computeStats } from './upgrades';

/** Oyun günü (1'den başlar). 1 gün = 3 gerçek dakika. */
export function dayOf(timeSec: number): number {
  return Math.floor(Math.max(0, timeSec) / CONFIG.time.dayLengthSec) + 1;
}

/**
 * Teslim kuralı: can %20'nin veya mürettebat %25'in altına inerse
 * (ve gemi hâlâ su üstündeyse) beyaz bayrak çeker.
 */
export function shouldSurrender(hp: number, maxHp: number, crew: number, maxCrew: number): boolean {
  if (hp <= 0) return false;
  if (hp / maxHp < CONFIG.surrender.hpFrac) return true;
  if (maxCrew > 0 && crew / maxCrew < CONFIG.surrender.crewFrac) return true;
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
  const goldLost = Math.floor(player.gold * CONFIG.death.goldLossFrac);
  const cargoLost = cargoUsed(player.cargo);
  player.gold -= goldLost;
  player.cargo = emptyCargo();
  player.hp = Math.ceil(computeStats(player.shipId, player.upgrades).maxHp * CONFIG.death.respawnHpFrac);
  const maxCrew = computeStats(player.shipId, player.upgrades).crew;
  player.crew = Math.max(player.crew, Math.ceil(maxCrew * 0.5));
  player.stats.deaths += 1;
  return { goldLost, cargoLost };
}

/** Konum, adanın liman bölgesinde mi? */
export function inPortZone(island: IslandDef, x: number, z: number, extra = 0): boolean {
  return dist(island.x, island.z, x, z) <= island.radius + CONFIG.port.dockRange + extra;
}

/** Liman menüsü açılmalı mı: bölgede, yeterince yavaş ve liman kilidi yok. */
export function canDock(island: IslandDef, x: number, z: number, speed: number): boolean {
  return inPortZone(island, x, z) && Math.abs(speed) <= CONFIG.port.maxDockSpeed;
}
