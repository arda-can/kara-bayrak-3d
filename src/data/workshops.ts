import { GOODS } from './goods';
import type { GoodId } from './types';

/**
 * Limanlarda kurulan atölyeler (Mount & Blade'deki gibi pasif gelir, ama mal olarak):
 * atölye her oyun günü (3 dk) mal üretir, limandaki depoda biriktirir. Oyuncu uğrayınca
 * ambara yükler ve o malı arayan bir limanda satar ya da yerinde ucuza satar.
 * Atölye yalnızca o malı ucuz üreten bölgede kurulur (ipek tezgâhı Doğu Akdeniz'de vb.).
 */
export type WorkshopKind = GoodId | 'barracks';

export interface WorkshopDef {
  kind: WorkshopKind;
  name: string;
  icon: string;
  /** Üretilen mal (kışla için null: denizci yetiştirir). */
  good: GoodId | null;
  /** Gün başına üretim (mal ya da adam). */
  perDay: number;
  cost: number;
  /** Depo sınırı: bu kadar gün üretim birikir, sonra atölye durur. */
  capDays: number;
}

const NAMES: Record<GoodId, [string, string]> = {
  wheat: ['Su değirmeni', '🌾'],
  salt: ['Tuzla', '🧂'],
  fish: ['Dalyan', '🐟'],
  cheese: ['Mandıra', '🧀'],
  oil: ['Zeytinyağı mengenesi', '🫒'],
  wine: ['Bağ ve şaraphane', '🍷'],
  sugar: ['Şeker kamışı değirmeni', '🍬'],
  timber: ['Kereste biçkihanesi', '🪵'],
  tar: ['Katranhane', '🛢'],
  rope: ['Halat atölyesi', '🪢'],
  iron: ['Demirhane', '⚒'],
  powder: ['Baruthane', '💥'],
  cotton: ['Pamuk çırçırhanesi', '☁'],
  wool: ['Yün eğirme atölyesi', '🐑'],
  alum: ['Şap ocağı', '⛏'],
  madder: ['Boyahane', '🎨'],
  silk: ['İpek dokuma tezgâhı', '🧵'],
  velvet: ['Kadife tezgâhı', '🟣'],
  pepper: ['Baharat hanı', '🌶'],
  glass: ['Cam fırını', '🔮'],
  coral: ['Mercan dalgıçları', '🪸'],
  amber: ['Kehribar atölyesi', '🟠'],
  silver: ['Gümüş madeni', '🥈'],
};

/** Günlük üretimin taban değeri (referans fiyatla, altın). */
const DAILY_VALUE = 170;
/** Kuruluş bedeli = günlük taban değer x bu çarpan (mal başka limanda satılırsa ~20 günde, yerinde satılırsa ~55 günde amorti). */
const COST_DAYS = 27;

function goodShop(g: GoodId): WorkshopDef {
  const base = GOODS[g].basePrice;
  const perDay = Math.min(12, Math.max(1, Math.round(DAILY_VALUE / base)));
  const cost = Math.round((perDay * base * COST_DAYS) / 100) * 100;
  return { kind: g, name: NAMES[g][0], icon: NAMES[g][1], good: g, perDay, cost, capDays: 12 };
}

export const BARRACKS: WorkshopDef = {
  kind: 'barracks',
  name: 'Denizci okulu',
  icon: '⚓',
  good: null,
  perDay: 5,
  cost: 1500,
  capDays: 8,
};

export const WORKSHOPS: Record<WorkshopKind, WorkshopDef> = {
  ...(Object.fromEntries((Object.keys(NAMES) as GoodId[]).map((g) => [g, goodShop(g)])) as Record<GoodId, WorkshopDef>),
  barracks: BARRACKS,
};

/** Bir limanda en fazla bu kadar atölye. */
export const MAX_PER_PORT = 3;
/** Atölye kurmak için liman sahibiyle en az bu ilişki ("İyi"). Korsan limanlarında gerekmez. */
export const INVEST_REL = 15;

export const storageCap = (d: WorkshopDef): number => Math.round(d.perDay * d.capDays);
