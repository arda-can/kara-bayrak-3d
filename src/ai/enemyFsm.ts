import type { EnemyBehavior } from '../data/enemies';
import { CONFIG } from '../data/config';
import { shouldSurrender } from '../logic/rules';

/**
 * Dolaş → Fark Et → Kaç / Saldır → Teslim / Bat.
 * 'released': bordalanıp ganimeti alınmış, serbest bırakılmış gemi.
 * Bu dosya Three.js'ten bağımsızdır ve test edilir.
 */
export type AiState = 'wander' | 'alert' | 'flee' | 'attack' | 'surrendered' | 'released' | 'sinking';

export interface FsmInput {
  state: AiState;
  timeInState: number;
  behavior: EnemyBehavior;
  /** Oyuncuya uzaklık. */
  dist: number;
  hp: number;
  maxHp: number;
  crew: number;
  maxCrew: number;
  /** Oyuncu bu gemiye ateş etti mi? */
  provoked: boolean;
  playerAlive: boolean;
  detectRange: number;
  loseRange: number;
  alertTime: number;
  /** Tüccar korkusu: false ise 'flee' gemileri oyuncuyu görmezden gelir (düşük Nam). Varsayılan true. */
  fearsPlayer?: boolean;
}

function noticesPlayer(i: FsmInput): boolean {
  if (!i.playerAlive) return false;
  switch (i.behavior) {
    case 'retaliate':
      return i.provoked;
    case 'flee':
      return i.provoked || (i.fearsPlayer !== false && i.dist < i.detectRange);
    case 'hunt':
    case 'aggressive':
    case 'boss':
      return i.provoked || i.dist < i.detectRange;
  }
}

export function nextState(i: FsmInput): AiState {
  if (i.hp <= 0 || i.state === 'sinking') return 'sinking';
  if (i.state === 'released' || i.state === 'surrendered') return i.state;
  const merchant = i.behavior === 'flee';
  const hpFrac = merchant ? CONFIG.surrender.merchantHpFrac : CONFIG.surrender.hpFrac;
  const crewFrac = merchant ? CONFIG.surrender.merchantCrewFrac : CONFIG.surrender.crewFrac;
  if (shouldSurrender(i.hp, i.maxHp, i.crew, i.maxCrew, hpFrac, crewFrac)) return 'surrendered';

  switch (i.state) {
    case 'wander':
      return noticesPlayer(i) ? 'alert' : 'wander';
    case 'alert':
      if (!i.playerAlive) return 'wander';
      if (i.timeInState >= i.alertTime) return i.behavior === 'flee' ? 'flee' : 'attack';
      return 'alert';
    case 'flee':
      return !i.playerAlive || i.dist > i.loseRange ? 'wander' : 'flee';
    case 'attack':
      return !i.playerAlive || i.dist > i.loseRange ? 'wander' : 'attack';
  }
}
