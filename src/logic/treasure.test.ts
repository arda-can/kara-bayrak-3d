import { describe, expect, it } from 'vitest';
import { ISLAND_BY_ID, activeIslands } from '../data/islands';
import { RELIC_FX, TREASURE_RELICS, relicMult } from '../data/relics';
import { coastDist } from '../world/land';
import { dist } from './mathx';
import { createNewPlayer } from './player';
import { mulberry32 } from './rng';
import { applyDeathPenalty, payWages } from './rules';
import { DIG_RANGE, MAP_PIECES, addPieces, normalizeTreasure, placeTreasure, treasureLoot, tryAssemble } from './treasure';

const ports = activeIslands();

describe('hazine yeri', () => {
  it('hep kumsalda, gemiyle yanaşılabilen ve limanlardan uzak bir yerde', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const from = ports[seed % ports.length];
      const t = placeTreasure(mulberry32(seed), from, ports)!;
      expect(t, `tohum ${seed}`).not.toBeNull();
      expect(coastDist(t.x, t.z)).toBeGreaterThan(0);
      expect(coastDist(t.sx, t.sz)).toBeLessThan(-20);
      expect(dist(t.x, t.z, t.sx, t.sz)).toBeLessThan(DIG_RANGE);
      expect(Math.min(...ports.map((p) => dist(p.x, p.z, t.sx, t.sz)))).toBeGreaterThan(500);
      expect(t.hint).toMatch(/limanının \d+ mil/);
    }
  });
});

describe('harita parçaları ve ganimet', () => {
  it('üç parça bir hazine eder; etkin hazine varken parçalar bekler', () => {
    const p = createNewPlayer();
    const at = ISLAND_BY_ID.cezayir;
    expect(addPieces(p, 2)).toBe(2);
    expect(tryAssemble(p, mulberry32(1), at, ports)).toBeNull();
    expect(addPieces(p, 5)).toBe(MAP_PIECES - 2);
    expect(tryAssemble(p, mulberry32(1), at, ports)).not.toBeNull();
    expect(p.mapPieces).toBe(0);
    addPieces(p, 3);
    expect(tryAssemble(p, mulberry32(2), at, ports)).toBeNull();
    expect(p.mapPieces).toBe(3);
  });

  it('her hazine yeni bir yadigâr verir, hepsi toplanınca yalnızca altın ve mal', () => {
    const p = createNewPlayer();
    const rng = mulberry32(5);
    for (let i = 0; i < TREASURE_RELICS.length; i++) {
      const { loot, relic } = treasureLoot(p, rng);
      expect(loot.gold).toBeGreaterThan(500);
      expect(p.relics).not.toContain(relic);
      p.relics.push(relic!);
    }
    expect(treasureLoot(p, rng).relic).toBeNull();
    expect(p.relics).not.toContain('sancak');
  });

  it('bozuk kayıt hazinesi yok sayılır', () => {
    expect(normalizeTreasure({ x: 1, z: 2 })).toBeNull();
    expect(normalizeTreasure('x')).toBeNull();
    const t = { x: 1, z: 2, sx: 3, sz: 4, hint: 'a' };
    expect(normalizeTreasure(t)).toEqual(t);
  });
});

describe('yadigâr etkileri', () => {
  it('muska batınca kaybı yarıya indirir, kazan tayfa ücretini azaltır', () => {
    const lose = (relics: ('muska' | 'kazan')[]) => {
      const p = createNewPlayer();
      p.gold = 10_000;
      p.relics = relics;
      return { death: applyDeathPenalty({ ...p, cargo: { ...p.cargo }, stats: { ...p.stats } }).goldLost, wage: payWages(p, 1).paid };
    };
    const plain = lose([]);
    expect(lose(['muska']).death).toBe(Math.round(plain.death * RELIC_FX.deathGold));
    expect(plain.wage).toBeGreaterThan(0);
    expect(lose(['kazan']).wage).toBeLessThan(plain.wage);
    expect(relicMult(['yelken'], 'yelken', 1.05)).toBe(1.05);
    expect(relicMult([], 'yelken', 1.05)).toBe(1);
  });
});
