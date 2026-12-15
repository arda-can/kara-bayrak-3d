import { describe, expect, it } from 'vitest';
import { ISLAND_BY_ID } from '../data/islands';
import { SHIPS, SHIP_ORDER, UPGRADE_COST_MULT, branchLine } from '../data/ships';
import { createNewPlayer } from './player';
import { buyShip, shipOffers, tradeInValue } from './shipyard';
import { buyUpgrade, computeStats, upgradeCost } from './upgrades';

const kizil = ISLAND_BY_ID.cezayir;
const firtina = ISLAND_BY_ID.istanbul;

describe('gemiler ve satın alma', () => {
  it('20 gemi, 5 kademe × 4 kol; her kolda büyüdükçe can, top, ambar, tayfa, fiyat artar; hız ve dönüş azalır', () => {
    expect(SHIP_ORDER).toHaveLength(20);
    for (const b of ['oar', 'war', 'cargo', 'raider'] as const) {
      const line = branchLine(b);
      expect(line.map((id) => SHIPS[id].tier)).toEqual([1, 2, 3, 4, 5]);
      for (let i = 1; i < line.length; i++) {
        const a = SHIPS[line[i - 1]];
        const c = SHIPS[line[i]];
        expect(c.hp).toBeGreaterThan(a.hp);
        expect(c.cannonsPerSide).toBeGreaterThan(a.cannonsPerSide);
        expect(c.cargo).toBeGreaterThan(a.cargo);
        expect(c.crew).toBeGreaterThan(a.crew);
        expect(c.price).toBeGreaterThan(a.price);
        expect(c.length).toBeGreaterThan(a.length);
        expect(c.maxSpeed).toBeLessThan(a.maxSpeed);
        expect(c.turnRateDeg).toBeLessThan(a.turnRateDeg);
        expect(UPGRADE_COST_MULT[line[i]]).toBeGreaterThan(UPGRADE_COST_MULT[line[i - 1]]);
      }
    }
    // Kürekliler aynı kademede en hızlı ve en kalabalık, yük gemileri en geniş ambarlı
    for (let t = 1; t <= 5; t++) {
      const [o, w, c] = (['oar', 'war', 'cargo'] as const).map((b) => SHIPS[branchLine(b)[t - 1]]);
      expect(o.crew).toBeGreaterThan(w.crew);
      expect(c.cargo).toBeGreaterThan(w.cargo);
      expect(o.maxSpeed).toBeGreaterThanOrEqual(c.maxSpeed);
      // Akıncı (latin yelken) her kademenin en hızlısı ama en az toplu değil, en çok ambarlı değil
      const r = SHIPS[branchLine('raider')[t - 1]];
      expect(r.maxSpeed).toBeGreaterThan(Math.max(o.maxSpeed, w.maxSpeed, c.maxSpeed));
      expect(r.cargo).toBeLessThan(c.cargo);
    }
  });

  it('büyük gemiler de yürür: en yavaş gemi başlangıç şalupasının en az %80 hızında, dönüşü en az yarısı', () => {
    for (const id of SHIP_ORDER) {
      expect(SHIPS[id].maxSpeed, id).toBeGreaterThanOrEqual(SHIPS.sloop.maxSpeed * 0.8);
      expect(SHIPS[id].turnRateDeg, id).toBeGreaterThanOrEqual(SHIPS.sloop.turnRateDeg * 0.55);
    }
  });

  it('iade: eski geminin fiyatının yarısı; şalupa 0', () => {
    expect(tradeInValue('sloop')).toBe(0);
    expect(tradeInValue('brigantine')).toBe(1250);
    expect(tradeInValue('galleon')).toBe(12500);
  });

  it('Cezayir kürekli ve küçük gemileri, İstanbul büyük gemileri satar; küçülmek yok, aynı kademede kol değişir', () => {
    const p = createNewPlayer();
    p.gold = 1e6;
    expect(shipOffers(p, kizil).map((o) => o.id)).toEqual(['kayik', 'feluka', 'kalyata', 'brigantine', 'sebek', 'polaka']);
    expect(shipOffers(p, kizil)[0]).toMatchObject({ id: 'kayik', ok: true });
    expect(shipOffers(p, firtina).map((o) => o.id)).toEqual(['kadirga', 'frigate', 'galleon', 'barca', 'bastarda', 'flagship', 'kapudane']);
    p.shipId = 'galleon';
    const offers = shipOffers(p, firtina);
    expect(offers.find((o) => o.id === 'galleon')).toMatchObject({ ok: false, reason: 'notLarger' });
    expect(offers.find((o) => o.id === 'frigate')).toMatchObject({ ok: true });
    expect(shipOffers(p, kizil).find((o) => o.id === 'brigantine')).toMatchObject({ ok: false, reason: 'notLarger' });
    expect(offers.find((o) => o.id === 'flagship')).toMatchObject({ ok: true, tradeIn: 12500, net: 140000 - 12500 });
  });

  it('satın alma: altın net tutar kadar düşer, gemi değişir, geliştirmeler sıfırlanır, tam can', () => {
    const p = createNewPlayer();
    p.gold = 5000;
    p.upgrades.hull = 2;
    const r = buyShip(p, 'brigantine', kizil);
    expect(r.ok).toBe(true);
    expect(p.gold).toBe(2500);
    expect(p.shipId).toBe('brigantine');
    expect(Object.values(p.upgrades).every((v) => v === 0)).toBe(true);
    expect(p.hp).toBe(220);
    expect(p.crew).toBe(30);
  });

  it('ikinci alışta eski gemi %50 iadeyle gider', () => {
    const p = createNewPlayer();
    p.gold = 2500;
    buyShip(p, 'brigantine', kizil);
    p.gold = 16000 - 1250;
    expect(buyShip(p, 'frigate', firtina).ok).toBe(true);
    expect(p.gold).toBe(0);
  });

  it('altın yetmezse, adada satılmıyorsa ya da küçük/aynı gemiyse alınamaz; hiçbir şey değişmez', () => {
    const p = createNewPlayer();
    p.gold = 100;
    expect(buyShip(p, 'brigantine', kizil)).toMatchObject({ ok: false, reason: 'gold' });
    expect(buyShip(p, 'frigate', kizil)).toMatchObject({ ok: false, reason: 'notSold' });
    p.gold = 1e6;
    p.shipId = 'galleon';
    expect(buyShip(p, 'galleon', firtina)).toMatchObject({ ok: false, reason: 'notLarger' });
    expect(buyShip(p, 'brigantine', kizil)).toMatchObject({ ok: false });
    expect(p.gold).toBe(1e6);
    expect(p.shipId).toBe('galleon');
  });

  it('yük yeni geminin taban ambarına sığmıyorsa satın alma engellenir (Kalyon → Baştarda)', () => {
    const p = createNewPlayer();
    p.gold = 1e6;
    p.shipId = 'galleon';
    p.upgrades.cargo = 4;
    p.cargo.wine = 150;
    expect(shipOffers(p, firtina).find((x) => x.id === 'bastarda')).toMatchObject({ ok: false, reason: 'cargo' });
    expect(buyShip(p, 'bastarda', firtina)).toMatchObject({ ok: false, reason: 'cargo' });
    expect(p.shipId).toBe('galleon');
    expect(p.upgrades.cargo).toBe(4);
    p.cargo.wine = 110; // tam sığar
    expect(buyShip(p, 'bastarda', firtina).ok).toBe(true);
    expect(p.cargo.wine).toBe(110);
    expect(p.upgrades.cargo).toBe(0);
  });

  it('Hat Gemisi → Amiral Gemisi geçişinde de ambar kontrolü işler', () => {
    const p = createNewPlayer();
    p.gold = 1e6;
    p.shipId = 'manowar';
    p.upgrades.cargo = 5;
    p.cargo.sugar = 350;
    expect(buyShip(p, 'flagship', firtina)).toMatchObject({ ok: false, reason: 'cargo' });
    p.cargo.sugar = 320;
    expect(buyShip(p, 'flagship', firtina).ok).toBe(true);
  });

  it('ambar kontrolü hiçbir geçişte yük + kapasite tutarsızlığı bırakmaz', () => {
    for (let i = 0; i < SHIP_ORDER.length - 1; i++) {
      for (let j = i + 1; j < SHIP_ORDER.length; j++) {
        const p = createNewPlayer();
        p.gold = 1e7;
        p.shipId = SHIP_ORDER[i];
        p.upgrades.cargo = 5;
        p.cargo.wine = computeStats(SHIP_ORDER[i], p.upgrades).cargo;
        const r = buyShip(p, SHIP_ORDER[j], firtina);
        if (r.ok) expect(p.cargo.wine).toBeLessThanOrEqual(computeStats(p.shipId, p.upgrades).cargo);
      }
    }
  });

  it('geliştirme ücreti gemiyle ölçeklenir', () => {
    expect(upgradeCost('hull', 0)).toBe(300);
    expect(upgradeCost('hull', 0, 'galleon')).toBe(Math.round(300 * 4 * 1.1));
    expect(upgradeCost('hull', 2, 'flagship')).toBe(Math.round(300 * 9 * 1.6 ** 2));
    const p = createNewPlayer();
    p.gold = 1e6;
    p.shipId = 'flagship';
    const before = p.gold;
    buyUpgrade(p, 'hull', firtina);
    expect(before - p.gold).toBe(2700);
  });

  it('geliştirmeler büyük gemide de oranla uygulanır', () => {
    const s = computeStats('flagship', { hull: 5, cannons: 0, sails: 0, rudder: 0, cargo: 5, gunCrew: 0 });
    expect(s.maxHp).toBe(Math.round(2400 * 1.75));
    expect(s.cargo).toBe(Math.floor(320 * 2.25));
    expect(s.cannonsPerSide).toBe(30);
  });
});
