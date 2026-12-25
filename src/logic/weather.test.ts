import { describe, expect, it } from 'vitest';
import { BLEND_SEC, SLOT_SEC, WEATHER, approachWeather, dirName, kindAt, newWeather, soften, stormIn, weatherAt, weatherNews, type WeatherKind } from './weather';

const HOURS = 40 * 3600;

describe('hava', () => {
  it('yeni oyun açık havayla başlar, ilk 5 dakikada yağmur ve fırtına olmaz', () => {
    for (let t = 0; t < 300; t += 5) expect(['clear', 'cloudy']).toContain(kindAt(t));
  });

  it('ilk 25 dakikada her hava bir kez görülür', () => {
    const seen = new Set<WeatherKind>();
    for (let t = 0; t < 25 * 60; t += SLOT_SEC) seen.add(kindAt(t));
    expect([...seen].sort()).toEqual(['clear', 'cloudy', 'fog', 'rain', 'storm']);
  });

  it('fırtına hep yağmurdan sonra gelir ve en çok iki parça sürer', () => {
    let run = 0;
    for (let t = SLOT_SEC; t < HOURS; t += SLOT_SEC) {
      if (kindAt(t) !== 'storm') {
        run = 0;
        continue;
      }
      if (run === 0) expect(kindAt(t - SLOT_SEC)).toBe('rain');
      run++;
      expect(run).toBeLessThanOrEqual(2);
    }
  });

  it('uzun vadede açık ve bulutlu hava çoğunlukta, fırtına %5-15 arası', () => {
    const n: Record<string, number> = {};
    let all = 0;
    for (let t = 0; t < HOURS; t += SLOT_SEC) {
      n[kindAt(t)] = (n[kindAt(t)] ?? 0) + 1;
      all++;
    }
    expect((n.clear + n.cloudy) / all).toBeGreaterThan(0.6);
    expect(n.storm / all).toBeGreaterThan(0.05);
    expect(n.storm / all).toBeLessThan(0.15);
  });

  it('geçişler süreklidir: hiçbir değer bir anda sıçramaz', () => {
    const a = newWeather();
    const b = newWeather();
    for (let t = 0; t < 3600; t += 0.5) {
      weatherAt(t, a);
      weatherAt(t + 0.5, b);
      for (const k of ['cloud', 'rain', 'storm', 'fog', 'wave', 'wind', 'sight'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.08);
    }
  });

  it('geçiş bitince havanın kendi değerleri geçerlidir', () => {
    const w = weatherAt(12.5 * 60 + BLEND_SEC, newWeather());
    expect(w.kind).toBe('storm');
    expect(w).toMatchObject(WEATHER.storm);
  });

  it('muharebede dalga, rüzgâr ve görüş dengeyi bozmaz', () => {
    const w = soften(weatherAt(12.5 * 60 + BLEND_SEC, newWeather()));
    expect(w).toMatchObject({ kind: 'cloudy', storm: 0, wind: 1, sight: 1 });
    expect(w.wave).toBeLessThanOrEqual(1.3);
  });

  it('görünen hava hedefe yaklaşır', () => {
    const cur = newWeather();
    const target = { kind: 'storm' as const, ...WEATHER.storm };
    approachWeather(cur, target, 1);
    expect(cur.storm).toBeGreaterThan(0.3);
    expect(cur.storm).toBeLessThan(0.8);
    for (let i = 0; i < 20; i++) approachWeather(cur, target, 1);
    expect(cur.wave).toBeCloseTo(2, 3);
  });

  it('fırtına önceden haber verilir', () => {
    const start = 12 * 60;
    expect(kindAt(start)).toBe('storm');
    expect(stormIn(start - 40, 60)).toBeCloseTo(40);
    expect(stormIn(start - 100, 60)).toBeNull();
    expect(stormIn(start + 5, 60)).toBeNull();
  });

  it('haberler yalnızca önemli değişimlerde', () => {
    expect(weatherNews('rain', 'storm')?.bad).toBe(true);
    expect(weatherNews('storm', 'cloudy')?.text).toMatch(/dindi/);
    expect(weatherNews('clear', 'cloudy')).toBeNull();
    expect(weatherNews('fog', 'fog')).toBeNull();
  });

  it('yön adları: kuzey -Z, doğu +X', () => {
    expect(dirName(0, -10)).toBe('kuzeyde');
    expect(dirName(10, 0)).toBe('doğuda');
    expect(dirName(-10, 10)).toBe('güneybatıda');
  });
});
