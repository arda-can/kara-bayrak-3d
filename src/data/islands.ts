/**
 * Akdeniz 1538: limanlar ve yerler. Koordinatlar gerçek boylam/enlem; oyun konumu
 * izdüşümle hesaplanır ve demirleme noktası en yakın açık denize oturtulur.
 * (Dosya adı geçmişten kalma: eskiden yalnızca adalar vardı.)
 */
import { latToZ, lonToX } from '../world/geo';
import { GOODS, GOOD_IDS } from './goods';
import { hash01 } from '../logic/rng';
import { coastDist, nearestSea, seaward } from '../world/land';
import type { GoodId, IslandId, Phase, PowerId, ShipId } from './types';

/** Şehir görünümü (bina tarzı). */
export type IslandStyle = 'ottoman' | 'italian' | 'iberian' | 'maghreb' | 'greek' | 'fortress' | 'cove';

export interface IslandDef {
  id: IslandId;
  name: string;
  /** Demirleme noktası (denizde). Liman bölgesi bunun çevresidir. */
  x: number;
  z: number;
  /** Demirleme yarıçapı (liman bölgesi = radius + dockRange). */
  radius: number;
  /** Şehrin karadaki merkezi (binalar burada). */
  townX: number;
  townZ: number;
  lon: number;
  lat: number;
  /** Sahneye eklendiği faz. */
  phase: Phase;
  /** Haritada gizli (Kemik Resifi: hazine haritasıyla açılır). */
  hidden: boolean;
  safeHarbor: boolean;
  style: IslandStyle;
  /** 1538'deki sahibi. */
  owner: PowerId;
  description: string;
  services: {
    shipyard: boolean;
    market: boolean;
    tavern: boolean;
    repair: boolean;
    blackMarket?: boolean;
    bribe?: boolean;
    shipSales?: ShipId[];
  };
  /** Tersanenin yapabildiği en yüksek geliştirme seviyesi (tersane yoksa 0). */
  maxUpgradeLevel: number;
  /** Eksik can başına onarım ücreti. */
  repairCostPerHp: number;
  /** Mal taban fiyatları. Pazar yoksa null. */
  prices: Partial<Record<GoodId, number>> | null;
  /** Ün bu değer ve üstündeyken limana girilemez. */
  closedAtReputation?: number;
}

type Services = IslandDef['services'];
const MARKET: Services = { shipyard: false, market: true, tavern: true, repair: true };
const SMALL: Services = { shipyard: false, market: true, tavern: false, repair: true };
const YARD = (ships?: ShipId[], level = 3): Pick<IslandDef, 'services' | 'maxUpgradeLevel'> => ({
  services: { shipyard: true, market: true, tavern: true, repair: true, ...(ships ? { shipSales: ships } : {}) },
  maxUpgradeLevel: level,
});

/** Bölge: ürettiği mallar ucuz, aradığı mallar pahalı; diğerleri kısmen ve taban fiyata yakın. */
interface Region {
  produce: GoodId[];
  demand: GoodId[];
  /** Genel fiyat çarpanı (kara pazar vb.). */
  mult?: number;
}
const PR = {
  maghreb: { produce: ['coral', 'wool', 'wheat', 'oil'], demand: ['iron', 'timber', 'powder', 'rope', 'tar', 'velvet'] },
  levant: { produce: ['cotton', 'silk', 'alum', 'madder', 'wheat', 'pepper'], demand: ['glass', 'velvet', 'silver', 'amber', 'wool', 'coral'] },
  italy: { produce: ['glass', 'velvet', 'wine', 'cheese', 'alum', 'amber'], demand: ['pepper', 'silk', 'cotton', 'wheat', 'sugar', 'madder'] },
  iberia: { produce: ['silver', 'wine', 'salt', 'oil', 'sugar', 'fish'], demand: ['pepper', 'silk', 'timber', 'tar', 'velvet', 'alum'] },
  greek: { produce: ['wine', 'oil', 'cheese', 'fish', 'madder', 'salt'], demand: ['wheat', 'iron', 'rope', 'glass', 'timber', 'silver'] },
  black: { produce: ['powder', 'iron', 'sugar', 'tar'], demand: ['silver', 'silk', 'velvet', 'coral', 'amber'], mult: 0.95 },
  egypt: { produce: ['sugar', 'pepper', 'cotton', 'wheat', 'alum'], demand: ['timber', 'iron', 'tar', 'amber', 'coral', 'wool', 'silver'] },
  adriatic: { produce: ['timber', 'tar', 'rope', 'iron', 'salt'], demand: ['silk', 'pepper', 'wine', 'oil', 'cotton'] },
} satisfies Record<string, Region>;

/** Her mal her limanda alınıp satılmaz: üretilen + aranan + birkaç başka mal (adaya göre sabit). */
export function makePrices(region: Region, id: string): Partial<Record<GoodId, number>> {
  const out: Partial<Record<GoodId, number>> = {};
  const m = region.mult ?? 1;
  for (const g of GOOD_IDS) {
    const jitter = 0.9 + hash01('base', id, g) * 0.2;
    let f: number;
    if (region.produce.includes(g)) f = 0.6;
    else if (region.demand.includes(g)) f = 1.55;
    else if (g === 'powder' || hash01('trade', id, g) < 0.4) f = 1.05;
    else continue;
    out[g] = Math.max(2, Math.round(GOODS[g].basePrice * f * jitter * m));
  }
  return out;
}

interface Raw {
  id: IslandId;
  name: string;
  lon: number;
  lat: number;
  style: IslandStyle;
  owner: PowerId;
  description: string;
  services?: Services;
  maxUpgradeLevel?: number;
  repairCostPerHp?: number;
  prices?: Region | null;
  safeHarbor?: boolean;
  hidden?: boolean;
  phase?: Phase;
  closedAtReputation?: number;
  /** Demirleme noktası elle (boylam, enlem): dar boğazdaki limanlar yanlış denize bakmasın. */
  anchor?: [number, number];
}

const RAW: Raw[] = [
  // --- Berberi Kıyısı ve korsan yuvaları
  { id: 'cezayir', name: 'Cezayir', lon: 3.06, lat: 36.78, style: 'maghreb', owner: 'ottoman', safeHarbor: true, ...YARD(['kayik', 'feluka', 'kalyata', 'brigantine', 'sebek', 'polaka']), repairCostPerHp: 2, prices: PR.maghreb, description: 'Reislerin limanı. Barbaros\'un eski üssü; korsana kapısı hep açık.' },
  { id: 'cerbe', name: 'Cerbe', lon: 10.86, lat: 33.87, style: 'maghreb', owner: 'corsair', safeHarbor: true, services: MARKET, prices: PR.maghreb, description: 'Turgut Reis\'in yuvası; sığ lagün ve hurmalıklar.' },
  { id: 'tetuan', name: 'Tetuan', lon: -5.37, lat: 35.57, style: 'maghreb', owner: 'morocco', safeHarbor: true, services: { shipyard: false, market: true, tavern: true, repair: true, blackMarket: true, bribe: true }, prices: PR.black, description: 'Kara pazar ve rüşvet. Cebelitarık\'ın karşısında korsan yatağı.' },
  { id: 'tunus', name: 'Tunus', lon: 10.3, lat: 36.82, style: 'maghreb', owner: 'tunis', services: MARKET, prices: PR.maghreb, description: 'Halkulvad kalesi 1535\'ten beri İspanyol elinde; şehir Hafsi beyinin.' },
  { id: 'bicaye', name: 'Bicaye', lon: 5.08, lat: 36.76, style: 'maghreb', owner: 'ottoman', services: SMALL, prices: PR.maghreb, description: 'Küçük korsan limanı, ucuz tayfa.' },
  { id: 'bona', name: 'Bona', lon: 7.76, lat: 36.9, style: 'maghreb', owner: 'ottoman', services: SMALL, prices: PR.maghreb, description: 'Mercan avcılarının uğrak yeri.' },
  { id: 'oran', name: 'Oran', lon: -0.64, lat: 35.71, style: 'fortress', owner: 'spain', services: SMALL, prices: PR.iberia, description: 'İspanyol kalesi; toplarının menzili uzun.' },
  { id: 'trablus', name: 'Trablusgarp', lon: 13.18, lat: 32.9, style: 'fortress', owner: 'malta', services: SMALL, prices: PR.maghreb, description: 'Malta Şövalyeleri\'nin elinde bir sahil kalesi.' },
  { id: 'kemikResifi', name: 'Kerkenez Sığlıkları', lon: 11.25, lat: 34.75, style: 'cove', owner: 'none', hidden: true, phase: 3, services: { shipyard: false, market: false, tavern: false, repair: false }, prices: null, description: 'Batık gemilerle dolu sığlıklar. Hazine haritasıyla bulunur.' },

  // --- Batı: Portekiz ve İspanya
  { id: 'lizbon', name: 'Lizbon', lon: -9.14, lat: 38.7, style: 'iberian', owner: 'portugal', ...YARD(['karavela', 'pinas', 'carrack', 'galleon'], 4), repairCostPerHp: 3, prices: PR.iberia, description: 'Hint baharatının Avrupa kapısı. Zengin, iyi korunan liman.' },
  { id: 'lagos', name: 'Lagos', lon: -8.67, lat: 37.1, style: 'iberian', owner: 'portugal', services: SMALL, prices: PR.iberia, description: 'Algarve kıyısında balıkçı ve kâşif limanı.' },
  { id: 'kadis', name: 'Kadis', lon: -6.29, lat: 36.53, style: 'iberian', owner: 'spain', services: MARKET, prices: PR.iberia, description: 'Yeni Dünya filolarının çıkış limanı.' },
  { id: 'cebelitarik', name: 'Cebelitarık', lon: -5.35, lat: 36.14, style: 'fortress', owner: 'spain', services: SMALL, prices: PR.iberia, description: 'Boğazın bekçisi kaya.' },
  { id: 'tanca', name: 'Tanca', lon: -5.81, lat: 35.79, style: 'fortress', owner: 'portugal', services: SMALL, prices: PR.iberia, description: 'Portekiz\'in Afrika kıyısındaki kalesi.' },
  { id: 'malaga', name: 'Malaga', lon: -4.42, lat: 36.71, style: 'iberian', owner: 'spain', services: MARKET, prices: PR.iberia, description: 'Şarap ve kuru üzüm limanı.' },
  { id: 'kartagena', name: 'Kartagena', lon: -0.98, lat: 37.59, style: 'iberian', owner: 'spain', ...YARD(['brigantine', 'karavela', 'pinas', 'kadirga']), repairCostPerHp: 2, prices: PR.iberia, description: 'İspanya kadırgalarının üssü.' },
  { id: 'valensiya', name: 'Valensiya', lon: -0.31, lat: 39.46, style: 'iberian', owner: 'spain', services: MARKET, prices: PR.iberia, description: 'İpek ve şeker işliklerinin şehri.' },
  { id: 'barselona', name: 'Barselona', lon: 2.18, lat: 41.38, style: 'iberian', owner: 'spain', ...YARD(['tartane', 'feluka', 'brigantine', 'corvette']), repairCostPerHp: 2, prices: PR.iberia, description: 'Katalan tersanesi ve tüccarları.' },
  { id: 'mayorka', name: 'Mayorka', lon: 2.64, lat: 39.56, style: 'iberian', owner: 'spain', services: SMALL, prices: PR.iberia, description: 'Balear adalarının başkenti; korsan baskınlarına alışık.' },

  // --- Fransa, Ceneviz, Tiren
  { id: 'marsilya', name: 'Marsilya', lon: 5.36, lat: 43.29, style: 'italian', owner: 'france', services: MARKET, prices: PR.italy, description: 'Fransa\'nın Akdeniz kapısı; Osmanlı dostu.' },
  { id: 'tulon', name: 'Tulon', lon: 5.93, lat: 43.11, style: 'italian', owner: 'france', ...YARD(['tartane', 'corvette', 'polaka', 'frigate']), repairCostPerHp: 2, prices: PR.italy, description: 'Fransız donanma limanı.' },
  { id: 'cenova', name: 'Cenova', lon: 8.93, lat: 44.4, style: 'italian', owner: 'genoa', ...YARD(['pinas', 'carrack', 'galleon'], 4), repairCostPerHp: 3, prices: PR.italy, description: 'Andrea Doria\'nın şehri; bankacılar ve kadırgalar.' },
  { id: 'livorno', name: 'Livorno', lon: 10.31, lat: 43.55, style: 'italian', owner: 'papal', services: SMALL, prices: PR.italy, description: 'Toskana\'nın küçük ama hareketli limanı.' },
  { id: 'aceccio', name: 'Aceccio', lon: 8.74, lat: 41.92, style: 'italian', owner: 'genoa', services: SMALL, prices: PR.italy, description: 'Korsika\'nın Ceneviz kasabası.' },
  { id: 'kalyari', name: 'Kalyari', lon: 9.11, lat: 39.21, style: 'iberian', owner: 'spain', services: MARKET, prices: PR.italy, description: 'Sardinya\'nın kale şehri.' },
  { id: 'ostia', name: 'Ostia (Roma)', lon: 12.25, lat: 41.73, style: 'fortress', owner: 'papal', services: SMALL, prices: PR.italy, closedAtReputation: 3, description: 'Roma\'nın deniz kapısı. Papalık kalesi kıyıyı korur.' },
  { id: 'napoli', name: 'Napoli', lon: 14.26, lat: 40.84, style: 'italian', owner: 'spain', ...YARD(['corvette', 'polaka', 'kadirga', 'frigate', 'barca']), repairCostPerHp: 2, prices: PR.italy, description: 'İspanya krallığının en büyük şehri.' },
  { id: 'palermo', name: 'Palermo', lon: 13.37, lat: 38.13, style: 'italian', owner: 'spain', services: MARKET, prices: PR.italy, description: 'Sicilya\'nın buğday ambarı.' },
  { id: 'mesina', name: 'Mesina', lon: 15.56, lat: 38.19, style: 'italian', owner: 'spain', ...YARD(['kayik', 'feluka', 'kalyata', 'corvette']), repairCostPerHp: 2, prices: PR.italy, description: 'Boğazdaki ipek ve kadırga limanı.' },
  { id: 'malta', name: 'Malta', lon: 14.52, lat: 35.9, style: 'fortress', owner: 'malta', services: { shipyard: false, market: false, tavern: false, repair: true, shipSales: ['galleon'] }, prices: null, closedAtReputation: 3, description: 'Şövalyelerin adası. Ünün yüksekse toplar seni karşılar.' },

  // --- Adriyatik
  { id: 'venedik', name: 'Venedik', lon: 12.36, lat: 45.42, style: 'italian', owner: 'venice', ...YARD(['karavela', 'kadirga', 'frigate', 'galleon', 'manowar'], 4), repairCostPerHp: 3, prices: PR.italy, description: 'Arsenale\'nin şehri; Doğu ticaretinin efendisi.' },
  { id: 'ankona', name: 'Ankona', lon: 13.52, lat: 43.63, style: 'italian', owner: 'papal', services: MARKET, prices: PR.italy, description: 'Papalığın Adriyatik limanı.' },
  { id: 'senj', name: 'Senj', lon: 14.9, lat: 44.99, style: 'fortress', owner: 'corsair', safeHarbor: true, services: MARKET, prices: PR.adriatic, description: 'Uskokların kale-yuvası; bora rüzgârı sert eser.' },
  { id: 'ragusa', name: 'Ragusa', lon: 18.09, lat: 42.64, style: 'italian', owner: 'ragusa', services: MARKET, prices: PR.adriatic, description: 'Tarafsız tüccar cumhuriyeti; herkesle ticaret yapar.' },
  { id: 'bari', name: 'Bari', lon: 16.87, lat: 41.13, style: 'italian', owner: 'spain', services: SMALL, prices: PR.italy, description: 'Puglia\'nın zeytinyağı limanı.' },
  { id: 'korfu', name: 'Korfu', lon: 19.92, lat: 39.62, style: 'fortress', owner: 'venice', services: MARKET, prices: PR.greek, description: 'Venedik\'in Adriyatik kapısındaki kalesi; 1537\'de kuşatıldı.' },

  // --- Yunan kıyıları ve Ege
  { id: 'preveze', name: 'Preveze', lon: 20.75, lat: 38.96, style: 'ottoman', owner: 'ottoman', services: MARKET, prices: PR.greek, description: 'Barbaros\'un donanmasının demirlediği körfez.' },
  { id: 'modon', name: 'Modon', lon: 21.7, lat: 36.82, style: 'fortress', owner: 'ottoman', services: { shipyard: false, market: false, tavern: false, repair: true }, prices: null, repairCostPerHp: 1, description: 'Ucuz onarım ve tatlı su. Pazar yok.' },
  { id: 'mani', name: 'Mani', lon: 22.45, lat: 36.45, style: 'cove', owner: 'corsair', safeHarbor: true, services: MARKET, prices: PR.black, description: 'Mani korsanlarının taş kuleli koyu.' },
  { id: 'kandiye', name: 'Kandiye', lon: 25.14, lat: 35.34, style: 'italian', owner: 'venice', services: MARKET, prices: PR.greek, description: 'Girit\'in Venedik başkenti; şarap ve şeker.' },
  { id: 'naksos', name: 'Nakşa', lon: 25.38, lat: 37.1, style: 'greek', owner: 'venice', services: SMALL, prices: PR.greek, description: 'Ege Dükalığı\'nın adası.' },
  { id: 'sakiz', name: 'Sakız', lon: 26.14, lat: 38.37, style: 'greek', owner: 'genoa', services: MARKET, prices: PR.greek, description: 'Ceneviz elinde; damla sakızı burada yetişir.' },
  { id: 'midilli', name: 'Midilli', lon: 26.56, lat: 39.1, style: 'ottoman', owner: 'ottoman', services: SMALL, prices: PR.greek, description: 'Barbaros kardeşlerin doğduğu ada.' },
  { id: 'rodos', name: 'Rodos', lon: 28.23, lat: 36.45, style: 'fortress', owner: 'ottoman', services: MARKET, prices: PR.levant, description: '1522\'de Osmanlı\'ya geçen şövalye kalesi.' },
  { id: 'selanik', name: 'Selanik', lon: 22.94, lat: 40.63, style: 'ottoman', owner: 'ottoman', services: MARKET, prices: PR.levant, description: 'Yün ve kumaş pazarı.' },
  { id: 'gelibolu', name: 'Gelibolu', lon: 26.66, lat: 40.415, anchor: [26.71, 40.385], style: 'ottoman', owner: 'ottoman', ...YARD(['kayik', 'kalyata', 'sebek', 'kadirga', 'barca']), repairCostPerHp: 2, prices: PR.levant, description: 'Boğazın Osmanlı tersanesi.' },
  { id: 'istanbul', name: 'İstanbul', lon: 28.97, lat: 41.01, style: 'ottoman', owner: 'ottoman', ...YARD(['kadirga', 'frigate', 'galleon', 'barca', 'bastarda', 'kapudane', 'flagship'], 5), repairCostPerHp: 2, prices: PR.levant, description: 'Tersane-i Amire: 4. ve 5. seviye geliştirmeler burada.' },
  { id: 'izmir', name: 'İzmir', lon: 27.14, lat: 38.42, style: 'ottoman', owner: 'ottoman', services: MARKET, prices: PR.levant, description: 'Anadolu\'nun pamuk ve incir limanı.' },

  // --- Doğu Akdeniz
  { id: 'antalya', name: 'Antalya', lon: 30.7, lat: 36.88, style: 'ottoman', owner: 'ottoman', services: SMALL, prices: PR.levant, description: 'Kayalıklar üstünde eski liman.' },
  { id: 'alaiye', name: 'Alaiye', lon: 32.0, lat: 36.54, style: 'fortress', owner: 'ottoman', ...YARD(['kayik', 'tartane', 'feluka', 'kalyata']), repairCostPerHp: 2, prices: PR.levant, description: 'Selçuklu tersanesi ve kızıl kule.' },
  { id: 'magosa', name: 'Magosa', lon: 33.94, lat: 35.12, style: 'italian', owner: 'venice', services: MARKET, prices: PR.levant, description: 'Kıbrıs\'ın Venedik kalesi; şeker ve pamuk.' },
  { id: 'beyrut', name: 'Beyrut', lon: 35.5, lat: 33.9, style: 'ottoman', owner: 'ottoman', services: MARKET, prices: PR.egypt, description: 'Şam ipeğinin limanı.' },
  { id: 'iskenderiye', name: 'İskenderiye', lon: 29.9, lat: 31.2, style: 'ottoman', owner: 'ottoman', services: MARKET, prices: PR.egypt, description: 'Kızıldeniz baharatı burada ucuz; ipek pahalı satılır.' },
  { id: 'dimyat', name: 'Dimyat', lon: 31.81, lat: 31.42, style: 'ottoman', owner: 'ottoman', services: SMALL, prices: PR.egypt, description: 'Nil ağzında pirinç ve şeker limanı.' },
];

/** Demirleme noktası: şehre en yakın açık deniz, kıyıdan biraz uzakta. */
function anchorFor(x: number, z: number): { x: number; z: number } {
  const sea = nearestSea(x, z, 45);
  const n = seaward(sea.x, sea.z);
  let ax = sea.x + n.x * 20;
  let az = sea.z + n.z * 20;
  if (coastDist(ax, az) > -45) {
    ax = sea.x;
    az = sea.z;
  }
  return { x: ax, z: az };
}

function build(r: Raw): IslandDef {
  const tx = lonToX(r.lon);
  const tz = latToZ(r.lat);
  const a = r.anchor ? { x: lonToX(r.anchor[0]), z: latToZ(r.anchor[1]) } : anchorFor(tx, tz);
  return {
    id: r.id,
    name: r.name,
    x: a.x,
    z: a.z,
    radius: 40,
    townX: tx,
    townZ: tz,
    lon: r.lon,
    lat: r.lat,
    phase: r.phase ?? 1,
    hidden: r.hidden ?? false,
    safeHarbor: r.safeHarbor ?? false,
    style: r.style,
    owner: r.owner,
    description: r.description,
    services: r.services ?? MARKET,
    maxUpgradeLevel: r.maxUpgradeLevel ?? 0,
    repairCostPerHp: r.repairCostPerHp ?? 2,
    prices: r.prices === null ? null : makePrices(r.prices ?? PR.greek, r.id),
    closedAtReputation: r.closedAtReputation,
  };
}

export const ISLANDS: IslandDef[] = RAW.map(build);

export const ISLAND_BY_ID = Object.fromEntries(ISLANDS.map((i) => [i.id, i])) as Record<IslandId, IslandDef>;

export const STARTING_ISLAND: IslandId = 'cezayir';

/** Belirli bir faza kadar sahnede olan yerler. */
export function activeIslands(phase: Phase = 1): IslandDef[] {
  return ISLANDS.filter((i) => i.phase <= phase);
}

/** Geriye uyumluluk: eski daire çarpışması yok; kara alanı kullanılır. */
export function solidRadius(isl: IslandDef): number {
  return isl.radius;
}
