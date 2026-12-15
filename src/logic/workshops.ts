import { GOODS } from '../data/goods';
import { INVEST_REL, MAX_PER_PORT, WORKSHOPS, storageCap, type WorkshopDef, type WorkshopKind } from '../data/workshops';
import type { IslandDef } from '../data/islands';
import type { GoodId, IslandId } from '../data/types';
import { cargoUsed } from './economy';
import type { PlayerState } from './player';
import { portClosed, portOwner } from './relations';

/** Oyuncunun bir limandaki atölyesi. */
export interface Holding {
  kind: WorkshopKind;
  /** Depoda biriken mal (ya da yetişmiş denizci). */
  stock: number;
  /** Üretimin en son işlendiği oyun günü. */
  day: number;
}

export type Holdings = Partial<Record<IslandId, Holding[]>>;

/** Bu liman bu malı ucuza üretiyor mu (bölge üreticisi: taban fiyatın ~%60'ı). */
export function produces(isl: IslandDef, g: GoodId): boolean {
  const p = isl.prices?.[g];
  return p !== undefined && p <= GOODS[g].basePrice * 0.72;
}

/** Limanda kurulabilecek atölye türleri (zaten kurulmuş olanlar dahil), değerli mallar önce. */
export function kindsAt(isl: IslandDef): WorkshopKind[] {
  const out: WorkshopKind[] = [];
  if (!isl.services.market || !isl.prices) return out;
  for (const def of Object.values(WORKSHOPS)) {
    if (def.good && produces(isl, def.good)) out.push(def.kind);
  }
  out.sort((a, b) => GOODS[b as GoodId].basePrice - GOODS[a as GoodId].basePrice);
  if (isl.services.tavern) out.push('barracks');
  return out;
}

/** Malı pahalı alan (arayan) limanlar, en iyi fiyat önce. */
export function demandPorts(g: GoodId, ports: readonly IslandDef[], n = 3): IslandDef[] {
  return ports
    .filter((p) => !p.hidden && (p.prices?.[g] ?? 0) >= GOODS[g].basePrice * 1.35)
    .sort((a, b) => (b.prices?.[g] ?? 0) - (a.prices?.[g] ?? 0))
    .slice(0, n);
}

export type InvestBlock = 'noMarket' | 'relation' | 'closed';

/** Bu limanda yatırım yapılabilir mi: korsan limanı, kendi grubunun yurdu ya da sahibiyle iyi ilişki. */
export function investBlock(isl: IslandDef, ps: PlayerState): InvestBlock | null {
  if (!isl.services.market || !isl.prices) return 'noMarket';
  if (portClosed(isl, ps.rel)) return 'closed';
  if (isl.safeHarbor) return null;
  const o = portOwner(isl);
  if (o === null) return null;
  if (ps.group && o === ps.group) return null;
  return (ps.rel[o] ?? 0) >= INVEST_REL ? null : 'relation';
}

/** Atölye çalışıyor mu: liman sana kapanınca (ya da ilişki bozulunca) üretim durur. */
export function producing(isl: IslandDef, ps: PlayerState): boolean {
  const b = investBlock(isl, ps);
  return b === null || b === 'relation';
}

export const holdingsAt = (ps: PlayerState, id: IslandId): Holding[] => ps.holdings[id] ?? [];

export type BuildFail = 'gold' | 'full' | 'exists' | 'notHere' | InvestBlock;

export function buildFail(ps: PlayerState, isl: IslandDef, kind: WorkshopKind): BuildFail | null {
  const b = investBlock(isl, ps);
  if (b) return b;
  if (!kindsAt(isl).includes(kind)) return 'notHere';
  const here = holdingsAt(ps, isl.id);
  if (here.some((h) => h.kind === kind)) return 'exists';
  if (here.length >= MAX_PER_PORT) return 'full';
  if (ps.gold < WORKSHOPS[kind].cost) return 'gold';
  return null;
}

export function buildWorkshop(ps: PlayerState, isl: IslandDef, kind: WorkshopKind, day: number): BuildFail | null {
  const fail = buildFail(ps, isl, kind);
  if (fail) return fail;
  ps.gold -= WORKSHOPS[kind].cost;
  ps.holdings[isl.id] = [...holdingsAt(ps, isl.id), { kind, stock: 0, day }];
  return null;
}

/** Gün geçtikçe üretim depoya eklenir (depo dolunca durur). Çalışmayan atölye gün sayacını ilerletir ama üretmez. */
export function accrue(ps: PlayerState, day: number, isActive: (id: IslandId) => boolean): number {
  let made = 0;
  for (const [id, list] of Object.entries(ps.holdings) as [IslandId, Holding[]][]) {
    const active = isActive(id);
    for (const h of list) {
      const days = Math.max(0, day - h.day);
      h.day = Math.max(h.day, day);
      if (!active || days === 0) continue;
      const def = WORKSHOPS[h.kind];
      const before = h.stock;
      h.stock = Math.min(storageCap(def), h.stock + def.perDay * days);
      made += h.stock - before;
    }
  }
  return made;
}

/** Depodaki malı ambara (kışlada: denizciyi gemiye) alır; sığdığı kadar. Alınan miktarı döner. */
export function collect(ps: PlayerState, id: IslandId, kind: WorkshopKind, room: { cargo: number; crew: number }): number {
  const h = holdingsAt(ps, id).find((x) => x.kind === kind);
  if (!h) return 0;
  const def = WORKSHOPS[kind];
  const whole = Math.floor(h.stock);
  if (def.good) {
    const n = Math.max(0, Math.min(whole, room.cargo - cargoUsed(ps.cargo)));
    ps.cargo[def.good] += n;
    h.stock -= n;
    return n;
  }
  const n = Math.max(0, Math.min(whole, room.crew - ps.crew));
  ps.crew += n;
  h.stock -= n;
  return n;
}

/** Depodaki malı yerinde satar (bölge üreticisi olduğu için ucuz). */
export function sellStock(ps: PlayerState, id: IslandId, kind: WorkshopKind, unitPrice: number): { qty: number; total: number } {
  const h = holdingsAt(ps, id).find((x) => x.kind === kind);
  if (!h || !WORKSHOPS[kind].good) return { qty: 0, total: 0 };
  const qty = Math.floor(h.stock);
  const total = qty * Math.max(0, Math.floor(unitPrice));
  h.stock -= qty;
  ps.gold += total;
  return { qty, total };
}

/** Tüm atölyelerin toplam kuruluş değeri ve sayısı (rapor/HUD için). */
export function holdingsSummary(ps: PlayerState): { count: number; invested: number; ready: number } {
  let count = 0;
  let invested = 0;
  let ready = 0;
  for (const list of Object.values(ps.holdings) as Holding[][]) {
    for (const h of list) {
      count++;
      invested += WORKSHOPS[h.kind].cost;
      if (WORKSHOPS[h.kind].good) ready += Math.floor(h.stock);
    }
  }
  return { count, invested, ready };
}

/** Kayıttan gelen atölye listesini doğrular. */
export function normalizeHoldings(raw: unknown, valid: (id: string) => boolean): Holdings {
  const out: Holdings = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [id, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!valid(id) || !Array.isArray(list)) continue;
    const ok: Holding[] = [];
    for (const h of list as Partial<Holding>[]) {
      if (!h || typeof h.kind !== 'string' || !(h.kind in WORKSHOPS) || ok.some((x) => x.kind === h.kind)) continue;
      const def: WorkshopDef = WORKSHOPS[h.kind as WorkshopKind];
      const stock = typeof h.stock === 'number' && Number.isFinite(h.stock) ? Math.min(storageCap(def), Math.max(0, h.stock)) : 0;
      const day = typeof h.day === 'number' && Number.isFinite(h.day) ? Math.max(1, Math.floor(h.day)) : 1;
      ok.push({ kind: def.kind, stock, day });
      if (ok.length >= MAX_PER_PORT) break;
    }
    if (ok.length) out[id as IslandId] = ok;
  }
  return out;
}
