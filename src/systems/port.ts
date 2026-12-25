import { portClosed, portOwner } from '../logic/relations';
import { ownerName } from '../data/factions';
import { k } from '../ui/device';
import { CONFIG } from '../data/config';
import { ISLAND_BY_ID, type IslandDef } from '../data/islands';
import type { IslandId } from '../data/types';
import type { Enemy } from '../entities/ship';
import { dist } from '../logic/mathx';
import { canDock, inPortZone } from '../logic/rules';
import { RELIC_FX, relicMult } from '../data/relics';
import { prizeCrew } from '../logic/fleet';
import type { Game } from '../game';

/** Liman: yanaşma, menü açma/kapama, keşif, borda hedefi ve ekran ipuçları. */
export class PortSystem {
  /** Menüden yeni çıkılan limanda, bölgeden ayrılana kadar menü yeniden açılmaz. */
  portLock: IslandId | null = null;
  hint = '';
  boardTarget: Enemy | null = null;
  reopenPort: IslandDef | null = null;
  /** Akın yapılabilecek düşman liman. */
  raidTarget: IslandDef | null = null;
  /** Yanındaki yağmalanmış gemi filoya katılabilir. */
  canTakePrize = false;
  /** Görev eylemi (Kaz, Muharebe) düğme adı; yoksa null. */
  questAction: string | null = null;
  /** Şu an yanaşılmış liman (liman kamerası için). */
  current: IslandDef | null = null;
  /** Limana giriş anı (kamera süzülmesi için). */
  enteredAt = 0;

  constructor(private readonly g: Game) {}

  open(isl: IslandDef): void {
    const g = this.g;
    if (g.mode !== 'playing') return; // batmış/duraklatılmış oyuncu limana giremez
    g.mode = 'port';
    g.ps.lastPort = isl.id;
    g.ps.hp = g.player.hp;
    g.player.kin.speed = 0;
    g.player.kin.sail = 0;
    g.player.sailDmg = 0; // limanda yelkenler yamanır
    this.portLock = isl.id;
    g.portVisits++;
    g.quests.onEvent({ type: 'dock', port: isl.id });
    this.current = isl;
    this.enteredAt = performance.now();
    g.save();
    g.telemetry.docked();
    g.portMenu.open(isl);
  }

  close(): void {
    const g = this.g;
    this.current = null;
    g.refreshPlayerStats();
    g.fleet.refresh();
    g.mode = 'playing';
    g.save();
    g.telemetry.undocked();
  }

  /** Borda hedefi, liman girişi, keşif ve ekran ipucu. */
  step(): void {
    const g = this.g;
    const pl = g.player.kin;
    this.hint = '';
    this.reopenPort = null;
    this.raidTarget = null;
    this.questAction = null;
    const prize = g.fleet.prize;
    this.canTakePrize = prize !== null;

    // Keşif
    const range = CONFIG.world.discoverRange * relicMult(g.ps.relics, 'pergel', RELIC_FX.discoverMult);
    for (const isl of g.islands) {
      if (!g.ps.discovered.includes(isl.id) && dist(pl.x, pl.z, isl.x, isl.z) < isl.radius + range) {
        g.ps.discovered.push(isl.id);
        g.notes.push(`${isl.name} keşfedildi!`, 'good');
      }
    }

    // Borda edilebilecek en yakın teslim olmuş gemi
    this.boardTarget = null;
    let best = Infinity;
    let nearSurrendered = false;
    for (const e of g.enemies) {
      if (e.ai !== 'surrendered' || e.plundered) continue;
      const d = dist(pl.x, pl.z, e.kin.x, e.kin.z);
      if (d < 260) nearSurrendered = true;
      if (d < CONFIG.loot.boardRange + e.length * 0.3 && d < best) {
        best = d;
        this.boardTarget = e;
      }
    }

    // Liman
    // Muharebe sürerken limana sığınıp onarılmaz
    const zone = g.quests.battle ? null : g.islands.find((i) => inPortZone(i, pl.x, pl.z)) ?? null;
    if (this.portLock && !inPortZone(ISLAND_BY_ID[this.portLock], pl.x, pl.z, 25)) this.portLock = null;

    const quest = g.quests.prompt();
    if (this.boardTarget) {
      this.hint = k(`F: ${this.boardTarget.name} — borda et ve ganimeti al`, `${this.boardTarget.name}: Yağmala'ya bas`);
    } else if (prize) {
      const n = prizeCrew(prize.def.shipClass);
      this.hint = k(`F: ${prize.name} filona katılsın (${n} levent, ${Math.ceil(prize.prizeT)} sn)`, `Filoya kat: ${n} levent gemiye geçer (${Math.ceil(prize.prizeT)} sn)`);
    } else if (g.coast.raid) {
      this.hint = g.coast.raidHint();
    } else if (quest) {
      this.hint = quest.hint;
      this.questAction = quest.label || null;
    } else if (zone && g.coast.hostilePort(zone)) {
      if (g.coast.canRaid(zone)) {
        this.raidTarget = zone;
        this.hint = g.coast.raidPrompt(zone);
      } else {
        const o = portOwner(zone);
        this.hint = portClosed(zone, g.ps.rel) && o ? `${zone.name} limanı sana kapalı: ${ownerName(o)} seninle kan davalı` : `${zone.name} sana düşman: limana giremezsin`;
      }
    } else if (zone && this.portLock !== zone.id) {
      if (canDock(zone, pl.x, pl.z, pl.speed)) {
        this.open(zone);
        return;
      }
      this.hint = k(`${zone.name}: limana girmek için yavaşla (S)`, `${zone.name}: limana girmek için yelkeni kıs`);
    } else if (zone && this.portLock === zone.id && Math.abs(pl.speed) <= CONFIG.port.maxDockSpeed) {
      this.reopenPort = zone;
      this.hint = k(`F: ${zone.name} liman menüsü`, `${zone.name}: Liman düğmesi`);
    } else if (g.borderDepth > 0.05) {
      this.hint = 'Açık deniz akıntısı seni geri itiyor';
    } else if (nearSurrendered) {
      this.hint = k('Teslim olan gemiye yanaş (F ile borda)', 'Teslim olan gemiye yanaş ve yağmala');
    }
  }
}
