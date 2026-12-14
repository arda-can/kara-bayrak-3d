import { describe, expect, it } from 'vitest';
import { CONFIG } from '../data/config';
import { ENEMIES } from '../data/enemies';
import { GOOD_IDS } from '../data/goods';
import { ISLAND_BY_ID, ISLANDS } from '../data/islands';
import {
  advanceMarket,
  buyGoods,
  buyPrice,
  cargoUsed,
  createMarket,
  dailyFactor,
  sellGoods,
  sellPrice,
} from './economy';
import { generateLoot, isLootEmpty, lootUnits, sinkLoot, splitIntoCrates, takeLoot, type Loot } from './loot';
import { createNewPlayer } from './player';
import { mulberry32 } from './rng';

const kizil = ISLAND_BY_ID.cezayir;
const marti = ISLAND_BY_ID.cerbe;
const atol = ISLAND_BY_ID.modon;

describe('fiyatlar', () => {
  it('günlük dalgalanma ±%20 içinde kalır ve deterministiktir', () => {
    for (const isl of ISLANDS) {
      for (const g of GOOD_IDS) {
        for (let day = 1; day <= 40; day++) {
          const f = dailyFactor(isl, g, day);
          expect(f).toBeGreaterThanOrEqual(1 - CONFIG.economy.fluctuation);
          expect(f).toBeLessThanOrEqual(1 + CONFIG.economy.fluctuation);
          expect(dailyFactor(isl, g, day)).toBe(f);
        }
      }
    }
  });

  it('fiyatlar günden güne değişir', () => {
    const factors = new Set<number>();
    for (let day = 1; day <= 10; day++) factors.add(dailyFactor(kizil, 'rum', day));
    expect(factors.size).toBeGreaterThan(5);
  });

  it('pazarı olmayan adada fiyat yoktur', () => {
    const m = createMarket();
    expect(buyPrice(atol, 'rum', 1, m)).toBeNull();
    expect(sellPrice(atol, 'rum', 1, m)).toBeNull();
  });

  it('satış fiyatı her zaman alış fiyatının altındadır', () => {
    const m = createMarket();
    for (const g of GOOD_IDS) {
      for (let day = 1; day <= 20; day++) {
        expect(sellPrice(kizil, g, day, m)!).toBeLessThan(buyPrice(kizil, g, day, m)!);
      }
    }
  });

  it("Martı Adası'nda şeker ucuz, baharat pahalıdır (taban fiyat)", () => {
    expect(marti.prices!.sugar).toBeLessThan(kizil.prices!.sugar * 0.75);
    expect(marti.prices!.spice).toBeGreaterThan(kizil.prices!.spice * 1.25);
  });
});

describe('alım satım', () => {
  it('satın alma altını düşürür, ambarı doldurur', () => {
    const p = createNewPlayer();
    p.gold = 1000;
    const m = createMarket();
    const price = buyPrice(kizil, 'rum', 1, m)!;
    const r = buyGoods(p, m, kizil, 'rum', 1, 1, 20);
    expect(r).toMatchObject({ ok: true, qty: 1, total: price });
    expect(p.gold).toBe(1000 - price);
    expect(p.cargo.rum).toBe(1);
  });

  it('ambar dolunca fazlası alınamaz', () => {
    const p = createNewPlayer();
    p.gold = 100000;
    const m = createMarket();
    const r = buyGoods(p, m, kizil, 'sugar', 50, 1, 20);
    expect(r.qty).toBe(20);
    expect(cargoUsed(p.cargo)).toBe(20);
    const again = buyGoods(p, m, kizil, 'sugar', 1, 1, 20);
    expect(again).toMatchObject({ ok: false, qty: 0, reason: 'cargoFull' });
  });

  it('altın yetmezse alınamaz; kısmi alımda altın eksiye düşmez', () => {
    const p = createNewPlayer();
    p.gold = 0;
    const m = createMarket();
    expect(buyGoods(p, m, kizil, 'silk', 1, 1, 20)).toMatchObject({ ok: false, reason: 'gold' });
    p.gold = 200;
    const r = buyGoods(p, m, kizil, 'silk', 10, 1, 20);
    expect(r.qty).toBeGreaterThan(0);
    expect(r.qty).toBeLessThan(10);
    expect(p.gold).toBeGreaterThanOrEqual(0);
  });

  it('satış altın kazandırır; elde olmayandan fazlası satılamaz', () => {
    const p = createNewPlayer();
    p.gold = 0;
    p.cargo.spice = 3;
    const m = createMarket();
    const r = sellGoods(p, m, kizil, 'spice', 10, 1);
    expect(r.qty).toBe(3);
    expect(p.cargo.spice).toBe(0);
    expect(p.gold).toBe(r.total);
    expect(sellGoods(p, m, kizil, 'spice', 1, 1)).toMatchObject({ ok: false, reason: 'noStock' });
  });

  it('pazarı olmayan adada ve geçersiz miktarda işlem yapılmaz', () => {
    const p = createNewPlayer();
    p.cargo.rum = 5;
    const m = createMarket();
    expect(sellGoods(p, m, atol, 'rum', 1, 1).reason).toBe('noMarket');
    expect(buyGoods(p, m, atol, 'rum', 1, 1, 20).reason).toBe('noMarket');
    expect(sellGoods(p, m, kizil, 'rum', 0, 1).reason).toBe('invalid');
    expect(buyGoods(p, m, kizil, 'rum', -2, 1, 20).reason).toBe('invalid');
    expect(p.cargo.rum).toBe(5);
  });

  it('çok satınca fiyat düşer, alt sınırda durur', () => {
    const p = createNewPlayer();
    p.cargo.silk = 100;
    const m = createMarket();
    const first = sellPrice(kizil, 'silk', 1, m)!;
    sellGoods(p, m, kizil, 'silk', 10, 1);
    const after10 = sellPrice(kizil, 'silk', 1, m)!;
    expect(after10).toBeLessThan(first);
    sellGoods(p, m, kizil, 'silk', 90, 1);
    const floor = sellPrice(kizil, 'silk', 1, m)!;
    expect(floor).toBeGreaterThanOrEqual(Math.floor(first * (1 - CONFIG.economy.pressureMax)) - 1);
    expect(floor).toBeGreaterThan(0);
    // Başka mal ve başka ada etkilenmez
    expect(m.pressure['cezayir:rum']).toBeUndefined();
    expect(m.pressure['cerbe:silk']).toBeUndefined();
  });

  it('aynı adada al-sat döngüsü para kazandırmaz', () => {
    const p = createNewPlayer();
    p.gold = 5000;
    const m = createMarket();
    for (let i = 0; i < 10; i++) {
      for (const g of GOOD_IDS) {
        buyGoods(p, m, kizil, g, 4, 1, 20);
        sellGoods(p, m, kizil, g, 4, 1);
      }
    }
    expect(p.gold).toBeLessThan(5000);
  });

  it('fiyat baskısı günler geçtikçe toparlanır', () => {
    const p = createNewPlayer();
    p.cargo.silk = 10;
    const m = createMarket(1);
    const base = sellPrice(kizil, 'silk', 1, m)!;
    sellGoods(p, m, kizil, 'silk', 10, 1);
    const pressured = m.pressure['cezayir:silk'];
    expect(pressured).toBeCloseTo(10 * CONFIG.economy.pressurePerUnit);
    advanceMarket(m, 1);
    expect(m.pressure['cezayir:silk']).toBeCloseTo(pressured);
    advanceMarket(m, 2);
    expect(m.pressure['cezayir:silk']).toBeUndefined();
    expect(m.lastDay).toBe(2);
    expect(base).toBeGreaterThan(0);
  });
});

describe('ganimet', () => {
  const sloop = ENEMIES.merchantSloop;

  it('ganimet tablo sınırları içinde üretilir', () => {
    const rng = mulberry32(123);
    for (let i = 0; i < 200; i++) {
      const loot = generateLoot(sloop, rng);
      expect(loot.gold).toBeGreaterThanOrEqual(sloop.loot.gold[0]);
      expect(loot.gold).toBeLessThanOrEqual(sloop.loot.gold[1]);
      for (const e of sloop.loot.goods) {
        const n = loot.goods[e.good] ?? 0;
        expect(n === 0 || (n >= e.min && n <= e.max)).toBe(true);
      }
    }
  });

  it('aynı tohum aynı ganimeti verir', () => {
    expect(generateLoot(sloop, mulberry32(9))).toEqual(generateLoot(sloop, mulberry32(9)));
  });

  it('borda: ganimetin tamamı alınır', () => {
    const p = createNewPlayer();
    p.gold = 10;
    const loot: Loot = { gold: 120, goods: { silk: 2, rum: 3 } };
    const r = takeLoot(p, loot, 20);
    expect(r).toMatchObject({ gold: 120, units: 5, leftBehind: 0 });
    expect(p.gold).toBe(130);
    expect(p.cargo.silk).toBe(2);
    expect(p.cargo.rum).toBe(3);
  });

  it('ambar dolunca fazlası alınamaz; önce değerli mallar alınır, altın her zaman alınır', () => {
    const p = createNewPlayer();
    p.cargo.sugar = 17; // 20'lik ambarda 3 yer
    const loot: Loot = { gold: 50, goods: { sugar: 4, silk: 2, spice: 2 } };
    const r = takeLoot(p, loot, 20);
    expect(r.units).toBe(3);
    expect(r.leftBehind).toBe(5);
    expect(p.cargo.silk).toBe(2);
    expect(p.cargo.spice).toBe(1);
    expect(p.cargo.sugar).toBe(17);
    expect(cargoUsed(p.cargo)).toBe(20);
    expect(p.gold).toBe(150);
  });

  it('batırınca ganimetin yarısı kalır', () => {
    const loot: Loot = { gold: 101, goods: { silk: 3, rum: 4, sugar: 1 } };
    expect(sinkLoot(loot)).toEqual({ gold: 50, goods: { silk: 1, rum: 2 } });
    expect(isLootEmpty(sinkLoot({ gold: 1, goods: { rum: 1 } }))).toBe(true);
  });

  it('sandıklara bölünce toplam korunur ve boş sandık olmaz', () => {
    const loot: Loot = { gold: 100, goods: { silk: 2, rum: 5 } };
    const crates = splitIntoCrates(loot, 3, mulberry32(4));
    expect(crates.length).toBeGreaterThan(0);
    expect(crates.length).toBeLessThanOrEqual(3);
    expect(crates.reduce((s, c) => s + c.gold, 0)).toBe(100);
    expect(crates.reduce((s, c) => s + lootUnits(c), 0)).toBe(7);
    expect(crates.every((c) => !isLootEmpty(c))).toBe(true);
    expect(splitIntoCrates({ gold: 0, goods: {} }, 3, mulberry32(1))).toEqual([]);
    expect(splitIntoCrates({ gold: 2, goods: {} }, 3, mulberry32(1))).toHaveLength(2);
  });
});
