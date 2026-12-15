import { describe, expect, it } from 'vitest';
import { stepKinematics, type Kinematics } from '../logic/sailing';
import { HALF_H, HALF_W, latToZ, lonToX, WORLD_H, WORLD_W } from './geo';
import { coastDist, collideShip, countLandmasses, groundedSpeed, initLand, isWater, nearestSea, resolveLandCollision, resolveShipLand, seaLineClear, seaward, terrainHeight } from './land';

const at = (lon: number, lat: number) => ({ x: lonToX(lon), z: latToZ(lat) });

describe('Akdeniz kara alanı', () => {
  it('hızlı hazırlanır ve dünya ölçüsü beklenen aralıkta', () => {
    const t = performance.now();
    initLand();
    const ms = performance.now() - t;
    expect(ms).toBeLessThan(3000);
    expect(WORLD_W).toBeGreaterThan(30000);
    expect(WORLD_H).toBeGreaterThan(12000);
  });

  it('kara ve deniz doğru yerde', () => {
    // Kara: İber içi, Sicilya içi, Anadolu içi, Sahra
    for (const [lon, lat] of [[-4, 40], [14.2, 37.5], [32, 39], [5, 31]]) {
      const p = at(lon, lat);
      expect(coastDist(p.x, p.z), `${lon},${lat}`).toBeGreaterThan(50);
    }
    // Deniz: Tiren, İyon, Levant, Balear denizi, Atlantik
    for (const [lon, lat] of [[11.5, 40], [19, 36], [33, 33.5], [4, 39], [-12 + 1.5, 37]]) {
      const p = at(lon, lat);
      expect(isWater(p.x, p.z, 50), `${lon},${lat}`).toBe(true);
    }
  });

  it('en az 100 ada / kara parçası var (gerçek Akdeniz adaları)', () => {
    const { count, sizes } = countLandmasses(2);
    expect(count).toBeGreaterThanOrEqual(100);
    // En büyükler kıtalar ve Sicilya/Sardinya gibi büyük adalar
    expect(sizes[0]).toBeGreaterThan(100000);
  });

  it('kıyı yüksekliği: denizde negatif, kumsal alçak, içeride tepeler', () => {
    const sea = at(11.5, 40);
    expect(terrainHeight(sea.x, sea.z)).toBeLessThan(0);
    const inland = at(-4, 40);
    expect(terrainHeight(inland.x, inland.z)).toBeGreaterThan(0);
  });

  it('karaya giren gemi denize itilir', () => {
    const p = at(14.2, 37.5); // Sicilya içi
    const k = nearestSea(p.x, p.z, 0);
    // Kıyıdan 10 birim içeri sok
    const k2 = { x: k.x, z: k.z };
    for (let i = 0; i < 40 && coastDist(k2.x, k2.z) < 5; i++) {
      k2.x += (p.x - k.x) * 0.01;
      k2.z += (p.z - k.z) * 0.01;
    }
    expect(resolveLandCollision(k2, 10)).toBe(true);
    expect(coastDist(k2.x, k2.z)).toBeLessThan(-9);
  });

  it('uzun gemi kıyıya yan yanaşabilir: gövde baştan kıça üç çember, yarıçap yarı genişlik', () => {
    // Sicilya kıyısında, kıyıya paralel duran Büyük Kalyon (70 × 20): gövde yanı kıyıdan 4 birim açıkta
    const c = nearestSea(at(14.2, 37.5).x, at(14.2, 37.5).z, 15);
    const n = seaward(c.x, c.z);
    const k = { x: c.x, z: c.z, heading: Math.atan2(n.z, -n.x), speed: 30 };
    // Yeni çarpışma itmez (eski tek çember 22 birim yarıçapla iterdi)
    const before = { x: k.x, z: k.z };
    const hit = resolveShipLand(k, 70, 20);
    if (coastDist(before.x, before.z) < -15) {
      expect(hit).toBeNull();
      expect(resolveLandCollision({ ...before }, 70 * 0.32)).toBe(true);
    }
    // Burnu karaya dik giren gemi neredeyse durur, kıyıya paralel sürten hızını korur
    expect(groundedSpeed(30, Math.atan2(-n.x, -n.z), n, 34)).toBeLessThanOrEqual(3.01);
    expect(groundedSpeed(30, Math.atan2(n.z, -n.x), n, 34)).toBeCloseTo(30);
  });

  it('karaya gömülen gemi her durumda denize çıkar', () => {
    const p = at(26.2, 38.3); // Sakız adası
    const sea = nearestSea(p.x, p.z, 0);
    for (let a = 0; a < 8; a++) {
      const k = { x: sea.x + (p.x - sea.x) * 0.02, z: sea.z + (p.z - sea.z) * 0.02, heading: (a * Math.PI) / 4, speed: 20 };
      for (let i = 0; i < 4; i++) collideShip(k, 46, 14, 35);
      const h = { x: Math.sin(k.heading), z: Math.cos(k.heading) };
      for (const s of [0.36, 0, -0.36]) expect(coastDist(k.x + h.x * s * 46, k.z + h.z * s * 46)).toBeLessThan(0);
    }
  });

  it('kıyıya dayanıp ilerleyemeyen gemi birkaç saniyede sıkışma kurtarmasına geçer', () => {
    const p = at(24.57, 40.93); // Taşoz boğazı: büyük kalyonun eskiden takıldığı yer
    const sea = nearestSea(p.x, p.z, 0);
    const n = seaward(sea.x, sea.z);
    const into = Math.atan2(-n.x, -n.z);
    const k: Kinematics = { x: sea.x + n.x * 30, z: sea.z + n.z * 30, heading: into, speed: 0, sail: 2 };
    let freedAt = -1;
    // Oyuncu dümen düz, tam yelken karaya basıyor (temas kare kare açılıp kapanır)
    for (let i = 0; i < 60 * 6 && freedAt < 0; i++) {
      stepKinematics(k, 0, { maxSpeed: 35, turnRate: 0.5 }, into + Math.PI, 1 / 60);
      collideShip(k, 70, 17, 35, 1 / 60);
      if (k.free) freedAt = i / 60;
    }
    expect(freedAt).toBeGreaterThanOrEqual(2.5);
    expect(freedAt).toBeLessThan(4);
  });

  it('Cebelitarık Boğazı ve Çanakkale geçilebilir; İtalya karadan geçilemez', () => {
    const atl = at(-7.5, 36.2);
    const alb = at(-3.5, 36.1);
    // Boğaz içinden geçen çizgi denizde kalmalı (2 nokta: batı ve doğu girişi)
    expect(isWater(atl.x, atl.z, 30)).toBe(true);
    expect(isWater(alb.x, alb.z, 30)).toBe(true);
    const tyr = at(11.5, 40);
    const adr = at(16, 42.5);
    expect(seaLineClear(tyr.x, tyr.z, adr.x, adr.z)).toBe(false);
  });

  it('dünya sınırı dışı açık deniz sayılır', () => {
    expect(coastDist(HALF_W + 500, 0)).toBeLessThan(0);
    expect(coastDist(0, HALF_H + 500)).toBeLessThan(0);
  });
});

describe('deniz yolları', () => {
  it('bütün limanlar denizden birbirine bağlı (dar boğazlar açık: Çanakkale, İstanbul)', async () => {
    const { ISLANDS } = await import('../data/islands');
    const { GEO, GRID_W, GRID_H } = await import('./geo');
    const N = GRID_W * GRID_H;
    const seen = new Uint8Array(N);
    const cellOf = (x: number, z: number) => Math.floor((z + HALF_H) / GEO.cell) * GRID_W + Math.floor((x + HALF_W) / GEO.cell);
    const open = (i: number) => coastDist((i % GRID_W + 0.5) * GEO.cell - HALF_W, (Math.floor(i / GRID_W) + 0.5) * GEO.cell - HALF_H) < -8;
    const start = cellOf(ISLANDS[0].x, ISLANDS[0].z);
    const q = new Int32Array(N);
    let h = 0;
    let t = 0;
    q[t++] = start;
    seen[start] = 1;
    while (h < t) {
      const i = q[h++];
      const x = i % GRID_W;
      const ns = [x > 0 ? i - 1 : -1, x < GRID_W - 1 ? i + 1 : -1, i - GRID_W, i + GRID_W];
      for (const j of ns) {
        if (j < 0 || j >= N || seen[j]) continue;
        seen[j] = 1;
        if (open(j)) q[t++] = j;
        else seen[j] = 2;
      }
    }
    const cut = ISLANDS.filter((isl) => seen[cellOf(isl.x, isl.z)] !== 1).map((isl) => isl.id);
    expect(cut).toEqual([]);
  }, 20000);
});
