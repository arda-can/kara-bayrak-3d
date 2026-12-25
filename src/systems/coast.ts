import { CONFIG } from '../data/config';
import { GROUPS, ownerName } from '../data/factions';
import type { IslandDef } from '../data/islands';
import { Cannonball } from '../entities/projectiles';
import { dayOf } from '../logic/rules';
import { dist } from '../logic/mathx';
import { randRange } from '../logic/rng';
import { navyHunts, portClosed, portOwner } from '../logic/relations';
import { takeLoot } from '../logic/loot';
import { NAM_GAIN } from '../logic/crew';
import {
  RAID_SECONDS, canRaidAgain, fortShotVy, fortSilenced, fortSpec, raidParty, resolveRaid, type FortSpec,
} from '../logic/raid';
import { terrainHeight } from '../world/land';
import { TOWN_RADIUS, townCenter, townSize } from '../world/townPlan';
import { describeGoods, fmt } from '../ui/dom';
import { k } from '../ui/device';
import type { BarEntry } from '../ui/shipBars';
import type { Game } from '../game';

interface Fort {
  id: number;
  isl: IslandDef;
  spec: FortSpec;
  x: number;
  z: number;
  y: number;
  hp: number;
  reload: number;
  /** Oyuncu bu kaleye ya da kasabaya saldırdı (bu oturumda). */
  provoked: boolean;
  /** Dost kaleye kaza kurşunu: ilk isabette yalnızca uyarı verilir (oyun zamanı, sn). */
  warnedAt: number;
  /** Şehrin merkezi ve yarıçapı: şehre düşen her gülle savunmaya hasar verir. */
  cx: number;
  cz: number;
  cr: number;
  /** Yangın dumanı zamanlayıcısı (hasarlı ya da susturulmuş şehir tüter). */
  smokeT: number;
}

interface Raid {
  isl: IslandDef;
  t: number;
  sent: number;
  smokeT: number;
}

/** Kıyı kaleleri (ateş eder, bombardımanla susturulur) ve karaya akın ("Askerlerini gönder"). */
export class CoastSystem {
  readonly forts: Fort[] = [];
  raid: Raid | null = null;
  /** Kalelerin attığı salvo sayısı (test ve telemetri için). */
  salvos = 0;

  constructor(private readonly g: Game) {}

  init(islands: readonly IslandDef[]): void {
    this.forts.length = 0;
    let id = 900000;
    for (const isl of islands) {
      const spec = fortSpec(isl);
      if (!spec) continue;
      const x = isl.townX;
      const z = isl.townZ;
      const c = townCenter(isl);
      this.forts.push({
        id: id++, isl, spec, x, z, y: Math.max(4, terrainHeight(x, z)) + 9, hp: spec.hp, reload: 2, provoked: false, warnedAt: -1e9,
        cx: c.x, cz: c.z, cr: TOWN_RADIUS[townSize(isl)] * 1.05, smokeT: 0,
      });
    }
  }

  get day(): number {
    return dayOf(this.g.timeSec);
  }

  fortOf(isl: IslandDef): Fort | undefined {
    return this.forts.find((f) => f.isl === isl);
  }

  isSilenced(f: Fort): boolean {
    return fortSilenced(this.g.ps.raids, f.isl.id, this.day);
  }

  /** Kale oyuncuya ateş eder mi? */
  hostile(f: Fort): boolean {
    const o = portOwner(f.isl);
    return f.provoked || (o !== null && navyHunts(this.g.ps.rel, o));
  }

  /** Bu limana yanaşılamaz; yalnızca akın yapılabilir. */
  hostilePort(isl: IslandDef): boolean {
    const o = portOwner(isl);
    if (isl.safeHarbor) return false;
    return portClosed(isl, this.g.ps.rel) || (o !== null && navyHunts(this.g.ps.rel, o)) || !!this.fortOf(isl)?.provoked;
  }

  canRaid(isl: IslandDef): boolean {
    const g = this.g;
    if (this.raid) return false;
    if (g.ps.group && isl.id === GROUPS[g.ps.group].home) return false;
    if (!canRaidAgain(g.ps.raids, isl.id, this.day)) return false;
    return raidParty(g.player.crew) >= 4;
  }

  /** Oyuncu güllesi karaya düştü: kaleye ya da şehrin içine düştüyse savunmaya hasar. */
  ballHitLand(x: number, z: number, damage: number): boolean {
    for (const f of this.forts) {
      if (dist(x, z, f.x, f.z) > 90 && dist(x, z, f.cx, f.cz) > f.cr) continue;
      if (this.isSilenced(f)) return false;
      if (!this.hostile(f) && this.g.timeSec - f.warnedAt > 60) {
        // Dost/tarafsız kale: ilk isabet uyarıdır (yanlışlıkla ateş edilince hemen savaş çıkmasın)
        f.warnedAt = this.g.timeSec;
        const o = portOwner(f.isl);
        this.g.notes.push(`${f.isl.name} kalesine isabet! Bir daha vurursan kale ateş açar${o ? `, ${ownerName(o)} ile aran bozulur` : ''}.`, 'bad');
        return true;
      }
      if (!f.provoked) {
        f.provoked = true;
        this.ownerDeed(f.isl, 'attack');
        this.g.notes.push(`${f.isl.name} kalesi ateş açıyor!`, 'bad');
      }
      f.hp -= damage;
      this.g.combat.noteFortDamage(f, damage);
      if (f.hp <= 0) this.silence(f);
      return true;
    }
    return false;
  }

  private silence(f: Fort): void {
    const g = this.g;
    f.hp = 0;
    g.ps.raids.silenced[f.isl.id] = this.day;
    g.effects.smoke(f.x, f.y + 6, f.z, 0x3a3a3a);
    g.effects.hit(f.x, f.y, f.z);
    for (let i = 0; i < 6; i++) this.cityFire(f);
    g.notes.push(`${f.isl.name} kalesi sustu! Askerlerini göndermenin tam zamanı`, 'good');
    g.gainNam(NAM_GAIN.sinkArmed);
    this.ownerDeed(f.isl, 'sink');
    g.quests.onEvent({ type: 'silence', port: f.isl.id });
  }

  private ownerDeed(isl: IslandDef, d: 'attack' | 'sink' | 'plunder'): void {
    const o = portOwner(isl);
    if (o) this.g.deedOwner(o, d);
  }

  startRaid(isl: IslandDef): void {
    const g = this.g;
    if (!this.canRaid(isl)) return;
    const sent = raidParty(g.player.crew);
    g.player.crew -= sent;
    g.ps.crew = g.player.crew;
    this.raid = { isl, t: RAID_SECONDS, sent, smokeT: 0 };
    const f = this.fortOf(isl);
    if (f) f.provoked = true;
    this.ownerDeed(isl, 'attack');
    g.port.portLock = isl.id;
    g.notes.push(`${sent} asker kayıklarla ${isl.name} kıyısına çıktı!`, 'info');
  }

  step(dt: number, alive: boolean): void {
    const g = this.g;
    const pl = g.player;
    const day = this.day;

    for (const f of this.forts) {
      // Hasarlı ya da susturulmuş şehir, oyuncu yakındayken tüter
      const hurt = f.hp < f.spec.hp * 0.75 || this.isSilenced(f);
      if (hurt && dist(f.cx, f.cz, pl.kin.x, pl.kin.z) < 2200) {
        f.smokeT -= dt;
        if (f.smokeT <= 0) {
          f.smokeT = this.isSilenced(f) ? 0.5 : 1.2;
          this.cityFire(f);
        }
      }
      if (this.isSilenced(f)) continue;
      if (f.hp <= 0) f.hp = f.spec.hp; // susturma süresi bitti: onarıldı
      if (!alive || g.mode !== 'playing' || g.timeSec < g.graceUntil || !this.hostile(f)) continue;
      const d = dist(f.x, f.z, pl.kin.x, pl.kin.z);
      if (d > f.spec.range * 1.6) continue;
      f.reload -= dt;
      if (f.reload > 0 || d > f.spec.range) continue;
      f.reload = f.spec.reloadSec;
      this.salvos++;
      this.fire(f);
    }

    const r = this.raid;
    if (!r) return;
    r.t -= dt;
    r.smokeT -= dt;
    if (r.smokeT <= 0) {
      r.smokeT = 0.7;
      g.effects.smoke(r.isl.townX + randRange(g.rng, -30, 30), terrainHeight(r.isl.townX, r.isl.townZ) + 4, r.isl.townZ + randRange(g.rng, -30, 30), 0x4a4038);
    }
    const away = dist(pl.kin.x, pl.kin.z, r.isl.x, r.isl.z) > r.isl.radius + CONFIG.port.dockRange + 220;
    if (!alive || away) {
      g.notes.push(`Askerlerini ${r.isl.name} kıyısında bıraktın: ${r.sent} adam kayıp`, 'bad');
      this.raid = null;
      return;
    }
    if (r.t > 0) return;
    this.finishRaid(r, day);
  }

  private finishRaid(r: Raid, day: number): void {
    const g = this.g;
    this.raid = null;
    const f = this.fortOf(r.isl);
    const res = resolveRaid(r.isl, r.sent, f ? this.isSilenced(f) : true, g.rng);
    const back = r.sent - res.lost;
    g.player.crew = Math.min(g.player.maxCrew, g.player.crew + back);
    g.ps.crew = g.player.crew;
    g.ps.raids.raided[r.isl.id] = day;
    if (!res.success) {
      g.notes.push(`Akın püskürtüldü! ${res.lost} asker öldü`, 'bad');
      return;
    }
    const take = takeLoot(g.ps, { gold: res.gold, goods: res.goods }, g.stats.cargo);
    const goods = describeGoods(take.goods);
    g.notes.push(`${r.isl.name} yağmalandı! +${fmt(take.gold)} altın${goods ? ', ' + goods : ''} · ${res.lost} kayıp`, 'good');
    g.effects.sparkle(g.player.kin.x, 4, g.player.kin.z);
    g.ps.stats.plundered += 1;
    g.gainNam(NAM_GAIN.plunder * 2);
    this.ownerDeed(r.isl, 'plunder');
    this.ownerDeed(r.isl, 'plunder');
    g.quests.onEvent({ type: 'raid' });
  }

  private fire(f: Fort): void {
    const g = this.g;
    const p = g.player.kin;
    const c = CONFIG.combat;
    const speed = c.ballSpeed;
    for (let i = 0; i < f.spec.cannons; i++) {
      const sx = f.x + randRange(g.rng, -14, 14);
      const sz = f.z + randRange(g.rng, -14, 14);
      const d0 = dist(sx, sz, p.x, p.z);
      const t = d0 / speed;
      // Önden nişan ve sapma
      const tx = p.x + Math.sin(p.heading) * p.speed * t + randRange(g.rng, -18, 18);
      const tz = p.z + Math.cos(p.heading) * p.speed * t + randRange(g.rng, -18, 18);
      const d = dist(sx, sz, tx, tz);
      const vy = fortShotVy(d, speed, c.gravity, f.y);
      const shot = { x: sx, y: f.y, z: sz, vx: ((tx - sx) / d) * speed, vy, vz: ((tz - sz) / d) * speed, delay: i * 0.18 };
      const b = new Cannonball(shot, f.spec.damage, false);
      g.scene.add(b.mesh);
      g.balls.push(b);
    }
  }

  /** Şehrin rastgele bir yerinden kara duman yükselir. */
  private cityFire(f: Fort): void {
    const g = this.g;
    const a = g.rng() * Math.PI * 2;
    const r = Math.sqrt(g.rng()) * f.cr * 0.7;
    const x = f.cx + Math.sin(a) * r;
    const z = f.cz + Math.cos(a) * r;
    if (terrainHeight(x, z) <= 0) return;
    g.effects.smoke(x, terrainHeight(x, z) + 8, z, g.rng() < 0.3 ? 0x5a3a22 : 0x2e2b28);
  }

  /** Hasar almış kalelerin çubukları. */
  barEntries(cx: number, cz: number, maxDist: number, out: BarEntry[]): void {
    for (const f of this.forts) {
      if (dist(cx, cz, f.x, f.z) > maxDist) continue;
      const silenced = this.isSilenced(f);
      if (!silenced && f.hp >= f.spec.hp) continue;
      out.push({ id: f.id, name: `${f.isl.name} kalesi${silenced ? ' (sustu)' : ''}`, x: f.x, y: f.y + 14, z: f.z, hp: Math.max(0, f.hp), maxHp: f.spec.hp, surrendered: false, faction: 'navy' });
    }
  }

  raidHint(): string {
    const r = this.raid;
    if (!r) return '';
    return `Akın sürüyor: ${r.sent} asker ${r.isl.name} kasabasında… (${Math.ceil(r.t)} sn) Kıyıdan ayrılma!`;
  }

  raidPrompt(isl: IslandDef): string {
    return k(`F: Askerlerini gönder — ${isl.name} yağması`, `${isl.name}: Akın'a bas, askerlerini gönder`);
  }

  /** Oyuncu battı: kızgın kaleler sakinleşir (ilişki cezası kalır). */
  forgive(): void {
    for (const f of this.forts) f.provoked = false;
  }

  reset(): void {
    this.raid = null;
    for (const f of this.forts) {
      f.provoked = false;
      f.hp = f.spec.hp;
      f.reload = 2;
    }
  }
}
