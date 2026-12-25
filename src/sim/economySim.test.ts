import { describe, expect, it } from 'vitest';
import { SHIP_ORDER } from '../data/ships';
import { BUNDLES, POLICIES, simulate, type Strategy } from './economySim';

const run = (strategy: Strategy, bundle: keyof typeof BUNDLES, seed: number, policy = POLICIES[0]) =>
  simulate({ strategy, policy, assumptions: BUNDLES[bundle], seed, maxMinutes: 200 });

describe('ekonomi simülatörü', () => {
  it('aynı tohum aynı sonucu verir; farklı tohum farklı olabilir', () => {
    expect(run('raider', 'central', 3)).toEqual(run('raider', 'central', 3));
    const a = run('raider', 'central', 1).minutes;
    const b = run('raider', 'central', 2).minutes;
    const c = run('raider', 'central', 3).minutes;
    expect(new Set([a, b, c]).size).toBeGreaterThan(1);
  });

  it("yağmacı ve karma merkez varsayımlarda Brigantin'e ulaşır; ticaret simülasyonu sonlu sonuç verir", () => {
    for (const s of ['raider', 'mixed'] as const) {
      const r = run(s, 'central', 1);
      expect(r.shipMinutes.brigantine, s).toBeGreaterThan(0);
      expect(Number.isFinite(r.shipMinutes.brigantine!), s).toBe(true);
      expect(r.income).toBeGreaterThan(0);
    }
    const t = run('trader', 'central', 1);
    expect(Number.isFinite(t.income)).toBe(true);
    expect(t.trips).toBeGreaterThan(0);
  });

  it('ticaret net kazancı alış maliyetini düşer: ticaret, yağmadan belirgin yavaştır (güncel fiyat tablosu)', () => {
    const trader = run('trader', 'optimistic', 1).goldPerMin;
    const raider = run('raider', 'optimistic', 1).goldPerMin;
    expect(raider).toBeGreaterThan(trader);
  });

  it('gemiler küçükten büyüğe, artan sürelerle alınır; gemi harcaması toplam bedeli aşmaz', () => {
    const r = run('mixed', 'optimistic', 2, POLICIES[0]);
    const times = SHIP_ORDER.map((id) => r.shipMinutes[id]).filter((x): x is number => x !== undefined);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
    expect(r.shipSpend).toBeLessThanOrEqual(188250);
    expect(r.shipSpend).toBeGreaterThan(0);
  });

  it('kayıplar kayıtlıdır: yağmada ölüm cezası, onarım gideri sıfırdan küçük olamaz', () => {
    const r = run('raider', 'pessimistic', 4);
    expect(r.deathLoss).toBeGreaterThanOrEqual(0);
    expect(r.repairs).toBeGreaterThanOrEqual(0);
    expect(r.deaths).toBeGreaterThanOrEqual(0);
  });

  it('politikalar farklı gemi dizileri izler (atlayarak: Fırkateyn atlanır)', () => {
    const r = run('mixed', 'optimistic', 1, POLICIES[2]);
    expect(r.shipMinutes.frigate).toBeUndefined();
    expect(r.shipMinutes.brigantine).toBeDefined();
  });
});
