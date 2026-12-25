import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../logic/rng';
import { Composer, SONG_BARS, STYLES, type Mood } from './composer';
import { pluckSamples } from './music';

const MOODS: Mood[] = ['sail', 'port', 'battle'];

describe('besteci', () => {
  it('bütün ezgi makam dizisinde kalır, ölçünün dışına taşmaz', () => {
    for (const mood of MOODS) {
      const s = STYLES[mood];
      for (let seed = 1; seed <= 40; seed++) {
        const c = new Composer(mulberry32(seed));
        c.restart(mood);
        let bars = 0;
        while (!c.finished) {
          const b = c.next(seed % 2 === 0);
          bars++;
          expect(b.dur).toBeGreaterThan(1);
          for (const n of b.notes) {
            expect(n.t).toBeGreaterThanOrEqual(0);
            expect(n.t).toBeLessThan(b.dur);
            expect(n.vel).toBeGreaterThan(0);
            expect(n.vel).toBeLessThanOrEqual(1);
            if (n.inst !== 'ud' && n.inst !== 'ney') continue;
            expect(s.scale, `${mood} ${n.midi}`).toContain((((n.midi - s.root) % 12) + 12) % 12);
            expect(n.midi).toBeGreaterThanOrEqual(33);
            expect(n.midi).toBeLessThanOrEqual(90);
          }
        }
        expect(bars).toBe(SONG_BARS);
      }
    }
  });

  it('parça karar sesinde biter ve ölçü başına nota sayısı telefonu yormaz', () => {
    for (const mood of MOODS) {
      for (let seed = 1; seed <= 40; seed++) {
        const c = new Composer(mulberry32(seed));
        c.restart(mood);
        let last = c.next(false);
        while (!c.finished) {
          last = c.next(false);
          expect(last.notes.length).toBeLessThan(20);
        }
        const ud = last.notes.filter((n) => n.inst === 'ud' && n.midi >= STYLES[mood].root - 2);
        expect(ud[ud.length - 1].midi).toBe(STYLES[mood].root);
      }
    }
  });

  it('gece açık denizde davul susar', () => {
    const c = new Composer(mulberry32(3));
    c.restart('sail');
    while (!c.finished) expect(c.next(true).notes.some((n) => n.inst === 'dum' || n.inst === 'tek')).toBe(false);
  });
});

describe('ud teli', () => {
  it('doğru perdede çınlar, söner ve doğru akım bırakmaz', () => {
    const rate = 44100;
    for (const hz of [73.4, 146.8, 293.7]) {
      const s = pluckSamples(hz, rate, 1.8, mulberry32(9));
      let mean = 0;
      let max = 0;
      for (const v of s) {
        mean += v;
        max = Math.max(max, Math.abs(v));
      }
      expect(Math.abs(mean / s.length)).toBeLessThan(0.01);
      expect(max).toBeCloseTo(1, 1);
      const rms = (a: number, b: number) => Math.sqrt(s.slice(a, b).reduce((x, v) => x + v * v, 0) / (b - a));
      expect(rms(rate * 1.5, rate * 1.7)).toBeLessThan(rms(0, rate * 0.2) * 0.08);
      // Özilinti: en güçlü tekrar aralığı bir periyot
      const p = Math.round(rate / hz);
      const ac = (lag: number) => {
        let x = 0;
        for (let i = 4000; i < 12000; i++) x += s[i] * s[i + lag];
        return x;
      };
      let best = 0;
      let bv = -Infinity;
      for (let lag = Math.floor(p * 0.7); lag < p * 1.4; lag++) if (ac(lag) > bv) { bv = ac(lag); best = lag; }
      expect(Math.abs(best - p)).toBeLessThanOrEqual(2);
    }
  });
});
