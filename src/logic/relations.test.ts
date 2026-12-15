import { describe, expect, it } from 'vitest';
import { GROUPS, GROUP_IDS, atWar } from '../data/factions';
import { ISLAND_BY_ID } from '../data/islands';
import { behaviorFor, pickOwner, shipName } from '../ai/owners';
import { ENEMIES } from '../data/enemies';
import { mulberry32 } from './rng';
import { namThreshold } from './crew';
import { GIFT_MAX, PORT_CLOSED_AT, applyDeed, canJoin, driftRelations, giftCost, joinGroup, navyHunts, portClosed, portOwner, sendGift, startRelations } from './relations';
import { INVEST_REL } from '../data/workshops';

describe('taraflar', () => {
  it('10 korsan grubu, 5 saldırgan', () => {
    expect(GROUP_IDS.length).toBe(10);
    expect(GROUP_IDS.filter((g) => GROUPS[g].aggressive).length).toBe(5);
    for (const g of GROUP_IDS) expect(ISLAND_BY_ID[GROUPS[g].home]).toBeTruthy();
  });
  it('1538 savaşları', () => {
    expect(atWar('ottoman', 'venice')).toBe(true);
    expect(atWar('ottoman', 'france')).toBe(false);
  });
  it('Venedik gemisine saldırmak Venedik\'i kızdırır, Osmanlı\'yı memnun eder', () => {
    const r = startRelations();
    const v0 = r.venice, o0 = r.ottoman;
    applyDeed(r, 'venice', 'attack', null);
    applyDeed(r, 'venice', 'sink', null);
    expect(r.venice).toBeLessThan(v0 - 15);
    expect(r.ottoman).toBeGreaterThan(o0);
  });
  it('çok saldırınca donanma avlar, limanlar kapanır; zamanla yumuşar', () => {
    const r = startRelations();
    expect(navyHunts(r, 'venice')).toBe(false);
    for (let i = 0; i < 3; i++) applyDeed(r, 'venice', 'sink', null);
    expect(navyHunts(r, 'venice')).toBe(true);
    for (let i = 0; i < 5; i++) applyDeed(r, 'venice', 'sink', null);
    expect(r.venice).toBeLessThanOrEqual(PORT_CLOSED_AT);
    expect(portClosed(ISLAND_BY_ID.venedik, r)).toBe(true);
    expect(portClosed(ISLAND_BY_ID.cezayir, r)).toBe(false);
    const before = r.venice;
    for (let d = 0; d < 10; d++) driftRelations(r, null);
    expect(r.venice).toBe(before + 20);
  });
  it('korsan yuvasının sahibi grup', () => {
    expect(portOwner(ISLAND_BY_ID.senj)).toBe('uskok');
    expect(portOwner(ISLAND_BY_ID.cerbe)).toBe('cerbe');
    expect(portOwner(ISLAND_BY_ID.venedik)).toBe('venice');
  });
  it('gruba katılma: nam ve ilişki şartı, hamiye saldırınca atılma', () => {
    const r = startRelations();
    expect(canJoin('cezayirReis', 0, r, null)).toBe('nam');
    expect(canJoin('tetuan', 1e6, r, null)).toBe('notJoinable');
    const nam = namThreshold(3);
    expect(canJoin('cezayirReis', nam, r, null)).toBe(null);
    joinGroup(r, 'cezayirReis', null);
    expect(r.cezayirReis).toBeGreaterThanOrEqual(60);
    expect(canJoin('cezayirReis', nam, r, 'cezayirReis')).toBe('already');
    // Osmanlı gemilerini batırmaya devam edersen atılırsın
    let expelled = false;
    for (let i = 0; i < 10 && !expelled; i++) expelled = applyDeed(r, 'ottoman', 'sink', 'cezayirReis').expelled;
    expect(expelled).toBe(true);
  });
});

describe('gemi sahipleri ve davranış', () => {
  it('her denizde oranın devletinin tüccarı baskın', () => {
    const rng = mulberry32(5);
    const top = (x: number, z: number) => {
      const c: Record<string, number> = {};
      for (let i = 0; i < 400; i++) {
        const o = pickOwner(rng, 'merchant', x, z, null);
        c[o] = (c[o] ?? 0) + 1;
      }
      return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
    };
    const v = ISLAND_BY_ID.venedik, i = ISLAND_BY_ID.istanbul, b = ISLAND_BY_ID.barselona;
    expect(top(v.x, v.z)).toBe('venice');
    expect(top(i.x, i.z)).toBe('ottoman');
    expect(top(b.x, b.z)).toBe('spain');
  });
  it('saldırgan korsan düşük namda saldırır; katıldığın grup saldırmaz; dost tüccar kaçmaz', () => {
    const r = startRelations();
    expect(behaviorFor('corsair', 'uskok', r, null, 1)).toBe('aggressive');
    expect(behaviorFor('corsair', 'ege', r, null, 1)).toBe('retaliate');
    expect(behaviorFor('corsair', 'cezayirReis', r, 'cezayirReis', 1)).toBe('retaliate');
    expect(behaviorFor('navy', 'malta', r, null, 1)).toBe('hunt');
    expect(behaviorFor('navy', 'ottoman', r, null, 1)).toBe('retaliate');
    r.ottoman = 60;
    expect(behaviorFor('merchant', 'ottoman', r, null, 10)).toBe('retaliate');
    expect(behaviorFor('merchant', 'venice', r, null, 10)).toBe('flee');
  });
  it('gemi adları sahibini söyler', () => {
    expect(shipName(ENEMIES.merchantGalleon, 'venice')).toBe('Venedik Ticaret Kalyonu');
    expect(shipName(ENEMIES.corsairGalliot, 'uskok')).toBe('Uskok Kalyata');
  });
});

describe('hediye ile ilişki onarımı', () => {
  it('kötü ilişki pahalı; iki hediyeyle Tarafsız -4 atölye eşiğini geçer', () => {
    expect(giftCost(-4)).toBe(2000);
    expect(giftCost(-100)).toBe(4900);
    expect(giftCost(40)).toBeLessThan(giftCost(0));
    const p = { gold: 5000, rel: startRelations(), group: null };
    p.rel.ottoman = -4;
    expect(sendGift(p, 'ottoman')).toMatchObject({ ok: true, cost: 2000 });
    expect(p.rel.ottoman).toBe(6);
    expect(sendGift(p, 'ottoman')).toMatchObject({ ok: true, cost: 1700 });
    expect(p.rel.ottoman).toBeGreaterThanOrEqual(INVEST_REL);
    expect(p.gold).toBe(1300);
  });

  it('Dost düzeyini hediyeyle geçemezsin; altın yetmezse ya da kendi grubunsa olmaz', () => {
    const p = { gold: 1e6, rel: startRelations(), group: null as null | 'cezayirReis' };
    p.rel.venice = 45;
    expect(sendGift(p, 'venice').ok).toBe(true);
    expect(p.rel.venice).toBe(GIFT_MAX);
    expect(sendGift(p, 'venice')).toMatchObject({ ok: false, reason: 'max' });
    p.gold = 10;
    p.rel.spain = -50;
    expect(sendGift(p, 'spain')).toMatchObject({ ok: false, reason: 'gold' });
    p.group = 'cezayirReis';
    p.rel.cezayirReis = 0;
    expect(sendGift(p, 'cezayirReis')).toMatchObject({ ok: false, reason: 'own' });
  });
});
