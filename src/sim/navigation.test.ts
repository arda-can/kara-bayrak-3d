import { describe, expect, it } from 'vitest';
import { ISLAND_BY_ID } from '../data/islands';
import { SHIPS } from '../data/ships';
import type { IslandId, ShipId } from '../data/types';
import { sailRoute, seaRoute } from './navigation';

// Oyuncu şikâyeti (2026-12-15): "Adalarda gemi sıkışıyor, yürümüyor; İzmir tarafları."
// Eski çarpışmada Büyük Kalyon bu yolculukların 10'unda Sakız Boğazı, Sisam, Nakşa önlerinde takılıyordu.
const PAIRS: [IslandId, IslandId][] = [
  ['izmir', 'sakiz'], ['izmir', 'midilli'], ['sakiz', 'midilli'], ['midilli', 'gelibolu'], ['izmir', 'rodos'],
  ['sakiz', 'naksos'], ['naksos', 'rodos'], ['naksos', 'kandiye'], ['gelibolu', 'istanbul'], ['izmir', 'naksos'],
];

describe('Ege adaları arasında seyir', () => {
  for (const id of ['galleon', 'flagship'] as ShipId[]) {
    it(`${SHIPS[id].name} limandan limana takılmadan gider`, () => {
      const stuck: string[] = [];
      PAIRS.forEach(([a, b], i) => {
        const path = seaRoute(ISLAND_BY_ID[a], ISLAND_BY_ID[b], SHIPS[id].width * 0.6 + 4);
        expect(path, `${a}→${b} rota`).not.toBeNull();
        const r = sailRoute(id, path!, i * 1.7);
        if (!r.done || r.stalls.length) stuck.push(`${a}→${b} ${r.stalls.map((s) => s.at).join(',')}`);
      });
      expect(stuck).toEqual([]);
    }, 60000);
  }
});
