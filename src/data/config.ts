import { HALF_H, HALF_W } from '../world/geo';
import type { Phase } from './types';

/**
 * Tüm denge ve kural sabitleri. Oyunun hissini değiştirmek için yalnızca
 * src/data/ altındaki dosyaları düzenlemek yeterli olmalı.
 */
export const CONFIG = {
  /** Etkin faz: adalar ve düşmanlar bu faza kadar olanlarla sınırlanır. */
  phase: 1 as Phase,

  world: {
    size: 8000,
    /** Kenardan bu kadar içeride akıntı ve sis başlar. */
    borderZone: 220,
    /** Sınır akıntısının en yüksek itme hızı (birim/sn). En hızlı geminin hızından büyük olmalı. */
    borderPush: 60,
    /** Bir adaya bu mesafeden yaklaşınca haritada keşfedilir. */
    discoverRange: 520,
    /** Gemilerin adaya çarptığı çevre: ada yarıçapının bu oranı. */
    islandSolid: 0.95,
    /** Güllelerin adaya çarptığı çevre: ada yarıçapının bu oranı. */
    islandShot: 0.9,
  },

  time: {
    /** 1 oyun günü = 3 gerçek dakika. */
    dayLengthSec: 180,
  },

  wind: {
    changeMinSec: 120,
    changeMaxSec: 180,
    /** Rüzgârın hedef yöne dönme hızı (rad/sn). */
    turnRate: 0.06,
    /** Tek değişimde en fazla yön kayması (rad). */
    maxShift: 2.2,
    tail: 1.0,
    beam: 0.8,
    /** Karşıdan rüzgâr: eskiden 0.35'ti, büyük gemiler orsada neredeyse duruyordu. */
    head: 0.45,
    /** Kürekli gemilerde kürekçiler en az bu kadarını sağlar (rüzgâr karşıdan da olsa). */
    oarFloor: 0.7,
  },

  sailing: {
    /** Yelken kademeleri: dur, yarım, tam. */
    sailFactors: [0, 0.5, 1] as readonly number[],
    /** Sıfırdan azami hıza çıkma süresi (sn). */
    accelTime: 4,
    /** Azami hızdan durma süresi (sn). */
    decelTime: 3.5,
    /** Dururken dümenin etkisi (tam hızdakinin oranı). */
    minTurnFactor: 0.35,
    /** Karaya değen gemide dururken dümenin etkisi: burnuyla kıyıya takılan büyük gemi de dönüp kurtulsun. */
    groundTurnFactor: 0.75,
    /** Dümenin hedef konuma gelme hızı (1/sn). */
    rudderRate: 3,
  },

  combat: {
    range: 250,
    reloadSec: 4,
    /** Bordanın ateş edebildiği toplam yay (derece). */
    arcDeg: 70,
    ballSpeed: 150,
    gravity: 12,
    muzzleHeight: 3,
    /** Güllenin gemiye isabet sayılabileceği azami yükseklik. */
    hitHeight: 10,
    /** Oyuncu güllesinin taban hasarı. */
    baseDamage: 10,
    /** Bir salvonun yelpaze açıklığı (derece). */
    fanDeg: 4,
    /** Her güllenin rastgele sapması (± derece). */
    jitterDeg: 1.5,
    /** Salvodaki toplar bu süreye yayılarak ateşlenir (sn). */
    salvoStagger: 0.15,
  },

  surrender: {
    hpFrac: 0.2,
    crewFrac: 0.25,
    /** Tüccarlar savaşçı değil: savaş gemisinden biraz önce, %70 hasarda teslim olur. */
    merchantHpFrac: 0.3,
    merchantCrewFrac: 0.3,
  },

  death: {
    goldLossFrac: 0.3,
    respawnHpFrac: 0.5,
    /** Batış animasyonu süresi (sn). */
    sinkDuration: 5,
    /** Yeniden doğunca koruma süresi (sn): kale ve düşman hasarı yok. */
    graceSec: 8,
  },

  loot: {
    /** Batırılan gemiden sandık olarak kalan ganimet oranı. */
    sinkFrac: 0.5,
    crateLifetimeSec: 30,
    crateCount: 3,
    cratePickupRange: 16,
    boardRange: 48,
  },

  crew: {
    /** Günlük ücret ve erzak, adam başı (altın). Harita seyrindeki kumanya ile aynı oran. */
    wagePerDay: 0.6,
  },

  economy: {
    /** Günlük fiyat dalgalanması (±). */
    fluctuation: 0.2,
    /** Satış fiyatı = alış fiyatı x bu oran. */
    sellSpread: 0.85,
    /** Satılan/alınan birim başına fiyat baskısı. */
    pressurePerUnit: 0.02,
    pressureMax: 0.5,
    /** Oyun günü başına baskının toparlanması. */
    pressureRecoveryPerDay: 0.25,
  },

  upgrades: {
    priceGrowth: 1.6,
    maxLevel: 5,
  },

  port: {
    /** Ada kıyısından bu mesafe içinde liman bölgesi sayılır. */
    dockRange: 75,
    /** Liman menüsünün açılması için azami hız. */
    maxDockSpeed: 9,
  },

  spawn: {
    /** Korsan grubu gemisi doğma olasılığı. */
    corsairChance: 0.25,
    minEnemies: 38,
    maxEnemies: 52,
    /** Oyuncunun çevresinde hedeflenen hareketli gemi trafiği. */
    nearbyEnemies: 10,
    nearbyRange: 1900,
    /** Yalnızca bu mesafeden uzaktaki, savaşa girmemiş gemiler yeniden dağıtılır. */
    recycleDist: 2800,
    /** Yeni gemilerin üst üste doğmasını önler. */
    shipSpacing: 150,
    /** Her bu kadar yağmada hedef düşman sayısı 1 artar. */
    plunderPerExtraEnemy: 2,
    /** Düşman, oyuncudan en az bu kadar uzakta doğar. */
    minPlayerDist: 1500,
    navyChanceBase: 0.25,
    navyChancePerPlunder: 0.02,
    navyChanceMax: 0.5,
  },

  ai: {
    alertTime: 1.2,
    /** Saldıran gemi bu mesafeye girince borda vermeye döner. */
    broadsideDist: 170,
  },
} as const;

/** Eski kare dünya ölçüsü yerine Akdeniz dikdörtgeni (geo.ts). Geriye uyum için en küçük yarı ölçü. */
export const HALF_WORLD = Math.min(HALF_W, HALF_H);
export { HALF_W, HALF_H };
