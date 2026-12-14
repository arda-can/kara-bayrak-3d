import { describe, expect, it } from 'vitest';
import { CONFIG, HALF_WORLD } from '../data/config';
import { activeIslands } from '../data/islands';
import { latToZ, lonToX } from '../world/geo';
import { isWater } from '../world/land';
import { dist } from '../logic/mathx';
import { mulberry32 } from '../logic/rng';
import { nextState, type FsmInput } from './enemyFsm';
import { desiredEnemyCount, isClearOfIslands, navyChance, pickSpawnPoint, pickWaypoint } from './spawnRules';

const base: FsmInput = {
  state: 'wander',
  timeInState: 0,
  behavior: 'flee',
  dist: 1000,
  hp: 100,
  maxHp: 100,
  crew: 10,
  maxCrew: 10,
  provoked: false,
  playerAlive: true,
  detectRange: 200,
  loseRange: 500,
  alertTime: 1,
};
const st = (over: Partial<FsmInput>) => nextState({ ...base, ...over });

describe('düşman durum makinesi', () => {
  it('ticaret gemisi: Dolaş → Fark Et → Kaç → Dolaş', () => {
    expect(st({})).toBe('wander');
    expect(st({ dist: 150 })).toBe('alert');
    expect(st({ state: 'alert', dist: 150, timeInState: 0.5 })).toBe('alert');
    expect(st({ state: 'alert', dist: 150, timeInState: 1 })).toBe('flee');
    expect(st({ state: 'flee', dist: 400 })).toBe('flee');
    expect(st({ state: 'flee', dist: 501 })).toBe('wander');
  });

  it('uzaktan vurulan ticaret gemisi de fark eder', () => {
    expect(st({ dist: 240, provoked: true })).toBe('alert');
  });

  it('devriye yalnızca saldırıya uğrarsa karşılık verir', () => {
    const navy = { behavior: 'retaliate' as const };
    expect(st({ ...navy, dist: 50 })).toBe('wander');
    expect(st({ ...navy, dist: 240, provoked: true })).toBe('alert');
    expect(st({ ...navy, state: 'alert', provoked: true, timeInState: 2 })).toBe('attack');
    expect(st({ ...navy, state: 'attack', provoked: true, dist: 300 })).toBe('attack');
    expect(st({ ...navy, state: 'attack', provoked: true, dist: 600 })).toBe('wander');
  });

  it('oyuncu batınca saldırı ve kaçış biter', () => {
    expect(st({ behavior: 'retaliate', state: 'attack', provoked: true, dist: 100, playerAlive: false })).toBe('wander');
    expect(st({ state: 'flee', dist: 100, playerAlive: false })).toBe('wander');
    expect(st({ dist: 100, playerAlive: false })).toBe('wander');
    expect(st({ state: 'alert', dist: 100, playerAlive: false })).toBe('wander');
  });

  it('can %20 altına inince her durumdan teslim olur', () => {
    for (const state of ['wander', 'alert', 'flee', 'attack'] as const) {
      expect(st({ state, hp: 19 })).toBe('surrendered');
    }
    expect(st({ state: 'attack', behavior: 'retaliate', crew: 2 })).toBe('surrendered');
  });

  it('teslim olan gemi teslim kalır, can biterse batar', () => {
    expect(st({ state: 'surrendered', hp: 15, dist: 9999 })).toBe('surrendered');
    expect(st({ state: 'surrendered', hp: 0 })).toBe('sinking');
    expect(st({ state: 'attack', hp: 0 })).toBe('sinking');
    expect(st({ state: 'sinking', hp: 50 })).toBe('sinking');
  });

  it('serbest bırakılan gemi bir daha teslim olmaz veya kaçmaz', () => {
    expect(st({ state: 'released', hp: 10, dist: 10 })).toBe('released');
    expect(st({ state: 'released', hp: 0 })).toBe('sinking');
  });

  it('Faz 2-3 davranışları görünce saldırır', () => {
    for (const behavior of ['hunt', 'aggressive', 'boss'] as const) {
      expect(st({ behavior, dist: 150 })).toBe('alert');
      expect(st({ behavior, state: 'alert', timeInState: 5 })).toBe('attack');
    }
  });
});

describe('doğma kuralları', () => {
  const islands = activeIslands(1);

  it('haritada aynı anda 32-44 gemi; ilerledikçe artar', () => {
    expect(desiredEnemyCount(0)).toBe(CONFIG.spawn.minEnemies);
    expect(desiredEnemyCount(CONFIG.spawn.plunderPerExtraEnemy)).toBe(CONFIG.spawn.minEnemies + 1);
    expect(desiredEnemyCount(1000)).toBe(CONFIG.spawn.maxEnemies);
    expect(CONFIG.spawn.minEnemies).toBe(32);
    expect(CONFIG.spawn.maxEnemies).toBe(44);
    let prev = 0;
    for (let p = 0; p < 40; p++) {
      const n = desiredEnemyCount(p);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
  });

  it('donanma olasılığı yavaşça artar ve tavanı aşmaz', () => {
    expect(navyChance(0)).toBe(CONFIG.spawn.navyChanceBase);
    expect(navyChance(5)).toBeGreaterThan(navyChance(0));
    expect(navyChance(1e6)).toBe(CONFIG.spawn.navyChanceMax);
  });

  it('doğma noktası oyuncudan uzak, adalardan açık ve harita içindedir', () => {
    const rng = mulberry32(77);
    let found = 0;
    for (let i = 0; i < 200; i++) {
      const sp = pickSpawnPoint(rng, islands, 0, 200);
      if (!sp) continue;
      found++;
      expect(dist(0, 200, sp.x, sp.z)).toBeGreaterThanOrEqual(CONFIG.spawn.minPlayerDist);
      expect(isClearOfIslands(islands, sp.x, sp.z, 70)).toBe(true);
      expect(Math.abs(sp.x)).toBeLessThan(HALF_WORLD);
      expect(Math.abs(sp.z)).toBeLessThan(HALF_WORLD);
      expect(Number.isFinite(sp.heading)).toBe(true);
    }
    expect(found).toBeGreaterThan(150);
  });

  it('doğma noktaları denizde, kıyıdan açık ve harita içindedir', () => {
    const rng = mulberry32(5);
    const c = islands.find((i) => i.id === 'cezayir')!;
    for (let i = 0; i < 100; i++) {
      const sp = pickSpawnPoint(rng, islands, c.x, c.z, 400, 80, { maxPlayerDist: 3000 })!;
      expect(sp).not.toBeNull();
      expect(isWater(sp.x, sp.z, 69)).toBe(true);
    }
  });

  it('karanın ortasında (çevrede deniz yoksa) doğma noktası yoktur', () => {
    // Anadolu'nun ortası: 600 birim içinde deniz yok
    expect(pickSpawnPoint(mulberry32(1), islands, lonToX(33), latToZ(39), 100, 40, { maxPlayerDist: 600 })).toBeNull();
  });

  it("yakın trafik Akdeniz'in dört ucunda da görüş dışında, yerel menzilde ve diğer gemilerden açık doğar", () => {
    for (const isl of islands.filter((i) => ['lizbon', 'venedik', 'beyrut', 'istanbul', 'cezayir'].includes(i.id))) {
      const rng = mulberry32(77);
      const player = { x: isl.x, z: isl.z };
      const occupied: { x: number; z: number }[] = [];
      for (let i = 0; i < CONFIG.spawn.nearbyEnemies; i++) {
        const sp = pickSpawnPoint(rng, islands, player.x, player.z, CONFIG.spawn.minPlayerDist, 160, {
          maxPlayerDist: CONFIG.spawn.nearbyRange, occupied,
        });
        expect(sp, isl.id).not.toBeNull();
        const d = dist(player.x, player.z, sp!.x, sp!.z);
        expect(d).toBeGreaterThanOrEqual(CONFIG.spawn.minPlayerDist);
        expect(d).toBeLessThanOrEqual(CONFIG.spawn.nearbyRange);
        expect(isClearOfIslands(islands, sp!.x, sp!.z, 70)).toBe(true);
        expect(occupied.every((p) => dist(p.x, p.z, sp!.x, sp!.z) >= CONFIG.spawn.shipSpacing)).toBe(true);
        occupied.push(sp!);
      }
    }
  });

  it('başlangıç limanının çevresine üst üste binmeden sekiz gemi yerleşir', () => {
    const rng = mulberry32(52);
    const occupied: { x: number; z: number }[] = [];
    for (let i = 0; i < CONFIG.spawn.nearbyEnemies; i++) {
      const sp = pickSpawnPoint(rng, islands, 0, 210, 420, 160, { maxPlayerDist: 1300, occupied });
      expect(sp).not.toBeNull();
      expect(dist(0, 210, sp!.x, sp!.z)).toBeLessThanOrEqual(1300);
      expect(occupied.every((p) => dist(p.x, p.z, sp!.x, sp!.z) >= CONFIG.spawn.shipSpacing)).toBe(true);
      occupied.push(sp!);
    }
  });

  it('uygun yerel rota yoksa görüş içinde gemi doğurmak yerine null döner', () => {
    expect(pickSpawnPoint(mulberry32(1), islands, 0, 0, 1500, 160, { maxPlayerDist: 100 })).toBeNull();
  });

  it('dolaşma hedefi denizde ve düz çizgiyle denizden ulaşılabilir', () => {
    const rng = mulberry32(21);
    for (const id of ['cezayir', 'venedik', 'rodos']) {
      const c = islands.find((i) => i.id === id)!;
      for (let i = 0; i < 40; i++) {
        const wp = pickWaypoint(rng, islands, c.x, c.z);
        expect(isClearOfIslands(islands, wp.x, wp.z, 0), id).toBe(true);
      }
    }
  });
});
