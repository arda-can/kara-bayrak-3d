import { describe, expect, it } from 'vitest';
import { ISLAND_BY_ID } from '../data/islands';
import { WORKSHOPS, storageCap } from '../data/workshops';
import { createNewPlayer } from './player';
import { payWages } from './rules';
import { accrue, buildFail, buildWorkshop, collect, holdingsSummary, investBlock, kindsAt, normalizeHoldings, produces, sellStock } from './workshops';

const ist = ISLAND_BY_ID.istanbul;
const ven = ISLAND_BY_ID.venedik;

describe('atölyeler', () => {
  it('atölye yalnızca malı ucuz üreten bölgede kurulur', () => {
    expect(produces(ist, 'silk')).toBe(true);
    expect(kindsAt(ist)).toContain('silk');
    expect(kindsAt(ist)).toContain('barracks');
    expect(kindsAt(ist)).not.toContain('glass');
    expect(kindsAt(ven)).toContain('glass');
    expect(kindsAt(ven)).not.toContain('silk');
  });

  it('her atölye birkaç oyun saatinde amorti olur, ne bedava ne erişilmez', () => {
    for (const d of Object.values(WORKSHOPS)) {
      expect(d.cost).toBeGreaterThanOrEqual(1500);
      expect(d.cost).toBeLessThanOrEqual(6000);
      expect(d.perDay).toBeGreaterThanOrEqual(1);
      expect(storageCap(d)).toBeGreaterThan(d.perDay);
    }
  });

  it('kurmak için liman sahibiyle iyi ilişki gerekir', () => {
    const p = createNewPlayer();
    p.gold = 100000;
    p.rel.ottoman = 0;
    expect(investBlock(ist, p)).toBe('relation');
    p.rel.ottoman = 30;
    expect(investBlock(ist, p)).toBeNull();
    // Korsan limanında ilişki aranmaz
    p.rel.ottoman = -40;
    expect(investBlock(ISLAND_BY_ID.cezayir, p)).toBeNull();
  });

  it('kurulum altını düşer; aynı atölye iki kez, limana 3ten fazla kurulmaz', () => {
    const p = createNewPlayer();
    p.rel.ottoman = 30;
    p.gold = 2000;
    expect(buildFail(p, ist, 'silk')).toBe('gold');
    p.gold = 100000;
    expect(buildWorkshop(p, ist, 'silk', 1)).toBeNull();
    expect(p.gold).toBe(100000 - WORKSHOPS.silk.cost);
    expect(buildWorkshop(p, ist, 'silk', 1)).toBe('exists');
    expect(buildWorkshop(p, ist, 'cotton', 1)).toBeNull();
    expect(buildWorkshop(p, ist, 'barracks', 1)).toBeNull();
    expect(buildWorkshop(p, ist, 'alum', 1)).toBe('full');
    p.rel.venice = 30;
    expect(buildWorkshop(p, ven, 'silk', 1)).toBe('notHere');
  });

  it('gün geçtikçe üretir, depo dolunca durur; liman kapalıyken üretmez', () => {
    const p = createNewPlayer();
    p.rel.ottoman = 30;
    p.gold = 100000;
    buildWorkshop(p, ist, 'silk', 1);
    accrue(p, 4, () => true);
    expect(p.holdings.istanbul![0].stock).toBe(3 * WORKSHOPS.silk.perDay);
    accrue(p, 200, () => true);
    expect(p.holdings.istanbul![0].stock).toBe(storageCap(WORKSHOPS.silk));
    p.holdings.istanbul![0].stock = 0;
    accrue(p, 210, () => false);
    expect(p.holdings.istanbul![0].stock).toBe(0);
    accrue(p, 211, () => true);
    expect(p.holdings.istanbul![0].stock).toBe(WORKSHOPS.silk.perDay);
  });

  it('depodan ambara sığdığı kadar yüklenir, kalanı yerinde satılır; kışla tayfa verir', () => {
    const p = createNewPlayer();
    p.rel.ottoman = 30;
    p.gold = 100000;
    buildWorkshop(p, ist, 'silk', 1);
    buildWorkshop(p, ist, 'barracks', 1);
    p.holdings.istanbul![0].stock = 20;
    p.holdings.istanbul![1].stock = 30;
    expect(collect(p, 'istanbul', 'silk', { cargo: 15, crew: 12 })).toBe(15);
    expect(p.cargo.silk).toBe(15);
    const gold = p.gold;
    expect(sellStock(p, 'istanbul', 'silk', 40)).toEqual({ qty: 5, total: 200 });
    expect(p.gold).toBe(gold + 200);
    p.crew = 4;
    expect(collect(p, 'istanbul', 'barracks', { cargo: 15, crew: 12 })).toBe(8);
    expect(p.crew).toBe(12);
    expect(holdingsSummary(p).count).toBe(2);
  });

  it('kayıttan bozuk atölye verisi ayıklanır', () => {
    const h = normalizeHoldings(
      { istanbul: [{ kind: 'silk', stock: 9999, day: 3 }, { kind: 'silk', stock: 1, day: 1 }, { kind: 'nope', stock: 1 }], yok: [{ kind: 'silk' }] },
      (id) => id === 'istanbul',
    );
    expect(h.istanbul).toEqual([{ kind: 'silk', stock: storageCap(WORKSHOPS.silk), day: 3 }]);
    expect(Object.keys(h)).toEqual(['istanbul']);
  });
});

describe('tayfa ücreti', () => {
  it('her gün adam başı ücret ödenir; para yetmezse bir kısmı gemiyi terk eder', () => {
    const p = createNewPlayer();
    p.crew = 20;
    p.gold = 100;
    expect(payWages(p, 1)).toEqual({ paid: 12, deserted: 0 });
    expect(p.gold).toBe(88);
    p.gold = 0;
    p.shipId = 'brigantine';
    p.crew = 30;
    const r = payWages(p, 1);
    expect(r.paid).toBe(0);
    expect(r.deserted).toBe(15);
    expect(p.crew).toBe(15);
    // Kadronun yarısının altına düşmez
    expect(payWages(p, 1).deserted).toBe(0);
    expect(p.crew).toBe(15);
  });
});
