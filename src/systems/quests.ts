import * as THREE from 'three';
import { CONFIG } from '../data/config';
import { ENEMIES, type EnemyDef } from '../data/enemies';
import type { OwnerId } from '../data/factions';
import { GOODS } from '../data/goods';
import { ISLAND_BY_ID, type IslandDef } from '../data/islands';
import { RELICS } from '../data/relics';
import { SHIPS } from '../data/ships';
import { EPILOGUE, STORY, type Reward } from '../data/story';
import type { GoodId, IslandId } from '../data/types';
import type { Enemy } from '../entities/ship';
import { namLevel } from '../logic/crew';
import { takeLoot } from '../logic/loot';
import { dist } from '../logic/mathx';
import {
  STORY_TAG, advanceContracts, advanceStory, applyRewardState, contractText, contractTitle, currentChapter, goalPort, goalProgress, goalText, seaSpotNear,
  type Contract, type QuestEvent,
} from '../logic/quests';
import { change, portOwner } from '../logic/relations';
import { hashString, mulberry32 } from '../logic/rng';
import { AMBUSH_CHANCE, DIG_LEAVE, DIG_RANGE, DIG_SECONDS, MAP_PIECES, PIECE_CHANCE, addPieces, milesOf, treasureLoot, tryAssemble } from '../logic/treasure';
import { describeGoods, fmt } from '../ui/dom';
import { k } from '../ui/device';
import type { Letter, TrackerData } from '../ui/journal';
import type { MapMark } from '../ui/maps';
import { nearestSea, terrainHeight } from '../world/land';
import { fortSpec } from '../logic/raid';
import type { Game } from '../game';

interface Battle {
  wave: number;
  allies: Enemy[];
  foes: Enemy[];
  /** Dalga arası bekleme (sn). */
  pause: number;
}

interface Target {
  x: number;
  z: number;
  /** Hareketli hedef: konumu gemiden okunur. */
  ship?: Enemy;
}

/** Muharebede kademeye göre düşman gücü: küçük gemiyle gelen de kazanabilsin, Büyük Kalyon'a da kolay gelmesin. */
const BATTLE_HP = [0.5, 0.72, 0.9, 1.25, 2.2];
const BATTLE_DMG = [0.45, 0.6, 0.75, 1, 1.7];

/** Kazı pususu gemisinin etiketi. */
const AMBUSH_TAG = 'pusu';

const armed = (base: EnemyDef, o: Partial<EnemyDef>): EnemyDef => ({ ...base, behavior: 'aggressive', detectRange: 2200, loseRange: 4000, ...o });

/** Hikâye, ilanlar, hazine kazısı ve Preveze muharebesinin oyun içi yürütücüsü. */
export class QuestSystem {
  battle: Battle | null = null;
  /** Kazının kalan süresi (sn); null = kazılmıyor. */
  private digT: number | null = null;
  private digFx = 0;
  private ambushAt = -1;
  private timer = 0;
  private target: Target | null = null;
  /** Sakin bir an bekleyen mektup. */
  private letter: Letter | null = null;
  private storySpot: { chapter: number; x: number; z: number } | null = null;

  private readonly marker: THREE.Group;
  private readonly cross: THREE.Group;

  constructor(private readonly g: Game) {
    const gold = new THREE.MeshBasicMaterial({ color: 0xffd23f });
    this.marker = new THREE.Group();
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.2, 7, 4), gold);
    cone.rotation.x = Math.PI;
    this.marker.add(cone);
    this.marker.visible = false;
    const red = new THREE.MeshLambertMaterial({ color: 0xc0261c, emissive: 0x4a0806 });
    this.cross = new THREE.Group();
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(3, 0.9, 17), red);
      bar.rotation.y = a;
      this.cross.add(bar);
    }
    this.cross.visible = false;
    g.scene.add(this.marker, this.cross);
  }

  // ---------------------------------------------------------------- olaylar ve ödüller

  onEvent(ev: QuestEvent): void {
    const g = this.g;
    const c = advanceContracts(g.ps, ev);
    for (const done of c.completed) this.payContract(done);
    const s = advanceStory(g.ps, ev);
    if (s.completed) this.finishChapter(s.completed.title, s.completed.reward);
    if (c.changed || s.changed) this.refresh();
  }

  payContract(c: Contract): void {
    const g = this.g;
    g.ps.gold += c.gold;
    if (c.relWith) change(g.ps.rel, c.relWith, c.rel);
    g.notes.push(`Görev tamam: ${contractTitle(c)} · +${fmt(c.gold)} altın`, 'good');
    g.gainNam(c.nam);
    g.soundscape.fanfare(false);
    this.refresh();
  }

  private finishChapter(title: string, r: Reward): void {
    const g = this.g;
    g.ps.gold += r.gold;
    applyRewardState(g.ps, r);
    if (r.pieces) addPieces(g.ps, r.pieces);
    g.notes.push(`Bölüm tamam: ${title} · +${fmt(r.gold)} altın`, 'good');
    if (r.relic) g.notes.push(`Yadigâr: ${RELICS[r.relic].name} — ${RELICS[r.relic].effect}`, 'good');
    g.gainNam(r.nam);
    g.soundscape.fanfare(true);
    if (!currentChapter(g.ps.quests)) this.letter = { ...EPILOGUE, kicker: 'Hikâye tamamlandı' };
    this.startChapter();
    this.refresh();
  }

  /** Yeni bölümün limanını haritaya işler. */
  private startChapter(): void {
    const g = this.g;
    const ch = currentChapter(g.ps.quests);
    const id = ch && goalPort(ch.goal);
    if (id && !g.ps.discovered.includes(id)) g.ps.discovered.push(id);
    // Alınan ödülle hazine haritası tamamlanmış olabilir
    this.assemble();
  }

  /** Yağma ve batırmada harita parçası çıkabilir. */
  lootPiece(e: Enemy, how: 'plunder' | 'sink'): void {
    const g = this.g;
    if (g.ps.mapPieces >= MAP_PIECES) return;
    const p = how === 'sink' ? PIECE_CHANCE.sink : PIECE_CHANCE[e.category ?? 'merchant'];
    if (g.rng() >= p) return;
    addPieces(g.ps, 1);
    g.notes.push(`Hazine haritası parçası! (${g.ps.mapPieces}/${MAP_PIECES})`, 'good');
    this.assemble();
  }

  private assemble(): void {
    const g = this.g;
    const k2 = g.player.kin;
    const t = tryAssemble(g.ps, g.rng, { x: k2.x, z: k2.z }, g.islands);
    if (!t) return;
    g.notes.push(`Hazine haritası tamam: ${t.hint}`, 'good');
    if (g.ps.quests.track !== 'story' || currentChapter(g.ps.quests)?.goal.kind !== 'treasure') g.ps.quests.track = 'treasure';
    this.refresh();
  }

  // ---------------------------------------------------------------- hedef ve ekran

  /** Hedefi hemen yeniden hesapla (görev değişti). */
  refresh(): void {
    this.timer = 0;
    this.target = this.findTarget();
  }

  /** Bu malı ucuza satan en yakın açık liman. */
  private sellerOf(good: GoodId): IslandDef | null {
    return this.nearestPort((i) => (i.prices?.[good] ?? Infinity) <= GOODS[good].basePrice * 1.1);
  }

  private nearestPort(ok: (i: IslandDef) => boolean): IslandDef | null {
    const p = this.g.player.kin;
    let best: IslandDef | null = null;
    let bd = Infinity;
    for (const i of this.g.islands) {
      if (i.hidden || !ok(i) || this.g.coast.hostilePort(i)) continue;
      const d = dist(i.x, i.z, p.x, p.z);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return best;
  }

  private nearestShip(ok: (e: Enemy) => boolean): Target | null {
    const p = this.g.player.kin;
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.g.enemies) {
      if (e.sinking || e.ally || e.plundered || e.ai === 'released' || !ok(e)) continue;
      const d = dist(e.kin.x, e.kin.z, p.x, p.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best ? { x: best.kin.x, z: best.kin.z, ship: best } : null;
  }

  private portTarget(id: IslandId): Target {
    const i = ISLAND_BY_ID[id];
    return { x: i.x, z: i.z };
  }

  private shipOrSpot(tag: string, x: number, z: number): Target {
    return this.nearestShip((e) => e.tag === tag) ?? { x, z };
  }

  /** İzlenen görevin gösterdiği yer. */
  private findTarget(): Target | null {
    const g = this.g;
    const p = g.ps;
    const q = p.quests;
    if (this.battle) return this.nearestShip((e) => e.battle && e.ai !== 'surrendered');
    if (q.track === 'treasure' && p.treasure) return { x: p.treasure.sx, z: p.treasure.sz };
    const c = q.contracts.find((x) => x.id === q.track);
    if (c) {
      switch (c.kind) {
        case 'mail':
          return this.portTarget(c.to);
        case 'supply': {
          if (p.cargo[c.good] >= c.qty) return this.portTarget(c.from);
          const s = this.sellerOf(c.good);
          return s ? this.portTarget(s.id) : null;
        }
        case 'bounty':
          return this.shipOrSpot(c.id, c.x, c.z);
        case 'hunt':
          return this.nearestShip((e) => e.owner === c.owner);
      }
    }
    const ch = currentChapter(q);
    if (!ch) return null;
    const goal = ch.goal;
    switch (goal.kind) {
      case 'plunder':
        return this.nearestShip((e) => e.category === 'merchant');
      case 'beat':
        return this.nearestShip((e) => e.owner !== null && goal.owners.includes(e.owner));
      case 'deliver': {
        if (p.cargo[goal.good] >= goal.qty) return this.portTarget(goal.port);
        const s = this.sellerOf(goal.good);
        return s ? this.portTarget(s.id) : null;
      }
      case 'visit':
      case 'silence':
        return this.portTarget(goal.port);
      case 'bounty': {
        const s = this.bountySpot();
        return s ? this.shipOrSpot(STORY_TAG, s.x, s.z) : this.portTarget(goal.near);
      }
      case 'raid': {
        // Kalesiz, sana dost olmayan en yakın kasaba
        let best: IslandDef | null = null;
        let bd = Infinity;
        for (const i of g.islands) {
          const o = portOwner(i);
          if (i.hidden || i.safeHarbor || !o || fortSpec(i) || (p.rel[o] ?? 0) > 0) continue;
          const d = dist(i.x, i.z, g.player.kin.x, g.player.kin.z);
          if (d < bd) {
            bd = d;
            best = i;
          }
        }
        return best ? { x: best.x, z: best.z } : null;
      }
      case 'tier': {
        const s = this.nearestPort((i) => !!i.services.shipSales?.some((id) => SHIPS[id].tier >= goal.tier));
        return s ? { x: s.x, z: s.z } : null;
      }
      case 'treasure':
        return p.treasure ? { x: p.treasure.sx, z: p.treasure.sz } : null;
      case 'battle': {
        const s = this.battleSpot();
        return { x: s.x, z: s.z };
      }
    }
  }

  /** Hikâyedeki aranan geminin bekleme yeri (bölüm başına sabit). */
  private bountySpot(): { x: number; z: number } | null {
    const q = this.g.ps.quests;
    const goal = currentChapter(q)?.goal;
    if (goal?.kind !== 'bounty') return null;
    if (this.storySpot?.chapter !== q.chapter) {
      const s = seaSpotNear(mulberry32(hashString(`hikaye|${q.chapter}`)), ISLAND_BY_ID[goal.near], 700, 1700);
      if (!s) return null;
      this.storySpot = { chapter: q.chapter, ...s };
    }
    return this.storySpot;
  }

  private battleSpotCache: { x: number; z: number } | null = null;
  battleSpot(): { x: number; z: number } {
    if (!this.battleSpotCache) {
      const p = ISLAND_BY_ID.preveze;
      this.battleSpotCache = nearestSea(p.x - 620, p.z + 260, 210);
    }
    return this.battleSpotCache;
  }

  trackerData(): TrackerData | null {
    const g = this.g;
    const p = g.ps;
    const q = p.quests;
    const kin = g.player.kin;
    const t = this.target;
    let miles: number | null = null;
    let angle = 0;
    if (t) {
      const x = t.ship ? t.ship.kin.x : t.x;
      const z = t.ship ? t.ship.kin.z : t.z;
      miles = milesOf(dist(kin.x, kin.z, x, z));
      // Ekranda yukarı = bakış yönü; oyunda artan açı sola döner
      angle = g.cam.viewYaw - Math.atan2(x - kin.x, z - kin.z);
    }
    const base = { miles, angle };
    if (this.battle) {
      const left = this.battle.foes.filter((e) => this.fighting(e)).length;
      return { ...base, icon: '⚔', title: 'Preveze Muharebesi', text: this.battle.pause > 0 ? 'Doria\'nın kaptana gemisi yaklaşıyor!' : `${this.battle.wave}. hat: ${left} düşman gemisi kaldı`, progress: null };
    }
    if (this.digT !== null) return { ...base, icon: '⛏', title: 'Kazı sürüyor', text: `Sandığa az kaldı… ${Math.ceil(this.digT)} sn`, progress: 1 - this.digT / DIG_SECONDS };
    if (q.track === 'treasure' && p.treasure) return { ...base, icon: '✖', title: 'Gömülü Hazine', text: p.treasure.hint, progress: null };
    const c = q.contracts.find((x) => x.id === q.track);
    if (c) return { ...base, icon: '📌', title: contractTitle(c), text: contractText(c, p), progress: null };
    const ch = currentChapter(q);
    if (ch) {
      const pr = goalProgress(p, ch.goal, q.count);
      return { ...base, icon: '⚑', title: ch.title, text: goalText(p, ch.goal, q.count), progress: pr.need > 1 ? pr.have / pr.need : null };
    }
    if (p.treasure) return { ...base, icon: '✖', title: 'Gömülü Hazine', text: p.treasure.hint, progress: null };
    return { miles: null, angle: 0, icon: '📖', title: 'Kaptan Defteri', text: 'Limanlardaki ilanlara bak', progress: null };
  }

  /** Haritalarda gösterilecek işaretler. */
  marks(): MapMark[] {
    const g = this.g;
    const p = g.ps;
    const out: MapMark[] = [];
    if (p.treasure) out.push({ x: p.treasure.x, z: p.treasure.z, kind: 'treasure', tracked: p.quests.track === 'treasure' });
    for (const c of p.quests.contracts) {
      const at = c.kind === 'mail' ? this.portTarget(c.to) : c.kind === 'supply' ? this.portTarget(c.from) : c.kind === 'bounty' ? this.shipOrSpot(c.id, c.x, c.z) : null;
      if (at) out.push({ x: at.x, z: at.z, kind: 'contract', tracked: p.quests.track === c.id });
    }
    if (this.target && (p.quests.track === 'story' || !out.some((m) => m.tracked))) out.push({ x: this.target.x, z: this.target.z, kind: 'story', tracked: true });
    return out;
  }

  // ---------------------------------------------------------------- bağlama göre eylem (F / Eylem düğmesi)

  prompt(): { label: string; hint: string } | null {
    const g = this.g;
    const kin = g.player.kin;
    if (this.battle) return null;
    if (this.digT !== null) return { label: '', hint: `Leventler kazıyor… ${Math.ceil(this.digT)} sn. Kıyıdan ayrılma!` };
    const t = g.ps.treasure;
    if (t && dist(kin.x, kin.z, t.sx, t.sz) < DIG_RANGE) {
      return Math.abs(kin.speed) > CONFIG.port.maxDockSpeed
        ? { label: '', hint: k('Hazine burada: durmak için yelkeni kıs (S)', 'Hazine burada: yelkeni kıs') }
        : { label: 'Kaz', hint: k('F: Leventleri karaya çıkar, hazineyi kaz', 'Hazineyi kazmak için Kaz\'a bas') };
    }
    if (currentChapter(g.ps.quests)?.goal.kind === 'battle') {
      const s = this.battleSpot();
      if (dist(kin.x, kin.z, s.x, s.z) < 170) return { label: 'Muharebe', hint: k('F: Preveze Muharebesi\'ni başlat', 'Hazırsan Muharebe\'ye bas') };
    }
    return null;
  }

  act(): void {
    const p = this.prompt();
    if (p?.label === 'Kaz') this.startDig();
    else if (p?.label === 'Muharebe') this.startBattle();
  }

  private startDig(): void {
    const g = this.g;
    this.digT = DIG_SECONDS;
    this.digFx = 0;
    // İlk hazine rahat olsun; sonrakilerde haritanın başka talipleri de çıkabilir
    this.ambushAt = g.ps.treasuresFound > 0 && g.rng() < AMBUSH_CHANCE ? DIG_SECONDS * 0.5 : -1;
    g.player.kin.sail = 0;
    g.notes.push('Leventler kürekleri kaptı, kumsala çıkıyor', 'info');
  }

  private stepDig(dt: number, alive: boolean): void {
    const g = this.g;
    const t = g.ps.treasure;
    if (this.digT === null) return;
    if (!t || !alive || dist(g.player.kin.x, g.player.kin.z, t.sx, t.sz) > DIG_LEAVE) {
      this.digT = null;
      if (alive) g.notes.push('Kıyıdan ayrıldın: kazı yarım kaldı', 'bad');
      return;
    }
    this.digT -= dt;
    this.digFx -= dt;
    if (this.digFx <= 0) {
      this.digFx = 0.45;
      g.effects.smoke(t.x, terrainHeight(t.x, t.z) + 1.5, t.z, 0xd8c08a);
      g.sfx.thud(t.x, t.z);
    }
    if (this.ambushAt > 0 && this.digT <= this.ambushAt) {
      this.ambushAt = -1;
      this.spawnAmbush(t.sx, t.sz);
    }
    if (this.digT > 0) return;
    this.digT = null;
    const { loot, relic } = treasureLoot(g.ps, g.rng);
    const take = takeLoot(g.ps, loot, g.stats.cargo);
    g.ps.treasure = null;
    g.ps.treasuresFound++;
    const goods = describeGoods(take.goods);
    g.notes.push(`Hazine çıktı! +${fmt(take.gold)} altın${goods ? `, ${goods}` : ''}`, 'good');
    if (relic) {
      g.ps.relics.push(relic);
      g.notes.push(`Yadigâr: ${RELICS[relic].name} — ${RELICS[relic].effect}`, 'good');
      g.refreshPlayerStats();
    }
    g.effects.sparkle(t.x, terrainHeight(t.x, t.z) + 3, t.z);
    g.effects.sparkle(g.player.kin.x, 5, g.player.kin.z);
    if (g.ps.quests.track === 'treasure') g.ps.quests.track = 'story';
    this.onEvent({ type: 'treasure' });
    // Tek mektup hakkı: hikâye mektubu yoksa bulunan yadigârı göster
    if (relic && !this.letter && g.ps.quests.seen >= g.ps.quests.chapter) {
      const r = RELICS[relic];
      this.letter = { kicker: 'Yadigâr bulundu', title: `${r.icon} ${r.name}`, speaker: 'Kaptan Defteri', text: `${r.effect}. Bu üstünlük artık hep seninle.` };
    }
    g.gainNam(10);
    this.assemble();
    g.save();
  }

  private spawnAmbush(x: number, z: number): void {
    const g = this.g;
    const s = seaSpotNear(g.rng, { x, z }, 420, 700);
    if (!s) return;
    const e = g.spawner.spawnEnemy(namLevel(g.ps.nam) < 6 ? ENEMIES.corsairGalliot : ENEMIES.corsairPolaka, s.x, s.z, Math.atan2(x - s.x, z - s.z));
    g.spawner.assignOwner(e, 'corsair', 'kalabriya');
    e.behavior = 'aggressive';
    e.tag = AMBUSH_TAG;
    e.name = 'Hazine Avcısı';
    g.notes.push('Haritanın başka talibi de varmış: ufukta yelken!', 'bad');
  }

  // ---------------------------------------------------------------- adım

  /** Çevresi sakin mi (mektup göstermek için). */
  private calm(): boolean {
    const g = this.g;
    const p = g.player.kin;
    return !g.tutorial && !this.battle && this.digT === null
      && !g.enemies.some((e) => !e.sinking && !e.ally && e.ai === 'attack' && dist(e.kin.x, e.kin.z, p.x, p.z) < 800);
  }

  step(dt: number, alive: boolean): void {
    const g = this.g;
    this.stepDig(dt, alive);
    if (this.battle) this.stepBattle(dt, alive);
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.5;
    if (!alive) return;
    this.onEvent({ type: 'check' });
    if (g.ps.mapPieces >= MAP_PIECES) this.assemble();
    this.releaseOldTargets();
    this.spawnWanted();
    this.target = this.findTarget();
    this.showLetters();
  }

  private showLetters(): void {
    const g = this.g;
    if (g.letters.visible || !this.calm()) return;
    if (this.letter) {
      g.letters.show(this.letter);
      this.letter = null;
      return;
    }
    const q = g.ps.quests;
    const ch = currentChapter(q);
    if (!ch || q.seen >= q.chapter) return;
    q.seen = q.chapter;
    this.startChapter();
    g.letters.show({ kicker: `Bölüm ${q.chapter + 1}/${STORY.length}`, title: ch.title, speaker: ch.speaker, text: ch.text, goal: goalText(g.ps, ch.goal, q.count) });
  }

  /** Görevi biten, bırakılan ya da uzakta kalan görev gemisi sıradan trafiğe karışır (dengeleyici onu dağıtabilir). */
  private releaseOldTargets(): void {
    const g = this.g;
    const p = g.player.kin;
    for (const e of g.enemies) {
      if (!e.tag) continue;
      const wanted = e.tag === STORY_TAG ? currentChapter(g.ps.quests)?.goal.kind === 'bounty'
        : e.tag === AMBUSH_TAG ? dist(e.kin.x, e.kin.z, p.x, p.z) < 1500
        : g.ps.quests.contracts.some((c) => c.id === e.tag);
      if (!wanted) e.tag = null;
    }
  }

  /** Aranan gemiler oyuncu yaklaşınca denizde belirir. */
  private spawnWanted(): void {
    const g = this.g;
    const p = g.player.kin;
    const ensure = (tag: string, name: string, def: EnemyDef, owner: OwnerId, hpMult: number, x: number, z: number) => {
      if (dist(p.x, p.z, x, z) > 1700 || g.enemies.some((e) => e.tag === tag)) return;
      const d: EnemyDef = { ...def, hp: Math.round(def.hp * hpMult) };
      const e = g.spawner.spawnEnemy(d, x, z, Math.atan2(p.x - x, p.z - z));
      g.spawner.assignOwner(e, 'corsair', owner);
      e.tag = tag;
      e.name = name;
      e.behavior = 'aggressive';
    };
    for (const c of g.ps.quests.contracts) if (c.kind === 'bounty') ensure(c.id, c.name, ENEMIES[c.type], c.owner, c.hpMult, c.x, c.z);
    const goal = currentChapter(g.ps.quests)?.goal;
    const s = this.bountySpot();
    if (goal?.kind === 'bounty' && s) ensure(STORY_TAG, goal.name, ENEMIES[goal.type], goal.owner, goal.hpMult, s.x, s.z);
  }

  // ---------------------------------------------------------------- Preveze muharebesi

  private fighting(e: Enemy): boolean {
    return !e.sinking && e.ai !== 'surrendered' && e.ai !== 'released';
  }

  startBattle(): void {
    const g = this.g;
    const p = g.player.kin;
    // Muharebe alanı boşalsın: ilgisiz gemiler çekilir
    g.enemies = g.enemies.filter((e) => {
      if (e.tag || e.fleetId !== null || dist(e.kin.x, e.kin.z, p.x, p.z) > 2200) return true;
      g.removeShip(e);
      return false;
    });
    this.battle = { wave: 0, allies: [], foes: [], pause: 0 };
    const west = Math.atan2(-1, 0.1);
    const mk = (def: EnemyDef, owner: OwnerId, name: string, side: number, back: number): Enemy => {
      const x = p.x - Math.sin(west) * back + Math.cos(west) * side;
      const z = p.z - Math.cos(west) * back - Math.sin(west) * side;
      const s = nearestSea(x, z, 60);
      const e = g.spawner.spawnEnemy(def, s.x, s.z, west);
      g.spawner.assignOwner(e, 'navy', owner);
      e.name = name;
      e.ally = true;
      e.behavior = 'aggressive';
      return e;
    };
    const tier = SHIPS[g.ps.shipId].tier;
    const hp = 0.5 + tier * 0.25;
    this.battle.allies.push(
      mk(armed(ENEMIES.navyGalley, { hp: Math.round(420 * hp), damage: 7 }), 'ottoman', 'Turgut Reis', 150, 60),
      mk(armed(ENEMIES.corsairPolaka, { hp: Math.round(340 * hp), damage: 6, shipClass: 'sebek' }), 'cezayirReis', 'Salih Reis', -150, 60),
    );
    g.notes.push('Turgut Reis ve Salih Reis yanında. Doria\'nın öncüleri geliyor!', 'info');
    g.soundscape.fanfare(true);
    this.nextWave();
    this.refresh();
  }

  private nextWave(): void {
    const g = this.g;
    const b = this.battle!;
    b.wave++;
    const t = SHIPS[g.ps.shipId].tier - 1;
    // Filosuyla gelen reise Doria da daha hazırlıklı gelir
    const hp = BATTLE_HP[t] * (1 + 0.12 * g.ps.fleet.length);
    const dmg = BATTLE_DMG[t];
    const mk = (def: EnemyDef, owner: OwnerId, name: string, hpBase: number, i: number, n: number) => {
      const p = g.player.kin;
      const a = Math.atan2(-1, 0.1) + (i - (n - 1) / 2) * 0.42;
      const s = nearestSea(p.x + Math.sin(a) * 620, p.z + Math.cos(a) * 620, 60);
      const e = g.spawner.spawnEnemy(armed(def, { hp: Math.round(hpBase * hp), damage: Math.max(3, def.damage * dmg) }), s.x, s.z, a + Math.PI);
      g.spawner.assignOwner(e, 'navy', owner);
      e.name = name;
      e.battle = true;
      e.behavior = 'aggressive';
      b.foes.push(e);
      return e;
    };
    b.foes = [];
    if (b.wave === 1) {
      mk(ENEMIES.navyGalley, 'venice', 'Venedik Kadırgası', 280, 0, 3);
      mk(ENEMIES.navyPatrol, 'papal', 'Papalık Brigantini', 220, 1, 3);
      mk(ENEMIES.navyGalley, 'venice', 'Venedik Kadırgası', 280, 2, 3);
    } else {
      mk(ENEMIES.navyGalley, 'spain', 'İspanyol Kadırgası', 300, 0, 3);
      const d = mk({ ...ENEMIES.navyFrigate, shipClass: 'bastarda', cannonsPerSide: 11 }, 'genoa', 'Andrea Doria', 760, 1, 3);
      d.loot.gold += 2500;
      mk(ENEMIES.navyPatrol, 'venice', 'Venedik Brigantini', 240, 2, 3);
    }
  }

  private stepBattle(dt: number, alive: boolean): void {
    const g = this.g;
    const b = this.battle!;
    if (!alive) {
      this.endBattle();
      return;
    }
    if (b.pause > 0) {
      b.pause -= dt;
      if (b.pause <= 0) this.nextWave();
      return;
    }
    if (b.foes.some((e) => this.fighting(e))) {
      const s = this.battleSpot();
      if (dist(g.player.kin.x, g.player.kin.z, s.x, s.z) > 2600) {
        g.notes.push('Muharebe alanından ayrıldın. Dönünce yeniden başlatabilirsin', 'bad');
        this.endBattle();
      }
      return;
    }
    if (b.wave < 2) {
      b.pause = 5;
      const heal = Math.round(g.player.maxHp * 0.35);
      g.player.hp = g.ps.hp = Math.min(g.player.maxHp, g.player.hp + heal);
      for (const a of b.allies) if (a.ai !== 'released') a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.3);
      g.notes.push('Öncüler dağıldı! Marangozlar delikleri kapatıyor', 'good');
      return;
    }
    this.endBattle();
    g.notes.push('Preveze\'de zafer! Haçlı donanması dağıldı', 'good');
    this.onEvent({ type: 'battleWon' });
    g.save();
  }

  /** Muharebe biter: sağ kalan düşmanlar çekilir, müttefikler yoluna gider. */
  private endBattle(): void {
    const b = this.battle;
    if (!b) return;
    this.battle = null;
    for (const e of [...b.allies, ...b.foes]) {
      if (this.fighting(e)) {
        e.ai = 'released';
        e.aiTime = 0;
      }
    }
  }

  /** Dünya baştan kuruldu (yükleme, seyir sonu, ölüm sonrası doğuş değil). */
  reset(): void {
    this.battle = null;
    this.digT = null;
    this.ambushAt = -1;
    this.timer = 0;
    this.target = null;
  }

  // ---------------------------------------------------------------- çizim

  /** Hedefin üstünde süzülen altın ok ve kumsaldaki çarpı. */
  frame(waveTime: number, show: boolean): void {
    const g = this.g;
    const p = g.player.kin;
    const t = this.target;
    this.marker.visible = false;
    if (show && t) {
      const x = t.ship ? t.ship.view.root.position.x : t.x;
      const z = t.ship ? t.ship.view.root.position.z : t.z;
      const d = dist(p.x, p.z, x, z);
      // Yerine varınca ok geminin üstünü kapatmasın
      if (d < 1200 && (t.ship ? !t.ship.sinking : d > DIG_RANGE)) {
        this.marker.visible = true;
        const s = 1 + Math.min(1.6, d / 420);
        this.marker.scale.setScalar(s);
        this.marker.position.set(x, (t.ship ? t.ship.length * 1.05 : 16) + 6 * s + Math.sin(waveTime * 2.6) * 2, z);
        this.marker.rotation.y = waveTime * 1.4;
      }
    }
    const tr = g.ps.treasure;
    this.cross.visible = !!tr && dist(p.x, p.z, tr.x, tr.z) < 1300;
    if (tr && this.cross.visible) this.cross.position.set(tr.x, Math.max(1.2, terrainHeight(tr.x, tr.z)) + 0.9, tr.z);
  }
}
