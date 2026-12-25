import { describe, expect, it } from 'vitest';
import { CONFIG } from '../data/config';
import { SUN_RISE, SUN_SET, applyWeather, clockHour, dayFraction, daylightAt, isNight, lightDir, newDaylight, visibility } from './daylight';

describe('gece/gündüz', () => {
  it('gün kesri oyun günüyle döner, yeni oyun sabah başlar', () => {
    expect(dayFraction(0)).toBe(0);
    expect(dayFraction(CONFIG.time.dayLengthSec * 3.25)).toBeCloseTo(0.25);
    expect(clockHour(0)).toBe(8);
    expect(isNight(0)).toBe(false);
  });

  it('gece günün dörtte birinden kısadır ve oynanacak kadar aydınlıktır', () => {
    let night = 0;
    const d = newDaylight();
    for (let i = 0; i < 1000; i++) {
      const f = i / 1000;
      daylightAt(f, d);
      if (isNight(f)) night++;
      expect(d.sunInt + d.hemiInt, `f=${f}`).toBeGreaterThan(1.6);
      expect(d.lamp).toBeGreaterThanOrEqual(0);
      expect(d.lamp).toBeLessThanOrEqual(1);
      expect(visibility(f)).toBe(isNight(f) ? 0.7 : 1);
    }
    expect(night / 1000).toBeLessThan(0.25);
  });

  it('renkler sıçramadan geçer, gün dönümünde de', () => {
    const a = newDaylight();
    const b = newDaylight();
    for (let i = 0; i < 2000; i++) {
      daylightAt(i / 2000, a);
      daylightAt(((i + 1) % 2000) / 2000, b);
      for (const c of ['sky', 'sunCol', 'seaDeep', 'seaSky'] as const) for (let k = 0; k < 3; k++) expect(Math.abs(a[c][k] - b[c][k]), `${c} ${i}`).toBeLessThan(0.02);
    }
  });

  it('ışık hep yukarıdan gelir; yalnızca güneş ayla yer değiştirirken sıçrar', () => {
    const p = lightDir(0, { x: 0, y: 0, z: 0 });
    const prev = { ...p };
    for (let i = 1; i <= 4000; i++) {
      const f = (i % 4000) / 4000;
      const d = lightDir(f, { x: 0, y: 0, z: 0 });
      expect(Math.hypot(d.x, d.y, d.z)).toBeCloseTo(1);
      expect(d.y).toBeGreaterThan(0.35);
      const step = Math.hypot(d.x - prev.x, d.y - prev.y, d.z - prev.z);
      const swap = Math.abs(f - SUN_SET) < 0.001 || Math.abs(f - SUN_RISE) < 0.001;
      if (!swap) expect(step, `f=${f}`).toBeLessThan(0.01);
      Object.assign(prev, d);
    }
  });
});

describe('hava ışığı', () => {
  const sum = (c: readonly number[]) => c[0] + c[1] + c[2];
  const at = (f: number) => daylightAt(f, newDaylight());

  it('açık havada renkler değişmez', () => {
    expect(applyWeather(at(0.2), { cloud: 0, storm: 0, fog: 0 })).toEqual(at(0.2));
  });

  it('fırtına gündüzü karartır ve soldurur, fenerleri yakar', () => {
    const d = at(0.2);
    const s = applyWeather(at(0.2), { cloud: 1, storm: 1, fog: 0.4 });
    expect(sum(s.sky)).toBeLessThan(sum(d.sky) * 0.75);
    expect(Math.max(...s.sky) - Math.min(...s.sky)).toBeLessThan((Math.max(...d.sky) - Math.min(...d.sky)) * 0.6);
    expect(s.sunInt).toBeLessThan(d.sunInt * 0.5);
    expect(s.lamp).toBeGreaterThan(0.4);
  });

  it('şimşek göğü aydınlatır, hiçbir kanal 1 değerini aşmaz', () => {
    for (const f of [0.2, 0.82]) {
      const dark = applyWeather(at(f), { cloud: 1, storm: 1, fog: 0.4 });
      const lit = applyWeather(at(f), { cloud: 1, storm: 1, fog: 0.4 }, 1);
      expect(sum(lit.sky)).toBeGreaterThan(sum(dark.sky));
      for (const c of [lit.sky, lit.seaSky, lit.hemiSky]) for (const v of c) expect(v).toBeLessThanOrEqual(1);
    }
  });
});
