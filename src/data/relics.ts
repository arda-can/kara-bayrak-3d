/** Yadigârlar: hazinelerden (ve hikâyenin sonunda) çıkan, kalıcı küçük üstünlük veren eşyalar. */

export type RelicId = 'pergel' | 'usturlap' | 'olcek' | 'yelken' | 'muhur' | 'muska' | 'kazan' | 'sancak';

export interface RelicDef {
  id: RelicId;
  name: string;
  icon: string;
  /** Oyuncuya görünen etki. */
  effect: string;
  /** Yalnızca hikâyeden gelir, hazineden çıkmaz. */
  story?: boolean;
}

export const RELICS: Record<RelicId, RelicDef> = {
  pergel: { id: 'pergel', name: "Pîrî Reis'in Pergeli", icon: '🧭', effect: 'Limanları iki kat uzaktan keşfedersin' },
  usturlap: { id: 'usturlap', name: 'Gümüş Usturlap', icon: '🌟', effect: 'Harita seyrinde fırtına ve pusu yarı yarıya az' },
  olcek: { id: 'olcek', name: 'Topçubaşının Barut Ölçeği', icon: '⚖️', effect: 'Toplar %10 daha çabuk dolar' },
  yelken: { id: 'yelken', name: 'Venedik Yelken Bezi', icon: '⛵', effect: 'Gemin %5 daha hızlı' },
  muhur: { id: 'muhur', name: 'Kırık Hazine Mührü', icon: '📜', effect: 'Yağmadan %10 fazla altın' },
  muska: { id: 'muska', name: 'Lodos Muskası', icon: '🧿', effect: 'Batınca altının yarı yarıya az kaybolur' },
  kazan: { id: 'kazan', name: 'Leventlerin Kazanı', icon: '🍲', effect: 'Tayfa ücreti %30 az' },
  sancak: { id: 'sancak', name: "Barbaros'un Sancağı", icon: '🚩', effect: 'Nam %25 hızlı artar', story: true },
};

export const RELIC_IDS = Object.keys(RELICS) as RelicId[];
/** Hazinelerden çıkabilenler. */
export const TREASURE_RELICS = RELIC_IDS.filter((r) => !RELICS[r].story);

export const RELIC_FX = {
  discoverMult: 2,
  voyageRisk: 0.5,
  reloadMult: 0.9,
  speedMult: 1.05,
  plunderGold: 1.1,
  deathGold: 0.5,
  wageMult: 0.7,
  namMult: 1.25,
} as const;

/** Yadigâr varsa etkisi, yoksa 1 (çarpan). */
export function relicMult(relics: readonly RelicId[], id: RelicId, mult: number): number {
  return relics.includes(id) ? mult : 1;
}
