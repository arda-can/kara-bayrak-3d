import { describe, expect, it } from 'vitest';
import { CONFIG, HALF_W, HALF_H, HALF_WORLD } from '../data/config';
import { ISLAND_BY_ID } from '../data/islands';
import { angleDiff, bearing, clamp, lerp, moveToward, wrapAngle } from './mathx';
import { hash01, hashString, mulberry32, pick, pickWeighted, randInt, randRange } from './rng';
import { applyWorldBounds, changeSail, resolveCircleCollision, stepKinematics, targetSpeed, type Kinematics } from './sailing';
import { createWind, updateWind, windMultiplier } from './wind';
import { applyDeathPenalty, canDock, dayOf, inPortZone, shouldSurrender } from './rules';
import { createNewPlayer } from './player';

describe('mathx', () => {
  it('wrapAngle açıyı [-PI, PI) aralığına sarar', () => {
    expect(wrapAngle(0)).toBeCloseTo(0);
    expect(wrapAngle(Math.PI * 3)).toBeCloseTo(-Math.PI);
    expect(wrapAngle(-Math.PI * 2.5)).toBeCloseTo(-Math.PI / 2);
    for (const a of [-100, -7, -1, 0, 1, 7, 100]) {
      const w = wrapAngle(a);
      expect(w).toBeGreaterThanOrEqual(-Math.PI);
      expect(w).toBeLessThan(Math.PI);
    }
  });

  it('angleDiff en kısa yönü verir', () => {
    expect(angleDiff(0.1, -0.1)).toBeCloseTo(0.2);
    expect(angleDiff(-3, 3)).toBeCloseTo(Math.PI * 2 - 6);
    expect(Math.abs(angleDiff(Math.PI - 0.05, -Math.PI + 0.05))).toBeCloseTo(0.1);
  });

  it('clamp, lerp, moveToward', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(moveToward(0, 10, 3)).toBe(3);
    expect(moveToward(9, 10, 3)).toBe(10);
    expect(moveToward(0, -10, 3)).toBe(-3);
  });

  it('bearing: +Z yönü 0, +X yönü +90°', () => {
    expect(bearing(0, 0, 0, 10)).toBeCloseTo(0);
    expect(bearing(0, 0, 10, 0)).toBeCloseTo(Math.PI / 2);
    expect(bearing(0, 0, -10, 0)).toBeCloseTo(-Math.PI / 2);
  });
});

describe('rng', () => {
  it('aynı tohum aynı diziyi üretir', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 20; i++) expect(a()).toBe(b());
  });

  it('farklı tohum farklı dizi üretir ve değerler 0..1 aralığındadır', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    let same = 0;
    for (let i = 0; i < 50; i++) {
      const v = a();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      if (v === b()) same++;
    }
    expect(same).toBeLessThan(5);
  });

  it('hash01 deterministiktir', () => {
    expect(hash01('a', 1, 'b')).toBe(hash01('a', 1, 'b'));
    expect(hash01('a', 1)).not.toBe(hash01('a', 2));
    expect(hashString('kara')).toBe(hashString('kara'));
  });

  it('randInt uç değerleri dahil eder, randRange aralıkta kalır', () => {
    const rng = mulberry32(7);
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const n = randInt(rng, 2, 5);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(5);
      seen.add(n);
      const r = randRange(rng, -1, 1);
      expect(r).toBeGreaterThanOrEqual(-1);
      expect(r).toBeLessThan(1);
    }
    expect([...seen].sort()).toEqual([2, 3, 4, 5]);
  });

  it('pick ve pickWeighted', () => {
    const rng = mulberry32(3);
    expect(['a', 'b']).toContain(pick(rng, ['a', 'b']));
    for (let i = 0; i < 50; i++) {
      expect(pickWeighted(rng, ['x', 'y'], (v) => (v === 'x' ? 0 : 1))).toBe('y');
    }
  });
});

describe('rüzgâr', () => {
  it('arkadan x1.0, yandan x0.8, karşıdan x0.45', () => {
    expect(windMultiplier(0, 0)).toBeCloseTo(1.0);
    expect(windMultiplier(Math.PI / 2, 0)).toBeCloseTo(0.8);
    expect(windMultiplier(-Math.PI / 2, 0)).toBeCloseTo(0.8);
    expect(windMultiplier(Math.PI, 0)).toBeCloseTo(0.45);
  });

  it('ara açılarda yumuşak geçiş yapar ve simetriktir', () => {
    expect(windMultiplier(Math.PI / 4, 0)).toBeCloseTo(0.9);
    expect(windMultiplier((3 * Math.PI) / 4, 0)).toBeCloseTo(0.625);
    expect(windMultiplier(1, 0.2)).toBeCloseTo(windMultiplier(-0.6, 0.2));
    let prev = 2;
    for (let a = 0; a <= Math.PI; a += 0.1) {
      const m = windMultiplier(a, 0);
      expect(m).toBeLessThanOrEqual(prev);
      prev = m;
    }
  });

  it('rüzgâr 2-3 dakikada bir hedef değiştirir ve yavaşça döner', () => {
    const rng = mulberry32(11);
    const w = createWind(rng);
    expect(w.timer).toBeGreaterThanOrEqual(CONFIG.wind.changeMinSec);
    expect(w.timer).toBeLessThanOrEqual(CONFIG.wind.changeMaxSec);
    const start = w.dir;
    // Süre dolmadan yön değişmez
    updateWind(w, 1, rng);
    expect(w.dir).toBeCloseTo(start);
    // Süre dolunca yeni hedef seçilir
    w.timer = 0.5;
    updateWind(w, 1, rng);
    expect(w.timer).toBeGreaterThanOrEqual(CONFIG.wind.changeMinSec - 1);
    const before = w.dir;
    updateWind(w, 1, rng);
    // Bir saniyede en fazla turnRate kadar döner
    expect(Math.abs(angleDiff(w.dir, before))).toBeLessThanOrEqual(CONFIG.wind.turnRate + 1e-9);
    // Yeterince beklenince hedefe ulaşır
    w.timer = 1e9;
    for (let i = 0; i < 200; i++) updateWind(w, 1, rng);
    expect(Math.abs(angleDiff(w.dir, w.target))).toBeLessThan(1e-6);
  });
});

describe('gemi hareketi', () => {
  const handling = { maxSpeed: 30, turnRate: 1 };
  const mk = (over: Partial<Kinematics> = {}): Kinematics => ({ x: 0, z: 0, heading: 0, speed: 0, sail: 2, ...over });

  it('yelken 3 kademedir: dur, yarım, tam', () => {
    expect(changeSail(0, -1)).toBe(0);
    expect(changeSail(0, 1)).toBe(1);
    expect(changeSail(1, 1)).toBe(2);
    expect(changeSail(2, 1)).toBe(2);
    expect(targetSpeed(mk({ sail: 0 }), handling, 0)).toBe(0);
    expect(targetSpeed(mk({ sail: 1 }), handling, 0)).toBeCloseTo(15);
    expect(targetSpeed(mk({ sail: 2 }), handling, 0)).toBeCloseTo(30);
  });

  it('hedef hız rüzgâr çarpanını uygular', () => {
    expect(targetSpeed(mk(), handling, Math.PI)).toBeCloseTo(30 * 0.45);
    expect(targetSpeed(mk(), handling, Math.PI / 2)).toBeCloseTo(30 * 0.8);
    expect(targetSpeed(mk(), handling, 0, 0.5)).toBeCloseTo(15);
  });

  it('kürekli gemi karşı rüzgârda kürekle yürür (rüzgâr çarpanı en az oarFloor)', () => {
    const oars = { ...handling, windFloor: CONFIG.wind.oarFloor };
    expect(targetSpeed(mk(), oars, Math.PI)).toBeCloseTo(30 * CONFIG.wind.oarFloor);
    expect(targetSpeed(mk(), oars, 0)).toBeCloseTo(30);
    expect(targetSpeed(mk({ sail: 0 }), oars, Math.PI)).toBe(0);
  });

  it('hızlanır, azami hızı aşmaz ve ileri gider', () => {
    const k = mk();
    for (let i = 0; i < 60 * 10; i++) stepKinematics(k, 0, handling, 0, 1 / 60);
    expect(k.speed).toBeCloseTo(30);
    expect(k.z).toBeGreaterThan(100);
    expect(k.x).toBeCloseTo(0);
  });

  it('yelken kısılınca yavaşlayıp durur', () => {
    const k = mk({ speed: 30, sail: 0 });
    for (let i = 0; i < 60 * 6; i++) stepKinematics(k, 0, handling, 0, 1 / 60);
    expect(k.speed).toBe(0);
  });

  it('pozitif dümen iskeleye (heading artar), negatif sancağa çevirir', () => {
    const a = mk({ speed: 30 });
    stepKinematics(a, 1, handling, 0, 0.1);
    expect(a.heading).toBeGreaterThan(0);
    const b = mk({ speed: 30 });
    stepKinematics(b, -1, handling, 0, 0.1);
    expect(b.heading).toBeLessThan(0);
  });

  it('dururken dönüş daha yavaştır ama mümkündür', () => {
    const slow = mk({ sail: 0 });
    stepKinematics(slow, 1, handling, 0, 0.1);
    const fast = mk({ speed: 30 });
    stepKinematics(fast, 1, handling, 0, 0.1);
    expect(slow.heading).toBeGreaterThan(0);
    expect(slow.heading).toBeLessThan(fast.heading);
    expect(slow.heading).toBeCloseTo(0.1 * CONFIG.sailing.minTurnFactor);
  });

  it('harita sınırı gemiyi geri iter ve dışarı çıkarmaz', () => {
    const inside = { x: 0, z: 0 };
    expect(applyWorldBounds(inside, 1)).toBe(0);
    expect(inside).toEqual({ x: 0, z: 0 });

    const edge = { x: HALF_W - 10, z: 0 };
    const depth = applyWorldBounds(edge, 1);
    expect(depth).toBeGreaterThan(0.9);
    expect(edge.x).toBeLessThan(HALF_W - 10);

    const out = { x: -HALF_W - 500, z: HALF_H + 500 };
    applyWorldBounds(out, 0.016);
    expect(out.x).toBeGreaterThanOrEqual(-HALF_W);
    expect(out.z).toBeLessThanOrEqual(HALF_H);
  });

  it('tam yelkenle sınıra giden gemi sınır bölgesinde durdurulur', () => {
    const k = mk({ x: HALF_W - 300, heading: Math.PI / 2 });
    for (let i = 0; i < 60 * 60; i++) {
      stepKinematics(k, 0, handling, Math.PI / 2, 1 / 60);
      applyWorldBounds(k, 1 / 60);
    }
    expect(k.x).toBeLessThan(HALF_W);
    expect(k.x).toBeGreaterThan(HALF_W - CONFIG.world.borderZone);
  });

  it('ada çarpışması gemiyi daire dışına iter', () => {
    const k = { x: 5, z: 0 };
    expect(resolveCircleCollision(k, 0, 0, 10)).toBe(true);
    expect(Math.hypot(k.x, k.z)).toBeCloseTo(10);
    const far = { x: 50, z: 0 };
    expect(resolveCircleCollision(far, 0, 0, 10)).toBe(false);
    expect(far.x).toBe(50);
    const center = { x: 0, z: 0 };
    expect(resolveCircleCollision(center, 0, 0, 10)).toBe(true);
    expect(Math.hypot(center.x, center.z)).toBeCloseTo(10);
  });
});

describe('kurallar', () => {
  it('1 oyun günü = 3 gerçek dakika', () => {
    expect(dayOf(0)).toBe(1);
    expect(dayOf(179.9)).toBe(1);
    expect(dayOf(180)).toBe(2);
    expect(dayOf(180 * 4 + 1)).toBe(5);
    expect(dayOf(-5)).toBe(1);
  });

  it('teslim: can %20 altı veya mürettebat %25 altı', () => {
    expect(shouldSurrender(100, 100, 10, 10)).toBe(false);
    expect(shouldSurrender(20, 100, 10, 10)).toBe(false);
    expect(shouldSurrender(19.9, 100, 10, 10)).toBe(true);
    expect(shouldSurrender(80, 100, 25, 100)).toBe(false);
    expect(shouldSurrender(80, 100, 24, 100)).toBe(true);
  });

  it('batmış gemi teslim olmaz', () => {
    expect(shouldSurrender(0, 100, 10, 10)).toBe(false);
    expect(shouldSurrender(-5, 100, 0, 10)).toBe(false);
  });

  it('ölüm cezası: yükün tamamı ve altının %30u gider, can %50 olur', () => {
    const p = createNewPlayer();
    p.gold = 1000;
    p.cargo.silk = 5;
    p.cargo.wine = 3;
    p.hp = 0;
    const res = applyDeathPenalty(p);
    expect(res).toEqual({ goldLost: 300, cargoLost: 8 });
    expect(p.gold).toBe(700);
    expect(Object.values(p.cargo).every((n) => n === 0)).toBe(true);
    expect(p.hp).toBe(50);
    expect(p.stats.deaths).toBe(1);
  });

  it('ölüm cezası geliştirmeleri ve son limanı korur; can geliştirilmiş azami cana göredir', () => {
    const p = createNewPlayer();
    p.upgrades.hull = 2; // 100 * 1.30 = 130
    p.lastPort = 'istanbul';
    p.gold = 33;
    applyDeathPenalty(p);
    expect(p.hp).toBe(65);
    expect(p.gold).toBe(24); // floor(9.9) = 9 kayıp
    expect(p.upgrades.hull).toBe(2);
    expect(p.lastPort).toBe('istanbul');
  });

  it('liman bölgesi ve yanaşma hızı', () => {
    const isl = ISLAND_BY_ID.cezayir;
    const edge = isl.radius + CONFIG.port.dockRange;
    expect(inPortZone(isl, isl.x + edge - 1, isl.z)).toBe(true);
    expect(inPortZone(isl, isl.x + edge + 1, isl.z)).toBe(false);
    expect(inPortZone(isl, isl.x + edge + 10, isl.z, 20)).toBe(true);
    expect(canDock(isl, isl.x + edge - 1, isl.z, CONFIG.port.maxDockSpeed)).toBe(true);
    expect(canDock(isl, isl.x + edge - 1, isl.z, CONFIG.port.maxDockSpeed + 1)).toBe(false);
    expect(canDock(isl, isl.x + edge + 5, isl.z, 0)).toBe(false);
  });
});
