/**
 * Oynanış kaydı (insan oynanışı ölçümü). VARSAYILAN KAPALI, yalnızca yerel (localStorage).
 * Oyun durumunu değiştirmez, rastgelelik kullanmaz: yalnızca gözlem alır. Kapalıyken hiçbir
 * yöntem bir şey yapmaz ve hiçbir şey yazmaz.
 *
 * Süre sözleşmesi:
 *  - playSec: sim çalışırken (denizde) geçen süre; deadSec: batış/yeniden doğma animasyonu;
 *    portSec: liman menüsünde geçen süre. activeSec = play + dead + port.
 *  - pausedSec: duraklatma, ana menü, harita. Altın/dk hesabına GİRMEZ.
 * Net kazanç yalnızca gerçekleşen altın hareketlerinden hesaplanır (ganimet altını + satış geliri
 * − ticaret alışı − onarım − ölümde kaybedilen altın). Elde kalan mallar DEĞERLENMEZ; birim olarak
 * ayrı raporlanır. Gemi/geliştirme alımları yatırım olarak ayrı tutulur.
 */
import type { StorageLike } from './save';

export const TELEMETRY_VERSION = 1;
export const TELEMETRY_KEY = 'karaBayrak.telemetry';
export const TELEMETRY_ENABLED_KEY = 'karaBayrak.telemetry.enabled';
export const GAME_VERSION = '0.6.0';

/** Hedef bu mesafeye girince kovalama başlar. */
export const ACQUIRE_DIST = 500;
/** İlk atış/isabet bu mesafede yapılırsa savaş başlar. */
export const FIRE_DIST = 260;
/** Hedef bu mesafeden uzağa giderse kaybedilmiş sayılır. */
export const LOSE_DIST = 1000;
/** Bir deneme bu süreyi aşarsa vazgeçilmiş sayılır. */
export const MAX_ATTEMPT_SEC = 420;
/** Batırma sonrası sandık toplama için en çok beklenen süre. */
export const CRATE_WAIT_SEC = 40;
/** Saklanan en çok deneme sayısı (eskiler silinir). */
export const MAX_STORED_ATTEMPTS = 1500;

export type Outcome = 'boarded' | 'sunk' | 'escaped' | 'abandoned' | 'died';
export const OUTCOMES: readonly Outcome[] = ['boarded', 'sunk', 'escaped', 'abandoned', 'died'];

export interface Context {
  gameVersion: string;
  shipId: string;
  upgrades: Record<string, number>;
  cannonsPerSide: number;
  maxHp: number;
  maxSpeed: number;
}

export interface TargetView {
  uid: number;
  type: string;
  faction: string;
  dist: number;
  ai: string;
  sinking: boolean;
}

export interface Attempt {
  outcome: Outcome;
  targetType: string;
  targetFaction: string;
  ctx: Context;
  /** Oturum içi aktif süre (sn) denemenin açıldığı an. */
  atActiveSec: number;
  searchSec: number;
  chaseSec: number;
  fightSec: number;
  /** Teslim/batış anından borda ya da sandık toplamaya kadar. */
  lootSec: number;
  shots: number;
  hits: number;
  damageDealt: number;
  damageTaken: number;
  lootGold: number;
  lootGoods: Record<string, number>;
  leftBehind: number;
}

export interface Trip {
  ctx: Context;
  activeSec: number;
  attempts: number;
  /** Son denemenin bitişinden limana varışa kadar. */
  returnSec: number;
  end: 'docked' | 'died' | 'ended';
}

export interface Ledger {
  lootGold: number;
  lootGoods: Record<string, number>;
  leftBehind: number;
  saleRevenue: number;
  saleUnits: number;
  tradeSpend: number;
  repairSpend: number;
  upgradeSpend: number;
  shipSpend: number;
  deathGoldLost: number;
  deathCargoLost: number;
  deaths: number;
  damageTaken: number;
}

export interface Session {
  id: string;
  startedAt: string;
  ctx: Context;
  playSec: number;
  deadSec: number;
  portSec: number;
  pausedSec: number;
  ledger: Ledger;
  heldStart: Record<string, number>;
  heldEnd: Record<string, number>;
  attempts: Attempt[];
  trips: Trip[];
}

const emptyLedger = (): Ledger => ({
  lootGold: 0, lootGoods: {}, leftBehind: 0, saleRevenue: 0, saleUnits: 0, tradeSpend: 0, repairSpend: 0,
  upgradeSpend: 0, shipSpend: 0, deathGoldLost: 0, deathCargoLost: 0, deaths: 0, damageTaken: 0,
});

const addGoods = (into: Record<string, number>, goods: Record<string, number | undefined>): void => {
  for (const [k, v] of Object.entries(goods)) if (v) into[k] = (into[k] ?? 0) + v;
};

export const contextKey = (c: Context): string =>
  `${c.shipId}|${Object.keys(c.upgrades).sort().map((k) => `${k[0]}${c.upgrades[k]}`).join('')}`;

type Phase = 'search' | 'chase' | 'fight' | 'lootSurrender' | 'lootSunk';

interface Open {
  a: Attempt;
  uid: number;
  phase: Phase;
  age: number;
  lastAi: string;
  lootClock: number;
}

export interface ModeLike {
  mode: 'menu' | 'playing' | 'paused' | 'port' | 'map' | 'dead' | 'voyage' | 'journal';
}

export class TelemetryRecorder {
  enabled = false;
  sessions: Session[] = [];
  private cur: Session | null = null;
  private open: Open | null = null;
  private searchClock = 0;
  private tripClock = 0;
  private sinceAttempt = 0;
  private tripAttempts = 0;
  private inPort = false;
  private activeClock = 0;

  constructor(private readonly storage: StorageLike | null = null, private readonly clock: () => string = () => new Date().toISOString()) {
    this.enabled = this.readEnabled();
    if (this.enabled) this.sessions = this.readSessions();
  }

  // ------------------------------------------------------------ ayar / saklama

  private readEnabled(): boolean {
    try {
      return this.storage?.getItem(TELEMETRY_ENABLED_KEY) === '1';
    } catch {
      return false;
    }
  }

  private readSessions(): Session[] {
    try {
      const raw = JSON.parse(this.storage?.getItem(TELEMETRY_KEY) ?? 'null');
      if (raw && raw.v === TELEMETRY_VERSION && Array.isArray(raw.sessions)) return raw.sessions as Session[];
    } catch {
      /* bozuk kayıt: sıfırdan */
    }
    return [];
  }

  setEnabled(on: boolean, ctx?: Context, held?: Record<string, number>): void {
    if (on === this.enabled) return;
    if (!on) {
      this.endSession(held);
      this.flush();
      this.enabled = false;
      try {
        this.storage?.removeItem(TELEMETRY_ENABLED_KEY);
      } catch { /* yok say */ }
      this.cur = null;
      this.open = null;
      return;
    }
    this.enabled = true;
    try {
      this.storage?.setItem(TELEMETRY_ENABLED_KEY, '1');
    } catch { /* yok say */ }
    this.sessions = this.readSessions();
    if (ctx) this.beginSession(ctx, held ?? {});
  }

  /** Kayıtlı tüm veriyi siler (açık oturum dahil); ayar olduğu gibi kalır. */
  clear(): void {
    this.sessions = [];
    this.cur = null;
    this.open = null;
    try {
      this.storage?.removeItem(TELEMETRY_KEY);
    } catch { /* yok say */ }
  }

  get attemptCount(): number {
    return this.sessions.reduce((n, s) => n + s.attempts.length, 0);
  }

  flush(): void {
    if (!this.enabled || !this.storage) return;
    let excess = this.attemptCount - MAX_STORED_ATTEMPTS;
    while (excess > 0 && this.sessions.length > 1 && this.sessions[0] !== this.cur) {
      excess -= this.sessions[0].attempts.length;
      this.sessions.shift();
    }
    try {
      this.storage.setItem(TELEMETRY_KEY, JSON.stringify({ v: TELEMETRY_VERSION, sessions: this.sessions }));
    } catch { /* yok say */ }
  }

  // ------------------------------------------------------------ oturum

  beginSession(ctx: Context, held: Record<string, number>, id?: string): void {
    if (!this.enabled) return;
    this.endSession(held);
    const s: Session = {
      id: id ?? `${this.clock()}#${this.sessions.length}`,
      startedAt: this.clock(),
      ctx: { ...ctx, upgrades: { ...ctx.upgrades } },
      playSec: 0, deadSec: 0, portSec: 0, pausedSec: 0,
      ledger: emptyLedger(),
      heldStart: { ...held },
      heldEnd: { ...held },
      attempts: [],
      trips: [],
    };
    this.sessions.push(s);
    this.cur = s;
    this.open = null;
    this.searchClock = 0;
    this.tripClock = 0;
    this.sinceAttempt = 0;
    this.tripAttempts = 0;
    this.activeClock = 0;
    this.inPort = false;
  }

  endSession(held?: Record<string, number>): void {
    if (!this.enabled || !this.cur) return;
    this.closeAttempt('abandoned');
    this.closeTrip('ended');
    if (held) this.cur.heldEnd = { ...held };
    this.cur = null;
    this.flush();
  }

  /** Gemi veya geliştirme değişti: koşullar karşılaştırılabilsin diye yeni bölüm açılır. */
  setContext(ctx: Context, held: Record<string, number>): void {
    if (!this.enabled || !this.cur) return;
    if (contextKey(ctx) === contextKey(this.cur.ctx) && ctx.maxHp === this.cur.ctx.maxHp) return;
    this.beginSession(ctx, held);
  }

  get targetUid(): number | null {
    return this.open?.uid ?? null;
  }

  // ------------------------------------------------------------ zaman

  /** Sim adımı (denizde). */
  step(dt: number, dead: boolean, nearest: TargetView | null, target: TargetView | null, cratesLeft: number): void {
    const s = this.cur;
    if (!this.enabled || !s) return;
    if (dead) {
      s.deadSec += dt;
      this.activeClock += dt;
      return;
    }
    s.playSec += dt;
    this.activeClock += dt;
    this.tripClock += dt;
    const o = this.open;
    if (!o) {
      this.searchClock += dt;
      this.sinceAttempt += dt;
      if (nearest && nearest.dist < ACQUIRE_DIST) this.openAttempt(nearest, 'chase');
      return;
    }
    o.age += dt;
    if (target) o.lastAi = target.ai;
    const a = o.a;
    switch (o.phase) {
      case 'chase':
        a.chaseSec += dt;
        break;
      case 'fight':
        a.fightSec += dt;
        break;
      default:
        a.lootSec += dt;
        o.lootClock += dt;
    }
    if (o.phase === 'lootSunk') {
      if (cratesLeft === 0 || o.lootClock > CRATE_WAIT_SEC) this.closeAttempt('sunk');
      return;
    }
    const lost = !target || target.dist > LOSE_DIST;
    if (o.phase === 'chase' || o.phase === 'fight') {
      if (target?.sinking) {
        o.phase = 'lootSunk';
        o.lootClock = 0;
        return;
      }
      if (target?.ai === 'surrendered' && o.phase === 'fight') {
        o.phase = 'lootSurrender';
        return;
      }
      if (lost) this.closeAttempt(o.lastAi === 'flee' || o.phase === 'fight' ? 'escaped' : 'abandoned');
      else if (o.age > MAX_ATTEMPT_SEC) this.closeAttempt('abandoned');
    } else if (o.phase === 'lootSurrender') {
      if (lost || o.age > MAX_ATTEMPT_SEC) this.closeAttempt('abandoned');
    }
  }

  /** Sim dışı kare süresi (liman menüsü, duraklatma, menü, harita). */
  wall(dt: number, mode: ModeLike['mode']): void {
    const s = this.cur;
    if (!this.enabled || !s || mode === 'playing' || mode === 'dead') return;
    const d = Math.min(dt, 0.25);
    if (mode === 'port') {
      s.portSec += d;
      this.activeClock += d;
    } else s.pausedSec += d;
  }

  // ------------------------------------------------------------ olaylar (gözlem)

  private openAttempt(t: TargetView, phase: 'chase' | 'fight'): void {
    const s = this.cur!;
    this.open = {
      uid: t.uid,
      phase,
      age: 0,
      lastAi: t.ai,
      lootClock: 0,
      a: {
        outcome: 'abandoned',
        targetType: t.type,
        targetFaction: t.faction,
        ctx: { ...s.ctx, upgrades: { ...s.ctx.upgrades } },
        atActiveSec: this.activeClock,
        searchSec: this.searchClock,
        chaseSec: 0, fightSec: 0, lootSec: 0, shots: 0, hits: 0, damageDealt: 0, damageTaken: 0,
        lootGold: 0, lootGoods: {}, leftBehind: 0,
      },
    };
    this.searchClock = 0;
  }

  private closeAttempt(outcome: Outcome): void {
    const o = this.open;
    if (!o || !this.cur) return;
    o.a.outcome = outcome;
    this.cur.attempts.push(o.a);
    this.open = null;
    this.sinceAttempt = 0;
    this.tripAttempts++;
    this.flush();
  }

  private closeTrip(end: Trip['end']): void {
    const s = this.cur;
    if (!s) return;
    if (this.tripClock > 0 || this.tripAttempts > 0) {
      s.trips.push({
        ctx: { ...s.ctx, upgrades: { ...s.ctx.upgrades } },
        activeSec: this.tripClock,
        attempts: this.tripAttempts,
        returnSec: this.sinceAttempt,
        end,
      });
    }
    this.tripClock = 0;
    this.tripAttempts = 0;
    this.sinceAttempt = 0;
    this.searchClock = 0;
  }

  /** Oyuncu ateş etti. `target`: o an en yakın uygun hedef (varsa). */
  shot(target: TargetView | null): void {
    if (!this.enabled || !this.cur) return;
    const o = this.open;
    if (o) o.a.shots++;
    if (target && target.dist < FIRE_DIST) {
      if (o && o.phase === 'chase') {
        if (o.uid !== target.uid) this.retarget(o, target);
        o.phase = 'fight';
      } else if (!o) {
        this.openAttempt(target, 'fight');
        this.open!.a.shots++;
      }
    }
  }

  private retarget(o: Open, t: TargetView): void {
    o.uid = t.uid;
    o.a.targetType = t.type;
    o.a.targetFaction = t.faction;
    o.lastAi = t.ai;
  }

  /** Oyuncu bir düşmana isabet ettirdi. */
  hit(t: TargetView, dmg: number): void {
    if (!this.enabled || !this.cur) return;
    let o = this.open;
    if (!o) {
      this.openAttempt(t, 'fight');
      o = this.open!;
    } else if (o.phase === 'chase') {
      if (o.uid !== t.uid) this.retarget(o, t);
      o.phase = 'fight';
    }
    o.a.hits++;
    o.a.damageDealt += dmg;
  }

  /** Oyuncu hasar aldı. */
  taken(dmg: number): void {
    if (!this.enabled || !this.cur) return;
    this.cur.ledger.damageTaken += dmg;
    if (this.open) this.open.a.damageTaken += dmg;
  }

  /** Ganimet alındı (borda ya da sandık). */
  loot(r: { gold: number; goods: Record<string, number | undefined>; leftBehind: number }, boardedUid: number | null): void {
    if (!this.enabled || !this.cur) return;
    const l = this.cur.ledger;
    l.lootGold += r.gold;
    addGoods(l.lootGoods, r.goods);
    l.leftBehind += r.leftBehind;
    const o = this.open;
    if (o) {
      o.a.lootGold += r.gold;
      addGoods(o.a.lootGoods, r.goods);
      o.a.leftBehind += r.leftBehind;
      if (boardedUid !== null && boardedUid === o.uid) this.closeAttempt('boarded');
    }
  }

  sale(revenue: number, units: number): void {
    if (!this.enabled || !this.cur) return;
    this.cur.ledger.saleRevenue += revenue;
    this.cur.ledger.saleUnits += units;
  }

  spend(kind: 'trade' | 'repair' | 'upgrade' | 'ship', gold: number): void {
    if (!this.enabled || !this.cur) return;
    const l = this.cur.ledger;
    if (kind === 'trade') l.tradeSpend += gold;
    else if (kind === 'repair') l.repairSpend += gold;
    else if (kind === 'upgrade') l.upgradeSpend += gold;
    else l.shipSpend += gold;
  }

  died(goldLost: number, cargoLost: number): void {
    if (!this.enabled || !this.cur) return;
    const l = this.cur.ledger;
    l.deaths++;
    l.deathGoldLost += goldLost;
    l.deathCargoLost += cargoLost;
    this.closeAttempt('died');
    this.closeTrip('died');
    this.flush();
  }

  docked(): void {
    if (!this.enabled || !this.cur || this.inPort) return;
    this.inPort = true;
    this.closeAttempt(this.open?.phase === 'lootSunk' ? 'sunk' : 'abandoned');
    this.closeTrip('docked');
    this.flush();
  }

  undocked(): void {
    if (!this.enabled) return;
    this.inPort = false;
    this.searchClock = 0;
  }

  // ------------------------------------------------------------ dışa aktarma / özet

  exportJson(): string {
    const finished = this.sessions.map((s) => ({ ...s }));
    return JSON.stringify(
      { format: 'kara-bayrak-oynanis-kaydi', version: TELEMETRY_VERSION, gameVersion: GAME_VERSION, exportedAt: this.clock(), summary: summarize(finished), sessions: finished },
      null,
      2,
    );
  }
}

// ---------------------------------------------------------------- özet (saf)

export interface ConditionSummary {
  condition: string;
  activeMin: number;
  playMin: number;
  attempts: number;
  outcomes: Record<Outcome, number>;
  /** Yalnızca teslim alınıp bordalanan veya batırılan denemelerin değil, TÜM denemelerin ortancası. */
  medianSearchSec: number;
  medianChaseSec: number;
  medianFightSec: number;
  medianLootSec: number;
  medianReturnSec: number;
  lootGold: number;
  saleRevenue: number;
  tradeSpend: number;
  repairSpend: number;
  deathGoldLost: number;
  deaths: number;
  /** Gerçekleşen net altın (mal değeri hariç). */
  realizedNet: number;
  goldPerActiveMin: number;
  /** Elde kalan mallar (birim, DEĞERLENMEMİŞ): oturum sonu − oturum başı. */
  heldGoodsChange: Record<string, number>;
  investmentGold: number;
}

const median = (xs: number[]): number => {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function summarize(sessions: Session[]): ConditionSummary[] {
  const groups = new Map<string, Session[]>();
  for (const s of sessions) {
    const k = contextKey(s.ctx);
    groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const out: ConditionSummary[] = [];
  for (const [condition, list] of groups) {
    const outcomes = Object.fromEntries(OUTCOMES.map((o) => [o, 0])) as Record<Outcome, number>;
    const attempts = list.flatMap((s) => s.attempts);
    for (const a of attempts) outcomes[a.outcome]++;
    const sum = (f: (s: Session) => number) => list.reduce((n, s) => n + f(s), 0);
    const play = sum((s) => s.playSec);
    const active = play + sum((s) => s.deadSec) + sum((s) => s.portSec);
    const l = (k: keyof Ledger) => sum((s) => s.ledger[k] as number);
    const lootGold = l('lootGold');
    const saleRevenue = l('saleRevenue');
    const tradeSpend = l('tradeSpend');
    const repairSpend = l('repairSpend');
    const deathGoldLost = l('deathGoldLost');
    const realizedNet = lootGold + saleRevenue - tradeSpend - repairSpend - deathGoldLost;
    const held: Record<string, number> = {};
    for (const s of list) {
      for (const k of new Set([...Object.keys(s.heldStart), ...Object.keys(s.heldEnd)])) held[k] = (held[k] ?? 0) + (s.heldEnd[k] ?? 0) - (s.heldStart[k] ?? 0);
    }
    out.push({
      condition,
      activeMin: active / 60,
      playMin: play / 60,
      attempts: attempts.length,
      outcomes,
      medianSearchSec: median(attempts.map((a) => a.searchSec)),
      medianChaseSec: median(attempts.map((a) => a.chaseSec)),
      medianFightSec: median(attempts.map((a) => a.fightSec)),
      medianLootSec: median(attempts.filter((a) => a.outcome === 'boarded' || a.outcome === 'sunk').map((a) => a.lootSec)),
      medianReturnSec: median(list.flatMap((s) => s.trips.filter((t) => t.end === 'docked').map((t) => t.returnSec))),
      lootGold,
      saleRevenue,
      tradeSpend,
      repairSpend,
      deathGoldLost,
      deaths: l('deaths'),
      realizedNet,
      goldPerActiveMin: active > 0 ? realizedNet / (active / 60) : 0,
      heldGoodsChange: held,
      investmentGold: l('upgradeSpend') + l('shipSpend'),
    });
  }
  return out;
}
