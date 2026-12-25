import { describe, expect, it } from 'vitest';
import { ISLANDS, ISLAND_BY_ID, activeIslands } from '../data/islands';
import { GOODS } from '../data/goods';
import { RELICS } from '../data/relics';
import { STORY } from '../data/story';
import type { GoodId, ShipId } from '../data/types';
import { SHIPS } from '../data/ships';
import { coastDist } from '../world/land';
import { createNewPlayer } from './player';
import { portClosed } from './relations';
import { deserialize, serialize } from './save';
import { createMarket } from './economy';
import {
  BOARD_DAYS, MAX_CONTRACTS, STORY_TAG, acceptContract, advanceContracts, advanceStory, canDeliver, contractText, contractTitle, currentChapter, deliver,
  dropContract, goalPort, goalProgress, goalText, normalizeQuestLog, offersFor, type Contract, type QuestEvent,
} from './quests';

const isl = (id: string) => ISLANDS.find((i) => i.id === id)!;
const open = activeIslands();

describe('hikâye verisi', () => {
  it('bölümler tutarlı: benzersiz kimlik, kısa metin, gerçek liman ve pozitif ödül', () => {
    expect(new Set(STORY.map((c) => c.id)).size).toBe(STORY.length);
    for (const c of STORY) {
      expect(c.text.length, c.id).toBeLessThan(260);
      expect(c.reward.gold, c.id).toBeGreaterThan(0);
      const port = goalPort(c.goal);
      if (port) expect(open.some((i) => i.id === port), `${c.id}: ${port}`).toBe(true);
      if (c.goal.kind === 'deliver') expect(open.some((i) => i.prices?.[(c.goal as { good: GoodId }).good] !== undefined)).toBe(true);
      if (c.reward.relic) expect(RELICS[c.reward.relic]).toBeDefined();
    }
  });
});

describe('hikâye ilerlemesi', () => {
  it('baştan sona oynanabilir: her bölüm kendi olayıyla biter', () => {
    const p = createNewPlayer();
    const best = (Object.keys(SHIPS) as ShipId[]).sort((a, b) => SHIPS[b].tier - SHIPS[a].tier)[0];
    let guard = 0;
    while (currentChapter(p.quests) && guard++ < 60) {
      const before = p.quests.chapter;
      const g = currentChapter(p.quests)!.goal;
      const ev: QuestEvent =
        g.kind === 'plunder' ? { type: 'plunder', owner: null }
        : g.kind === 'beat' ? { type: 'sink', owner: g.owners[0] }
        : g.kind === 'bounty' ? { type: 'sink', owner: g.owner, tag: STORY_TAG }
        : g.kind === 'deliver' || g.kind === 'visit' ? { type: 'dock', port: g.port }
        : g.kind === 'silence' ? { type: 'silence', port: g.port }
        : g.kind === 'raid' ? { type: 'raid' }
        : g.kind === 'treasure' ? { type: 'treasure' }
        : g.kind === 'battle' ? { type: 'battleWon' }
        : { type: 'check' };
      if (g.kind === 'deliver') p.cargo[g.good] = g.qty;
      if (g.kind === 'tier') p.shipId = best;
      expect(goalText(p, g, p.quests.count).length).toBeGreaterThan(5);
      const need = 'n' in g ? g.n : 1;
      for (let i = 0; i < need; i++) advanceStory(p, ev);
      expect(p.quests.chapter, currentChapter(p.quests)?.id).toBe(before + 1);
      expect(p.quests.count).toBe(0);
    }
    expect(p.quests.chapter).toBe(STORY.length);
    expect(advanceStory(p, { type: 'plunder', owner: null })).toEqual({ changed: false, completed: null });
  });

  it('erzak bölümü malı ambardan düşer; eksik malla limana girmek bitirmez', () => {
    const p = createNewPlayer();
    p.quests.chapter = STORY.findIndex((c) => c.id === 'erzak');
    p.cargo.wheat = 9;
    expect(advanceStory(p, { type: 'dock', port: 'cerbe' }).completed).toBeNull();
    expect(goalProgress(p, currentChapter(p.quests)!.goal, 0)).toEqual({ have: 9, need: 10 });
    p.cargo.wheat = 12;
    expect(advanceStory(p, { type: 'dock', port: 'cerbe' }).completed?.id).toBe('erzak');
    expect(p.cargo.wheat).toBe(2);
  });

  it('kapalı bir liman hikâyeyi kilitlemez: bölüm başlayınca o tarafla kan davası biter', () => {
    STORY.forEach((c, i) => {
      if (i === 0) return;
      const port = goalPort(c.goal);
      if (!port || c.goal.kind === 'silence' || c.goal.kind === 'bounty') return;
      const p = createNewPlayer();
      for (const k of Object.keys(p.rel) as (keyof typeof p.rel)[]) p.rel[k] = -100;
      if (c.peace) p.rel[c.peace] = 0;
      expect(portClosed(ISLAND_BY_ID[port], p.rel), `${c.id}: ${port}`).toBe(false);
    });
  });
});

describe('liman ilanları', () => {
  it('aynı limanda aynı dönemde hep aynı ilanlar; dönem geçince yenilenir', () => {
    const p = createNewPlayer();
    const a = offersFor(isl('cezayir'), 1, p, open);
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(offersFor(isl('cezayir'), BOARD_DAYS, p, open)).toEqual(a);
    expect(offersFor(isl('cezayir'), BOARD_DAYS + 1, p, open)).not.toEqual(a);
  });

  it('bütün limanlarda ilanlar geçerli: açık varış limanı, denizde aranan gemi, makul ödül', () => {
    const p = createNewPlayer();
    let n = 0;
    for (const i of open) {
      if (i.hidden) continue;
      for (const day of [1, 3, 5]) {
        for (const c of offersFor(i, day, p, open)) {
          n++;
          expect(c.gold, c.id).toBeGreaterThanOrEqual(60);
          expect(c.gold, c.id).toBeLessThan(4000);
          expect(contractTitle(c).length).toBeGreaterThan(4);
          expect(contractText(c, p)).not.toMatch(/undefined|NaN/);
          if (c.kind === 'mail') {
            expect(c.to).not.toBe(i.id);
            expect(portClosed(ISLAND_BY_ID[c.to], p.rel)).toBe(false);
          }
          if (c.kind === 'bounty') expect(coastDist(c.x, c.z)).toBeLessThan(-60);
          if (c.kind === 'supply') expect(GOODS[c.good]).toBeDefined();
        }
      }
    }
    expect(n).toBeGreaterThan(200);
  });

  it('en çok üç görev; alınan ilan tahtadan düşer, bırakılınca geri gelmez', () => {
    const p = createNewPlayer();
    const all = [...offersFor(isl('cezayir'), 1, p, open), ...offersFor(isl('tunus'), 1, p, open)];
    for (const c of all.slice(0, MAX_CONTRACTS)) expect(acceptContract(p, c)).toBeNull();
    expect(acceptContract(p, all[MAX_CONTRACTS])).toBe('full');
    expect(p.quests.track).toBe(all[MAX_CONTRACTS - 1].id);
    dropContract(p, p.quests.track);
    expect(p.quests.track).toBe('story');
    expect(offersFor(isl('cezayir'), 1, p, open).some((c) => c.id === all[0].id)).toBe(false);
    expect(acceptContract(p, all[0])).toBe('taken');
  });

  it('her tür kendi olayıyla biter; tedarik malı düğmeyle teslim edilir', () => {
    const p = createNewPlayer();
    const base = { from: 'cezayir' as const, gold: 100, nam: 3, rel: 2, relWith: null };
    const mail: Contract = { ...base, id: 'm', kind: 'mail', to: 'tunus', what: 'Mektup' };
    const bounty: Contract = { ...base, id: 'b', kind: 'bounty', name: 'X', type: 'corsairGalliot', owner: 'kalabriya', hpMult: 1, x: 0, z: 0 };
    const hunt: Contract = { ...base, id: 'h', kind: 'hunt', owner: 'venice', n: 2, count: 0 };
    for (const c of [mail, bounty, hunt]) acceptContract(p, c);
    expect(p.discovered).toContain('tunus');
    expect(advanceContracts(p, { type: 'dock', port: 'cezayir' }).completed).toEqual([]);
    expect(advanceContracts(p, { type: 'dock', port: 'tunus' }).completed.map((c) => c.id)).toEqual(['m']);
    expect(advanceContracts(p, { type: 'sink', owner: 'kalabriya', tag: null }).completed).toEqual([]);
    expect(advanceContracts(p, { type: 'sink', owner: 'kalabriya', tag: 'b' }).completed.map((c) => c.id)).toEqual(['b']);
    expect(advanceContracts(p, { type: 'plunder', owner: 'venice' })).toEqual({ changed: true, completed: [] });
    expect(advanceContracts(p, { type: 'sink', owner: 'venice' }).completed.map((c) => c.id)).toEqual(['h']);
    expect(p.quests.done).toBe(3);

    const supply: Contract = { ...base, id: 's', kind: 'supply', good: 'timber', qty: 5 };
    acceptContract(p, supply);
    p.cargo.timber = 4;
    expect(canDeliver(p, supply, 'cezayir')).toBe(false);
    p.cargo.timber = 7;
    expect(deliver(p, supply, 'tunus')).toBe(false);
    expect(deliver(p, supply, 'cezayir')).toBe(true);
    expect(p.cargo.timber).toBe(2);
    expect(p.quests.contracts).toEqual([]);
  });
});

describe('kayıt', () => {
  const payload = (player: ReturnType<typeof createNewPlayer>) => ({ player, pos: { x: 0, z: 0, heading: 0 }, timeSec: 10, wind: { dir: 0, target: 0, timer: 5 }, market: createMarket() });

  it('görevlerden önceki kayıt açılır: altın ve gemi durur, hikâye baştan başlar', () => {
    const p = createNewPlayer();
    p.gold = 1_000_000;
    const raw = JSON.parse(serialize(payload(p)));
    delete raw.player.quests;
    delete raw.player.relics;
    delete raw.player.treasure;
    delete raw.player.treasuresFound;
    const s = deserialize(JSON.stringify(raw))!;
    expect(s.player.gold).toBe(1_000_000);
    expect(s.player.quests).toEqual({ chapter: 0, count: 0, seen: -1, contracts: [], taken: [], done: 0, track: 'story' });
    expect(s.player.relics).toEqual([]);
    expect(s.player.treasure).toBeNull();
  });

  it('görev defteri kaydedilip aynen geri okunur; bozuk alanlar ayıklanır', () => {
    const p = createNewPlayer();
    for (const c of offersFor(isl('cezayir'), 1, p, open).slice(0, 3)) acceptContract(p, c);
    p.quests.chapter = 4;
    p.quests.seen = 4;
    p.relics = ['pergel'];
    const s = deserialize(serialize(payload(p)))!;
    expect(s.player.quests).toEqual(p.quests);
    expect(s.player.relics).toEqual(['pergel']);
    const bad = normalizeQuestLog({ chapter: 999, contracts: [{ id: 'x', kind: 'mail' }, null, 5], track: 'yok', taken: [1, 'a'] });
    expect(bad.chapter).toBe(STORY.length);
    expect(bad.contracts).toEqual([]);
    expect(bad.track).toBe('story');
    expect(bad.taken).toEqual(['a']);
  });
});
