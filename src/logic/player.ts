import type { GroupId } from '../data/factions';
import { startRelations, type Relations } from './relations';
import type { RaidMemory } from './raid';
import type { Holdings } from './workshops';
import { GOOD_IDS } from '../data/goods';
import { STARTING_ISLAND } from '../data/islands';
import { SHIPS, STARTING_SHIP } from '../data/ships';
import type { AmmoId, GoodId, IslandId, ShipId, UpgradeId } from '../data/types';
import { UPGRADE_IDS } from '../data/upgrades';
import type { RelicId } from '../data/relics';
import { newQuestLog, type QuestLog } from './quests';
import type { Treasure } from './treasure';
import type { FleetShip } from './fleet';

export interface PlayerState {
  shipId: ShipId;
  upgrades: Record<UpgradeId, number>;
  hp: number;
  gold: number;
  cargo: Record<GoodId, number>;
  lastPort: IslandId;
  discovered: IslandId[];
  stats: { plundered: number; sunk: number; deaths: number };
  // --- Faz 2-3 alanları: kayıt formatında şimdiden yer alır, Faz 1'de kullanılmaz ---
  /** Ün (aranma), 0-5 yıldız. */
  reputation: number;
  crew: number;
  /** Moral 0-100. */
  morale: number;
  ammo: AmmoId;
  /** Hazine haritası parçaları (0-3). */
  mapPieces: number;
  /** Nam puanı (seviye 1-20, bkz. logic/crew). */
  nam: number;
  /** Taraflarla ilişkiler. */
  rel: Relations;
  /** Katıldığın korsan grubu. */
  group: GroupId | null;
  /** Yağmalanan kasabalar ve susturulan kaleler. */
  raids: RaidMemory;
  /** Limanlardaki atölyeler (yatırımlar). */
  holdings: Holdings;
  /** Hikâye ve alınmış ilanlar. */
  quests: QuestLog;
  /** Haritası tamamlanmış, henüz kazılmamış hazine. */
  treasure: Treasure | null;
  /** Bulunan yadigârlar (kalıcı küçük üstünlükler). */
  relics: RelicId[];
  treasuresFound: number;
  /** Yanında yüzen gemiler. */
  fleet: FleetShip[];
}

export function emptyCargo(): Record<GoodId, number> {
  return Object.fromEntries(GOOD_IDS.map((g) => [g, 0])) as Record<GoodId, number>;
}

export function emptyUpgrades(): Record<UpgradeId, number> {
  return Object.fromEntries(UPGRADE_IDS.map((u) => [u, 0])) as Record<UpgradeId, number>;
}

export function createNewPlayer(): PlayerState {
  const ship = SHIPS[STARTING_SHIP];
  return {
    shipId: ship.id,
    upgrades: emptyUpgrades(),
    hp: ship.hp,
    gold: 100,
    cargo: emptyCargo(),
    lastPort: STARTING_ISLAND,
    discovered: [STARTING_ISLAND],
    stats: { plundered: 0, sunk: 0, deaths: 0 },
    reputation: 0,
    crew: ship.crew,
    morale: 100,
    ammo: 'ball',
    mapPieces: 0,
    nam: 0,
    rel: startRelations(),
    group: null,
    raids: { raided: {}, silenced: {} },
    holdings: {},
    quests: newQuestLog(),
    treasure: null,
    relics: [],
    treasuresFound: 0,
    fleet: [],
  };
}
