import { avoidObstacles, updateEnemy, type AiWorld } from '../ai/enemyController';
import { CONFIG } from '../data/config';
import { ENEMIES, type EnemyDef } from '../data/enemies';
import { SHIPS } from '../data/ships';
import type { Enemy } from '../entities/ship';
import { namLevel } from '../logic/crew';
import { capture, captureBlock, fleetCombat, prizeCrew, type FleetShip } from '../logic/fleet';
import { angleDiff, bearing, clamp, dist, moveToward } from '../logic/mathx';
import { nearestSea } from '../world/land';
import type { Game } from '../game';

/** Yağmalanan gemi, filoya katılma kararı için bu kadar bekler (sn). */
export const PRIZE_WAIT = 14;
/** Canı bunun altına inen filo gemisi dövüşmez, geride durur. */
const RETREAT_FRAC = 0.25;
/** Bu uzaklıktan geride kalan gemi (kıyıya takılma, uzun kaçış) oyuncunun arkasına alınır. */
const LOST_DIST = 1100;

/** Filo gemilerinin denizdeki hâli: dizilişi, dövüşü, kaybı ve yeni gemi katma. */
export class FleetSystem {
  /** ps.fleet ile aynı sırada olmak zorunda değil; e.fleetId ile eşleşir. */
  ships: Enemy[] = [];
  /** Yanında durulan, filoya katılabilecek yağmalanmış gemi. */
  prize: Enemy | null = null;

  constructor(private readonly g: Game) {}

  private def(s: FleetShip): EnemyDef {
    const c = SHIPS[s.cls];
    const f = fleetCombat(s.cls);
    return {
      ...ENEMIES.navyPatrol,
      name: s.name,
      faction: s.look,
      behavior: 'aggressive',
      shipClass: s.cls,
      hp: s.maxHp,
      crew: s.crew,
      cannonsPerSide: f.cannons,
      damage: f.damage,
      reloadSec: f.reloadSec,
      maxSpeed: c.maxSpeed,
      turnRateDeg: c.turnRateDeg,
      accuracyDeg: 5,
      detectRange: 4000,
      loseRange: 6000,
      loot: { gold: [0, 0], goods: [] },
    };
  }

  private spawn(s: FleetShip, x: number, z: number, heading: number): Enemy {
    const g = this.g;
    const e = g.spawner.spawnEnemy(this.def(s), x, z, heading);
    e.ally = true;
    e.fleetId = s.id;
    e.plundered = true; // av göstergesi ve ganimet hesabı filoyu görmesin
    e.name = s.name;
    e.hp = s.hp;
    e.kin.speed = 0;
    e.setFlag('karaBayrak');
    this.ships.push(e);
    return e;
  }

  /** Dizilişte yerin dünya konumu: iki yanda biraz önde, üçüncüsü ilkinin önünde. Kamera arkadan baktığı için arkadaki gemi görünmez. */
  private slot(i: number, len: number, far = 0): { x: number; z: number } {
    const k = this.g.player.kin;
    const pl = this.g.player;
    const side = i === 1 ? -1 : 1;
    const lat = side * (40 + pl.width + len * 0.35);
    const back = far - (i === 2 ? 30 + pl.length + len : 22);
    const s = Math.sin(k.heading);
    const c = Math.cos(k.heading);
    return { x: k.x - s * back + c * lat, z: k.z - c * back - s * lat };
  }

  /** Oyuncu bir yere konunca (yükleme, seyir sonu, yeniden doğuş) filoyu yanına dizer. */
  regroup(): void {
    const g = this.g;
    this.prize = null;
    this.ships = this.ships.filter((e) => g.enemies.includes(e) && !e.sinking);
    g.ps.fleet.forEach((s, i) => {
      const at = this.slot(i, SHIPS[s.cls].length);
      const p = nearestSea(at.x, at.z, 30);
      const e = this.ships.find((x) => x.fleetId === s.id);
      if (e) {
        e.teleport(p.x, p.z, g.player.kin.heading);
        e.ai = 'wander';
      } else this.spawn(s, p.x, p.z, g.player.kin.heading);
    });
  }

  /** Limandan çıkınca: satılan gemi denizden kalkar, onarım işlenir. */
  refresh(): void {
    const g = this.g;
    for (const e of this.ships) {
      const s = g.ps.fleet.find((x) => x.id === e.fleetId);
      if (s) e.hp = s.hp;
      else {
        g.enemies = g.enemies.filter((x) => x !== e);
        g.removeShip(e);
      }
    }
    this.ships = this.ships.filter((e) => g.ps.fleet.some((s) => s.id === e.fleetId));
  }

  /** Bütün gemiler sahneden kaldırıldı. */
  reset(): void {
    this.ships = [];
    this.prize = null;
  }

  // ---------------------------------------------------------------- gemi katma

  /** Yağma bitti: gemi alınabilecek durumdaysa bir süre bekler. Alınamıyorsa nedeni (nam yetiyorsa) söylenir. */
  offer(e: Enemy): boolean {
    const g = this.g;
    if (e.tag || e.battle || e.ally || e.behavior === 'boss' || e.faction === 'ghost') return false;
    const cls = e.def.shipClass;
    const why = captureBlock(g.ps, namLevel(g.ps.nam), g.player.maxCrew, cls);
    if (why === 'crew') g.notes.push(`Bu gemiyi filona katmak için daha çok levent gerek (${prizeCrew(cls)} kişi ayrılacak)`, 'info');
    if (why !== null) return false;
    e.prizeT = PRIZE_WAIT;
    return true;
  }

  /** F / eylem düğmesi: yanındaki yağmalanmış gemiyi filoya katar. */
  take(): void {
    const g = this.g;
    const e = this.prize;
    if (!e || captureBlock(g.ps, namLevel(g.ps.nam), g.player.maxCrew, e.def.shipClass) !== null) return;
    this.prize = null;
    const look = e.faction;
    const s = capture(g.ps, e.def.shipClass, look, e.hp / e.maxHp, g.rng);
    g.player.crew = g.ps.crew;
    g.enemies = g.enemies.filter((x) => x !== e);
    const { x, z, heading } = e.kin;
    g.removeShip(e);
    this.spawn(s, x, z, heading);
    g.effects.sparkle(x, 8, z);
    g.soundscape.fanfare(false);
    g.notes.push(`${s.name} artık filonda! ${s.crew} levent gemiye geçti`, 'good');
    g.save();
  }

  // ---------------------------------------------------------------- adım

  /** Beklemedeki ganimet gemileri: süre dolunca yoluna gider. Oyuncunun yanındakini seçer. */
  stepPrizes(dt: number, alive: boolean): void {
    const g = this.g;
    const p = g.player.kin;
    this.prize = null;
    let best = Infinity;
    for (const e of g.enemies) {
      if (e.prizeT <= 0) continue;
      e.prizeT -= dt;
      if (e.prizeT <= 0) {
        e.ai = 'released';
        e.aiTime = 0;
        continue;
      }
      const d = dist(p.x, p.z, e.kin.x, e.kin.z);
      if (alive && d < CONFIG.loot.boardRange + 25 + e.length * 0.3 && d < best) {
        best = d;
        this.prize = e;
      }
    }
  }

  /** Filo gemisi ateş edebilir mi: yalnızca oyuncuya saldıran ya da oyuncunun vurduğu gemiler. */
  isFoe(o: Enemy): boolean {
    if (o.ally || o.sinking || o.ai === 'surrendered' || o.ai === 'released') return false;
    return this.g.quests.battle ? o.battle : o.provoked || o.ai === 'attack';
  }

  private target(e: Enemy): Enemy | null {
    const p = this.g.player.kin;
    let best: Enemy | null = null;
    let bd = 620;
    for (const o of this.g.enemies) {
      if (!this.isFoe(o) || dist(o.kin.x, o.kin.z, p.x, p.z) > 560) continue;
      const d = dist(o.kin.x, o.kin.z, e.kin.x, e.kin.z);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }

  /** Bir filo gemisinin kararı; hız çarpanını döndürür (geride kalan yetişsin). */
  control(e: Enemy, w: AiWorld): number {
    const g = this.g;
    const s = g.ps.fleet.find((x) => x.id === e.fleetId);
    if (s) s.hp = Math.max(1, Math.round(e.hp));
    const p = g.player.kin;
    const weak = e.hp < e.maxHp * RETREAT_FRAC;
    const foe = weak || !w.playerAlive ? null : this.target(e);
    if (foe) {
      e.ai = 'attack';
      updateEnemy(e, { ...w, player: foe, playerAlive: true, visibility: 1 });
      return 1.05;
    }

    e.ai = 'wander';
    const i = Math.max(0, g.ps.fleet.findIndex((x) => x.id === e.fleetId));
    const at = this.slot(i, e.length, weak ? 90 : 0);
    const d = dist(e.kin.x, e.kin.z, at.x, at.z);
    if (d > LOST_DIST) {
      const back = this.slot(i, e.length, 420);
      const sea = nearestSea(back.x, back.z, 30);
      e.teleport(sea.x, sea.z, p.heading);
      return 1;
    }
    // Yerine yakınken oyuncunun yönüne döner, uzaktayken yerine yönelir
    const near = clamp(1 - d / 70, 0, 1);
    const to = bearing(e.kin.x, e.kin.z, at.x, at.z);
    let desired = to + angleDiff(p.heading, to) * near;
    desired = avoidObstacles(e, desired, w.islands);
    e.rudder = moveToward(e.rudder, clamp(angleDiff(desired, e.kin.heading) * 2.5, -1, 1), CONFIG.sailing.rudderRate * w.dt);
    if (d > 70) {
      e.kin.sail = 2;
      return d > 220 ? 1.45 : 1.2;
    }
    // Yerindeyken oyuncunun hızına uyar (rüzgâr çarpanından bağımsız)
    const ahead = (e.kin.x - at.x) * Math.sin(p.heading) + (e.kin.z - at.z) * Math.cos(p.heading);
    const want = Math.max(0, p.speed - ahead * 0.35);
    e.kin.sail = want < 1 ? 0 : 2;
    return clamp(want / Math.max(1, e.handling.maxSpeed), 0, 1.45);
  }

  /** Filo gemisi battı: kayıttan silinir, leventler kaybolur. */
  lose(e: Enemy): void {
    const g = this.g;
    g.ps.fleet = g.ps.fleet.filter((s) => s.id !== e.fleetId);
    this.ships = this.ships.filter((x) => x !== e);
    g.notes.push(`${e.name} battı! Filon küçüldü`, 'bad');
  }
}
