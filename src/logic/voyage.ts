import { CONFIG } from '../data/config';
import type { IslandDef } from '../data/islands';
import { clamp, dist } from './mathx';
import type { Rng } from './rng';

/** Limanlar arası yolculuk (hızlı seyir, ama anında değil): süre, kumanya ve yol olayları. Saf, test edilir. */

export type VoyageEvent = 'calm' | 'fairWind' | 'storm' | 'corsairs' | 'merchant';

export interface VoyagePlan {
  /** Kıyı dolaşmasıyla yaklaşık rota uzunluğu (birim). */
  routeLen: number;
  /** Oyun içinde geçen süre (sn). */
  gameSec: number;
  /** Gün olarak (gösterim). */
  days: number;
  /** Ekrandaki geçiş süresi (gerçek sn). */
  animSec: number;
  /** Kumanya ve tayfa ücreti. */
  cost: number;
  event: VoyageEvent;
  /** Olayın yolculuğun hangi noktasında olduğu (0..1). */
  eventAt: number;
}

/** Ortalama rüzgârla seyir hızı çarpanı ve kıyı dolaşma payı. */
const WIND_AVG = 0.75;
const DETOUR = 1.3;
/** Seyir sırasında zaman, normal oyuna göre bu kadar hızlı akar (geçişte). */
export const MIN_VOYAGE_DIST = 900;

export function planVoyage(
  from: { x: number; z: number },
  to: IslandDef,
  maxSpeed: number,
  crew: number,
  rng: Rng,
  dangerBias = 0,
  risk = 1,
): VoyagePlan {
  const routeLen = dist(from.x, from.z, to.x, to.z) * DETOUR;
  const gameSec = routeLen / Math.max(5, maxSpeed * WIND_AVG);
  const days = gameSec / CONFIG.time.dayLengthSec;
  const animSec = clamp(2.5 + routeLen / 6000, 3, 9);
  const cost = Math.ceil(crew * Math.max(0.25, days) * 0.6);
  const event = rollEvent(rng, routeLen, dangerBias, risk);
  return { routeLen, gameSec, days, animSec, cost, event, eventAt: 0.35 + rng() * 0.35 };
}

/** Uzun yolculukta olay olasılığı artar; dangerBias (0..1) korsan sularında karşılaşmayı artırır. risk: kötü olay çarpanı (Usturlap). */
export function rollEvent(rng: Rng, routeLen: number, dangerBias = 0, risk = 1): VoyageEvent {
  const long = clamp(routeLen / 12000, 0.2, 1);
  const pCorsair = (0.12 * long + 0.18 * dangerBias) * risk;
  const pStorm = 0.1 * long * risk;
  const pMerchant = 0.08 * long;
  const pFair = 0.15;
  const r = rng();
  if (r < pCorsair) return 'corsairs';
  if (r < pCorsair + pStorm) return 'storm';
  if (r < pCorsair + pStorm + pMerchant) return 'merchant';
  if (r < pCorsair + pStorm + pMerchant + pFair) return 'fairWind';
  return 'calm';
}

/** Olay yolculuğu yarıda keser mi (denizde karşılaşma). */
export function interrupts(e: VoyageEvent): boolean {
  return e === 'corsairs' || e === 'merchant';
}

export const EVENT_TEXT: Record<VoyageEvent, string> = {
  calm: 'Deniz sakin, yelkenler dolu.',
  fairWind: 'Kuyruk rüzgârı! Yolculuk kısaldı.',
  storm: 'Fırtına! Direkler inledi, dalgalar güverteyi süpürdü.',
  corsairs: 'Ufukta korsan yelkenleri! Seyir yarıda kaldı.',
  merchant: 'Yüklü bir tüccar gemisi görüldü! Seyir yarıda kaldı.',
};

/** Fırtına hasarı: canın %12'si ve birkaç tayfa. */
export function stormDamage(maxHp: number, crew: number, rng: Rng): { hp: number; crew: number } {
  return { hp: Math.round(maxHp * 0.12), crew: Math.min(crew, Math.floor(rng() * 4)) };
}
