import { CONFIG, HALF_H, HALF_W } from '../data/config';
import { coastDist, seaward } from '../world/land';
import type { IslandDef } from '../data/islands';
import type { Enemy, Ship } from '../entities/ship';
import { SIDES, aimOffsetFor, isInBroadsideArc, leadPoint, type Side } from '../logic/combat';
import { DEG, angleDiff, bearing, clamp, dist, moveToward } from '../logic/mathx';
import { randRange, type Rng } from '../logic/rng';
import { nextState } from './enemyFsm';
import { pickWaypoint } from './spawnRules';

export interface AiWorld {
  player: Ship;
  playerAlive: boolean;
  windDir: number;
  dt: number;
  rng: Rng;
  islands: readonly IslandDef[];
  fire(e: Enemy, side: Side, aimOffset: number): void;
  onSurrender(e: Enemy): void;
  /** Tüccarlar oyuncudan korkuyor mu (Nam seviyesine bağlı). */
  merchantFear?: boolean;
  /** Görüş çarpanı (gece düşman seni geç fark eder). */
  visibility?: number;
}

/** Karadan ve harita kenarından kaçınacak şekilde istenen yönü düzeltir (ileriye bakan sondalar). */
export function avoidObstacles(e: Enemy, desired: number, _islands: readonly IslandDef[]): number {
  const bx = HALF_W - CONFIG.world.borderZone - 60;
  const bz = HALF_H - CONFIG.world.borderZone - 60;
  if (Math.abs(e.kin.x) > bx || Math.abs(e.kin.z) > bz) return bearing(e.kin.x, e.kin.z, 0, 0);
  const x = e.kin.x;
  const z = e.kin.z;
  const free = (h: number): number => {
    // İleriye doğru ilk kara (yakın sondalar ağır basar); 0 = engel yok
    let block = 0;
    for (const [d, w] of [[50, 1], [120, 0.75], [220, 0.45]] as const) {
      if (coastDist(x + Math.sin(h) * d, z + Math.cos(h) * d) > -35) block = Math.max(block, w);
    }
    return block;
  };
  const ahead = free(desired);
  if (ahead === 0) return desired;
  // En yakın açık yönü ara: sağa ve sola artan açılarla
  for (const da of [0.35, 0.7, 1.05, 1.4, 1.8, 2.3, 2.8]) {
    const l = free(desired + da);
    const r = free(desired - da);
    if (l === 0 || r === 0) {
      const dir = l === 0 && (r !== 0 || coastDist(x + Math.sin(desired + da) * 160, z + Math.cos(desired + da) * 160) < coastDist(x + Math.sin(desired - da) * 160, z + Math.cos(desired - da) * 160)) ? 1 : -1;
      return desired + dir * da * clamp(0.6 + ahead, 0, 1);
    }
  }
  // Sıkıştı: açık denize dön
  const n = seaward(x, z);
  return Math.atan2(n.x, n.z);
}

/** Bir düşmanın bir fizik adımı: durum geçişi, dümen/yelken kararı ve ateş. */
export function updateEnemy(e: Enemy, w: AiWorld): void {
  const p = w.player.kin;
  const d = dist(e.kin.x, e.kin.z, p.x, p.z);

  const prev = e.ai;
  const next = nextState({
    state: prev,
    timeInState: e.aiTime,
    behavior: e.behavior,
    dist: d,
    hp: e.hp,
    maxHp: e.maxHp,
    crew: e.crew,
    maxCrew: e.maxCrew,
    provoked: e.provoked,
    playerAlive: w.playerAlive,
    detectRange: e.def.detectRange * (e.tag ? 1 : (w.visibility ?? 1)),
    loseRange: e.def.loseRange,
    alertTime: CONFIG.ai.alertTime,
    fearsPlayer: w.merchantFear,
  });
  if (next !== prev) {
    e.ai = next;
    e.aiTime = 0;
    if (next === 'surrendered') w.onSurrender(e);
    if (next === 'wander') {
      e.provoked = false;
      e.wp = pickWaypoint(w.rng, w.islands, e.kin.x, e.kin.z);
    }
  } else {
    e.aiTime += w.dt;
  }

  let desired = e.kin.heading;
  let sail = 1;

  switch (e.ai) {
    case 'wander':
    case 'released': {
      if (dist(e.kin.x, e.kin.z, e.wp.x, e.wp.z) < 90) e.wp = pickWaypoint(w.rng, w.islands, e.kin.x, e.kin.z);
      desired = bearing(e.kin.x, e.kin.z, e.wp.x, e.wp.z);
      sail = e.ai === 'released' ? 2 : 1;
      break;
    }
    case 'alert':
      sail = 1;
      break;
    case 'flee': {
      // Oyuncudan uzağa, mümkünse rüzgârı arkaya alarak
      const away = bearing(p.x, p.z, e.kin.x, e.kin.z);
      desired = away + clamp(angleDiff(w.windDir, away), -0.5, 0.5);
      sail = 2;
      // Silahlı tüccar kaçarken bordası oyuncuya denk gelirse karşılık verir
      if (e.provoked && e.damage > 0 && e.cannonsPerSide > 0 && d < CONFIG.combat.range * 0.85) {
        for (const side of SIDES) {
          if (e.reload[side] <= 0 && isInBroadsideArc(e.kin, side, p.x, p.z)) {
            const err = randRange(w.rng, -e.def.accuracyDeg, e.def.accuracyDeg) * DEG;
            w.fire(e, side, aimOffsetFor(e.kin, side, p.x, p.z) + err);
          }
        }
      }
      break;
    }
    case 'attack': {
      const aim = leadPoint(e.kin.x, e.kin.z, p.x, p.z, Math.sin(p.heading) * p.speed, Math.cos(p.heading) * p.speed);
      if (d > CONFIG.ai.broadsideDist) {
        desired = bearing(e.kin.x, e.kin.z, aim.x, aim.z);
        sail = 2;
      } else {
        // Bordayı oyuncuya çevir
        const toP = bearing(e.kin.x, e.kin.z, p.x, p.z);
        const a = toP + Math.PI / 2;
        const b = toP - Math.PI / 2;
        desired = Math.abs(angleDiff(a, e.kin.heading)) < Math.abs(angleDiff(b, e.kin.heading)) ? a : b;
        sail = 1;
      }
      if (d < CONFIG.combat.range * 0.95 && e.cannonsPerSide > 0 && e.damage > 0) {
        for (const side of SIDES) {
          if (e.reload[side] <= 0 && isInBroadsideArc(e.kin, side, aim.x, aim.z)) {
            const err = randRange(w.rng, -e.def.accuracyDeg, e.def.accuracyDeg) * DEG;
            w.fire(e, side, aimOffsetFor(e.kin, side, aim.x, aim.z) + err);
          }
        }
      }
      break;
    }
    case 'surrendered':
    case 'sinking':
      sail = 0;
      break;
  }

  const stopped = e.ai === 'surrendered' || e.ai === 'sinking';
  if (!stopped) desired = avoidObstacles(e, desired, w.islands);
  e.kin.sail = sail;
  const target = stopped ? 0 : clamp(angleDiff(desired, e.kin.heading) * 2.5, -1, 1);
  e.rudder = moveToward(e.rudder, target, CONFIG.sailing.rudderRate * w.dt);
}
