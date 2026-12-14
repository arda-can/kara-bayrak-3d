import { describe, expect, it } from 'vitest';
import { ISLAND_BY_ID } from '../data/islands';
import { mulberry32 } from './rng';
import { interrupts, planVoyage, rollEvent, stormDamage } from './voyage';

describe('seyir', () => {
  const cez = ISLAND_BY_ID.cezayir;
  it('uzak liman daha uzun sürer ve daha pahalı', () => {
    const rng = mulberry32(1);
    const near = planVoyage(cez, ISLAND_BY_ID.bicaye, 36, 30, rng);
    const far = planVoyage(cez, ISLAND_BY_ID.istanbul, 36, 30, rng);
    expect(far.days).toBeGreaterThan(near.days);
    expect(far.cost).toBeGreaterThan(near.cost);
    expect(far.animSec).toBeGreaterThanOrEqual(near.animSec);
    expect(far.animSec).toBeLessThanOrEqual(9);
    expect(far.eventAt).toBeGreaterThan(0.3);
  });
  it('hızlı gemi daha kısa sürer', () => {
    const a = planVoyage(cez, ISLAND_BY_ID.istanbul, 44, 30, mulberry32(2));
    const b = planVoyage(cez, ISLAND_BY_ID.istanbul, 20, 30, mulberry32(2));
    expect(a.gameSec).toBeLessThan(b.gameSec);
  });
  it('korsan sularında karşılaşma daha sık; karşılaşmalar seyri keser', () => {
    const count = (bias: number) => {
      const rng = mulberry32(7);
      let n = 0;
      for (let i = 0; i < 2000; i++) if (rollEvent(rng, 12000, bias) === 'corsairs') n++;
      return n;
    };
    expect(count(1)).toBeGreaterThan(count(0) * 1.8);
    expect(interrupts('corsairs')).toBe(true);
    expect(interrupts('storm')).toBe(false);
  });
  it('fırtına canın bir kısmını ve birkaç adamı alır', () => {
    const d = stormDamage(500, 2, mulberry32(3));
    expect(d.hp).toBe(60);
    expect(d.crew).toBeLessThanOrEqual(2);
  });
});
