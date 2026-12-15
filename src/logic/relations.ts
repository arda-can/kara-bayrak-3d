import { GROUPS, GROUP_IDS, STATES, STATE_IDS, enemiesOf, isState, type GroupId, type OwnerId } from '../data/factions';
import type { IslandDef } from '../data/islands';
import { namLevel } from './crew';
import { clamp } from './mathx';

/** Taraflarla ilişkiler (-100..100) ve gruba katılma. Three.js'ten bağımsızdır, test edilir. */

export type Relations = Record<OwnerId, number>;

export function startRelations(): Relations {
  const r = {} as Relations;
  for (const s of STATE_IDS) r[s] = STATES[s].start;
  for (const g of GROUP_IDS) r[g] = GROUPS[g].start;
  return r;
}

export function baseRelation(id: OwnerId): number {
  return isState(id) ? STATES[id].start : GROUPS[id as GroupId].start;
}

/** Bu değerin altında devletin donanması seni avlar. */
export const HOSTILE_AT = -45;
/** Bu değerin altında devletin limanları sana kapanır. */
export const PORT_CLOSED_AT = -70;

export function relationLabel(v: number): string {
  if (v >= 50) return 'Dost';
  if (v >= 15) return 'İyi';
  if (v > HOSTILE_AT) return 'Tarafsız';
  if (v > PORT_CLOSED_AT) return 'Düşman';
  return 'Kan davası';
}

export function change(rel: Relations, id: OwnerId, delta: number): void {
  rel[id] = clamp((rel[id] ?? baseRelation(id)) + delta, -100, 100);
}

export type Deed = 'attack' | 'sink' | 'plunder';
const DEED_COST: Record<Deed, number> = { attack: 8, sink: 12, plunder: 10 };
const DEED_PRAISE: Record<Deed, number> = { attack: 0, sink: 3, plunder: 2 };

/**
 * Bir tarafın gemisine yapılan iş: o taraf kızar, düşmanları memnun olur.
 * Katıldığın grubun hamisine saldırmak gruptan atılmana yol açabilir (ilişki 0'ın altına inerse).
 */
export function applyDeed(rel: Relations, owner: OwnerId, deed: Deed, joined: GroupId | null): { expelled: boolean } {
  change(rel, owner, -DEED_COST[deed]);
  if (isState(owner)) {
    for (const foe of enemiesOf(owner)) change(rel, foe, DEED_PRAISE[deed]);
    if (joined && GROUPS[joined].patron === owner) change(rel, joined, -DEED_COST[deed]);
  } else {
    const patron = GROUPS[owner as GroupId].patron;
    if (patron) change(rel, patron, -Math.ceil(DEED_COST[deed] / 2));
  }
  if (joined && (owner === joined || rel[joined] < 0)) return { expelled: true };
  return { expelled: false };
}

/** Bir hediyenin (elçiyle gönderilen armağan/haraç) ilişkiye katkısı. */
export const GIFT_REL = 10;
/** Hediyeyle en fazla bu düzeye çıkılır: "Dost" olmak için iş görmek gerekir. */
export const GIFT_MAX = 50;

/** Hediye fiyatı: ilişki ne kadar kötüyse o kadar pahalı (Tarafsız -4 → 2.000, Kan davası -100 → 4.900). */
export function giftCost(v: number): number {
  return Math.round((400 + 30 * Math.max(0, GIFT_MAX - v)) / 50) * 50;
}

export type GiftBlock = 'max' | 'own' | 'gold';

export function giftBlock(p: { gold: number; rel: Relations; group: GroupId | null }, id: OwnerId): GiftBlock | null {
  if (p.group === id) return 'own';
  if (p.rel[id] >= GIFT_MAX) return 'max';
  if (p.gold < giftCost(p.rel[id])) return 'gold';
  return null;
}

/** Hediye gönderir: altın düşer, ilişki GIFT_REL artar (GIFT_MAX'ı geçmez). */
export function sendGift(p: { gold: number; rel: Relations; group: GroupId | null }, id: OwnerId): { ok: boolean; cost: number; reason?: GiftBlock } {
  const cost = giftCost(p.rel[id]);
  const block = giftBlock(p, id);
  if (block) return { ok: false, cost, reason: block };
  p.gold -= cost;
  p.rel[id] = Math.min(GIFT_MAX, p.rel[id] + GIFT_REL);
  return { ok: true, cost };
}

/** Her gün ilişkiler başlangıç değerine doğru 2 puan yumuşar (kin de dostluk da unutulur). */
export function driftRelations(rel: Relations, joined: GroupId | null): void {
  for (const id of Object.keys(rel) as OwnerId[]) {
    if (id === joined) continue;
    const base = baseRelation(id);
    const v = rel[id];
    rel[id] = v > base ? Math.max(base, v - 2) : Math.min(base, v + 2);
  }
}

/** Limanın kime ait olduğu (korsan yuvaları ilgili gruba). */
export function portOwner(isl: IslandDef): OwnerId | null {
  if (isl.owner === 'none') return null;
  if (isl.owner === 'corsair') return GROUP_IDS.find((g) => GROUPS[g].home === isl.id) ?? null;
  return isl.owner;
}

export function portClosed(isl: IslandDef, rel: Relations): boolean {
  if (isl.safeHarbor) return false;
  const o = portOwner(isl);
  return o !== null && (rel[o] ?? 0) <= PORT_CLOSED_AT;
}

export function navyHunts(rel: Relations, owner: OwnerId): boolean {
  return (rel[owner] ?? 0) <= HOSTILE_AT;
}

export type JoinBlock = 'notJoinable' | 'nam' | 'relation' | 'already';

export function canJoin(groupId: GroupId, nam: number, rel: Relations, joined: GroupId | null): JoinBlock | null {
  const g = GROUPS[groupId];
  if (joined === groupId) return 'already';
  if (g.joinNam === null) return 'notJoinable';
  if (namLevel(nam) < g.joinNam) return 'nam';
  const need = g.aggressive ? 20 : 0;
  if (rel[groupId] < need) return 'relation';
  if (g.patron && rel[g.patron] < 0) return 'relation';
  return null;
}

/** Gruba katıl: eski grup kırılır, yeni grubun hamisi memnun olur, avladığı devletler kızar. */
export function joinGroup(rel: Relations, groupId: GroupId, prev: GroupId | null): void {
  if (prev && prev !== groupId) change(rel, prev, -30);
  change(rel, groupId, 0);
  rel[groupId] = Math.max(rel[groupId], 60);
  const patron = GROUPS[groupId].patron;
  if (patron) {
    change(rel, patron, 20);
    for (const foe of enemiesOf(patron)) change(rel, foe, -10);
  }
}

export function leaveGroup(rel: Relations, groupId: GroupId): void {
  change(rel, groupId, -40);
  const patron = GROUPS[groupId].patron;
  if (patron) change(rel, patron, -10);
}

/** Katıldığın grubun yuvasında onarım ve adam %25 ucuz. */
export function memberDiscount(isl: IslandDef, joined: GroupId | null): number {
  return joined && GROUPS[joined].home === isl.id ? 0.75 : 1;
}

/** Katıldığın gruba yağmadan pay (altının %10'u). */
export const GROUP_SHARE = 0.1;
