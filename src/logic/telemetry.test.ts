import { describe, expect, it } from 'vitest';
import type { StorageLike } from './save';
import {
  ACQUIRE_DIST, CRATE_WAIT_SEC, MAX_STORED_ATTEMPTS, TELEMETRY_ENABLED_KEY, TELEMETRY_KEY, TelemetryRecorder, summarize,
  type Context, type TargetView,
} from './telemetry';

const mem = (): StorageLike & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};
const ctx = (over: Partial<Context> = {}): Context => ({ gameVersion: 't', shipId: 'sloop', upgrades: { hull: 0 }, cannonsPerSide: 3, maxHp: 100, maxSpeed: 42, ...over });
const view = (over: Partial<TargetView> = {}): TargetView => ({ uid: 7, type: 'merchantSloop', faction: 'merchant', dist: 400, ai: 'wander', sinking: false, ...over });
const on = (storage = mem()) => {
  storage.setItem(TELEMETRY_ENABLED_KEY, '1');
  const r = new TelemetryRecorder(storage, () => '2026-01-01T00:00:00Z');
  r.beginSession(ctx(), {});
  return { r, storage };
};
const run = (r: TelemetryRecorder, sec: number, nearest: TargetView | null, target: TargetView | null, crates = 0, dead = false) => {
  for (let i = 0; i < sec * 10; i++) r.step(0.1, dead, nearest, target, crates);
};

describe('oynanış kaydı: kapalıyken', () => {
  it('varsayılan kapalı; hiçbir yöntem durum değiştirmez ve depoya yazmaz', () => {
    const storage = mem();
    const r = new TelemetryRecorder(storage);
    expect(r.enabled).toBe(false);
    r.beginSession(ctx(), {});
    run(r, 5, view({ dist: 100 }), null);
    r.shot(view({ dist: 100 }));
    r.hit(view(), 10);
    r.taken(5);
    r.loot({ gold: 50, goods: { wine: 3 }, leftBehind: 0 }, 7);
    r.sale(100, 4);
    r.spend('repair', 20);
    r.died(10, 2);
    r.docked();
    r.undocked();
    r.wall(1, 'paused');
    r.flush();
    r.setContext(ctx({ shipId: 'brigantine' }), {});
    r.endSession({});
    expect(r.sessions).toEqual([]);
    expect(r.attemptCount).toBe(0);
    expect(storage.map.size).toBe(0);
    expect(JSON.parse(r.exportJson()).sessions).toEqual([]);
  });

  it('açık/kapalı ayarı saklanır; kapatınca veri kalır, silme ayrıdır', () => {
    const storage = mem();
    const r = new TelemetryRecorder(storage);
    r.setEnabled(true, ctx(), {});
    expect(storage.getItem(TELEMETRY_ENABLED_KEY)).toBe('1');
    r.shot(view({ dist: 100 }));
    r.setEnabled(false, undefined, {});
    expect(storage.getItem(TELEMETRY_ENABLED_KEY)).toBeNull();
    expect(storage.getItem(TELEMETRY_KEY)).not.toBeNull();
    const again = new TelemetryRecorder(storage);
    expect(again.enabled).toBe(false);
    again.setEnabled(true);
    expect(again.sessions.length).toBe(1);
    again.clear();
    expect(storage.getItem(TELEMETRY_KEY)).toBeNull();
    expect(again.attemptCount).toBe(0);
  });

  it('bozuk saklanmış veri yok sayılır', () => {
    const storage = mem();
    storage.setItem(TELEMETRY_ENABLED_KEY, '1');
    storage.setItem(TELEMETRY_KEY, '{bozuk');
    expect(new TelemetryRecorder(storage).sessions).toEqual([]);
  });
});

describe('oynanış kaydı: denemeler ve süreler', () => {
  it('başarılı yağma: arama, takip, savaş, ganimete ulaşma ayrı ölçülür', () => {
    const { r } = on();
    run(r, 30, null, null); // arama
    run(r, 10, view({ dist: ACQUIRE_DIST - 1 }), view({ dist: 300 })); // takip
    r.shot(view({ dist: 200 }));
    run(r, 20, view({ dist: 200 }), view({ dist: 200, ai: 'attack' })); // savaş
    run(r, 8, view({ dist: 100, ai: 'surrendered' }), view({ dist: 100, ai: 'surrendered' })); // ganimete ulaşma
    r.loot({ gold: 120, goods: { wine: 5 }, leftBehind: 1 }, 7);
    const a = r.sessions[0].attempts[0];
    expect(a.outcome).toBe('boarded');
    expect(a.searchSec).toBeCloseTo(30, 0);
    expect(a.chaseSec).toBeCloseTo(10, 0);
    expect(a.fightSec).toBeCloseTo(20, 0);
    expect(a.lootSec).toBeCloseTo(8, 0);
    expect(a.lootGold).toBe(120);
    expect(a.lootGoods).toEqual({ wine: 5 });
    expect(a.leftBehind).toBe(1);
  });

  it('batırma: sandıklar toplanınca ya da süre dolunca kapanır', () => {
    const { r } = on();
    r.hit(view({ dist: 100 }), 30);
    run(r, 5, view({ dist: 100 }), view({ dist: 100, sinking: true }), 3);
    expect(r.sessions[0].attempts).toHaveLength(0);
    r.loot({ gold: 40, goods: {}, leftBehind: 0 }, null);
    run(r, 3, null, view({ sinking: true }), 0);
    expect(r.sessions[0].attempts[0].outcome).toBe('sunk');
    expect(r.sessions[0].attempts[0].lootGold).toBe(40);

    r.hit(view({ uid: 8, dist: 100 }), 30);
    run(r, CRATE_WAIT_SEC + 2, null, view({ uid: 8, sinking: true }), 2);
    expect(r.sessions[0].attempts[1].outcome).toBe('sunk');
  });

  it('hedef kaçarsa "escaped", ilgilenilmezse "abandoned"', () => {
    const { r } = on();
    run(r, 5, view({ dist: 300 }), view({ dist: 300, ai: 'flee' }));
    run(r, 5, view({ dist: 1200 }), view({ dist: 1200, ai: 'flee' }));
    expect(r.sessions[0].attempts[0].outcome).toBe('escaped');
    run(r, 5, view({ dist: 300 }), view({ dist: 300, ai: 'wander' }));
    run(r, 3, null, null);
    expect(r.sessions[0].attempts[1].outcome).toBe('abandoned');
  });

  it('oyuncu ölürse açık deneme "died" olur ve kayıp yazılır', () => {
    const { r } = on();
    r.hit(view({ dist: 100 }), 10);
    r.taken(40);
    r.died(90, 6);
    const s = r.sessions[0];
    expect(s.attempts[0].outcome).toBe('died');
    expect(s.attempts[0].damageTaken).toBe(40);
    expect(s.ledger.deaths).toBe(1);
    expect(s.ledger.deathGoldLost).toBe(90);
    expect(s.ledger.deathCargoLost).toBe(6);
    expect(s.trips.at(-1)?.end).toBe('died');
  });

  it('limana yanaşmak açık denemeyi bırakılmış sayar ve limana dönüş süresini ölçer', () => {
    const { r } = on();
    r.hit(view({ dist: 100 }), 10);
    run(r, 4, null, view({ dist: 100 }));
    r.loot({ gold: 10, goods: {}, leftBehind: 0 }, 7); // yanlış hedef değil: boarded değil, 7 ile aynı uid
    run(r, 25, null, null);
    r.docked();
    const s = r.sessions[0];
    const t = s.trips.at(-1)!;
    expect(t.end).toBe('docked');
    expect(t.returnSec).toBeCloseTo(25, 0);
    expect(s.attempts.at(-1)?.outcome).toBe('boarded');
  });
});

describe('oynanış kaydı: süre ve net kazanç', () => {
  it('duraklama/menü/harita süresi ayrı tutulur ve altın/dakikaya girmez', () => {
    const { r } = on();
    run(r, 60, null, null);
    r.wall(100, 'paused'); // 0.25 ile sınırlı
    for (let i = 0; i < 100; i++) r.wall(1, 'map');
    for (let i = 0; i < 10; i++) r.wall(1, 'port');
    r.sale(600, 10);
    const s = r.sessions[0];
    expect(s.pausedSec).toBeCloseTo(0.25 + 25, 5);
    expect(s.portSec).toBeCloseTo(2.5, 5);
    const sum = summarize(r.sessions)[0];
    expect(sum.activeMin).toBeCloseTo((60 + 2.5) / 60, 3);
    expect(sum.goldPerActiveMin).toBeCloseTo(600 / ((60 + 2.5) / 60), 1);
  });

  it('net kazanç yalnızca gerçekleşen altındır; elde kalan mal değerlenmez', () => {
    const { r } = on();
    run(r, 60, null, null);
    r.loot({ gold: 300, goods: { silk: 20 }, leftBehind: 0 }, null);
    r.sale(200, 5);
    r.spend('trade', 50);
    r.spend('repair', 40);
    r.spend('upgrade', 999);
    r.spend('ship', 5000);
    r.died(30, 4);
    r.endSession({ silk: 20 });
    const sum = summarize(r.sessions)[0];
    expect(sum.lootGold).toBe(300);
    expect(sum.realizedNet).toBe(300 + 200 - 50 - 40 - 30);
    expect(sum.investmentGold).toBe(999 + 5000);
    expect(sum.heldGoodsChange).toEqual({ silk: 20 });
    expect(JSON.stringify(sum)).not.toMatch(/goodsValue|estimated/i);
  });

  it('deneme kaydı gemi, geliştirme ve oyun sürümü taşır; koşul değişince bölüm ayrılır', () => {
    const { r } = on();
    r.hit(view({ dist: 100 }), 5);
    run(r, 2, null, null);
    r.docked();
    r.setContext(ctx({ shipId: 'brigantine', upgrades: { hull: 2 }, cannonsPerSide: 5 }), {});
    r.undocked();
    r.hit(view({ uid: 9, dist: 100 }), 5);
    r.docked();
    expect(r.sessions).toHaveLength(2);
    const [a, b] = r.sessions.map((s) => s.attempts[0]);
    expect(a.ctx.shipId).toBe('sloop');
    expect(b.ctx).toMatchObject({ shipId: 'brigantine', upgrades: { hull: 2 }, gameVersion: 't' });
    const sums = summarize(r.sessions);
    expect(sums.map((s) => s.condition).sort()).toEqual(['brigantine|h2', 'sloop|h0']);
  });

  it('kayıt sayısı sınırlıdır: en eski oturumlar silinir', () => {
    const storage = mem();
    storage.setItem(TELEMETRY_ENABLED_KEY, '1');
    const r = new TelemetryRecorder(storage);
    for (let s = 0; s < 4; s++) {
      r.beginSession(ctx(), {});
      for (let i = 0; i < MAX_STORED_ATTEMPTS / 3; i++) {
        r.hit(view({ uid: i, dist: 100 }), 1);
        r.docked();
        r.undocked();
      }
    }
    expect(r.attemptCount).toBeLessThanOrEqual(MAX_STORED_ATTEMPTS);
    expect(r.sessions.length).toBeLessThan(4);
  });
});
