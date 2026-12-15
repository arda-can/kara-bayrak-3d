import { describe, expect, it } from 'vitest';
import { CONFIG, HALF_H, HALF_W } from '../data/config';
import { coastDist } from '../world/land';
import { ENEMIES, activeEnemies } from '../data/enemies';
import { GOOD_IDS } from '../data/goods';
import { ISLAND_BY_ID, ISLANDS, activeIslands } from '../data/islands';
import { SHIPS } from '../data/ships';
import { UPGRADES, UPGRADE_IDS } from '../data/upgrades';
import { DEG, dist } from './mathx';
import { createNewPlayer, emptyCargo } from './player';
import {
  MIGRATIONS,
  SAVE_KEY,
  SAVE_VERSION,
  clearSave,
  deserialize,
  hasSave,
  loadGame,
  saveGame,
  serialize,
  type SavePayload,
  type StorageLike,
} from './save';
import { buyUpgrade, checkUpgrade, computeStats, missingHp, repair, repairCost, upgradeCost } from './upgrades';

const kizil = ISLAND_BY_ID.cezayir;
const firtina = ISLAND_BY_ID.istanbul;
const atol = ISLAND_BY_ID.modon;
const marti = ISLAND_BY_ID.cerbe;

describe('veri tabloları (tasarım belgesiyle uyum)', () => {
  it('oyuncu gemileri tablosu', () => {
    expect(SHIPS.sloop).toMatchObject({ hp: 100, cannonsPerSide: 3, cargo: 30, crew: 12 });
    expect(SHIPS.brigantine).toMatchObject({ hp: 220, cannonsPerSide: 6, cargo: 45, crew: 30, price: 2500, tier: 2 });
    expect(SHIPS.frigate).toMatchObject({ hp: 600, cannonsPerSide: 13, cargo: 90, crew: 70, price: 16000, tier: 4 });
    expect(SHIPS.galleon).toMatchObject({ hp: 800, cannonsPerSide: 16, cargo: 160, crew: 100, price: 25000, tier: 4 });
    expect(SHIPS.manowar.price).toBeGreaterThan(SHIPS.galleon.price);
    expect(SHIPS.flagship.price).toBeGreaterThan(SHIPS.manowar.price);
    expect(SHIPS.flagship.cannonsPerSide).toBeGreaterThanOrEqual(30);
    // Büyük gemi daha yavaş ve hantal
    const order = [SHIPS.sloop, SHIPS.brigantine, SHIPS.frigate, SHIPS.galleon];
    for (let i = 1; i < order.length; i++) {
      expect(order[i].maxSpeed).toBeLessThan(order[i - 1].maxSpeed);
      expect(order[i].turnRateDeg).toBeLessThan(order[i - 1].turnRateDeg);
    }
  });

  it('geliştirme taban fiyatları', () => {
    expect(UPGRADE_IDS).toHaveLength(6);
    expect(UPGRADES.hull.basePrice).toBe(300);
    expect(UPGRADES.cannons.basePrice).toBe(350);
    expect(UPGRADES.sails.basePrice).toBe(300);
    expect(UPGRADES.rudder.basePrice).toBe(200);
    expect(UPGRADES.cargo.basePrice).toBe(180);
    expect(UPGRADES.gunCrew.basePrice).toBe(300);
  });

  it('Akdeniz 1538: en az 45 liman, kimlik ve adlar benzersiz; gizli Kerkenez sığlıkları yalnızca Faz 3', () => {
    expect(ISLANDS.length).toBeGreaterThanOrEqual(45);
    expect(new Set(ISLANDS.map((i) => i.id)).size).toBe(ISLANDS.length);
    expect(new Set(ISLANDS.map((i) => i.name)).size).toBe(ISLANDS.length);
    const active = activeIslands(1).map((i) => i.id);
    expect(active).toEqual(expect.arrayContaining(['cezayir', 'cerbe', 'modon', 'istanbul', 'iskenderiye', 'malta', 'tetuan', 'venedik', 'lizbon', 'ostia']));
    expect(active).not.toContain('kemikResifi');
    expect(ISLAND_BY_ID.kemikResifi.hidden).toBe(true);
  });

  it('dünya Akdeniz boyutunda; başlangıç Cezayir Berberi kıyısında', () => {
    expect(HALF_W * 2).toBeGreaterThan(30000);
    expect(HALF_H * 2).toBeGreaterThan(12000);
    expect(ISLAND_BY_ID.cezayir.lat).toBeCloseTo(36.78, 1);
  });

  it('23 mal var; pazarı olan her adada alınıp satılan malların fiyatı pozitif', () => {
    expect(GOOD_IDS).toHaveLength(23);
    for (const isl of ISLANDS) {
      if (!isl.services.market) {
        expect(isl.prices).toBeNull();
        continue;
      }
      for (const g of GOOD_IDS) if (isl.prices![g] !== undefined) expect(isl.prices![g]).toBeGreaterThan(0);
    }
    expect(atol.services.market).toBe(false);
  });

  it('limanların demirleme noktası denizde, harita içinde ve şehirlerine yakın', () => {
    for (const a of ISLANDS) {
      expect(Math.abs(a.x), a.id).toBeLessThan(HALF_W - CONFIG.world.borderZone);
      expect(Math.abs(a.z), a.id).toBeLessThan(HALF_H - CONFIG.world.borderZone);
      expect(coastDist(a.x, a.z), a.id).toBeLessThan(-30);
      expect(dist(a.x, a.z, a.townX, a.townZ), a.id).toBeLessThan(900);
      for (const b of ISLANDS) {
        if (a === b) continue;
        expect(dist(a.x, a.z, b.x, b.z), `${a.id}-${b.id}`).toBeGreaterThan(a.radius + b.radius + 120);
      }
    }
  });

  it('komşu limanlar arası yelken süresi kısa, Akdeniz boyu uzun (şalupa ortalama hızıyla)', () => {
    const act = activeIslands(1);
    const avgSpeed = SHIPS.sloop.maxSpeed * 0.88;
    // Her limanın en yakın komşusu en fazla ~4 dk uzakta
    for (const a of act) {
      const near = Math.min(...act.filter((b) => b !== a).map((b) => dist(a.x, a.z, b.x, b.z)));
      expect(near / avgSpeed, a.id).toBeLessThan(260);
    }
    const lis = ISLAND_BY_ID.lizbon;
    const ist = ISLAND_BY_ID.istanbul;
    expect(dist(lis.x, lis.z, ist.x, ist.z) / avgSpeed).toBeGreaterThan(600);
  });

  it('başlangıç limanından en yakın ada 40 sn civarı uzaklıkta', () => {
    const kizil = ISLAND_BY_ID.cezayir;
    const nearest = Math.min(...activeIslands(1).filter((i) => i !== kizil).map((i) => dist(kizil.x, kizil.z, i.x, i.z)));
    const t = nearest / (SHIPS.sloop.maxSpeed * 0.88);
    expect(t).toBeGreaterThan(30);
    expect(t).toBeLessThan(50);
  });

  it('Faz 1 düşmanları: ticaret şalupası ve kalyonu, donanma devriyesi', () => {
    expect(activeEnemies(1).map((e) => e.id).sort()).toEqual(['merchantGalleon', 'merchantSloop', 'navyPatrol']);
    // Hiçbir düşman oyuncunun şalupasından hızlı değil: oyuncu her zaman yakalayabilir veya kaçabilir
    for (const e of Object.values(ENEMIES)) expect(e.maxSpeed).toBeLessThan(SHIPS.sloop.maxSpeed);
    // Sınır akıntısı en hızlı geminin hızından güçlüdür: kimse haritadan çıkamaz
    const fastest = Math.max(...Object.values(SHIPS).map((s) => s.maxSpeed));
    expect(CONFIG.world.borderPush).toBeGreaterThan(fastest);
    expect(ENEMIES.merchantSloop.behavior).toBe('flee');
    expect(ENEMIES.navyPatrol.behavior).toBe('retaliate');
    expect(ENEMIES.navyPatrol.shipClass).toBe('brigantine');
    // Ticaret şalupası oyuncunun şalupasından yavaş olmalı ki yakalanabilsin
    expect(ENEMIES.merchantSloop.maxSpeed).toBeLessThan(SHIPS.sloop.maxSpeed);
  });
});

describe('geliştirmeler', () => {
  it('fiyat = taban x 1.6^seviye', () => {
    expect(upgradeCost('hull', 0)).toBe(300);
    expect(upgradeCost('hull', 1)).toBe(480);
    expect(upgradeCost('hull', 2)).toBe(768);
    expect(upgradeCost('hull', 3)).toBe(1229);
    expect(upgradeCost('hull', 4)).toBe(1966);
    expect(upgradeCost('rudder', 0)).toBe(200);
    expect(upgradeCost('cannons', 1)).toBe(560);
  });

  it('seviye 0 istatistikleri gemi tablosuyla aynıdır', () => {
    const s = computeStats('sloop', createNewPlayer().upgrades);
    expect(s.maxHp).toBe(100);
    expect(s.cannonsPerSide).toBe(3);
    expect(s.cargo).toBe(30);
    expect(s.maxSpeed).toBe(SHIPS.sloop.maxSpeed);
    expect(s.turnRate).toBeCloseTo(SHIPS.sloop.turnRateDeg * DEG);
    expect(s.reloadSec).toBe(4);
    expect(s.damageMult).toBe(1);
  });

  it('her geliştirme kendi etkisini seviye başına uygular', () => {
    const up = { hull: 5, cannons: 5, sails: 5, rudder: 5, cargo: 5, gunCrew: 5 };
    const s = computeStats('sloop', up);
    expect(s.maxHp).toBe(175); // +%75
    expect(s.damageMult).toBeCloseTo(1.6); // +%60
    expect(s.maxSpeed).toBeCloseTo(SHIPS.sloop.maxSpeed * 1.3); // +%30
    expect(s.turnRate).toBeCloseTo(SHIPS.sloop.turnRateDeg * DEG * 1.4); // +%40
    expect(s.cargo).toBe(67); // +%125
    expect(s.reloadSec).toBeCloseTo(2.4); // -%40
    expect(computeStats('brigantine', { ...up, hull: 1 }).maxHp).toBe(253);
  });

  it('satın alma altını düşürür ve seviyeyi artırır', () => {
    const p = createNewPlayer();
    p.gold = 1000;
    const r = buyUpgrade(p, 'sails', kizil);
    expect(r).toEqual({ ok: true, cost: 300 });
    expect(p.gold).toBe(700);
    expect(p.upgrades.sails).toBe(1);
  });

  it('altın yetmezse alınamaz', () => {
    const p = createNewPlayer();
    p.gold = 299;
    expect(buyUpgrade(p, 'hull', kizil)).toMatchObject({ ok: false, reason: 'gold', cost: 300 });
    expect(p.gold).toBe(299);
    expect(p.upgrades.hull).toBe(0);
  });

  it("Kızıl Liman en fazla seviye 3 yapar; 4-5 yalnızca Fırtına Burnu'nda", () => {
    const p = createNewPlayer();
    p.gold = 1e6;
    for (let i = 0; i < 3; i++) expect(buyUpgrade(p, 'hull', kizil).ok).toBe(true);
    expect(checkUpgrade(p, 'hull', kizil)).toMatchObject({ ok: false, reason: 'islandLimit' });
    expect(buyUpgrade(p, 'hull', firtina).ok).toBe(true);
    expect(buyUpgrade(p, 'hull', firtina).ok).toBe(true);
    expect(p.upgrades.hull).toBe(5);
    expect(checkUpgrade(p, 'hull', firtina)).toMatchObject({ ok: false, reason: 'max' });
    expect(p.gold).toBe(1e6 - (300 + 480 + 768 + 1229 + 1966));
  });

  it('tersanesi olmayan adada geliştirme yapılamaz', () => {
    const p = createNewPlayer();
    p.gold = 1e6;
    expect(buyUpgrade(p, 'hull', marti)).toMatchObject({ ok: false, reason: 'noShipyard' });
    expect(buyUpgrade(p, 'hull', atol)).toMatchObject({ ok: false, reason: 'noShipyard' });
  });

  it('gövde geliştirmesi mevcut hasarı korur, artan can kadar ekler', () => {
    const p = createNewPlayer();
    p.gold = 1000;
    p.hp = 60; // 40 eksik
    buyUpgrade(p, 'hull', kizil);
    expect(computeStats(p.shipId, p.upgrades).maxHp).toBe(115);
    expect(p.hp).toBe(75);
    expect(missingHp(p)).toBe(40);
  });
});

describe('onarım', () => {
  it("eksik can başına 2 altın, Yeşil Atol'da 1 altın", () => {
    const p = createNewPlayer();
    p.hp = 40;
    expect(repairCost(p, kizil)).toBe(120);
    expect(repairCost(p, atol)).toBe(60);
    p.hp = 100;
    expect(repairCost(p, kizil)).toBe(0);
  });

  it('tam onarım', () => {
    const p = createNewPlayer();
    p.hp = 40;
    p.gold = 500;
    expect(repair(p, kizil)).toEqual({ repaired: 60, cost: 120 });
    expect(p.hp).toBe(100);
    expect(p.gold).toBe(380);
    expect(repair(p, kizil)).toEqual({ repaired: 0, cost: 0 });
  });

  it('altın yetmezse yettiği kadar onarır', () => {
    const p = createNewPlayer();
    p.hp = 40;
    p.gold = 51;
    expect(repair(p, kizil)).toEqual({ repaired: 25, cost: 50 });
    expect(p.hp).toBe(65);
    expect(p.gold).toBe(1);
  });

  it('küsuratlı can yukarı yuvarlanarak ücretlendirilir ve azami canı aşmaz', () => {
    const p = createNewPlayer();
    p.hp = 99.5;
    p.gold = 10;
    expect(repairCost(p, kizil)).toBe(2);
    repair(p, kizil);
    expect(p.hp).toBe(100);
  });
});

describe('kayıt / yükleme', () => {
  function memoryStorage(): StorageLike & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    };
  }

  function payload(): SavePayload {
    const player = createNewPlayer();
    player.gold = 777;
    player.cargo.silk = 4;
    player.upgrades.sails = 2;
    player.discovered = ['cezayir', 'cerbe'];
    return {
      player,
      pos: { x: 120, z: -340, heading: 1.2 },
      timeSec: 400,
      wind: { dir: 0.5, target: 1, timer: 60 },
      market: { pressure: { 'cezayir:silk': 0.1 }, lastDay: 3 },
    };
  }

  it('kaydedilen oyun aynen geri yüklenir', () => {
    const s = memoryStorage();
    const p = payload();
    expect(saveGame(s, p, 12345)).toBe(true);
    const loaded = loadGame(s)!;
    expect(loaded.version).toBe(SAVE_VERSION);
    expect(loaded.savedAt).toBe(12345);
    expect(loaded.player).toEqual(p.player);
    expect(loaded.pos).toEqual(p.pos);
    expect(loaded.timeSec).toBe(400);
    expect(loaded.wind).toEqual(p.wind);
    expect(loaded.market).toEqual(p.market);
  });

  it('kayıt sürüm numarası içerir', () => {
    expect(JSON.parse(serialize(payload())).version).toBe(SAVE_VERSION);
  });

  it('kayıt yoksa veya bozuksa null döner, çökmez', () => {
    const s = memoryStorage();
    expect(loadGame(s)).toBeNull();
    expect(hasSave(s)).toBe(false);
    s.setItem(SAVE_KEY, '{bozuk json');
    expect(loadGame(s)).toBeNull();
    s.setItem(SAVE_KEY, '"metin"');
    expect(loadGame(s)).toBeNull();
    s.setItem(SAVE_KEY, '{"player":{}}');
    expect(loadGame(s)).toBeNull();
  });

  it('daha yeni sürümden gelen kayıt yüklenmez', () => {
    const raw = JSON.parse(serialize(payload()));
    raw.version = SAVE_VERSION + 1;
    expect(deserialize(JSON.stringify(raw))).toBeNull();
  });

  it('eski sürüm kayıt göç zinciriyle güncellenir', () => {
    // v1 → v2: gold alanı "coins" adından taşınır; v2 → v3: konum eklenir
    const old = { version: 1, player: { coins: 250 }, timeSec: 10 };
    const migrations = {
      1: (o: any) => ({ ...o, player: { gold: o.player.coins } }),
      2: (o: any) => ({ ...o, pos: { x: 5, z: 6, heading: 0 } }),
    };
    const loaded = deserialize(JSON.stringify(old), migrations, 3)!;
    expect(loaded).not.toBeNull();
    expect(loaded.player.gold).toBe(250);
    expect(loaded.pos).toMatchObject({ x: 5, z: 6 });
    expect(loaded.timeSec).toBe(10);
  });

  it('göçü tanımlanmamış eski sürüm yüklenmez', () => {
    expect(deserialize(JSON.stringify({ version: 1 }), {}, 2)).toBeNull();
    expect(Object.keys(MIGRATIONS)).toHaveLength(SAVE_VERSION - 1);
  });

  it('eksik alanlar varsayılanla dolar, geçersiz değerler düzeltilir', () => {
    const raw = {
      version: SAVE_VERSION,
      player: { gold: -50, hp: 9999, shipId: 'ucanGemi', upgrades: { hull: 99 }, cargo: { wine: 2.7, yok: 5 }, lastPort: 'atlantis' },
    };
    const loaded = deserialize(JSON.stringify(raw))!;
    expect(loaded.player.gold).toBe(0);
    expect(loaded.player.shipId).toBe('sloop');
    expect(loaded.player.upgrades.hull).toBe(CONFIG.upgrades.maxLevel);
    expect(loaded.player.upgrades.sails).toBe(0);
    expect(loaded.player.hp).toBe(computeStats('sloop', loaded.player.upgrades).maxHp);
    expect(loaded.player.cargo).toEqual({ ...emptyCargo(), wine: 2 });
    expect(loaded.player.lastPort).toBe('cezayir');
    expect(loaded.player.discovered).toEqual(['cezayir']);
    expect(loaded.player.reputation).toBe(0);
    expect(loaded.market).toEqual({ pressure: {}, lastDay: 1 });
    expect(Number.isFinite(loaded.pos.x)).toBe(true);
    expect(Number.isFinite(loaded.wind.dir)).toBe(true);
  });

  it('kayıt silinebilir; depolama hatası oyunu çökertmez', () => {
    const s = memoryStorage();
    saveGame(s, payload());
    expect(hasSave(s)).toBe(true);
    clearSave(s);
    expect(hasSave(s)).toBe(false);
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('yasak');
      },
      setItem: () => {
        throw new Error('dolu');
      },
      removeItem: () => {
        throw new Error('yasak');
      },
    };
    expect(saveGame(broken, payload())).toBe(false);
    expect(loadGame(broken)).toBeNull();
    expect(() => clearSave(broken)).not.toThrow();
  });
});
