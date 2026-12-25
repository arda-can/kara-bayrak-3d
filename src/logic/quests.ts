import { ENEMIES } from '../data/enemies';
import { GROUPS, GROUP_IDS, STATES, enemiesOf, isState, ownerAdj, type GroupId, type OwnerId } from '../data/factions';
import { GOODS } from '../data/goods';
import { ISLAND_BY_ID, type IslandDef } from '../data/islands';
import { SHIPS } from '../data/ships';
import { STORY, type Chapter, type Goal, type Reward } from '../data/story';
import type { EnemyTypeId, GoodId, IslandId } from '../data/types';
import { coastDist } from '../world/land';
import { namLevel } from './crew';
import { dist } from './mathx';
import type { PlayerState } from './player';
import { change, navyHunts, portClosed, portOwner } from './relations';
import { hashString, mulberry32, pick, pickWeighted, randInt, randRange, type Rng } from './rng';

/** Hikâye ilerlemesi ve liman ilanları (görevler). Three.js'ten bağımsızdır, test edilir. */

// ---------------------------------------------------------------- türler

interface ContractBase {
  id: string;
  /** İlanın asıldığı liman. */
  from: IslandId;
  gold: number;
  nam: number;
  /** İlişki kazancı ilanı veren tarafla. */
  relWith: OwnerId | null;
  rel: number;
}
export type Contract = ContractBase &
  (
    | { kind: 'mail'; to: IslandId; what: string }
    | { kind: 'supply'; good: GoodId; qty: number }
    | { kind: 'bounty'; name: string; type: EnemyTypeId; owner: OwnerId; hpMult: number; x: number; z: number }
    | { kind: 'hunt'; owner: OwnerId; n: number; count: number }
  );

export interface QuestLog {
  /** Şu anki bölüm; STORY.length = hikâye bitti. */
  chapter: number;
  /** Bölümdeki sayaç (kaç gemi yağmalandı gibi). */
  count: number;
  /** Mektubu gösterilen son bölüm (-1: hiçbiri). */
  seen: number;
  contracts: Contract[];
  /** Alınmış ilanların kimlikleri (aynı ilan iki kez alınmasın). */
  taken: string[];
  /** Tamamlanan ilan sayısı. */
  done: number;
  /** Ekranda izlenen hedef: 'story', 'treasure' ya da ilan kimliği. */
  track: string;
}

export const MAX_CONTRACTS = 3;
/** İlan tahtası bu kadar günde bir yenilenir. */
export const BOARD_DAYS = 2;
const TAKEN_KEEP = 30;

export function newQuestLog(): QuestLog {
  return { chapter: 0, count: 0, seen: -1, contracts: [], taken: [], done: 0, track: 'story' };
}

/** Oyunda olup biten, görevleri ilerletebilecek olay. */
export type QuestEvent =
  | { type: 'plunder' | 'sink'; owner: OwnerId | null; tag?: string | null }
  | { type: 'dock'; port: IslandId }
  | { type: 'raid' }
  | { type: 'silence'; port: IslandId }
  | { type: 'treasure' }
  | { type: 'battleWon' }
  /** Sahip olunanlara bakılır (gemi kademesi). */
  | { type: 'check' };

/** Hikâye hedefi gemilerin etiketi (ilanlarda ilan kimliği kullanılır). */
export const STORY_TAG = 'story';

// ---------------------------------------------------------------- hikâye

export function currentChapter(q: QuestLog): Chapter | null {
  return STORY[q.chapter] ?? null;
}

/** Hedefin kaçta kaçı bitti (sayılabilen hedeflerde). */
export function goalProgress(p: PlayerState, goal: Goal, count: number): { have: number; need: number } {
  switch (goal.kind) {
    case 'plunder':
    case 'beat':
    case 'raid':
    case 'treasure':
      return { have: Math.min(count, goal.n), need: goal.n };
    case 'deliver':
      return { have: Math.min(p.cargo[goal.good], goal.qty), need: goal.qty };
    case 'tier':
      return { have: SHIPS[p.shipId].tier >= goal.tier ? 1 : 0, need: 1 };
    default:
      return { have: 0, need: 1 };
  }
}

export function goalText(p: PlayerState, goal: Goal, count: number): string {
  const { have, need } = goalProgress(p, goal, count);
  const portName = (id: IslandId) => ISLAND_BY_ID[id].name;
  switch (goal.kind) {
    case 'plunder':
      return need > 1 ? `Gemi yağmala (${have}/${need})` : 'Bir gemiyi teslim al ve yağmala';
    case 'beat':
      return `${goal.label} yağmala ya da batır (${have}/${need})`;
    case 'deliver':
      return have >= need ? `${GOODS[goal.good].name} hazır: ${portName(goal.port)} limanına gir` : `${goal.qty} ${GOODS[goal.good].name} al (${have}/${need}), ${portName(goal.port)} limanına götür`;
    case 'visit':
      return `${portName(goal.port)} limanına gir`;
    case 'bounty':
      return `${goal.name}: ${portName(goal.near)} açıklarında bul`;
    case 'raid':
      return 'Düşman bir kasabaya asker çıkar ve yağmala';
    case 'silence':
      return `${portName(goal.port)} kalesini toplarla sustur`;
    case 'tier':
      return `${goal.tier}. kademe ya da daha büyük bir gemi al`;
    case 'treasure':
      return 'Haritadaki hazineyi bul ve kaz';
    case 'battle':
      return `${portName(goal.port)} önünde muharebeye katıl`;
  }
}

/** Olay bu bölümü ilerletti mi, bitirdi mi? Teslim edilen mal ambardan düşer. */
export function advanceStory(p: PlayerState, ev: QuestEvent): { changed: boolean; completed: Chapter | null } {
  const q = p.quests;
  const ch = currentChapter(q);
  if (!ch) return { changed: false, completed: null };
  const g = ch.goal;
  let changed = false;
  let done = false;
  const bump = (n: number) => {
    q.count++;
    changed = true;
    done = q.count >= n;
  };
  switch (g.kind) {
    case 'plunder':
      if (ev.type === 'plunder') bump(g.n);
      break;
    case 'beat':
      if ((ev.type === 'plunder' || ev.type === 'sink') && ev.owner && g.owners.includes(ev.owner)) bump(g.n);
      break;
    case 'deliver':
      if (ev.type === 'dock' && ev.port === g.port && p.cargo[g.good] >= g.qty) {
        p.cargo[g.good] -= g.qty;
        done = true;
      }
      break;
    case 'visit':
      done = ev.type === 'dock' && ev.port === g.port;
      break;
    case 'bounty':
      done = (ev.type === 'plunder' || ev.type === 'sink') && ev.tag === STORY_TAG;
      break;
    case 'raid':
      if (ev.type === 'raid') bump(g.n);
      break;
    case 'silence':
      done = ev.type === 'silence' && ev.port === g.port;
      break;
    case 'tier':
      // Gemi almak bir olay değil: her olayda sahip olunan gemiye bakılır
      done = SHIPS[p.shipId].tier >= g.tier;
      break;
    case 'treasure':
      if (ev.type === 'treasure') bump(g.n);
      break;
    case 'battle':
      done = ev.type === 'battleWon';
      break;
  }
  if (!done) return { changed, completed: null };
  q.chapter++;
  q.count = 0;
  const next = currentChapter(q);
  if (next?.peace && p.rel[next.peace] < 0) p.rel[next.peace] = 0;
  return { changed: true, completed: ch };
}

/** Bölüm hedefinin haritadaki limanı (varsa): bölüm başlayınca haritaya işlenir. */
export function goalPort(goal: Goal): IslandId | null {
  switch (goal.kind) {
    case 'deliver':
    case 'visit':
    case 'silence':
    case 'battle':
      return goal.port;
    case 'bounty':
      return goal.near;
    default:
      return null;
  }
}

// ---------------------------------------------------------------- ilanlar

const MAIL = [
  'Mühürlü bir mektup', 'Tüccar defterleri', 'Esir mübadele senedi', 'Bir düğün davetiyesi',
  'Kadıya yazılmış bir dilekçe', 'Sigorta poliçesi', 'Borç senedi', 'Liman harcı makbuzları',
];
const BOUNTY_NAMES = [
  'Tek Kulak Marko', 'Kızıl Stefano', 'Çolak Yorgo', 'Kara Pietro', 'Deli Zvonimir', 'Sessiz Matteo',
  'Yanık Lazar', 'Kurşun Diego', 'Gümüş Diş Niko', 'Uğursuz Vito', 'Topal Andrija', 'Fırtına Bruno',
];

function nearestAggressive(isl: IslandDef, joined: GroupId | null): GroupId {
  let best: GroupId = 'kalabriya';
  let bd = Infinity;
  for (const g of GROUP_IDS) {
    if (!GROUPS[g].aggressive || g === joined) continue;
    const h = ISLAND_BY_ID[GROUPS[g].home];
    const d = dist(h.x, h.z, isl.x, isl.z);
    if (d < bd) {
      bd = d;
      best = g;
    }
  }
  return best;
}

/** Limanın çevresinde, açık denizde bir nokta. */
export function seaSpotNear(rng: Rng, isl: { x: number; z: number }, min: number, max: number): { x: number; z: number } | null {
  for (let i = 0; i < 80; i++) {
    const a = randRange(rng, 0, Math.PI * 2);
    const r = randRange(rng, min, max);
    const x = isl.x + Math.sin(a) * r;
    const z = isl.z + Math.cos(a) * r;
    if (coastDist(x, z) < -90) return { x, z };
  }
  return null;
}

/** Hedefin adından namına göre gemi: yeni oyuncuya kalyata, namlı reise brigantin. */
function bountyShip(lv: number): { type: EnemyTypeId; hpMult: number } {
  if (lv <= 3) return { type: 'corsairGalliot', hpMult: 0.9 };
  if (lv <= 7) return { type: 'corsairPolaka', hpMult: 1 + lv * 0.03 };
  return { type: 'rivalPirate', hpMult: 1.2 + (lv - 7) * 0.12 };
}

/**
 * Limanın ilan tahtası: aynı limanda aynı günlerde hep aynı ilanlar (tohum = liman + dönem).
 * Alınmış ilanlar listeden düşer. Kapalı ya da düşman limanlara iş verilmez.
 */
export function offersFor(isl: IslandDef, day: number, p: PlayerState, islands: readonly IslandDef[]): Contract[] {
  const period = Math.floor((Math.max(1, day) - 1) / BOARD_DAYS);
  const seed = `${isl.id}|${period}`;
  const rng = mulberry32(hashString(seed));
  const owner = portOwner(isl);
  const lv = namLevel(p.nam);
  const out: Contract[] = [];
  const base = (k: string): Omit<ContractBase, 'gold' | 'nam' | 'rel'> => ({ id: `${seed}|${k}`, from: isl.id, relWith: owner });

  // Mektup: kapısı açık bir limana
  const dests = islands.filter((i) => {
    if (i.id === isl.id || i.hidden || portClosed(i, p.rel)) return false;
    const o = portOwner(i);
    if (o && navyHunts(p.rel, o) && !i.safeHarbor) return false;
    const d = dist(i.x, i.z, isl.x, isl.z);
    return d > 1100 && d < 9000;
  });
  if (dests.length) {
    const to = pick(rng, dests);
    const d = dist(to.x, to.z, isl.x, isl.z);
    out.push({ ...base('mail'), kind: 'mail', to: to.id, what: pick(rng, MAIL), gold: Math.round((60 + d * 0.018) / 5) * 5, nam: 3, rel: 2 });
  }

  // Tedarik: limanın aradığı (pahalı) bir mal
  const wanted = isl.prices ? (Object.entries(isl.prices) as [GoodId, number][]).filter(([g, pr]) => pr > GOODS[g].basePrice * 1.2) : [];
  if (wanted.length) {
    const [good, price] = pick(rng, wanted);
    const qty = GOODS[good].basePrice >= 60 ? randInt(rng, 4, 8) : randInt(rng, 8, 15);
    out.push({ ...base('supply'), kind: 'supply', good, qty, gold: Math.round((qty * price * 1.3) / 5) * 5, nam: 4, rel: 4 });
  }

  // Kelle avı: yakın sularda adı çıkmış bir korsan
  const spot = seaSpotNear(rng, isl, 900, 2300);
  if (spot) {
    const s = bountyShip(lv);
    const name = pick(rng, BOUNTY_NAMES);
    out.push({
      ...base('bounty'), kind: 'bounty', name, type: s.type, owner: nearestAggressive(isl, p.group), hpMult: s.hpMult, ...spot,
      gold: Math.round((180 + ENEMIES[s.type].hp * s.hpMult * 1.6) / 10) * 10, nam: 12, rel: 4,
    });
  }

  // Akıncı izni: limanın sahibinin savaştığı devletin gemileri
  const foes = owner && isState(owner) ? enemiesOf(owner) : owner && GROUPS[owner as GroupId]?.patron ? enemiesOf(GROUPS[owner as GroupId].patron!) : [];
  const targets = foes.filter((f) => STATES[f].trade > 0.3);
  if (targets.length) {
    const foe = pickWeighted(rng, targets, (s) => STATES[s].trade);
    const n = randInt(rng, 2, 3);
    out.push({ ...base('hunt'), kind: 'hunt', owner: foe, n, count: 0, gold: n * (180 + 15 * lv), nam: 6 * n, rel: 7 });
  }

  return out.filter((c) => !p.quests.taken.includes(c.id));
}

/** Tarafın ek almış hâli gerekmesin diye ilan metinleri sıfatla kurulur ("Venedik gemisi"). */
export function contractTitle(c: Contract): string {
  switch (c.kind) {
    case 'mail':
      return `Emanet: ${ISLAND_BY_ID[c.to].name}`;
    case 'supply':
      return `${c.qty} ${GOODS[c.good].name} aranıyor`;
    case 'bounty':
      return `Kelle avı: ${c.name}`;
    case 'hunt':
      return `Akıncı izni: ${ownerAdj(c.owner)} gemileri`;
  }
}

export function contractText(c: Contract, p: PlayerState): string {
  const from = ISLAND_BY_ID[c.from].name;
  switch (c.kind) {
    case 'mail':
      return `${c.what}: ${ISLAND_BY_ID[c.to].name} limanına götür`;
    case 'supply':
      return `${from} limanına ${c.qty} ${GOODS[c.good].name} getir (ambarda ${Math.min(c.qty, p.cargo[c.good])}/${c.qty})`;
    case 'bounty':
      return `${from} açıklarında geziyor: batır ya da teslim al`;
    case 'hunt':
      return `${ownerAdj(c.owner)} gemisi yağmala ya da batır (${c.count}/${c.n})`;
  }
}

export type AcceptFail = 'full' | 'taken';

export function acceptContract(p: PlayerState, c: Contract): AcceptFail | null {
  const q = p.quests;
  if (q.taken.includes(c.id)) return 'taken';
  if (q.contracts.length >= MAX_CONTRACTS) return 'full';
  q.contracts.push({ ...c });
  q.taken.push(c.id);
  if (q.taken.length > TAKEN_KEEP) q.taken.splice(0, q.taken.length - TAKEN_KEEP);
  q.track = c.id;
  // Gidilecek liman haritaya işlenir ki haritadan seyredilebilsin
  if (c.kind === 'mail' && !p.discovered.includes(c.to)) p.discovered.push(c.to);
  return null;
}

/** İlanı bırak: ceza yok, ama aynı ilan geri gelmez. */
export function dropContract(p: PlayerState, id: string): void {
  const q = p.quests;
  q.contracts = q.contracts.filter((c) => c.id !== id);
  if (q.track === id) q.track = 'story';
}

/** Tedarik malı bu limanda teslim edilebilir mi? */
export function canDeliver(p: PlayerState, c: Contract, port: IslandId): boolean {
  return c.kind === 'supply' && c.from === port && p.cargo[c.good] >= c.qty;
}

/** Tedarik ilanını teslim et (oyuncu düğmeye basınca). */
export function deliver(p: PlayerState, c: Contract, port: IslandId): boolean {
  if (c.kind !== 'supply' || !canDeliver(p, c, port)) return false;
  p.cargo[c.good] -= c.qty;
  finish(p, c.id);
  return true;
}

function finish(p: PlayerState, id: string): void {
  dropContract(p, id);
  p.quests.done++;
}

/** Olayın ilerlettiği ilanlar; bitenler listeden düşer ve döner. */
export function advanceContracts(p: PlayerState, ev: QuestEvent): { changed: boolean; completed: Contract[] } {
  const completed: Contract[] = [];
  let changed = false;
  for (const c of [...p.quests.contracts]) {
    let done = false;
    if (c.kind === 'mail') done = ev.type === 'dock' && ev.port === c.to;
    else if (c.kind === 'bounty') done = (ev.type === 'plunder' || ev.type === 'sink') && ev.tag === c.id;
    else if (c.kind === 'hunt' && (ev.type === 'plunder' || ev.type === 'sink') && ev.owner === c.owner) {
      c.count++;
      changed = true;
      done = c.count >= c.n;
    }
    if (done) {
      finish(p, c.id);
      completed.push(c);
      changed = true;
    }
  }
  return { changed, completed };
}

/** Ödülün ilişki ve harita parçası kısmını uygular (altın ve namı oyun ekler, bildirimleriyle). */
export function applyRewardState(p: PlayerState, r: Reward): void {
  for (const [id, v] of Object.entries(r.rel ?? {}) as [OwnerId, number][]) change(p.rel, id, v);
  if (r.relic && !p.relics.includes(r.relic)) p.relics.push(r.relic);
}

// ---------------------------------------------------------------- kayıt

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validContract(c: any): c is Contract {
  if (!c || typeof c.id !== 'string' || !ISLAND_BY_ID[c.from as IslandId] || !num(c.gold) || !num(c.nam) || !num(c.rel)) return false;
  const owner = (o: unknown) => typeof o === 'string' && (o in STATES || o in GROUPS);
  if (c.relWith !== null && !owner(c.relWith)) return false;
  switch (c.kind) {
    case 'mail':
      return !!ISLAND_BY_ID[c.to as IslandId] && typeof c.what === 'string';
    case 'supply':
      return c.good in GOODS && num(c.qty) && c.qty > 0;
    case 'bounty':
      return typeof c.name === 'string' && c.type in ENEMIES && owner(c.owner) && num(c.hpMult) && num(c.x) && num(c.z);
    case 'hunt':
      return owner(c.owner) && num(c.n) && num(c.count);
    default:
      return false;
  }
}

/** Eski ya da bozuk kayıttaki görev defterini onarır. */
export function normalizeQuestLog(raw: unknown): QuestLog {
  const d = newQuestLog();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const int = (v: unknown, lo: number, hi: number, fb: number) => (num(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fb);
  const contracts = Array.isArray(r.contracts) ? r.contracts.filter(validContract).slice(0, MAX_CONTRACTS) : [];
  const chapter = int(r.chapter, 0, STORY.length, 0);
  const track = typeof r.track === 'string' && (r.track === 'treasure' || contracts.some((c) => c.id === r.track)) ? r.track : 'story';
  return {
    chapter,
    count: int(r.count, 0, 999, 0),
    seen: int(r.seen, -1, STORY.length, chapter - 1),
    contracts,
    taken: Array.isArray(r.taken) ? r.taken.filter((x): x is string => typeof x === 'string').slice(-TAKEN_KEEP) : [],
    done: int(r.done, 0, 1e6, 0),
    track,
  };
}
