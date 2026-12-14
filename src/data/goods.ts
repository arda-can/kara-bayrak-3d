import type { GoodId } from './types';

export type GoodCategory = 'erzak' | 'tersane' | 'savaş' | 'zanaat' | 'lüks';

export interface GoodDef {
  id: GoodId;
  name: string;
  /** Referans fiyat. Liman fiyatları bölgenin ürettiği/aradığı mallara göre buradan türetilir. */
  basePrice: number;
  color: string;
  category: GoodCategory;
}

const G = (id: GoodId, name: string, basePrice: number, category: GoodCategory, color: string): GoodDef => ({ id, name, basePrice, category, color });

/** 1538 Akdeniz ticaretinin 23 malı. */
export const GOODS: Record<GoodId, GoodDef> = {
  wheat: G('wheat', 'Buğday', 8, 'erzak', '#d9b45a'),
  salt: G('salt', 'Tuz', 6, 'erzak', '#e9e6dc'),
  fish: G('fish', 'Tuzlu Balık', 10, 'erzak', '#8fa8b8'),
  cheese: G('cheese', 'Peynir', 18, 'erzak', '#f0d48a'),
  oil: G('oil', 'Zeytinyağı', 20, 'erzak', '#a3a53a'),
  wine: G('wine', 'Şarap', 26, 'erzak', '#7b1e3a'),
  sugar: G('sugar', 'Şeker', 30, 'erzak', '#f5f0e1'),
  timber: G('timber', 'Kereste', 12, 'tersane', '#8b5a2b'),
  tar: G('tar', 'Katran', 16, 'tersane', '#2f2a26'),
  rope: G('rope', 'Kenevir Halat', 18, 'tersane', '#b59b6d'),
  iron: G('iron', 'Demir', 22, 'savaş', '#6d6f73'),
  powder: G('powder', 'Barut', 45, 'savaş', '#555b6e'),
  cotton: G('cotton', 'Pamuk', 24, 'zanaat', '#f4f4f4'),
  wool: G('wool', 'Yün', 20, 'zanaat', '#d8cfc0'),
  alum: G('alum', 'Şap', 40, 'zanaat', '#cfd8dc'),
  madder: G('madder', 'Kökboya', 34, 'zanaat', '#b03a2e'),
  silk: G('silk', 'İpek', 90, 'lüks', '#c77dff'),
  velvet: G('velvet', 'Kadife', 110, 'lüks', '#6a1b9a'),
  pepper: G('pepper', 'Karabiber', 75, 'lüks', '#3e2723'),
  glass: G('glass', 'Venedik Camı', 70, 'lüks', '#7fd3e6'),
  coral: G('coral', 'Mercan', 85, 'lüks', '#ff6f61'),
  amber: G('amber', 'Kehribar', 95, 'lüks', '#ffb300'),
  silver: G('silver', 'Gümüş', 140, 'lüks', '#c0c0c0'),
};

export const GOOD_IDS = Object.keys(GOODS) as GoodId[];
