import type { OwnerId } from './factions';
import type { RelicId } from './relics';
import type { EnemyTypeId, GoodId, IslandId } from './types';

/**
 * Hikâye: Cezayir'de bir şalupayla başlayan reisin Preveze'ye (28 Eylül 1538) uzanan yolu.
 * Kişiler dönemin gerçek reisleri (Hasan Ağa, Turgut Reis, Barbaros Hayreddin, Andrea Doria);
 * olaylar oyun için kurgulandı.
 */

export type Goal =
  /** Teslim alınan gemiyi yağmala. */
  | { kind: 'plunder'; n: number }
  /** Şu tarafların gemilerini yağmala ya da batır. */
  | { kind: 'beat'; n: number; owners: OwnerId[]; label: string }
  | { kind: 'deliver'; port: IslandId; good: GoodId; qty: number }
  | { kind: 'visit'; port: IslandId }
  /** Adı bilinen bir gemiyi bul ve hakkından gel. */
  | { kind: 'bounty'; name: string; type: EnemyTypeId; owner: OwnerId; near: IslandId; hpMult: number }
  | { kind: 'raid'; n: number }
  /** Bir limanın kalesini sustur. */
  | { kind: 'silence'; port: IslandId }
  /** En az bu kademede bir gemin olsun. */
  | { kind: 'tier'; tier: number }
  | { kind: 'treasure'; n: number }
  | { kind: 'battle'; port: IslandId };

export interface Reward {
  gold: number;
  nam: number;
  rel?: Partial<Record<OwnerId, number>>;
  /** Hazine haritası parçası. */
  pieces?: number;
  relic?: RelicId;
}

export interface Chapter {
  id: string;
  title: string;
  speaker: string;
  /** Bölüm başında gelen mektup (kısa: telefonda okunur). */
  text: string;
  goal: Goal;
  reward: Reward;
  /** Bu tarafla ilişki sıfırın altındaysa sıfıra çekilir: hikâye kapalı limana takılmasın. */
  peace?: OwnerId;
}

export const STORY: readonly Chapter[] = [
  {
    id: 'ilkAv',
    title: 'İlk Av',
    speaker: 'Hasan Ağa, Cezayir',
    text: 'Bir şalupa, on iki levent… Cezayir\'de söz hakkı ganimetle kazanılır. Bir tüccar gemisini teslim al, ondan sonra konuşalım.',
    goal: { kind: 'plunder', n: 1 },
    reward: { gold: 250, nam: 10 },
  },
  {
    id: 'erzak',
    title: "Turgut Reis'e Erzak",
    speaker: 'Hasan Ağa, Cezayir',
    text: 'Fena değil. Cerbe\'de Turgut Reis\'in leventleri aç; buğday burada ucuz. On ölçek götür, seni tanısın. Cerbe\'yi haritana işledim.',
    goal: { kind: 'deliver', port: 'cerbe', good: 'wheat', qty: 10 },
    reward: { gold: 400, nam: 12, rel: { cerbe: 15 }, pieces: 3 },
  },
  {
    id: 'harita',
    title: 'Kana Bulanmış Harita',
    speaker: 'Turgut Reis, Cerbe',
    text: 'Mert adamsın. Şu haritayı bir Ceneviz kaptanından aldım, benim peşine düşecek vaktim yok. İşaretli koya var, demirle, kaz. Çıkan senindir.',
    goal: { kind: 'treasure', n: 1 },
    reward: { gold: 200, nam: 15 },
  },
  {
    id: 'gemi',
    title: 'Şalupayla Olmaz',
    speaker: 'Turgut Reis, Cerbe',
    text: 'Önünde kadırgalar var, altında bir şalupa. Tersanesi olan bir limandan 2. kademe bir gemi al: Kalyata, Brigantin, hangisi gönlüne yatarsa.',
    goal: { kind: 'tier', tier: 2 },
    reward: { gold: 600, nam: 15 },
  },
  {
    id: 'rokko',
    title: 'Kanlı Rokko',
    speaker: 'Turgut Reis, Cerbe',
    text: 'Mesina boğazında Rokko diye bir haydut, bizim kayıkları çeviriyor. Bul onu. Batır ya da teslim al, fark etmez; ama adını denizden sil.',
    goal: { kind: 'bounty', name: 'Kanlı Rokko', type: 'corsairPolaka', owner: 'kalabriya', near: 'mesina', hpMult: 1.15 },
    reward: { gold: 900, nam: 25, rel: { cerbe: 10, ottoman: 5 } },
  },
  {
    id: 'ispanya',
    title: 'Habsburg\'un Yelkenleri',
    speaker: 'Hasan Ağa, Cezayir',
    text: 'Rokko\'yu duyduk, kahvelerde adın geçiyor. İspanya yine Cezayir\'e göz dikti. Üç İspanyol gemisini durdur ki hesabını bir daha yapsın.',
    goal: { kind: 'beat', n: 3, owners: ['spain'], label: 'İspanyol gemisi' },
    reward: { gold: 1200, nam: 30, rel: { ottoman: 10, cezayirReis: 10 } },
  },
  {
    id: 'akin',
    title: 'Karaya Çık',
    speaker: 'Hasan Ağa, Cezayir',
    text: 'Denizde iyisin, ya karada? Düşman bir kasabaya leventlerini çıkar. Kalesi varsa önce toplarla sustur; tayfan kalabalık olsun.',
    goal: { kind: 'raid', n: 1 },
    reward: { gold: 1500, nam: 35 },
  },
  {
    id: 'davet',
    title: 'Kaptan-ı Derya\'nın Daveti',
    speaker: 'Mühürlü mektup, İstanbul',
    text: 'Hayreddin Paşa donanmaya reis topluyor. Haçlı devletler Korfu\'da birleşmiş, başlarında Andrea Doria. Tersane-i Amire\'de bekleniyorsun.',
    goal: { kind: 'visit', port: 'istanbul' },
    reward: { gold: 1000, nam: 25, rel: { ottoman: 10 } },
    peace: 'ottoman',
  },
  {
    id: 'korfu',
    title: 'Korfu\'nun Topları',
    speaker: 'Barbaros Hayreddin Paşa',
    text: 'Doria\'nın donanması Korfu kalesinin gölgesinde toplanıyor. Kalenin toplarını sustur. Sonra Preveze\'ye gel; orada hesap göreceğiz.',
    goal: { kind: 'silence', port: 'korfu' },
    reward: { gold: 2500, nam: 50, rel: { ottoman: 10 } },
  },
  {
    id: 'preveze',
    title: 'Preveze, 28 Eylül 1538',
    speaker: 'Barbaros Hayreddin Paşa',
    text: 'Rüzgâr düştü, Doria kıpırdayamıyor. Turgut Reis ile Salih Reis yanında olacak. Preveze önündeki sancağa gel ve muharebeyi başlat!',
    goal: { kind: 'battle', port: 'preveze' },
    reward: { gold: 12000, nam: 300, rel: { ottoman: 30, cezayirReis: 20, cerbe: 20 }, relic: 'sancak' },
    peace: 'ottoman',
  },
];

export const EPILOGUE = {
  title: 'Akdeniz bir Türk gölü',
  speaker: 'Barbaros Hayreddin Paşa',
  text: 'Doria kaçtı, deniz bizim. Bu sancak artık senin direğinde dalgalansın. Limanlarda sana göre iş hep bulunur, reis; gömülü hazineler de cabası.',
};
