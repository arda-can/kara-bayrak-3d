import { GROUPS } from '../data/factions';
import type { IslandDef } from '../data/islands';
import { ENEMIES } from '../data/enemies';
import { lerp } from '../logic/mathx';
import { randRange } from '../logic/rng';
import { portClosed } from '../logic/relations';
import { dayOf } from '../logic/rules';
import { fleetCrew } from '../logic/fleet';
import { EVENT_TEXT, MIN_VOYAGE_DIST, interrupts, planVoyage, stormDamage, type VoyagePlan } from '../logic/voyage';
import { nearestSea } from '../world/land';
import { RELIC_FX, relicMult } from '../data/relics';
import { el, fmt } from '../ui/dom';
import type { Game } from '../game';

interface Active {
  from: { x: number; z: number; name: string };
  to: IslandDef;
  plan: VoyagePlan;
  t: number;
  eventShown: boolean;
  /** Karşılaşma metni okunurken bekleniyor. */
  hold: boolean;
}

/** Haritadan limana seyir: kısa bir geçiş ekranı, zaman akar, yolda olay çıkabilir. */
export class VoyageSystem {
  private active: Active | null = null;
  private readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly ship: HTMLElement;
  private readonly info: HTMLElement;
  private readonly event: HTMLElement;

  constructor(private readonly g: Game, parent: HTMLElement) {
    this.root = el('div', 'overlay voyage', undefined, parent);
    this.root.hidden = true;
    const panel = el('div', 'parchment voyage-panel', undefined, this.root);
    this.title = el('h2', undefined, '', panel);
    const track = el('div', 'voyage-track', undefined, panel);
    this.bar = el('div', 'voyage-fill', undefined, track);
    this.ship = el('div', 'voyage-ship', '⛵', track);
    this.info = el('div', 'dim center', '', panel);
    this.event = el('div', 'voyage-event', '', panel);
  }

  get running(): boolean {
    return this.active !== null;
  }

  /** Seyir neden başlayamaz? null = başlayabilir. */
  blocker(to: IslandDef): string | null {
    const g = this.g;
    const k = g.player.kin;
    if (!g.ps.discovered.includes(to.id)) return 'Keşfedilmemiş limana seyir yapılamaz';
    if (portClosed(to, g.ps.rel)) return `${to.name} limanı sana kapalı`;
    if (Math.hypot(k.x - to.x, k.z - to.z) < MIN_VOYAGE_DIST) return 'Bu liman çok yakın: yelken aç, kendin git';
    const danger = g.enemies.some((e) => !e.sinking && !e.ally && (e.ai === 'attack' || e.ai === 'alert') && e.behavior !== 'flee'
      && Math.hypot(e.kin.x - k.x, e.kin.z - k.z) < 700);
    if (danger) return 'Düşman peşindeyken uzun seyre çıkılmaz';
    if (g.coast.raid) return 'Askerlerin karada!';
    if (g.quests.battle) return 'Muharebe sürüyor!';
    return null;
  }

  start(to: IslandDef): boolean {
    const g = this.g;
    const why = this.blocker(to);
    if (why) {
      g.notes.push(why, 'bad');
      return false;
    }
    const k = g.player.kin;
    // Saldırgan korsan yuvalarına yakın rotalar daha tehlikeli
    const mx = (k.x + to.x) / 2;
    const mz = (k.z + to.z) / 2;
    let danger = 0;
    for (const gr of Object.values(GROUPS)) {
      if (!gr.aggressive || gr.id === g.ps.group) continue;
      const h = g.islands.find((i) => i.id === gr.home);
      if (h && Math.hypot(h.x - mx, h.z - mz) < 4000) danger = Math.max(danger, 1 - Math.hypot(h.x - mx, h.z - mz) / 4000);
    }
    const plan = planVoyage(k, to, g.stats.maxSpeed, g.player.crew + fleetCrew(g.ps), g.rng, danger, relicMult(g.ps.relics, 'usturlap', RELIC_FX.voyageRisk));
    const here = g.islands.find((i) => Math.hypot(i.x - k.x, i.z - k.z) < 400);
    this.active = { from: { x: k.x, z: k.z, name: here?.name ?? 'Açık deniz' }, to, plan, t: 0, eventShown: false, hold: false };
    g.ps.gold = Math.max(0, g.ps.gold - plan.cost);
    g.mode = 'voyage';
    this.title.textContent = `${this.active.from.name} → ${to.name}`;
    this.event.textContent = '';
    this.event.className = 'voyage-event';
    this.root.hidden = false;
    return true;
  }

  update(dt: number): void {
    const a = this.active;
    if (!a || a.hold) return;
    const g = this.g;
    const p = a.plan;
    const fair = p.event === 'fairWind' ? 0.7 : p.event === 'storm' ? 1.25 : 1;
    a.t += dt / p.animSec;
    const t = Math.min(1, a.t);
    g.timeSec += (dt / p.animSec) * p.gameSec * fair;
    this.bar.style.width = `${t * 100}%`;
    this.ship.style.left = `${t * 100}%`;
    const daysLeft = Math.max(0, (1 - t) * p.days * fair);
    this.info.textContent = `${p.days < 1 ? `${Math.round(p.days * 24)} saat` : `${p.days.toFixed(1)} gün`} sürecek  ·  kumanya ve ücret ${fmt(p.cost)} altın  ·  kalan ${daysLeft < 1 ? `${Math.round(daysLeft * 24)} saat` : `${daysLeft.toFixed(1)} gün`}`;

    if (!a.eventShown && t >= p.eventAt) {
      a.eventShown = true;
      this.event.textContent = EVENT_TEXT[p.event];
      this.event.className = `voyage-event ${p.event === 'calm' || p.event === 'fairWind' ? 'good' : 'bad'}`;
      if (p.event === 'storm') {
        const d = stormDamage(g.player.maxHp, g.player.crew, g.rng);
        g.player.hp = Math.max(1, g.player.hp - d.hp);
        g.ps.hp = g.player.hp;
        g.player.crew -= d.crew;
        g.ps.crew = g.player.crew;
      }
      if (interrupts(p.event)) {
        a.hold = true; // olayı okuyacak kadar bekle, sonra denize bırak
        setTimeout(() => this.interrupt(), 1400);
        return;
      }
    }
    if (a.t >= 1) this.arrive();
  }

  private interrupt(): void {
    const a = this.active;
    if (!a) return;
    const g = this.g;
    const u = a.plan.eventAt;
    const sea = nearestSea(lerp(a.from.x, a.to.x, u), lerp(a.from.z, a.to.z, u), 120);
    this.finish(sea.x, sea.z, Math.atan2(a.to.x - sea.x, a.to.z - sea.z));
    // Karşılaşma: rota üzerinde bir gemi
    const ang = g.player.kin.heading + randRange(g.rng, -0.8, 0.8);
    const ex = sea.x + Math.sin(ang) * 380;
    const ez = sea.z + Math.cos(ang) * 380;
    const spot = nearestSea(ex, ez, 60);
    if (a.plan.event === 'corsairs') {
      const aggressive = Object.values(GROUPS).filter((x) => x.aggressive && x.id !== g.ps.group);
      const grp = aggressive[Math.floor(g.rng() * aggressive.length)];
      const e = g.spawner.spawnEnemy(g.rng() < 0.6 ? ENEMIES.corsairGalliot : ENEMIES.rivalPirate, spot.x, spot.z, ang + Math.PI);
      g.spawner.assignOwner(e, 'corsair', grp.id);
      e.behavior = 'aggressive';
      g.notes.push(`${e.name} sana doğru geliyor!`, 'bad');
    } else {
      const e = g.spawner.spawnEnemy(ENEMIES.merchantGalleon, spot.x, spot.z, ang);
      g.spawner.assignOwner(e, 'merchant', g.rng() < 0.5 ? 'venice' : 'spain');
      g.notes.push(`${e.name} ufukta!`, 'info');
    }
    g.notes.push(`${a.to.name} yolunda denizde kaldın. Haritadan seyre devam edebilirsin`, 'info');
  }

  private arrive(): void {
    const a = this.active!;
    const sp = this.g.portSpawn(a.to.id);
    this.finish(sp.x, sp.z, sp.heading);
    this.g.port.portLock = null; // varınca liman menüsü açılsın
    this.g.notes.push(`${a.to.name} limanına vardın`, 'good');
  }

  private finish(x: number, z: number, heading: number): void {
    const g = this.g;
    this.active = null;
    this.root.hidden = true;
    g.arriveAt(x, z, heading);
    g.wageDay = dayOf(g.timeSec); // yolculuk ücreti kumanyaya dahildi
    g.mode = 'playing';
  }

  cancel(): void {
    this.active = null;
    this.root.hidden = true;
  }
}
