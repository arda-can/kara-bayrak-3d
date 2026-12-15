import type { UpgradeId } from './types';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  basePrice: number;
  /** Seviye başına etki (oran). Top Ekibi için negatif: süre azalır. */
  perLevel: number;
  effectLabel: string;
}

export const UPGRADES: Record<UpgradeId, UpgradeDef> = {
  hull: { id: 'hull', name: 'Gövde', basePrice: 300, perLevel: 0.15, effectLabel: '+%15 can' },
  cannons: { id: 'cannons', name: 'Toplar', basePrice: 350, perLevel: 0.12, effectLabel: '+%12 hasar' },
  sails: { id: 'sails', name: 'Yelken', basePrice: 300, perLevel: 0.06, effectLabel: '+%6 hız' },
  rudder: { id: 'rudder', name: 'Dümen', basePrice: 200, perLevel: 0.08, effectLabel: '+%8 dönüş' },
  cargo: { id: 'cargo', name: 'Ambar', basePrice: 180, perLevel: 0.25, effectLabel: '+%25 kapasite' },
  gunCrew: { id: 'gunCrew', name: 'Top Ekibi', basePrice: 300, perLevel: -0.08, effectLabel: '-%8 dolma süresi' },
};

export const UPGRADE_IDS = Object.keys(UPGRADES) as UpgradeId[];
