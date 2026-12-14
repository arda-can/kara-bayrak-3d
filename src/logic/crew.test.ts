import { describe, expect, it } from 'vitest';
import { AMMO, addSailDamage, crewLoss, crewReloadMult, crewSpeedMult, merchantsFear, namLevel, namThreshold, nextAmmo, recruit, MAX_SAIL_DMG } from './crew';
import { nextState, type FsmInput } from '../ai/enemyFsm';
import { createNewPlayer } from './player';
import { deserialize, serialize } from './save';
import { applyDeathPenalty } from './rules';
import { mulberry32 } from './rng';

describe('mühimmat', () => {
  it('sırayla döner', () => {
    expect(nextAmmo('ball')).toBe('chain');
    expect(nextAmmo('chain')).toBe('grape');
    expect(nextAmmo('grape')).toBe('ball');
  });
  it('zincir ve saçma barut harcar, gülle harcamaz', () => {
    expect(AMMO.ball.powder).toBe(0);
    expect(AMMO.chain.powder).toBeGreaterThan(0);
    expect(AMMO.grape.powder).toBeGreaterThan(0);
  });
  it('saçma gülleden çok adam öldürür, zincir yelkeni daha çok yırtar', () => {
    const rng = mulberry32(1);
    let g = 0, b = 0;
    for (let i = 0; i < 200; i++) {
      g += crewLoss(10, 'grape', 999, rng);
      b += crewLoss(10, 'ball', 999, rng);
    }
    expect(g).toBeGreaterThan(b * 4);
    expect(addSailDamage(0, 10, 'chain')).toBeGreaterThan(addSailDamage(0, 10, 'ball') * 5);
    expect(addSailDamage(0.5, 1000, 'chain')).toBe(MAX_SAIL_DMG);
  });
  it('ölen adam mevcut tayfayı aşmaz', () => {
    expect(crewLoss(1000, 'grape', 3, mulberry32(2))).toBe(3);
  });
});

describe('tayfa', () => {
  it('az tayfa dolumu yavaşlatır, çok az tayfa hızı düşürür', () => {
    expect(crewReloadMult(30, 30)).toBe(1);
    expect(crewReloadMult(18, 30)).toBe(1);
    expect(crewReloadMult(9, 30)).toBeCloseTo(2, 5);
    expect(crewReloadMult(0, 30)).toBeLessThanOrEqual(3.04);
    expect(crewSpeedMult(30, 30)).toBe(1);
    expect(crewSpeedMult(0, 30)).toBeCloseTo(0.55);
  });
  it('adam alma altın ve ranzayla sınırlı', () => {
    const p = { gold: 50, crew: 20 };
    expect(recruit(p, 100, 30, 6)).toEqual({ hired: 8, cost: 48 });
    expect(p).toEqual({ gold: 2, crew: 28 });
    const q = { gold: 1000, crew: 28 };
    expect(recruit(q, 100, 30, 6).hired).toBe(2);
  });
  it('ölünce tayfanın en az yarısı geri gelir', () => {
    const p = createNewPlayer();
    p.crew = 0;
    applyDeathPenalty(p);
    expect(p.crew).toBeGreaterThanOrEqual(Math.ceil(createNewPlayer().crew / 2));
  });
  it('kayıt tayfa, nam ve mühimmatı korur ve düzeltir', () => {
    const p = createNewPlayer();
    p.crew = 5;
    p.nam = 123;
    p.ammo = 'grape';
    const d = deserialize(serialize({ player: p, pos: { x: 0, z: 0, heading: 0 }, timeSec: 0, wind: { dir: 0, target: 0, timer: 5 }, market: { pressure: {}, lastDay: 1 } }))!;
    expect(d.player.crew).toBe(5);
    expect(d.player.nam).toBe(123);
    expect(d.player.ammo).toBe('grape');
    const bad = JSON.parse(serialize({ player: { ...p, crew: 9999, ammo: 'laser' as never }, pos: { x: 0, z: 0, heading: 0 }, timeSec: 0, wind: { dir: 0, target: 0, timer: 5 }, market: { pressure: {}, lastDay: 1 } }));
    const d2 = deserialize(JSON.stringify(bad))!;
    expect(d2.player.crew).toBe(createNewPlayer().crew);
    expect(d2.player.ammo).toBe('ball');
  });
});

describe('nam', () => {
  it('seviye 1-20 arası, eşikler artan', () => {
    expect(namLevel(0)).toBe(1);
    expect(namLevel(1e9)).toBe(20);
    for (let l = 2; l <= 20; l++) expect(namThreshold(l)).toBeGreaterThan(namThreshold(l - 1));
    expect(namLevel(namThreshold(7))).toBe(7);
    expect(namLevel(namThreshold(7) - 1)).toBe(6);
  });
  it('düşük namda tüccar kaçmaz, saldırınca kaçar; yüksek namda görünce kaçar', () => {
    const base: FsmInput = {
      state: 'wander', timeInState: 0, behavior: 'flee', dist: 100, hp: 60, maxHp: 60, crew: 8, maxCrew: 8,
      provoked: false, playerAlive: true, detectRange: 300, loseRange: 600, alertTime: 1,
    };
    expect(merchantsFear(1)).toBe(false);
    expect(nextState({ ...base, fearsPlayer: merchantsFear(1) })).toBe('wander');
    expect(nextState({ ...base, fearsPlayer: false, provoked: true })).toBe('alert');
    expect(nextState({ ...base, fearsPlayer: merchantsFear(10) })).toBe('alert');
    // Silahlı gemiler nam'dan etkilenmez
    expect(nextState({ ...base, behavior: 'hunt', fearsPlayer: false })).toBe('alert');
  });
});
