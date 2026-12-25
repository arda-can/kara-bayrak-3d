import { k } from '../ui/device';
import { updateEnemy, type AiWorld } from '../ai/enemyController';
import { pickWaypoint } from '../ai/spawnRules';
import { CONFIG } from '../data/config';
import { coastDist, collideShip, terrainHeight } from '../world/land';
import { Cannonball, Crate } from '../entities/projectiles';
import type { Enemy, Ship } from '../entities/ship';
import { applyDamage, broadsideShots, pointHitsShip, stepBall, type Side } from '../logic/combat';
import { emptyLoot, sinkLoot, splitIntoCrates, takeLoot, type TakeResult } from '../logic/loot';
import { dist } from '../logic/mathx';
import { GROUP_SHARE } from '../logic/relations';
import { GROUPS } from '../data/factions';
import { RELIC_FX, relicMult } from '../data/relics';
import { dayFraction, visibility } from '../world/daylight';
import { AMMO, NAM_GAIN, addSailDamage, crewLoss, crewReloadMult, merchantsFear, namLevel } from '../logic/crew';
import { randRange } from '../logic/rng';
import { applyWorldBounds, resolveCircleCollision, stepKinematics } from '../logic/sailing';
import { describeGoods, fmt } from '../ui/dom';
import { waveHeight } from '../world/ocean';
import { STORM_SPREAD } from '../logic/weather';
import type { Game } from '../game';

/** Savaş: ateş, güllelerin uçuşu ve isabeti, hasar sayıları, düşman yapay zekâsı, batırma, borda ve ganimet. */
export class CombatSystem {
  /** Aynı gemiye kısa sürede inen hasarlar tek sayıda toplanıp gösterilir. */
  readonly dmgAcc = new Map<number, { ship: Ship; dmg: number; t: number; taken: boolean }>();

  constructor(private readonly g: Game) {}

  fire(ship: Ship, side: Side, aimOffset: number, fromPlayer: boolean): void {
    const g = this.g;
    if (ship.reload[side] > 0 || ship.cannonsPerSide <= 0) return;
    if (ship.crew <= 0) return;
    let ammo = ship.ammo;
    if (fromPlayer) {
      ammo = g.ps.ammo;
      const need = AMMO[ammo].powder;
      if (need > 0) {
        if (g.ps.cargo.powder >= need) g.ps.cargo.powder -= need;
        else {
          g.notes.push(`Barut bitti: ${AMMO[ammo].name} atılamıyor, gülleye geçildi`, 'bad');
          ammo = g.ps.ammo = 'ball';
        }
      }
    }
    const a = AMMO[ammo];
    const opts = { rangeMult: a.range, spreadDeg: a.spreadDeg + g.weather.storm * STORM_SPREAD };
    for (const shot of broadsideShots(ship.kin, ship, ship.cannonsPerSide, side, g.rng, aimOffset, opts)) {
      const b = new Cannonball(shot, ship.damage, fromPlayer, ammo, (ship as Enemy).ally === true);
      g.scene.add(b.mesh);
      g.balls.push(b);
    }
    ship.recoil(side);
    ship.reload[side] = ship.reloadSec * crewReloadMult(ship.crew, ship.maxCrew);
    if (fromPlayer) {
      g.shotsFired++;
      if (g.telemetry.enabled) g.telemetry.shot(g.nearestPrey());
      g.cam.addShake(0.35 + Math.min(1.2, ship.cannonsPerSide * 0.08));
    }
  }

  noteDamage(ship: Ship, dmg: number, taken: boolean): void {
    const cur = this.dmgAcc.get(ship.id);
    if (cur) cur.dmg += dmg;
    else this.dmgAcc.set(ship.id, { ship, dmg, t: 0.3, taken });
  }

  /** Kaleye inen hasar: kalenin üstünde sayı olarak görünür. */
  noteFortDamage(f: { x: number; y: number; z: number }, dmg: number): void {
    this.g.bars.pop(f.x, f.y + 10, f.z, `-${Math.max(1, Math.round(dmg))}`, 'dealt');
  }

  /** Kısa sürede ölen tayfa tek bildirimde toplanır. */
  crewLostAcc = 0;
  private crewNoteT = 0;

  flushDamage(dt: number): void {
    if (this.crewLostAcc > 0) {
      this.crewNoteT += dt;
      if (this.crewNoteT > 0.6) {
        const n = this.crewLostAcc;
        this.g.notes.push(`${n} tayfa öldü${this.g.player.crew / Math.max(1, this.g.player.maxCrew) < 0.6 ? ': toplar yavaş dolacak' : ''}`, 'bad');
        this.crewLostAcc = 0;
        this.crewNoteT = 0;
      }
    }
    for (const [id, e] of this.dmgAcc) {
      e.t -= dt;
      if (e.t > 0) continue;
      const p = e.ship.view.root.position;
      this.g.bars.pop(p.x, e.ship.length * 0.5 + 6, p.z, `-${Math.max(1, Math.round(e.dmg))}`, e.taken ? 'taken' : 'dealt');
      this.dmgAcc.delete(id);
    }
  }

  private describeTake(r: TakeResult): string {
    const parts: string[] = [];
    if (r.gold > 0) parts.push(`+${fmt(r.gold)} altın`);
    const goods = describeGoods(r.goods);
    if (goods) parts.push(goods);
    return parts.join(', ');
  }

  private collect(r: TakeResult, x: number, z: number, boardedUid: number | null = null): void {
    if (this.g.telemetry.enabled) this.g.telemetry.loot(r, boardedUid);
    const text = this.describeTake(r);
    if (text) this.g.notes.push(text, 'good');
    if (r.leftBehind > 0) this.g.notes.push(`Ambar dolu: ${r.leftBehind} mal alınamadı`, 'bad');
    this.g.effects.sparkle(x, 4, z);
  }

  /** Teslim olan gemiye borda: ganimetin tamamı alınır, gemi serbest kalır. */
  board(e: Enemy): void {
    const g = this.g;
    e.loot.gold = Math.floor(e.loot.gold * relicMult(g.ps.relics, 'muhur', RELIC_FX.plunderGold));
    const r = takeLoot(g.ps, e.loot, g.stats.cargo);
    if (g.ps.group && r.gold > 0) {
      const share = Math.floor(r.gold * GROUP_SHARE);
      g.ps.gold -= share;
      r.gold -= share;
      g.notes.push(`${GROUPS[g.ps.group].name} payı: ${fmt(share)} altın`, 'info');
    }
    e.plundered = true;
    g.deed(e, 'plunder');
    e.loot = emptyLoot();
    e.ai = 'released';
    e.aiTime = 0;
    e.wp = pickWaypoint(g.rng, g.islands, e.kin.x, e.kin.z);
    g.ps.stats.plundered += 1;
    g.notes.push(`${e.name} yağmalandı!`, 'good');
    g.gainNam(NAM_GAIN.plunder);
    this.collect(r, e.kin.x, e.kin.z, e.id);
    g.quests.lootPiece(e, 'plunder');
    g.quests.onEvent({ type: 'plunder', owner: e.owner, tag: e.tag });
    // Filoda yer varsa gemi bir süre bekler: ikinci F ile katılır
    if (g.fleet.offer(e)) e.ai = 'surrendered';
  }

  /** Batışın görüntüsü ve sesi: silahlı büyük geminin cephaneliği patlar. */
  wreck(s: Ship): void {
    const g = this.g;
    const { x, z } = s.kin;
    const big = s.length / 34;
    if (s.damage > 0 && s.length >= 26) {
      const at = s.deckPoint(-0.35);
      g.effects.explosion(at.x, at.y, at.z, Math.min(1.7, 0.6 + big * 0.55));
      g.sfx.explode(x, z);
      if (dist(x, z, g.player.kin.x, g.player.kin.z) < 320) g.cam.addShake(1.8);
    } else {
      g.effects.hit(x, 4, z);
    }
    g.effects.splash(x, z, 2);
    g.effects.debris(x, z, 6 + Math.round(s.length / 4), s.length * 0.4);
    g.sfx.splash(x, z, 3);
  }

  /** byPlayer: müttefikin batırdığı gemi oyuncuya nam ve ilişki yazmaz. */
  sinkEnemy(e: Enemy, byPlayer = true): void {
    const g = this.g;
    e.ai = 'sinking';
    e.sinkT = 0;
    e.kin.sail = 0;
    if (byPlayer) {
      g.ps.stats.sunk += 1;
      g.deed(e, 'sink');
      g.gainNam(e.behavior === 'boss' ? NAM_GAIN.sinkBoss : e.def.faction === 'merchant' ? NAM_GAIN.sinkMerchant : NAM_GAIN.sinkArmed);
    }
    this.wreck(e);
    if (e.fleetId !== null) {
      g.fleet.lose(e);
      return;
    }
    let crates = 0;
    if (!e.plundered) {
      for (const loot of splitIntoCrates(sinkLoot(e.loot), CONFIG.loot.crateCount, g.rng)) {
        const c = new Crate(
          e.kin.x + randRange(g.rng, -14, 14),
          e.kin.z + randRange(g.rng, -14, 14),
          loot,
          CONFIG.loot.crateLifetimeSec,
        );
        g.scene.add(c.mesh);
        g.crates.push(c);
        crates++;
      }
    }
    e.loot = emptyLoot();
    g.notes.push(`${e.name} battı!${crates > 0 ? ' Sandıklar denizde, 30 saniyen var.' : ''}`, 'info');
    if (byPlayer) {
      if (!e.plundered) g.quests.lootPiece(e, 'sink');
      g.quests.onEvent({ type: 'sink', owner: e.owner, tag: e.tag });
    }
  }

  /** Muharebede herkesin kendi hedefi var: müttefik en yakın düşmanı, düşman en yakın bizden gemiyi seçer. */
  private battleWorld(e: Enemy, w: AiWorld, alive: boolean): AiWorld {
    const g = this.g;
    if (!e.ally && !e.battle) return w;
    if (e.ally && e.ai !== 'released' && e.hp < e.maxHp * 0.25) {
      e.ai = 'released';
      e.aiTime = 0;
      g.notes.push(`${e.name} ağır yara aldı, geri çekiliyor`, 'bad');
    }
    let best: Ship | null = e.battle && alive ? g.player : null;
    let bd = best ? dist(e.kin.x, e.kin.z, best.kin.x, best.kin.z) : Infinity;
    for (const o of g.enemies) {
      if (o.sinking || o.ai === 'surrendered' || o.ai === 'released' || !(e.ally ? o.battle : o.ally)) continue;
      const d = dist(e.kin.x, e.kin.z, o.kin.x, o.kin.z);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best ? { ...w, player: best, playerAlive: true, visibility: 1 } : { ...w, playerAlive: false };
  }

  /** Saldıran gemi, oyuncudan belirgin yakındaki filo gemisini hedef alır. */
  private nearerFoe(e: Enemy, w: AiWorld): AiWorld {
    const g = this.g;
    if (e.ai !== 'attack' || g.fleet.ships.length === 0) return w;
    let best: Ship | null = null;
    let bd = dist(e.kin.x, e.kin.z, g.player.kin.x, g.player.kin.z) * 0.7;
    for (const f of g.fleet.ships) {
      if (f.sinking) continue;
      const d = dist(e.kin.x, e.kin.z, f.kin.x, f.kin.z);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    return best ? { ...w, player: best } : w;
  }

  stepEnemies(dt: number, alive: boolean): void {
    const g = this.g;
    const pl = g.player;
    const world: AiWorld = {
      player: pl,
      playerAlive: alive,
      windDir: g.wind.dir,
      dt,
      rng: g.rng,
      islands: g.islands,
      fire: (e, side, off) => this.fire(e, side, off, false),
      merchantFear: merchantsFear(namLevel(g.ps.nam)),
      visibility: visibility(dayFraction(g.timeSec)) * g.weather.sight,
      onSurrender: (e) => {
        e.showWhiteFlag();
        g.notes.push(k(`${e.name} teslim oldu! Yanaş ve F ile borda et`, `${e.name} teslim oldu! Yanaş ve yağmala`), 'good');
      },
    };

    let removed = false;
    for (const e of g.enemies) {
      e.savePrev();
      if (e.sinking) {
        e.sinkT += dt;
        e.kin.speed *= 0.96;
        e.kin.x += Math.sin(e.kin.heading) * e.kin.speed * dt;
        e.kin.z += Math.cos(e.kin.heading) * e.kin.speed * dt;
        if (e.sinkT >= CONFIG.death.sinkDuration) removed = true;
        continue;
      }
      let pace = 1;
      if (e.fleetId !== null) pace = g.fleet.control(e, world);
      else updateEnemy(e, g.quests.battle ? this.battleWorld(e, world, alive) : this.nearerFoe(e, world));
      stepKinematics(e.kin, e.rudder, e.handling, g.wind.dir, dt, pace * g.weather.wind);
      applyWorldBounds(e.kin, dt);
      collideShip(e.kin, e.length, e.width, e.handling.maxSpeed, dt);
      e.tickRigging(dt);
      e.tickReload(dt);

      // Oyuncuyla iç içe geçmeyi önle
      const d = dist(pl.kin.x, pl.kin.z, e.kin.x, e.kin.z);
      const min = (pl.length + e.length) * 0.3;
      if (alive && d < min && d > 1e-3) {
        // Müttefik kenara çekilir: filo oyuncuyu itmez, yolunu kesmez
        const share = e.ally ? 1 : 0.5;
        const push = min - d;
        const nx = (e.kin.x - pl.kin.x) / d;
        const nz = (e.kin.z - pl.kin.z) / d;
        e.kin.x += nx * push * share;
        e.kin.z += nz * push * share;
        pl.kin.x -= nx * push * (1 - share);
        pl.kin.z -= nz * push * (1 - share);
      }

      // İşi bitmiş, uzakta kalmış gemileri sessizce kaldır
      const done = e.ai === 'released' || e.ai === 'surrendered';
      e.idleFar = done && d > 750 ? e.idleFar + dt : 0;
      if (e.idleFar > 12) {
        e.sinkT = CONFIG.death.sinkDuration;
        removed = true;
      }
    }

    if (removed) {
      g.enemies = g.enemies.filter((e) => {
        if (e.sinkT < CONFIG.death.sinkDuration) return true;
        g.removeShip(e);
        if (g.port.boardTarget === e) g.port.boardTarget = null;
        return false;
      });
    }
  }

  stepBalls(dt: number, alive: boolean): void {
    const g = this.g;
    const pl = g.player;
    let anyDead = false;
    for (const b of g.balls) {
      if (b.dead) {
        anyDead = true;
        continue;
      }
      if (!b.fired) {
        b.delay -= dt;
        if (b.delay > 0) continue;
        b.fired = true;
        const sp = Math.hypot(b.vx, b.vz) || 1;
        g.effects.muzzle(b.x, b.y, b.z, b.vx / sp, b.vz / sp);
        g.sfx.cannon(b.x, b.z, b.fromPlayer);
      }
      b.savePrev();
      stepBall(b, dt);
      b.trailT -= dt;
      if (b.trailT <= 0) {
        b.trailT = 0.045;
        g.effects.trail(b.x, b.y, b.z);
      }

      if (b.fromPlayer || b.ally) {
        for (const e of g.enemies) {
          // Müttefikler arası dost ateşi yok; müttefik güllesi teslim olan gemiyi batırmaz
          if (e.sinking || e.ally || (b.ally && !g.fleet.isFoe(e)) || !pointHitsShip(b.x, b.y, b.z, e.box)) continue;
          const hull = b.damage * AMMO[b.ammo].hull;
          e.hp = applyDamage(e.hp, hull);
          e.crew -= crewLoss(b.damage, b.ammo, e.crew, g.rng);
          e.sailDmg = addSailDamage(e.sailDmg, b.damage, b.ammo);
          if (b.fromPlayer) {
            if (!e.provoked) g.deed(e, 'attack');
            e.provoked = true;
            if (g.telemetry.enabled) g.telemetry.hit(g.targetView(e), hull);
            this.noteDamage(e, hull, false);
          }
          e.sinceHit = 0;
          g.effects.hit(b.x, Math.max(2, b.y), b.z);
          g.sfx.hit(b.x, b.z);
          b.dead = true;
          // Filonun batırdığı oyuncunun hanesine yazılır; muharebedeki reislerinki yazılmaz
          if (e.hp <= 0) this.sinkEnemy(e, b.fromPlayer || !g.quests.battle);
          break;
        }
      } else if (alive && g.mode === 'playing' && pointHitsShip(b.x, b.y, b.z, pl.box)) {
        if (!g.god && g.timeSec >= g.graceUntil) {
          const hull = b.damage * AMMO[b.ammo].hull;
          pl.hp = applyDamage(pl.hp, hull);
          g.ps.hp = pl.hp;
          const lost = crewLoss(b.damage, b.ammo, pl.crew, g.rng);
          if (lost > 0) {
            pl.crew -= lost;
            g.ps.crew = pl.crew;
            this.crewLostAcc += lost;
          }
          pl.sailDmg = addSailDamage(pl.sailDmg, b.damage, b.ammo);
          if (g.telemetry.enabled) g.telemetry.taken(hull);
          this.noteDamage(pl, hull, true);
        }
        g.effects.hit(b.x, Math.max(2, b.y), b.z);
        g.sfx.hit(b.x, b.z);
        g.cam.addShake(1.4);
        b.dead = true;
        if (pl.hp <= 0) g.die();
      } else if (g.quests.battle || g.fleet.ships.length > 0) {
        for (const e of g.quests.battle ? [...g.quests.battle.allies, ...g.fleet.ships] : g.fleet.ships) {
          if (e.sinking || !pointHitsShip(b.x, b.y, b.z, e.box)) continue;
          // Adı bilinen reisler batmaz, geri çekilir; filo gemisi batabilir
          e.hp = Math.max(e.fleetId === null ? 1 : 0, e.hp - b.damage * AMMO[b.ammo].hull);
          e.sinceHit = 0;
          g.effects.hit(b.x, Math.max(2, b.y), b.z);
          g.sfx.hit(b.x, b.z);
          b.dead = true;
          if (e.hp <= 0) this.sinkEnemy(e, false);
          break;
        }
      }

      if (!b.dead) {
        // Karaya çarpan gülle toz kaldırır; kaleye düşerse hasar verir
        if (b.y < 200 && coastDist(b.x, b.z) > -2 && b.y <= terrainHeight(b.x, b.z) + 0.5) {
          g.effects.smoke(b.x, Math.max(3, b.y), b.z, 0xcbb98a);
          g.sfx.thud(b.x, b.z);
          if (b.fromPlayer && g.coast.ballHitLand(b.x, b.z, b.damage * AMMO[b.ammo].hull)) g.effects.hit(b.x, Math.max(3, b.y), b.z);
          b.dead = true;
        }
      }
      if (!b.dead && b.y <= waveHeight(b.x, b.z, g.waveTime) * 0.7) {
        g.effects.splash(b.x, b.z);
        g.sfx.splash(b.x, b.z);
        b.dead = true;
      }
      if (b.dead) anyDead = true;
    }
    if (anyDead) {
      g.balls = g.balls.filter((b) => {
        if (!b.dead) return true;
        g.scene.remove(b.mesh);
        return false;
      });
    }
  }

  stepCrates(dt: number, alive: boolean): void {
    const g = this.g;
    const pl = g.player.kin;
    let changed = false;
    for (const c of g.crates) {
      c.ttl -= dt;
      if (alive && c.ttl > 0 && dist(pl.x, pl.z, c.x, c.z) < CONFIG.loot.cratePickupRange) {
        this.collect(takeLoot(g.ps, c.loot, g.stats.cargo), c.x, c.z);
        if (c.rescue > 0) g.rescue(c.rescue);
        c.ttl = 0;
      }
      if (c.ttl <= 0) changed = true;
    }
    if (changed) {
      g.crates = g.crates.filter((c) => {
        if (c.ttl > 0) return true;
        g.scene.remove(c.mesh);
        return false;
      });
    }
  }
}
