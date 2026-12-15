import { describe, expect, it } from 'vitest';
import { ISLAND_BY_ID, ISLANDS } from '../data/islands';
import { mulberry32 } from './rng';
import { canRaidAgain, fortShotVy, fortSilenced, fortSpec, garrison, raidParty, resolveRaid } from './raid';

describe('kaleler ve akın', () => {
  it('kale tarzı limanlarda güçlü kale, korsan yuvasında kale yok', () => {
    expect(fortSpec(ISLAND_BY_ID.ostia)!.cannons).toBeGreaterThanOrEqual(6);
    expect(fortSpec(ISLAND_BY_ID.cerbe)).toBeNull();
    expect(ISLANDS.filter((i) => fortSpec(i)).length).toBeGreaterThan(8);
  });
  it('başkent kalesi en güçlüsü: Büyük Kalyon\'a da diş geçirir', () => {
    const ist = fortSpec(ISLAND_BY_ID.istanbul)!;
    const geli = fortSpec(ISLAND_BY_ID.gelibolu)!;
    expect(ist.hp).toBeGreaterThan(1000);
    expect(ist.cannons * ist.damage).toBeGreaterThan(geli.cannons * geli.damage);
    // Tam isabetle 2400 canlık Büyük Kalyon 5 dakikadan kısa sürede batar
    const secs = (2400 / (ist.cannons * ist.damage)) * ist.reloadSec;
    expect(secs).toBeLessThan(300);
  });
  it('kale susunca garnizon yarıya iner', () => {
    const o = ISLAND_BY_ID.ostia;
    expect(garrison(o, true)).toBeLessThan(garrison(o, false));
  });
  it('akına tayfanın 2/3ü gider, gemide en az 4 kalır', () => {
    expect(raidParty(30)).toBe(20);
    expect(raidParty(6)).toBe(2);
    expect(raidParty(0)).toBe(0);
  });
  it('kalabalık akın küçük kasabada çoğunlukla başarılı, az asker kalede çoğunlukla başarısız', () => {
    const rng = mulberry32(3);
    let big = 0, small = 0;
    for (let i = 0; i < 200; i++) {
      if (resolveRaid(ISLAND_BY_ID.lagos, 60, false, rng).success) big++;
      if (resolveRaid(ISLAND_BY_ID.ostia, 6, false, rng).success) small++;
    }
    expect(big).toBeGreaterThan(130);
    expect(small).toBeLessThan(40);
  });
  it('başarılı akın altın ve mal getirir, kayıp gönderileni aşmaz', () => {
    const rng = mulberry32(9);
    for (let i = 0; i < 50; i++) {
      const r = resolveRaid(ISLAND_BY_ID.napoli, 40, true, rng);
      expect(r.lost).toBeLessThanOrEqual(40);
      if (r.success) {
        expect(r.gold).toBeGreaterThan(0);
        expect(Object.values(r.goods).reduce((a, b) => a + (b ?? 0), 0)).toBeGreaterThan(0);
      } else expect(r.gold).toBe(0);
    }
  });
  it('yağma ve susturma süreleri', () => {
    const mem = { raided: { ostia: 5 }, silenced: { ostia: 5 } };
    expect(canRaidAgain(mem, 'ostia', 6)).toBe(false);
    expect(canRaidAgain(mem, 'ostia', 8)).toBe(true);
    expect(fortSilenced(mem, 'ostia', 6)).toBe(true);
    expect(fortSilenced(mem, 'ostia', 7)).toBe(false);
    expect(fortSilenced(mem, 'napoli', 1)).toBe(false);
  });
  it('kale güllesi hedefe varır', () => {
    const g = 12, v = 150, h0 = 20, d = 250;
    const vy = fortShotVy(d, v, g, h0);
    const t = d / v;
    expect(h0 + vy * t - 0.5 * g * t * t).toBeCloseTo(3, 5);
  });
});
