import { CONFIG } from '../data/config';
import { UPGRADES } from '../data/upgrades';
import { DEG, angleDiff, bearing, clamp } from './mathx';
import { randRange, type Rng } from './rng';

export type Side = 'port' | 'starboard';
export const SIDES: readonly Side[] = ['port', 'starboard'];

export interface Pose {
  x: number;
  z: number;
  heading: number;
}

export interface Shot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Ateşlenmeden önceki gecikme (sn). */
  delay: number;
}

/** Bordanın baktığı yön. İskele (sol) = heading + 90°, sancak (sağ) = heading - 90°. */
export function beamHeading(heading: number, side: Side): number {
  return heading + (side === 'port' ? Math.PI / 2 : -Math.PI / 2);
}

/** Hedef geminin hangi bordasında? */
export function sideOfTarget(p: Pose, tx: number, tz: number): Side {
  return angleDiff(bearing(p.x, p.z, tx, tz), p.heading) >= 0 ? 'port' : 'starboard';
}

/** Hedef, verilen bordanın ateş yayı (varsayılan ~70°) içinde mi? */
export function isInBroadsideArc(
  p: Pose,
  side: Side,
  tx: number,
  tz: number,
  arcDeg: number = CONFIG.combat.arcDeg,
): boolean {
  const off = angleDiff(bearing(p.x, p.z, tx, tz), beamHeading(p.heading, side));
  return Math.abs(off) <= (arcDeg / 2) * DEG;
}

/** Hedefe nişan için borda eksenine göre sapma; yay sınırına kırpılır. */
export function aimOffsetFor(p: Pose, side: Side, tx: number, tz: number, arcDeg: number = CONFIG.combat.arcDeg): number {
  const off = angleDiff(bearing(p.x, p.z, tx, tz), beamHeading(p.heading, side));
  const half = (arcDeg / 2) * DEG;
  return clamp(off, -half, half);
}

/**
 * Güllenin tam `range` uzaklıkta suya düşmesi için gereken dikey hız.
 * y(t) = h0 + vy*t - g*t²/2 = 0, t = range / speed.
 */
export function launchVerticalSpeed(
  range: number = CONFIG.combat.range,
  speed: number = CONFIG.combat.ballSpeed,
  gravity: number = CONFIG.combat.gravity,
  h0: number = CONFIG.combat.muzzleHeight,
): number {
  const t = range / speed;
  return (0.5 * gravity * t * t - h0) / t;
}

/**
 * Bir borda salvosu üretir. Toplar gövde boyunca dizilir, bordaya dik,
 * hafif yelpaze ve rastgele sapmayla ateşlenir. aimOffset AI nişanı içindir.
 */
export function broadsideShots(
  p: Pose,
  dims: { length: number; width: number },
  cannons: number,
  side: Side,
  rng: Rng,
  aimOffset = 0,
  opts: { rangeMult?: number; spreadDeg?: number } = {},
): Shot[] {
  const c = CONFIG.combat;
  const rangeMult = opts.rangeMult ?? 1;
  const spread = opts.spreadDeg ?? 0;
  const half = (c.arcDeg / 2) * DEG;
  const base = beamHeading(p.heading, side);
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  const bx = Math.sin(base);
  const bz = Math.cos(base);
  const vy = launchVerticalSpeed(c.range * rangeMult);
  const shots: Shot[] = [];
  for (let i = 0; i < cannons; i++) {
    // -0.5..0.5: gövde boyunca konum (kıçtan başa)
    const t = cannons === 1 ? 0 : i / (cannons - 1) - 0.5;
    const along = t * dims.length * 0.6;
    // Baştaki toplar hafif öne, kıçtakiler hafif arkaya bakar (yelpaze)
    const fanSign = side === 'port' ? -1 : 1;
    const fan = fanSign * t * c.fanDeg * DEG;
    const jitter = randRange(rng, -c.jitterDeg - spread, c.jitterDeg + spread) * DEG;
    const off = clamp(aimOffset + fan + jitter, -half, half);
    const dir = base + off;
    const speed = c.ballSpeed * randRange(rng, 0.96, 1.04);
    shots.push({
      x: p.x + fx * along + bx * dims.width * 0.5,
      y: c.muzzleHeight,
      z: p.z + fz * along + bz * dims.width * 0.5,
      vx: Math.sin(dir) * speed,
      vy,
      vz: Math.cos(dir) * speed,
      delay: cannons === 1 ? 0 : rng() * c.salvoStagger,
    });
  }
  return shots;
}

export function stepBall(
  b: { x: number; y: number; z: number; vx: number; vy: number; vz: number },
  dt: number,
  gravity: number = CONFIG.combat.gravity,
): void {
  b.vy -= gravity * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
}

/** Nokta, geminin yönlü kutusu içinde ve isabet yüksekliğinin altında mı? */
export function pointHitsShip(
  px: number,
  py: number,
  pz: number,
  ship: Pose & { length: number; width: number },
  hitHeight: number = CONFIG.combat.hitHeight,
): boolean {
  if (py > hitHeight) return false;
  const dx = px - ship.x;
  const dz = pz - ship.z;
  const fx = Math.sin(ship.heading);
  const fz = Math.cos(ship.heading);
  const along = dx * fx + dz * fz;
  const across = dx * fz - dz * fx;
  return Math.abs(along) <= ship.length / 2 && Math.abs(across) <= ship.width / 2;
}

/** Hareketli hedef için önden nişan noktası (tek adımlı tahmin). */
export function leadPoint(
  sx: number,
  sz: number,
  tx: number,
  tz: number,
  tvx: number,
  tvz: number,
  ballSpeed: number = CONFIG.combat.ballSpeed,
): { x: number; z: number } {
  const t = Math.hypot(tx - sx, tz - sz) / ballSpeed;
  return { x: tx + tvx * t, z: tz + tvz * t };
}

/** Toplar geliştirmesi: seviye başına +%12 hasar. */
export function ballDamage(base: number, cannonsLevel: number): number {
  return base * (1 + UPGRADES.cannons.perLevel * cannonsLevel);
}

/** Top Ekibi geliştirmesi: seviye başına -%8 dolma süresi. */
export function reloadTime(base: number, gunCrewLevel: number): number {
  return base * (1 + UPGRADES.gunCrew.perLevel * gunCrewLevel);
}

export function applyDamage(hp: number, damage: number): number {
  return Math.max(0, hp - Math.max(0, damage));
}
