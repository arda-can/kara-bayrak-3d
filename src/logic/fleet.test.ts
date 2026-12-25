import { describe, expect, it } from 'vitest';
import { SHIPS, SHIP_ORDER } from '../data/ships';
import { ENEMIES } from '../data/enemies';
import { computeStats } from './upgrades';
import { MAX_FLEET, capture, captureBlock, fleetCombat, fleetCrew, fleetRepairCost, fleetSlots, nextSlotLevel, normalizeFleet, prizeCrew, repairFleetShip, saleValue, sellFleetShip } from './fleet';
import { createNewPlayer } from './player';
import { payWages } from './rules';
import { mulberry32 } from './rng';
import { deserialize, serialize } from './save';
import { createMarket } from './economy';

const rng = () => mulberry32(5);
const captain = () => {
  const p = createNewPlayer();
  p.shipId = 'corvette';
  p.crew = SHIPS.corvette.crew;
  p.gold = 1000;
  return p;
};

describe('filo', () => {
  it('filo hakkı namla açılır', () => {
    expect([1, 2, 3, 6, 7, 11, 12, 20].map(fleetSlots)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect([1, 3, 7, 12].map(nextSlotLevel)).toEqual([3, 7, 12, null]);
  });

  it('nam, yer ve levent yoksa gemi alınmaz', () => {
    const p = captain();
    expect(captureBlock(p, 2, 45, 'sloop')).toBe('nam');
    expect(captureBlock(p, 3, 45, 'sloop')).toBeNull();
    p.crew = 20;
    expect(captureBlock(p, 3, 45, 'sloop')).toBe('crew');
    p.crew = 45;
    capture(p, 'sloop', 'merchant', 0.2, rng());
    expect(captureBlock(p, 3, 45, 'sloop')).toBe('slots');
    expect(captureBlock(p, 7, 45, 'sloop')).toBeNull();
  });

  it('başlangıç gemisi bile bir ticaret şalupasını alabilir', () => {
    const p = createNewPlayer();
    expect(captureBlock(p, 3, computeStats('sloop', p.upgrades).crew, 'sloop')).toBeNull();
  });

  it('leventler karşıya geçer, gemi yaralı katılır, adlar çakışmaz', () => {
    const p = captain();
    const r = rng();
    const a = capture(p, 'brigantine', 'navy', 0.1, r);
    const b = capture(p, 'sloop', 'merchant', 0.2, r);
    expect(p.crew).toBe(45 - prizeCrew('brigantine') - prizeCrew('sloop'));
    expect(fleetCrew(p)).toBe(a.crew + b.crew);
    expect(a.hp / a.maxHp).toBeCloseTo(0.3, 1);
    expect(a.name).not.toBe(b.name);
    expect(a.id).not.toBe(b.id);
  });

  it('filo gemisi aynı sınıftaki oyuncu gemisinin yarısından zayıf vurur', () => {
    for (const id of SHIP_ORDER) {
      const f = fleetCombat(id);
      const mine = (SHIPS[id].cannonsPerSide * 10) / 4;
      if (SHIPS[id].cannonsPerSide >= 4) expect((f.cannons * f.damage) / f.reloadSec).toBeLessThan(mine * 0.5);
    }
  });

  it('satış geliri o geminin ganimetinden pahalıya gelmez', () => {
    // Yoksa yağma yerine gemi satmak oyunun tek yolu olurdu. (Teslim olan gemi en çok %30 canla satılır.)
    for (const e of Object.values(ENEMIES)) {
      if (e.behavior === 'boss') continue;
      const p = captain();
      p.crew = 400;
      const s = capture(p, e.shipClass, 'merchant', 0.3, rng());
      expect(saleValue(s), e.name).toBeLessThan(e.loot.gold[1] * 1.15);
    }
  });

  it('satınca altın gelir, leventler sığdığı kadar döner', () => {
    const p = captain();
    const s = capture(p, 'brigantine', 'navy', 1, rng());
    p.crew = 43;
    const v = saleValue(s);
    expect(sellFleetShip(p, s.id, 45)).toEqual({ gold: v, back: 2 });
    expect(p.gold).toBe(1000 + v);
    expect(p.fleet).toHaveLength(0);
    expect(sellFleetShip(p, s.id, 45)).toBeNull();
  });

  it('onarım altının yettiği kadar', () => {
    const p = captain();
    const s = capture(p, 'corvette', 'navy', 0.3, rng());
    const full = fleetRepairCost(s, 2);
    p.gold = Math.floor(full / 2);
    const r = repairFleetShip(p, s.id, 2);
    expect(r.repaired).toBeGreaterThan(0);
    expect(s.hp).toBeLessThan(s.maxHp);
    p.gold = 5000;
    repairFleetShip(p, s.id, 2);
    expect(s.hp).toBe(s.maxHp);
    expect(repairFleetShip(p, s.id, 2)).toEqual({ repaired: 0, cost: 0 });
  });

  it('filodaki leventlerin ücreti de ödenir', () => {
    const p = captain();
    const before = payWages({ ...p, cargo: { ...p.cargo } }, 1).paid;
    capture(p, 'brigantine', 'navy', 1, rng());
    // Adamlar gemi değiştirdi, sayıları aynı: ücret de aynı kalır
    expect(payWages(p, 1).paid).toBe(before);
  });

  it('kayıtta saklanır; bozuk ve fazla gemi atılır, eski kayıt boş filoyla açılır', () => {
    const p = captain();
    capture(p, 'brigantine', 'navy', 0.5, rng());
    const base = { player: p, pos: { x: 0, z: 0, heading: 0 }, timeSec: 10, wind: { dir: 0, target: 0, timer: 100 }, market: createMarket() };
    expect(deserialize(serialize(base))!.player.fleet).toEqual(p.fleet);
    const old = JSON.parse(serialize(base));
    delete old.player.fleet;
    expect(deserialize(JSON.stringify(old))!.player.fleet).toEqual([]);
    expect(normalizeFleet('x')).toEqual([]);
    const many = normalizeFleet([null, { cls: 'yok' }, ...Array.from({ length: 6 }, () => ({ cls: 'sloop', hp: NaN }))]);
    expect(many).toHaveLength(MAX_FLEET);
    expect(many.every((s) => s.hp === s.maxHp)).toBe(true);
    expect(new Set(many.map((s) => s.id)).size).toBe(MAX_FLEET);
  });
});
