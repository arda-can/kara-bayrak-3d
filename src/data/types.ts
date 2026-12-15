export type GoodId =
  | 'wheat' | 'salt' | 'fish' | 'cheese' | 'oil' | 'wine' | 'sugar'
  | 'timber' | 'tar' | 'rope' | 'iron' | 'powder'
  | 'cotton' | 'wool' | 'alum' | 'madder'
  | 'silk' | 'velvet' | 'pepper' | 'glass' | 'coral' | 'amber' | 'silver';
export type ShipId =
  | 'kayik' | 'sloop' | 'tartane'
  | 'kalyata' | 'brigantine' | 'pinas'
  | 'sebek' | 'corvette' | 'carrack'
  | 'kadirga' | 'frigate' | 'galleon'
  | 'bastarda' | 'manowar' | 'flagship'
  | 'feluka' | 'karavela' | 'polaka' | 'barca' | 'kapudane';
export type UpgradeId = 'hull' | 'cannons' | 'sails' | 'rudder' | 'cargo' | 'gunCrew';
export type IslandId =
  | 'cezayir' | 'cerbe' | 'tetuan' | 'tunus' | 'bicaye' | 'bona' | 'oran' | 'trablus' | 'kemikResifi'
  | 'lizbon' | 'lagos' | 'kadis' | 'cebelitarik' | 'tanca' | 'malaga' | 'kartagena' | 'valensiya' | 'barselona' | 'mayorka'
  | 'marsilya' | 'tulon' | 'cenova' | 'livorno' | 'aceccio' | 'kalyari' | 'ostia' | 'napoli' | 'palermo' | 'mesina' | 'malta'
  | 'venedik' | 'ankona' | 'senj' | 'ragusa' | 'bari' | 'korfu'
  | 'preveze' | 'modon' | 'mani' | 'kandiye' | 'naksos' | 'sakiz' | 'midilli' | 'rodos' | 'selanik' | 'gelibolu' | 'istanbul' | 'izmir'
  | 'antalya' | 'alaiye' | 'magosa' | 'beyrut' | 'iskenderiye' | 'dimyat';
/** 1538'in devletleri (limanların sahipleri); 'corsair' = korsan yuvası. */
export type PowerId =
  | 'ottoman' | 'venice' | 'spain' | 'papal' | 'genoa' | 'france' | 'portugal' | 'malta' | 'tunis' | 'morocco' | 'ragusa' | 'corsair' | 'none';
export type EnemyTypeId =
  | 'merchantSloop'
  | 'merchantGalleon'
  | 'navyPatrol'
  | 'navyFrigate'
  | 'rivalPirate'
  | 'corsairGalliot'
  | 'ghostGalleon'
  | 'merchantTartane'
  | 'merchantCarrack'
  | 'navyGalley'
  | 'corsairPolaka';
/** Mermi tipleri. Faz 1'de yalnızca 'ball' (Gülle) kullanılır. */
export type AmmoId = 'ball' | 'chain' | 'grape';
export type Faction = 'player' | 'merchant' | 'navy' | 'pirate' | 'ghost';
export type Phase = 1 | 2 | 3;
