import type { IslandId, PowerId } from './types';

/**
 * 1538 Akdeniz'inin tarafları: devletler (limanların sahipleri, ticaret ve donanma gemileri)
 * ve 10 korsan grubu. İlişkiler -100..100; bkz. logic/relations.
 */

export const POWER_COLORS: Record<PowerId, number> = {
  ottoman: 0xc0392b,
  venice: 0xd4a017,
  spain: 0xf1c40f,
  papal: 0xf5f0e1,
  genoa: 0xe8e8e8,
  france: 0x2b4ea0,
  portugal: 0x2e7d32,
  malta: 0x8b1a1a,
  tunis: 0x1e8449,
  morocco: 0xa93226,
  ragusa: 0x7d3c98,
  corsair: 0x141418,
  none: 0x777777,
};

/** Gemi ve donanması olan devletler. */
export type StateId = Exclude<PowerId, 'corsair' | 'none'>;
export const STATE_IDS: StateId[] = ['ottoman', 'venice', 'spain', 'papal', 'genoa', 'france', 'portugal', 'malta', 'tunis', 'morocco', 'ragusa'];

export interface StateDef {
  id: StateId;
  name: string;
  /** Gemi adlarının önüne gelen sıfat. */
  adj: string;
  /** Başlangıç ilişkisi: Cezayirli bir reis olarak başlarsın. */
  start: number;
  /** Ticaret trafiği ağırlığı. */
  trade: number;
  /** Donanma gücü ağırlığı. */
  navy: number;
}

export const STATES: Record<StateId, StateDef> = {
  ottoman: { id: 'ottoman', name: 'Osmanlı Devleti', adj: 'Osmanlı', start: 25, trade: 1.2, navy: 1.3 },
  venice: { id: 'venice', name: 'Venedik Cumhuriyeti', adj: 'Venedik', start: -15, trade: 1.4, navy: 1.1 },
  spain: { id: 'spain', name: 'İspanya (Habsburg)', adj: 'İspanyol', start: -20, trade: 1.1, navy: 1.3 },
  papal: { id: 'papal', name: 'Papalık', adj: 'Papalık', start: -15, trade: 0.5, navy: 0.6 },
  genoa: { id: 'genoa', name: 'Ceneviz Cumhuriyeti', adj: 'Ceneviz', start: -10, trade: 1.1, navy: 0.8 },
  france: { id: 'france', name: 'Fransa Krallığı', adj: 'Fransız', start: 15, trade: 0.8, navy: 0.6 },
  portugal: { id: 'portugal', name: 'Portekiz Krallığı', adj: 'Portekiz', start: -10, trade: 0.9, navy: 0.8 },
  malta: { id: 'malta', name: 'Saint Jean Şövalyeleri', adj: 'Şövalye', start: -50, trade: 0.15, navy: 0.9 },
  tunis: { id: 'tunis', name: 'Tunus (Hafsi)', adj: 'Tunus', start: 0, trade: 0.5, navy: 0.3 },
  morocco: { id: 'morocco', name: 'Fas (Vattasi)', adj: 'Fas', start: 5, trade: 0.4, navy: 0.3 },
  ragusa: { id: 'ragusa', name: 'Raguza Cumhuriyeti', adj: 'Raguza', start: 10, trade: 0.8, navy: 0.15 },
};

/** 1538'deki savaş halleri (iki yönlü). Bir tarafa vurmak düşmanlarını memnun eder. */
const WARS: [StateId, StateId][] = [
  ['ottoman', 'venice'],
  ['ottoman', 'spain'],
  ['ottoman', 'papal'],
  ['ottoman', 'malta'],
  ['ottoman', 'genoa'],
  ['ottoman', 'portugal'],
  ['france', 'spain'],
  ['tunis', 'ottoman'],
  ['morocco', 'portugal'],
  ['morocco', 'spain'],
];

export function atWar(a: string, b: string): boolean {
  return WARS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}

export function enemiesOf(id: string): StateId[] {
  return STATE_IDS.filter((s) => atWar(s, id));
}

export type GroupId =
  | 'cezayirReis' | 'cerbe' | 'tetuan' | 'uskok' | 'mani'
  | 'maltaGalley' | 'kalabriya' | 'ege' | 'korsika' | 'karaBayrak';

export interface GroupDef {
  id: GroupId;
  name: string;
  /** Gemi adlarının önündeki kısa ad. */
  short: string;
  home: IslandId;
  /** Arka çıkan devlet (gruba katılınca ilişki artar). */
  patron: StateId | null;
  /** Oyuncuya görünce saldırır (gruba katılmadıysan). */
  aggressive: boolean;
  /** Katılınabilir mi; gereken Nam seviyesi. */
  joinNam: number | null;
  color: number;
  start: number;
  /** Doğma ağırlığı. */
  weight: number;
  desc: string;
}

export const GROUPS: Record<GroupId, GroupDef> = {
  cezayirReis: { id: 'cezayirReis', name: 'Cezayir Reisleri', short: 'Cezayirli', home: 'cezayir', patron: 'ottoman', aggressive: false, joinNam: 3, color: 0x1f6f3a, start: 20, weight: 1.2, desc: 'Barbaros\'un reisleri. Hıristiyan kıyılarını ve gemilerini vururlar.' },
  cerbe: { id: 'cerbe', name: 'Cerbe Korsanları', short: 'Cerbeli', home: 'cerbe', patron: 'ottoman', aggressive: false, joinNam: 5, color: 0x2e8b57, start: 10, weight: 1, desc: 'Turgut Reis\'in adamları; Sicilya ve Napoli kıyılarının belası.' },
  tetuan: { id: 'tetuan', name: 'Tetuan Korsanları', short: 'Tetuanlı', home: 'tetuan', patron: null, aggressive: true, joinNam: null, color: 0x6b2d1a, start: -30, weight: 0.9, desc: 'Boğaz\'da kimseyi gözetmeyen yağmacılar.' },
  uskok: { id: 'uskok', name: 'Senj Uskokları', short: 'Uskok', home: 'senj', patron: null, aggressive: true, joinNam: null, color: 0x3b3b6d, start: -30, weight: 0.9, desc: 'Adriyatik\'in hızlı kayıkçıları; Osmanlı ve Venedik gemilerine dadanır.' },
  mani: { id: 'mani', name: 'Mani Korsanları', short: 'Manyot', home: 'mani', patron: null, aggressive: true, joinNam: null, color: 0x4a4a4a, start: -30, weight: 0.8, desc: 'Mora\'nın dağlı korsanları; gelen geçeni soyar.' },
  maltaGalley: { id: 'maltaGalley', name: 'Malta Korsan Kadırgaları', short: 'Şövalye korsanı', home: 'malta', patron: 'malta', aggressive: true, joinNam: 8, color: 0x8b1a1a, start: -35, weight: 0.9, desc: 'Şövalyelerin kadırgaları; hilal bayraklı her gemiyi avlar.' },
  kalabriya: { id: 'kalabriya', name: 'Kalabriya Haydutları', short: 'Kalabriyalı', home: 'mesina', patron: null, aggressive: true, joinNam: null, color: 0x5d4037, start: -30, weight: 0.8, desc: 'Kıyı haydutları; Messina boğazında pusu kurar.' },
  ege: { id: 'ege', name: 'Ege Kaçakçıları', short: 'Kaçakçı', home: 'naksos', patron: null, aggressive: false, joinNam: null, color: 0x2c6e8f, start: 0, weight: 0.7, desc: 'Adalar arasında kaçak mal taşırlar; sataşmazsan sataşmazlar.' },
  korsika: { id: 'korsika', name: 'Korsika Kaçakçıları', short: 'Korsikalı', home: 'aceccio', patron: null, aggressive: false, joinNam: null, color: 0x556b2f, start: 0, weight: 0.6, desc: 'Ceneviz gümrüğünden kaçan tuz ve şarap kaçakçıları.' },
  karaBayrak: { id: 'karaBayrak', name: 'Kara Bayrak Kardeşliği', short: 'Kara Bayrak', home: 'kemikResifi', patron: null, aggressive: false, joinNam: 12, color: 0x101010, start: 0, weight: 0, desc: 'Gizli kardeşlik. Kerkenez\'in sığlıklarında, adı ancak namlı reislere fısıldanır.' },
};
export const GROUP_IDS = Object.keys(GROUPS) as GroupId[];

/** Bir gemi/limanın sahibi: devlet ya da korsan grubu. */
export type OwnerId = StateId | GroupId;

export function ownerName(id: OwnerId): string {
  return (STATES as Record<string, StateDef>)[id]?.name ?? GROUPS[id as GroupId]?.name ?? id;
}

/** Kısa sıfat: "İspanyol", "Uskok" (gemi etiketleri için). */
export function ownerAdj(id: OwnerId): string {
  return (STATES as Record<string, StateDef>)[id]?.adj ?? GROUPS[id as GroupId]?.short ?? id;
}

export function ownerColor(id: OwnerId): number {
  return (STATES as Record<string, StateDef>)[id] ? POWER_COLORS[id as StateId] : GROUPS[id as GroupId]?.color ?? 0x777777;
}

export function isState(id: string): id is StateId {
  return id in STATES;
}
