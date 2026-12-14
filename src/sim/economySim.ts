import { GOODS } from '../data/goods';
/**
 * Ekonomi simülatörü (Three.js'ten bağımsız). Gerçek mantık modüllerini (pazar, ganimet, tersane,
 * ölüm cezası) kullanır; ölçülmemiş savaş/ölüm/arama süreleri `Assumptions` ile aralık olarak verilir.
 * Tarayıcı botu (e2e/bot.mjs) bu varsayımları gerçek oynanışla karşılaştırır.
 */
import { CONFIG } from '../data/config';
import { ENEMIES } from '../data/enemies';
import { GOOD_IDS } from '../data/goods';
import { ISLAND_BY_ID, activeIslands, type IslandDef } from '../data/islands';
import { SHIPS, SHIP_ORDER } from '../data/ships';
import type { GoodId, ShipId, UpgradeId } from '../data/types';
import { UPGRADE_IDS } from '../data/upgrades';
import { advanceMarket, buyGoods, buyPrice, cargoUsed, createMarket, sellGoods, sellPrice } from '../logic/economy';
import { generateLoot, takeLoot } from '../logic/loot';
import { dist } from '../logic/mathx';
import { createNewPlayer, emptyCargo } from '../logic/player';
import { mulberry32, pickWeighted, type Rng } from '../logic/rng';
import { applyDeathPenalty, dayOf } from '../logic/rules';
import { buyShip, shipOffers } from '../logic/shipyard';
import { buyUpgrade, computeStats, repair, upgradeCost } from '../logic/upgrades';

export type Strategy = 'trader' | 'raider' | 'mixed';

/** Ölçülmemiş (veya tahmini) oynanış varsayımları. Her paket kötümser / merkez / iyimser bir aralık noktasıdır. */
export interface Assumptions {
  /** Yağmalanacak gemiyi bulup yanaşma süresi (sn). */
  findSec: number;
  /** Bir salvodaki güllelerin isabet oranı. */
  hitRate: number;
  /** Düşman gülleleri oyuncuya isabet oranı (silahlı tüccar karşılık verirken). */
  enemyHitRate: number;
  /** Yağma başına temel ölüm olasılığı (silahlı hedefte; silahsızda çok düşük). */
  deathPerRaid: number;
  /** Savaş dışı hasar (seyir, çarpışma, rastgele) yağma başına azami canın oranı. */
  incidentalDamageFrac: number;
  /** Ortalama rüzgâr çarpanı (oyuncu rotayı rüzgâra göre seçebildiği için tek yönlü ortalamadan yüksek). */
  windAvg: number;
  /** Limana yanaşma ve menü işlemi (sn). */
  dockSec: number;
  /** Ölümden sonra yeniden doğma + geri dönüş (sn). */
  respawnSec: number;
  /** Yağmacının gezindiği bölgenin liman merkezine uzaklığı (birim). */
  patrolRadius: number;
  /** Ticaret seferinde yağma karşılaşma sıklığı (dakikada, karma strateji). */
  encounterPerMin: number;
}

export const BUNDLES: Record<'pessimistic' | 'central' | 'optimistic', Assumptions> = {
  pessimistic: { findSec: 120, hitRate: 0.35, enemyHitRate: 0.6, deathPerRaid: 0.06, incidentalDamageFrac: 0.15, windAvg: 0.7, dockSec: 20, respawnSec: 70, patrolRadius: 1200, encounterPerMin: 0.15 },
  central: { findSec: 60, hitRate: 0.55, enemyHitRate: 0.4, deathPerRaid: 0.02, incidentalDamageFrac: 0.08, windAvg: 0.8, dockSec: 12, respawnSec: 45, patrolRadius: 800, encounterPerMin: 0.3 },
  optimistic: { findSec: 25, hitRate: 0.8, enemyHitRate: 0.25, deathPerRaid: 0.005, incidentalDamageFrac: 0.03, windAvg: 0.88, dockSec: 8, respawnSec: 30, patrolRadius: 500, encounterPerMin: 0.5 },
};

/** Tarayıcı botunun ölçtüğü yavaş döngüye yakın (arama+kovalama ~14 dk/başarılı yağma): insan için ALT SINIR duyarlılık senaryosu. */
export const BOT_LIKE: Assumptions = { ...BUNDLES.pessimistic, findSec: 700 };

/** Gemi politikası: hangi gemiler hangi sırayla alınır; geliştirme alınır mı. */
export interface Policy {
  name: string;
  ships: ShipId[];
  /** 'cheap': bir sonraki geminin net bedelinin %8'ini geçmeyen geliştirmeler alınır (gemi değişince silinir). */
  upgrades: 'none' | 'cheap';
}

export const POLICIES: Policy[] = [
  { name: 'sırayla (hepsi)', ships: ['brigantine', 'frigate', 'galleon', 'manowar', 'flagship'], upgrades: 'none' },
  { name: 'sırayla + ucuz geliştirme', ships: ['brigantine', 'frigate', 'galleon', 'manowar', 'flagship'], upgrades: 'cheap' },
  { name: 'atlayarak (Brigantin, Kalyon, Amiral)', ships: ['brigantine', 'galleon', 'flagship'], upgrades: 'none' },
  { name: 'atlayarak (Fırkateyn, Hat Gemisi)', ships: ['frigate', 'manowar'], upgrades: 'none' },
];

export interface SimOptions {
  strategy: Strategy;
  policy: Policy;
  assumptions: Assumptions;
  seed: number;
  /** Üst süre (dakika). */
  maxMinutes?: number;
}

export interface SimResult {
  strategy: Strategy;
  policy: string;
  seed: number;
  minutes: number;
  /** Her gemiye ulaşma süresi (dakika); ulaşılamadıysa yok. */
  shipMinutes: Partial<Record<ShipId, number>>;
  finalShip: ShipId;
  /** Net kazanç: yağma altını + satış gelirleri - ticaret alış maliyeti (onarım, geliştirme, gemi ve ölüm kaybı ayrı). */
  income: number;
  repairs: number;
  upgradesSpent: number;
  shipSpend: number;
  deathLoss: number;
  deaths: number;
  raids: number;
  trips: number;
  goldPerMin: number;
  /** Gemi basamağı başına gelir hızı (altın/dk) ve basamakta geçen süre (dk). */
  tierRates: Partial<Record<ShipId, { goldPerMin: number; minutes: number }>>;
}

const KIZIL = ISLAND_BY_ID.cezayir;
const marketIslands = (): IslandDef[] => activeIslands().filter((i) => i.services.market && i.prices);

export function simulate(opts: SimOptions): SimResult {
  const a = opts.assumptions;
  const rng: Rng = mulberry32(opts.seed * 7919 + 13);
  const player = createNewPlayer();
  const market = createMarket(1);
  const islands = marketIslands();
  const maxSec = (opts.maxMinutes ?? 600) * 60;

  let t = 0;
  let here: IslandDef = KIZIL;
  const res: SimResult = {
    strategy: opts.strategy, policy: opts.policy.name, seed: opts.seed, minutes: 0, shipMinutes: { sloop: 0 }, finalShip: 'sloop',
    income: 0, repairs: 0, upgradesSpent: 0, shipSpend: 0, deathLoss: 0, deaths: 0, raids: 0, trips: 0, goldPerMin: 0, tierRates: {},
  };
  let tierStartT = 0;
  let tierStartIncome = 0;
  let queue = [...opts.policy.ships];

  const day = () => dayOf(t);
  const advance = (sec: number) => {
    t += sec;
    advanceMarket(market, day());
  };
  const stats = () => computeStats(player.shipId, player.upgrades);
  const speed = () => stats().maxSpeed * a.windAvg;
  const travelSec = (from: IslandDef, to: IslandDef) => dist(from.x, from.z, to.x, to.z) / speed() + a.dockSec;

  /** Mevcut gemideki tüm malları bu adada sat. Dönüş: kazanç. */
  const sellAll = (isl: IslandDef): number => {
    let total = 0;
    for (const g of GOOD_IDS) {
      const n = player.cargo[g];
      if (n <= 0) continue;
      // Bu limanda alınmayan malı (yaklaşık) en yakın alıcıya sat
      const buyer = isl.prices?.[g] !== undefined ? isl
        : islands.filter((i) => i.prices![g] !== undefined).sort((x, y) => dist(isl.x, isl.z, x.x, x.z) - dist(isl.x, isl.z, y.x, y.z))[0];
      if (buyer) total += sellGoods(player, market, buyer, g, n, day()).total;
    }
    res.income += total;
    return total;
  };

  const doRepair = (isl: IslandDef) => {
    const r = repair(player, isl);
    res.repairs += r.cost;
  };

  /** Geliştirme politikası ve gemi satın alma. Kızıl Liman'da (veya satıcı adaya gidilerek) yapılır. */
  const shopping = () => {
    // Geliştirme (yalnızca 'cheap'): bir sonraki gemi pahalıysa küçük geliştirmeler
    if (opts.policy.upgrades === 'cheap' && queue.length > 0) {
      const next = SHIPS[queue[0]];
      const limit = Math.max(0, next.price - Math.floor(SHIPS[player.shipId].price * 0.5)) * 0.08;
      const order: UpgradeId[] = ['cargo', 'cannons', 'hull', 'sails', 'gunCrew', 'rudder'];
      for (const id of order.filter((u) => UPGRADE_IDS.includes(u))) {
        while (player.upgrades[id] < 3) {
          const cost = upgradeCost(id, player.upgrades[id], player.shipId);
          if (cost > limit || cost > player.gold) break;
          const r = buyUpgrade(player, id, KIZIL);
          if (!r.ok) break;
          res.upgradesSpent += r.cost;
        }
      }
    }
    while (queue.length > 0) {
      const id = queue[0];
      const seller = (['cezayir', 'istanbul'] as const).map((k) => ISLAND_BY_ID[k]).find((i) => i.services.shipSales?.includes(id));
      if (!seller) { queue.shift(); continue; }
      const offer = shipOffers(player, seller).find((o) => o.id === id);
      if (!offer || !offer.ok) break;
      // Satıcı adaya gidiş-dönüş
      const detour = seller === here ? 0 : travelSec(here, seller) + travelSec(seller, KIZIL);
      if (t + detour > maxSec) break;
      advance(detour);
      const before = player.gold;
      buyShip(player, id, seller);
      res.shipSpend += before - player.gold;
      queue.shift();
      const r = res;
      // Basamak istatistiği
      const prev = res.finalShip;
      r.tierRates[prev] = { goldPerMin: (res.income - tierStartIncome) / Math.max(1 / 60, (t - tierStartT) / 60), minutes: (t - tierStartT) / 60 };
      tierStartT = t;
      tierStartIncome = res.income;
      r.finalShip = id;
      r.shipMinutes[id] = t / 60;
      here = KIZIL;
    }
  };

  // ---- Yağma ----
  const dangerOf = (def: (typeof ENEMIES)[keyof typeof ENEMIES]) => (def.damage > 0 ? 1 : 0.15);
  const raid = (): void => {
    const s = stats();
    const pool = Object.values(ENEMIES).filter((d) => d.faction === 'merchant' && d.phase <= CONFIG.phase);
    const dmgPerSalvo = s.cannonsPerSide * CONFIG.combat.baseDamage * s.damageMult * a.hitRate;
    const fightOf = (d: (typeof pool)[number]) => (Math.max(1, Math.ceil((d.hp * (1 - CONFIG.surrender.hpFrac)) / dmgPerSalvo)) - 1) * s.reloadSec + 10;
    const incomingOf = (d: (typeof pool)[number]) => (d.damage > 0 ? (fightOf(d) / d.reloadSec) * d.cannonsPerSide * d.damage * a.enemyHitRate : 0);
    // Akıllı oyuncu, gemisini yok edecek kadar tehlikeli (beklenen hasar > canın yarısı) hedefe saldırmaz
    const safe = pool.filter((d) => incomingOf(d) <= 0.5 * s.maxHp);
    const prey = pickWeighted(rng, safe.length > 0 ? safe : [...pool].sort((x, y) => incomingOf(x) - incomingOf(y)).slice(0, 1), (d) => d.spawnWeight);
    const fightSec = fightOf(prey);
    const sec = a.findSec * (0.5 + rng()) + fightSec + 6;
    advance(sec);
    // Hasar: silahlı hedef karşılık verir + savaş dışı kayıp
    const incoming = incomingOf(prey);
    const lost = incoming + a.incidentalDamageFrac * s.maxHp * rng();
    player.hp = Math.max(0, player.hp - lost);
    res.raids++;
    const tier = SHIP_ORDER.indexOf(player.shipId);
    const pDeath = (a.deathPerRaid * dangerOf(prey)) / (1 + 0.5 * tier);
    if (player.hp <= 0 || rng() < pDeath) {
      const pen = applyDeathPenalty(player);
      res.deathLoss += pen.goldLost;
      res.deaths++;
      advance(a.respawnSec);
      here = KIZIL;
      return;
    }
    const loot = generateLoot(prey, rng);
    const taken = takeLoot(player, loot, s.cargo);
    res.income += taken.gold;
  };

  const sellTrip = () => {
    advance((2 * a.patrolRadius) / speed() + a.dockSec);
    here = KIZIL;
    sellAll(KIZIL);
    doRepair(KIZIL);
  };

  // ---- Ticaret ----
  const planTrade = (fill: number) => {
    const cap = Math.floor(stats().cargo * fill);
    let best: { dest: IslandDef; good: GoodId; rate: number } | null = null;
    for (const dest of islands) {
      if (dest === here) continue;
      const sec = travelSec(here, dest);
      for (const good of GOOD_IDS) {
        // Hızlı ön eleme: birim başına kâr yoksa pahalı kopyalamaya gerek yok
        const bp = buyPrice(here, good, day(), market);
        const sp = sellPrice(dest, good, dayOf(t + sec), market);
        if (bp === null || sp === null || sp <= bp) continue;
        const p = { ...player, cargo: emptyCargo() };
        const m = structuredClone(market);
        const b = buyGoods(p, m, here, good, cap, day(), cap);
        if (!b.ok) continue;
        const s = sellGoods(p, m, dest, good, b.qty, dayOf(t + sec));
        const profit = p.gold - player.gold;
        const rate = profit / sec;
        if (profit > 0 && (!best || rate > best.rate)) best = { dest, good, rate };
      }
    }
    return best;
  };

  const tradeTrip = (fill: number, withRaids: boolean) => {
    // Başlamadan: elde kalan malı sat, onar
    sellAll(here);
    doRepair(here);
    const plan = planTrade(fill);
    if (!plan) {
      // Kârlı rota yok: en yakın pazara git
      const next = islands.filter((i) => i !== here).sort((x, y) => dist(here.x, here.z, x.x, x.z) - dist(here.x, here.z, y.x, y.z))[0];
      advance(travelSec(here, next));
      here = next;
      return;
    }
    const cap = Math.floor(stats().cargo * fill);
    const bought = buyGoods(player, market, here, plan.good, cap, day(), stats().cargo);
    res.income -= bought.total; // net kâr: alış maliyeti düşülür
    const sec = travelSec(here, plan.dest);
    advance(sec);
    if (withRaids) {
      const n = Math.floor(a.encounterPerMin * (sec / 60) + rng());
      for (let i = 0; i < n; i++) raid();
    }
    here = plan.dest;
    sellAll(here);
    doRepair(here);
    res.trips++;
  };

  // ---- Ana döngü ----
  let guard = 0;
  while (t < maxSec && guard++ < 200000) {
    const gold0 = player.gold;
    void gold0;
    if (opts.strategy === 'trader') tradeTrip(1, false);
    else if (opts.strategy === 'mixed' && player.gold >= 300) tradeTrip(0.6, true);
    else {
      // Yağmacı (veya sermayesi kalmayan karma oyuncu): ambar %75 dolana kadar yağma, sonra sat
      let n = 0;
      while (cargoUsed(player.cargo) < stats().cargo * 0.75 && n++ < 60 && t < maxSec && player.hp > 0) raid();
      sellTrip();
    }
    // Alışveriş yalnızca Kızıl Liman'da (veya oraya dönülerek) yapılır
    shopping();
    if (queue.length === 0 && opts.policy.ships.length > 0 && res.finalShip === opts.policy.ships[opts.policy.ships.length - 1]) break;
  }

  res.minutes = t / 60;
  res.goldPerMin = res.income / Math.max(1 / 60, res.minutes);
  const last = res.finalShip;
  res.tierRates[last] = { goldPerMin: (res.income - tierStartIncome) / Math.max(1 / 60, (t - tierStartT) / 60), minutes: (t - tierStartT) / 60 };
  return res;
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

/** Tek bir yağma döngüsünün beklenen değerleri (hata ayıklama ve botla karşılaştırma için). */
export function expectedRaid(shipId: ShipId, a: Assumptions): { cycleSec: number; fightSec: number; lootValue: number; valuePerMin: number; incomingHp: number } {
  const s = computeStats(shipId, createNewPlayer().upgrades);
  const pool = Object.values(ENEMIES).filter((d) => d.faction === 'merchant' && d.phase <= CONFIG.phase);
  const dmgPerSalvo = s.cannonsPerSide * CONFIG.combat.baseDamage * s.damageMult * a.hitRate;
  const fightOf = (d: (typeof pool)[number]) => (Math.max(1, Math.ceil((d.hp * (1 - CONFIG.surrender.hpFrac)) / dmgPerSalvo)) - 1) * s.reloadSec + 10;
  const incomingOf = (d: (typeof pool)[number]) => (d.damage > 0 ? (fightOf(d) / d.reloadSec) * d.cannonsPerSide * d.damage * a.enemyHitRate : 0);
  const safe = pool.filter((d) => incomingOf(d) <= 0.5 * s.maxHp);
  const use = safe.length > 0 ? safe : pool;
  const wsum = use.reduce((x, d) => x + d.spawnWeight, 0);
  let fight = 0, loot = 0, inc = 0;
  for (const d of use) {
    const w = d.spawnWeight / wsum;
    fight += w * fightOf(d);
    inc += w * incomingOf(d);
    const prices = ISLAND_BY_ID.cezayir.prices!;
    let v = (d.loot.gold[0] + d.loot.gold[1]) / 2;
    for (const e of d.loot.goods) v += e.chance * ((e.min + e.max) / 2) * (prices[e.good] ?? GOODS[e.good].basePrice) * CONFIG.economy.sellSpread;
    loot += w * v;
  }
  const cycleSec = a.findSec + fight + 6;
  return { cycleSec, fightSec: fight, lootValue: loot, valuePerMin: (loot / cycleSec) * 60, incomingHp: inc };
}
