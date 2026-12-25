import { desiredEnemyCount, navyChance, pickSpawnPoint, pickWaypoint } from '../ai/spawnRules';
import { CONFIG } from '../data/config';
import { ENEMIES, type EnemyDef } from '../data/enemies';
import { SHIPS } from '../data/ships';
import type { EnemyTypeId } from '../data/types';
import { Enemy } from '../entities/ship';
import { generateLoot } from '../logic/loot';
import { DEG, dist } from '../logic/mathx';
import { randRange } from '../logic/rng';
import { behaviorFor, pickOwner, pickTemplate, shipName, type Category } from '../ai/owners';
import type { OwnerId } from '../data/factions';
import { namLevel } from '../logic/crew';
import type { Game } from '../game';

/** Düşman doğurma ve dünya trafiğinin dengelenmesi. */
export class SpawnSystem {
  /** Bir sonraki dengeleme turuna kalan süre (sn). */
  timer = 0;

  constructor(private readonly g: Game) {}

  spawnEnemy(def: EnemyDef, x: number, z: number, heading: number): Enemy {
    const g = this.g;
    const cls = SHIPS[def.shipClass];
    const e = new Enemy(
      def,
      {
        faction: def.faction,
        spec: { length: cls.length, width: cls.width, masts: cls.masts, cannonsPerSide: def.cannonsPerSide, oars: cls.oars, lateen: cls.lateen },
        x,
        z,
        heading,
        maxSpeed: def.maxSpeed,
        turnRate: def.turnRateDeg * DEG,
        hp: def.hp,
        maxHp: def.hp,
        crew: def.crew,
        cannonsPerSide: def.cannonsPerSide,
        damage: def.damage,
        reloadSec: def.reloadSec,
      },
      generateLoot(def, g.rng),
    );
    e.wp = pickWaypoint(g.rng, g.islands, x, z);
    e.kin.sail = 1;
    e.kin.speed = def.maxSpeed * 0.4;
    g.scene.add(e.view.root);
    g.enemies.push(e);
    return e;
  }

  spawnRandomEnemy(minPlayerDist: number = CONFIG.spawn.minPlayerDist, maxPlayerDist = Infinity, force?: Category): Enemy | null {
    const g = this.g;
    const progress = g.ps.stats.plundered + g.ps.stats.sunk;
    const r = g.rng();
    const nc = navyChance(progress);
    // Korsanlar oyuncu namlandıkça sıklaşır; ilk saatlerde deniz çoğunlukla tüccar
    const cc = Math.min(CONFIG.spawn.corsairChance, 0.1 + progress * 0.015);
    const cat: Category = force ?? (r < nc ? 'navy' : r < nc + cc ? 'corsair' : 'merchant');
    const sp = pickSpawnPoint(g.rng, g.islands, g.player.kin.x, g.player.kin.z, minPlayerDist, 160, {
      maxPlayerDist,
      occupied: g.enemies.filter((e) => !e.sinking).map((e) => e.kin),
    });
    if (!sp) return null;
    const def = pickTemplate(g.rng, cat, progress);
    const owner = pickOwner(g.rng, cat, sp.x, sp.z, g.ps.group);
    const e = this.spawnEnemy(def, sp.x, sp.z, sp.heading);
    this.assignOwner(e, cat, owner);
    return e;
  }

  /** İlişkiler değişince henüz kızışmamış gemilerin tavrını tazeler. */
  refreshBehaviors(): void {
    const g = this.g;
    const lv = namLevel(g.ps.nam);
    for (const e of g.enemies) {
      if (!e.owner || !e.category || e.tag || e.ally || e.battle || e.sinking || e.ai === 'surrendered' || e.ai === 'released') continue;
      e.behavior = behaviorFor(e.category, e.owner, g.ps.rel, g.ps.group, lv);
    }
  }

  assignOwner(e: Enemy, cat: Category, owner: OwnerId): void {
    const g = this.g;
    e.owner = owner;
    e.category = cat;
    e.behavior = behaviorFor(cat, owner, g.ps.rel, g.ps.group, namLevel(g.ps.nam));
    e.name = shipName(e.def, owner);
    e.setFlag(owner);
  }

  debugSpawn(type: EnemyTypeId): void {
    const g = this.g;
    const k = g.player.kin;
    const a = k.heading + randRange(g.rng, -0.6, 0.6);
    this.spawnEnemy(ENEMIES[type], k.x + Math.sin(a) * 200, k.z + Math.cos(a) * 200, k.heading);
    g.notes.push(`${ENEMIES[type].name} doğdu`, 'info');
  }

  /** Oturum başında dünyayı doldurur: önce oyuncunun çevresi, sonra dünya rotaları. */
  fillWorld(): void {
    const g = this.g;
    const want = desiredEnemyCount(g.ps.stats.plundered + g.ps.stats.sunk);
    // İlk yelken açışta da trafik görülsün; kalan gemiler dünya rotalarını doldurur.
    // İlk yelken açışta yakında av olsun
    for (let i = 0; i < CONFIG.spawn.nearbyEnemies; i++) this.spawnRandomEnemy(420, 1300, i === 0 ? 'merchant' : undefined);
    for (let i = g.enemies.length; i < want; i++) this.spawnRandomEnemy();
  }

  step(dt: number): void {
    const g = this.g;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 2.5;
    if (g.quests.battle) return; // muharebeye rastgele trafik karışmasın
    const active = g.enemies.filter((e) => !e.sinking && !e.ally);
    const p = g.player.kin;
    const nearby = active.filter((e) => e.ai !== 'released' && e.ai !== 'surrendered'
      && dist(p.x, p.z, e.kin.x, e.kin.z) < CONFIG.spawn.nearbyRange).length;
    const want = desiredEnemyCount(g.ps.stats.plundered + g.ps.stats.sunk);
    if (active.length < want) {
      this.spawnRandomEnemy(CONFIG.spawn.minPlayerDist, nearby < CONFIG.spawn.nearbyEnemies ? CONFIG.spawn.nearbyRange : Infinity);
    } else if (nearby < CONFIG.spawn.nearbyEnemies) {
      // Görüş ve mini harita dışındaki dokunulmamış trafiği yeni bölgeye dağıt.
      const far = active.filter((e) => e.ai === 'wander' && !e.tag && !e.ally && !e.provoked && e.hp === e.maxHp
        && dist(p.x, p.z, e.kin.x, e.kin.z) > CONFIG.spawn.recycleDist)
        .sort((a, b) => dist(p.x, p.z, b.kin.x, b.kin.z) - dist(p.x, p.z, a.kin.x, a.kin.z))[0];
      if (far && this.spawnRandomEnemy(CONFIG.spawn.minPlayerDist, CONFIG.spawn.nearbyRange)) {
        g.removeShip(far);
        g.enemies = g.enemies.filter((e) => e !== far);
      }
    }
  }
}
