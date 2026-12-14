import * as THREE from 'three';
import type { IslandDef } from '../data/islands';
import type { PowerId } from '../data/types';
import { hashString, mulberry32, type Rng } from '../logic/rng';
import { GeoBuilder } from '../render/geoBuilder';
import { BEACH_W, coastDist, terrainHeight } from './land';
import * as M from './medDecor';

/** Devletlerin bayrak renkleri. */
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

const WALLS: Record<IslandDef['style'], number[]> = {
  ottoman: [0xf2ead8, 0xe9dcc4, 0xf7f2e6],
  italian: [0xe3b878, 0xd99a63, 0xead2a4, 0xc98f5f],
  iberian: [0xf6f1e6, 0xf0e6d0, 0xe8dcc0],
  maghreb: [0xf4efe4, 0xe6d3ae, 0xdcc49a],
  greek: [0xf8f8f4, 0xeeeae0],
  fortress: [0xcfc5ae, 0xd9d0bb],
  cove: [0xb7a68a, 0xa8977a],
};
const ROOFS: Record<IslandDef['style'], number[]> = {
  ottoman: [0xb5532e, 0xa64b2a],
  italian: [0xa8492b, 0xb85a33, 0x9c4426],
  iberian: [0xb8452b, 0xa63f28],
  maghreb: [0xb5532e],
  greek: [0x3f6fae, 0xb5532e],
  fortress: [0x8a4a2e],
  cove: [0x6b4f2e],
};

const pick = <T>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng() * a.length) % a.length];

interface Spot {
  x: number;
  z: number;
  h: number;
}

/** Şehir merkezinin çevresinde kurulabilir (alçak, düz, karada) noktalar. */
function spots(cx: number, cz: number, rng: Rng, count: number, rMax: number): Spot[] {
  const out: Spot[] = [];
  for (let n = 0; n < count * 12 && out.length < count; n++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * rMax;
    const x = cx + Math.sin(a) * r;
    const z = cz + Math.cos(a) * r;
    const d = coastDist(x, z);
    if (d < BEACH_W * 0.7 || d > 320) continue;
    const h = terrainHeight(x, z);
    const slope = Math.abs(terrainHeight(x + 4, z) - terrainHeight(x - 4, z)) + Math.abs(terrainHeight(x, z + 4) - terrainHeight(x, z - 4));
    if (slope > 5 || h > 55) continue;
    if (out.some((s) => Math.hypot(s.x - x, s.z - z) < 11)) continue;
    out.push({ x, z, h });
  }
  return out;
}

/** Bir limanın kasabası: kültüre göre evler, ibadethane, sur, iskele, bayrak. Grup yerel koordinatta. */
export function buildTown(def: IslandDef): THREE.Group {
  const rng = mulberry32(hashString(def.id));
  const group = new THREE.Group();
  const b = new GeoBuilder();
  // Şehir merkezini kıyıya yakın tut: demirleme noktasından karaya doğru yürü
  let cx = def.townX;
  let cz = def.townZ;
  const dx = def.townX - def.x;
  const dz = def.townZ - def.z;
  const len = Math.hypot(dx, dz) || 1;
  if (coastDist(cx, cz) > 200 || coastDist(cx, cz) < 10) {
    for (let t = 0; t < len + 400; t += 8) {
      const x = def.x + (dx / len) * t;
      const z = def.z + (dz / len) * t;
      if (coastDist(x, z) > 45) {
        cx = x;
        cz = z;
        break;
      }
    }
  }
  group.position.set(cx, 0, cz);
  const L = (x: number, z: number) => [x - cx, z - cz] as const;

  const walls = WALLS[def.style];
  const roofs = ROOFS[def.style];
  const big = def.services.shipyard ? 1.4 : def.services.market ? 1 : 0.7;
  const houses = spots(cx, cz, rng, Math.round(26 * big), 120 * big);
  houses.forEach((s, i) => {
    const [lx, lz] = L(s.x, s.z);
    const yaw = rng() * Math.PI * 2;
    if (i === 0) {
      if (def.style === 'ottoman') M.mosque(b, lx, s.h, lz, 1);
      else if (def.style === 'maghreb') {
        M.flatHouse(b, rng, lx, s.h, lz, yaw, pick(rng, walls), 1.5);
        M.squareMinaret(b, lx + 9, s.h, lz, 1);
      } else if (def.style === 'italian' || def.style === 'iberian') M.church(b, lx, s.h, lz, yaw, 1, pick(rng, walls), pick(rng, roofs));
      else if (def.style === 'greek') M.windmill(b, rng, lx, s.h, lz);
      else M.bastion(b, lx, s.h, lz, 6, 14);
      return;
    }
    if (def.style === 'maghreb' || (def.style === 'ottoman' && rng() < 0.35)) M.flatHouse(b, rng, lx, s.h, lz, yaw, pick(rng, walls));
    else M.roofHouse(b, rng, lx, s.h, lz, yaw, pick(rng, walls), pick(rng, roofs));
  });

  // Kale: sur halkası ve burçlar (kale tarzı veya tersaneli büyük liman)
  if (def.style === 'fortress' || def.services.shipyard) {
    const ring = spots(cx, cz, rng, 6, 70);
    for (const s of ring.slice(0, 4)) {
      const [lx, lz] = L(s.x, s.z);
      M.bastion(b, lx, s.h, lz, 5 + rng() * 2, 12 + rng() * 6);
    }
    for (let i = 0; i + 1 < Math.min(4, ring.length); i++) {
      const [ax, az] = L(ring[i].x, ring[i].z);
      const [bx, bz] = L(ring[i + 1].x, ring[i + 1].z);
      if (Math.hypot(bx - ax, bz - az) < 90) M.rampart(b, ax, ring[i].h, az, bx, ring[i + 1].h, bz, 9);
    }
  }

  // İskele: demirleme noktasına bakan kıyıdan denize
  for (let t = 0; t < len + 400; t += 4) {
    const x = def.x + (dx / len) * t;
    const z = def.z + (dz / len) * t;
    if (coastDist(x, z) > -2) {
      const [ax, az] = L(x, z);
      const [bx, bz] = L(x - (dx / len) * 34, z - (dz / len) * 34);
      M.pier(b, ax, az, bx, bz);
      M.banner(b, ax, Math.max(0, terrainHeight(x, z)), az, 12, POWER_COLORS[def.owner]);
      break;
    }
  }

  // Şehrin en yüksek noktasında büyük bayrak
  const top = houses.reduce<Spot | null>((m, s) => (!m || s.h > m.h ? s : m), null);
  if (top) {
    const [lx, lz] = L(top.x, top.z);
    M.banner(b, lx + 6, top.h, lz + 6, 18, POWER_COLORS[def.owner]);
  }

  if (b.count === 0) return group;
  const mesh = b.build(townMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

const townMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/** Kasabaları kameraya yakınken kurar, uzaklaşınca kaldırır. */
export class TownRenderer {
  readonly group = new THREE.Group();
  private readonly built = new Map<string, THREE.Group>();

  constructor(
    scene: THREE.Scene,
    private readonly places: readonly IslandDef[],
  ) {
    scene.add(this.group);
  }

  update(cx: number, cz: number, force = false): void {
    let budget = force ? Infinity : 1;
    for (const p of this.places) {
      const d = Math.hypot(p.townX - cx, p.townZ - cz);
      const have = this.built.get(p.id);
      if (d < 2300 && !have && budget > 0) {
        budget--;
        const g = buildTown(p);
        this.group.add(g);
        this.built.set(p.id, g);
      } else if (d > 2900 && have) {
        this.group.remove(have);
        have.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
        this.built.delete(p.id);
      }
    }
  }

  get count(): number {
    return this.built.size;
  }
}
