import { POWER_COLORS } from '../data/factions';
import * as THREE from 'three';
import type { IslandDef } from '../data/islands';
import type { PowerId } from '../data/types';
import { hashString, mulberry32, type Rng } from '../logic/rng';
import { GeoBuilder } from '../render/geoBuilder';
import { BEACH_W, coastDist, terrainHeight } from './land';
import * as M from './medDecor';
import { flagTexture } from '../render/flags';
import { portOwner } from '../logic/relations';
import { releaseLamp, townLamps } from '../render/lamps';
import { TOWN_RADIUS, townCenter, townSize, type TownSize } from './townPlan';

export { townSize, type TownSize } from './townPlan';
import type { OwnerId } from '../data/factions';

/** Devletlerin bayrak renkleri. */
export { POWER_COLORS };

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

interface SpotOpts {
  gap?: number;
  slope?: number;
  maxH?: number;
  /** Kıyıdan en az / en çok uzaklık. */
  minCoast?: number;
  maxCoast?: number;
  avoid?: { x: number; z: number; r: number }[];
  /** Halka içinde ara (şehrin dışı: tarlalar, değirmenler). */
  rMin?: number;
}

/** Şehir merkezinin çevresinde kurulabilir (alçak, düz, karada) noktalar. */
/** Yer seçimi parça parça yapılır (yield): büyük şehir kurulumu birkaç kareye yayılabilsin. */
function* spots(cx: number, cz: number, rng: Rng, count: number, rMax: number, o: SpotOpts = {}): Generator<void, Spot[], void> {
  const gap = o.gap ?? 11;
  const out: Spot[] = [];
  for (let n = 0; n < count * 14 && out.length < count; n++) {
    if ((n & 63) === 63) yield;
    const a = rng() * Math.PI * 2;
    const r0 = o.rMin ?? 0;
    const r = Math.sqrt(r0 * r0 + rng() * (rMax * rMax - r0 * r0));
    const x = cx + Math.sin(a) * r;
    const z = cz + Math.cos(a) * r;
    const d = coastDist(x, z);
    if (d < (o.minCoast ?? BEACH_W * 0.7) || d > (o.maxCoast ?? 320)) continue;
    const h = terrainHeight(x, z);
    const slope = Math.abs(terrainHeight(x + 4, z) - terrainHeight(x - 4, z)) + Math.abs(terrainHeight(x, z + 4) - terrainHeight(x, z - 4));
    if (slope > (o.slope ?? 5) || h > (o.maxH ?? 55)) continue;
    if (out.some((s) => Math.hypot(s.x - x, s.z - z) < gap)) continue;
    if (o.avoid?.some((v) => Math.hypot(v.x - x, v.z - z) < v.r)) continue;
    out.push({ x, z, h });
  }
  return out;
}

const SIZES: Record<TownSize, { houses: number; r: number; gap: number; s: number }> = {
  city: { houses: 260, r: TOWN_RADIUS.city, gap: 12, s: 1.25 },
  large: { houses: 140, r: TOWN_RADIUS.large, gap: 12.5, s: 1.05 },
  town: { houses: 60, r: TOWN_RADIUS.town, gap: 13, s: 1 },
  village: { houses: 20, r: TOWN_RADIUS.village, gap: 13.5, s: 0.9 },
};
/** Ev ölçeği: gemiler büyük (40+ birim), evler yanında oyuncak gibi durmasın. */
const HOUSE_SCALE = 1.35;

/** Liman sahibinin bayrağı (korsan limanlarında kara bayrak). */
function flagOwner(def: IslandDef): OwnerId | 'player' | 'none' {
  if (def.owner === 'corsair') return portOwner(def) ?? 'karaBayrak';
  return def.owner;
}

const flagGeo = new THREE.PlaneGeometry(1, 1, 3, 1);
flagGeo.translate(0.5, 0, 0);

/** Dokulu büyük bayrak (direk GeoBuilder'da, kumaş ayrı mesh). */
function bigFlag(b: GeoBuilder, group: THREE.Group, owner: OwnerId | 'player' | 'none', x: number, y: number, z: number, h: number): void {
  M.banner(b, x, y, z, h, 0xd9d2bf);
  const mat = new THREE.MeshLambertMaterial({ map: flagTexture(owner), side: THREE.DoubleSide, emissive: 0x222222 });
  const m = new THREE.Mesh(flagGeo, mat);
  const w = h * 0.42;
  m.scale.set(w, w * 0.66, 1);
  m.position.set(x + 0.2, y + h - w * 0.36, z);
  m.rotation.y = Math.PI * 0.15;
  m.userData.flag = true;
  group.add(m);
}

/** Bir limanın şehri: kültüre ve büyüklüğe göre evler, ibadethaneler, kale, sur, liman, tersane. */
export function buildTown(def: IslandDef): THREE.Group {
  const it = townSteps(def);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** Kasaba kurulumu adım adım: her `yield` bir ara verme noktasıdır (TownRenderer süre bütçesiyle ilerletir). */
export function* townSteps(def: IslandDef): Generator<void, THREE.Group, void> {
  const rng = mulberry32(hashString(def.id));
  const group = new THREE.Group();
  const b = new GeoBuilder();
  const dx = def.townX - def.x;
  const dz = def.townZ - def.z;
  const len = Math.hypot(dx, dz) || 1;
  const size = townSize(def);
  const S = SIZES[size];
  const { x: cx, z: cz } = townCenter(def);
  group.position.set(cx, 0, cz);
  const L = (x: number, z: number) => [x - cx, z - cz] as const;

  const walls = WALLS[def.style];
  const roofs = ROOFS[def.style];
  const big = size === 'city' || size === 'large';
  const hilly = size === 'city' ? { slope: 8, maxH: 95 } : { slope: 6, maxH: 70 };
  const avoid: { x: number; z: number; r: number }[] = [];
  const reserve = (sp: Spot | undefined, r: number) => {
    if (sp) avoid.push({ x: sp.x, z: sp.z, r });
    return sp;
  };
  const muslim = def.style === 'ottoman' || def.style === 'maghreb' || def.owner === 'ottoman' || def.owner === 'tunis' || def.owner === 'morocco' || def.owner === 'corsair';

  // --- Önemli yapılar: önce yer ayır, evler etraflarına dizilsin
  const landmarkSpots = yield* spots(cx, cz, rng, 6, S.r * 0.75, { gap: 44, minCoast: 30, ...hilly });
  const highest = [...landmarkSpots].sort((a, b2) => b2.h - a.h)[0];
  const central = landmarkSpots.filter((s2) => s2 !== highest).sort((a, b2) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b2.x - cx, b2.z - cz));
  const worship = reserve(central[0], 30 * S.s);
  const second = size === 'city' ? reserve(central[1], 26 * S.s) : undefined;
  const palaceSpot = size === 'city' ? reserve(central[2], 28 * S.s) : undefined;
  const castle = big || def.style === 'fortress' ? reserve(highest, 40) : undefined;

  if (worship) {
    const [lx, lz] = L(worship.x, worship.z);
    const yaw = rng() * Math.PI;
    if (def.style === 'greek') M.church(b, lx, worship.h, lz, yaw, 1.2 * S.s, 0xf8f8f4, 0x3f6fae);
    else if (muslim) {
      if (big) M.grandMosque(b, lx, worship.h, lz, size === 'city' ? 1.05 : 0.8, size === 'city' && def.style === 'ottoman' ? 4 : 2, yaw);
      else if (def.style === 'maghreb') {
        M.flatHouse(b, rng, lx, worship.h, lz, yaw, pick(rng, walls), 2);
        M.squareMinaret(b, lx + 12, worship.h, lz, 1.3);
      } else M.mosque(b, lx, worship.h, lz, S.s);
    } else if (big) M.cathedral(b, lx, worship.h, lz, yaw, size === 'city' ? 1 : 0.8, pick(rng, walls), pick(rng, roofs));
    else if (def.style !== 'cove') M.church(b, lx, worship.h, lz, yaw, S.s, pick(rng, walls), pick(rng, roofs));
  }
  if (second) {
    const [lx, lz] = L(second.x, second.z);
    if (muslim) M.grandMosque(b, lx, second.h, lz, 0.75, 2, rng() * Math.PI);
    else M.church(b, lx, second.h, lz, rng() * Math.PI, 1.3, pick(rng, walls), pick(rng, roofs));
  }
  if (palaceSpot) {
    const [lx, lz] = L(palaceSpot.x, palaceSpot.z);
    M.palace(b, lx, palaceSpot.h, lz, rng() * Math.PI, 1, pick(rng, walls), pick(rng, roofs), def.style === 'maghreb' || def.style === 'ottoman');
  }
  if (castle) {
    const [lx, lz] = L(castle.x, castle.z);
    if (def.style === 'maghreb' || def.style === 'fortress') M.citadel(b, lx, castle.h, lz, size === 'city' ? 56 : 44, def.style === 'maghreb' ? 0xe6dcc4 : MED_STONE);
    else if (def.style === 'ottoman') M.roundTower(b, lx, castle.h, lz, 6, 34, 0xcfc5ae, 0x5a4a3a);
    else {
      M.keep(b, lx, castle.h, lz, 16, 30);
      M.bastion(b, lx + 16, castle.h, lz + 10, 5, 18);
      M.bastion(b, lx - 16, castle.h, lz - 10, 5, 18);
    }
    bigFlag(b, group, flagOwner(def), lx + 3, castle.h + (def.style === 'ottoman' ? 40 : 30), lz + 3, 16);
  }

  yield;
  // --- Evler
  const houses = yield* spots(cx, cz, rng, S.houses, S.r, { gap: S.gap, avoid, ...hilly });
  for (let i = 0; i < houses.length; i++) {
    if (i % 16 === 15) yield;
    const s2 = houses[i];
    const [lx, lz] = L(s2.x, s2.z);
    const yaw = rng() * Math.PI * 2;
    // Büyük şehirlerde merkeze yakın evler daha yüksek (2-3 kat)
    const tall = (size === 'city' && Math.hypot(s2.x - cx, s2.z - cz) < S.r * 0.45 ? 1.35 : 1) * HOUSE_SCALE;
    if (def.style === 'maghreb' || (def.style === 'ottoman' && rng() < 0.35) || (def.style === 'greek' && rng() < 0.6)) M.flatHouse(b, rng, lx, s2.h, lz, yaw, pick(rng, walls), tall);
    else M.roofHouse(b, rng, lx, s2.h, lz, yaw, pick(rng, walls), pick(rng, roofs), tall);
  }

  // --- Gece ışıkları: her evin duvar dibinde bir pencere/fener (şehir başına tek çizim)
  const lamps: number[] = [];
  for (let i = 0; i < houses.length; i++) {
    // Büyük şehirde evlerin yarısı: ışıklar tek bir parıltıya karışmasın
    if (size === 'city' && i % 2 === 1) continue;
    const a = (hashString(`${def.id}${i}`) % 628) / 100;
    const r = 6.5 * S.s * HOUSE_SCALE;
    lamps.push(houses[i].x - cx + Math.sin(a) * r, houses[i].h + 4.5, houses[i].z - cz + Math.cos(a) * r);
  }

  // --- Ağaçlar (bahçeler)
  const trees = yield* spots(cx, cz, rng, size === 'city' ? 40 : size === 'large' ? 26 : 14, S.r * 1.1, { gap: 7, avoid, minCoast: 8, slope: 9, maxH: 90 });
  for (const t of trees) {
    if (houses.some((h2) => Math.hypot(h2.x - t.x, h2.z - t.z) < 10)) continue;
    const [lx, lz] = L(t.x, t.z);
    if (def.style === 'maghreb') M.datePalm(b, rng, lx, t.h, lz);
    else if (def.style === 'ottoman' || def.style === 'italian') (rng() < 0.6 ? M.cypress : M.umbrellaPine)(b, rng, lx, t.h, lz);
    else M.olive(b, rng, lx, t.h, lz);
  }

  yield;
  // --- Kır: şehrin dışında tarlalar ve bağlar; Hıristiyan ve Rum kasabalarının tepelerinde yel değirmenleri
  const fieldN = size === 'city' ? 18 : size === 'large' ? 12 : size === 'town' ? 8 : 4;
  const fields = yield* spots(cx, cz, rng, fieldN, S.r * 1.8, { rMin: S.r * 0.95, gap: 46, avoid, minCoast: 26, slope: 3.5, maxH: 60 });
  const kinds = def.style === 'maghreb' ? (['wheat', 'green', 'fallow', 'wheat'] as const) : (['wheat', 'green', 'vine', 'vine', 'fallow'] as const);
  for (const f of fields) {
    if (houses.some((h2) => Math.hypot(h2.x - f.x, h2.z - f.z) < 28)) continue;
    const [lx, lz] = L(f.x, f.z);
    M.field(b, rng, lx, f.h, lz, rng() * Math.PI, pick(rng, kinds));
  }
  if (!muslim && def.style !== 'cove') {
    const n = def.style === 'greek' ? 5 : size === 'village' ? 1 : 3;
    const mills = yield* spots(cx, cz, rng, n * 3, S.r * 1.5, { rMin: S.r * 0.45, gap: 24, avoid, minCoast: 14, slope: 8, maxH: 95 });
    // En yüksek noktalar: değirmenler sırtta dursun, evlerin üstüne binmesin
    const free = mills.filter((m) => !houses.some((h2) => Math.hypot(h2.x - m.x, h2.z - m.z) < 11));
    for (const m of free.sort((a2, b2) => b2.h - a2.h).slice(0, n)) {
      const [lx, lz] = L(m.x, m.z);
      M.windmill(b, rng, lx, m.h, lz);
    }
  }

  yield;
  // --- Sur: büyük şehir ve kalelerde, şehrin karaya bakan kenarında burçlar ve duvarlar
  if (big || def.style === 'fortress') {
    const n = size === 'city' ? 14 : 9;
    // Sur evlerin gerçek sınırını çevirsin (boş tarlaları değil)
    const ds = houses.map((h2) => Math.hypot(h2.x - cx, h2.z - cz)).sort((a, b2) => a - b2);
    const ringR = (ds[Math.floor(ds.length * 0.88)] ?? S.r * 0.8) + 16;
    const ring: Spot[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.2;
      const x = cx + Math.sin(a) * ringR;
      const z = cz + Math.cos(a) * ringR;
      const d = coastDist(x, z);
      if (d < 12 || d > 400) {
        ring.push({ x: NaN, z: NaN, h: 0 });
        continue;
      }
      ring.push({ x, z, h: terrainHeight(x, z) });
    }
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      if (Number.isNaN(a.x)) continue;
      const [ax, az] = L(a.x, a.z);
      M.bastion(b, ax, a.h, az, 5.5, 15);
      const nb = ring[(i + 1) % ring.length];
      if (!Number.isNaN(nb.x) && Math.hypot(nb.x - a.x, nb.z - a.z) < 220 && Math.abs(nb.h - a.h) < 30) {
        const [bx, bz] = L(nb.x, nb.z);
        M.rampart(b, ax, a.h, az, bx, nb.h, bz, 11);
      }
    }
  }

  yield;
  // --- Liman: iskeleler, rıhtım, dalgakıran + fener, demirli tekneler, tersane
  const px = -dz / len;
  const pz = dx / len;
  const shoreFrom = (lat: number): { x: number; z: number } | null => {
    for (let t = 0; t < len + 400; t += 4) {
      const x = def.x + px * lat + (dx / len) * t;
      const z = def.z + pz * lat + (dz / len) * t;
      if (coastDist(x, z) > -2) return { x, z };
    }
    return null;
  };
  const laterals = size === 'city' ? [0, -38, 38, -76, 76] : size === 'large' ? [0, -40, 40] : size === 'town' ? [0, 36] : [0];
  let boats = size === 'city' ? 8 : size === 'large' ? 5 : size === 'town' ? 3 : 1;
  laterals.forEach((lat, i) => {
    const sh = shoreFrom(lat);
    if (!sh) return;
    const pierLen = i === 0 ? 40 : 30;
    const [ax, az] = L(sh.x, sh.z);
    const [bx, bz] = L(sh.x - (dx / len) * pierLen, sh.z - (dz / len) * pierLen);
    M.pier(b, ax, az, bx, bz);
    if (i === 0) M.banner(b, ax, Math.max(0, terrainHeight(sh.x, sh.z)), az, 12, POWER_COLORS[def.owner]);
    for (let k = 0; k < 2 && boats > 0; k++, boats--) {
      const t = 0.45 + k * 0.35;
      const side = k % 2 === 0 ? 1 : -1;
      M.mooredBoat(b, rng, ax + (bx - ax) * t + px * 7 * side, az + (bz - az) * t + pz * 7 * side, Math.atan2(bx - ax, bz - az), 1 + rng() * 0.3);
    }
  });
  if (big) {
    // Taş rıhtım ana iskelenin iki yanında, dalgakıran ve fener bir uçta
    const a0 = shoreFrom(-95);
    const a1 = shoreFrom(95);
    if (a0 && a1) {
      const [qx0, qz0] = L(a0.x, a0.z);
      const [qx1, qz1] = L(a1.x, a1.z);
      M.quay(b, qx0, qz0, qx1, qz1, 8);
    }
    const mole = shoreFrom(120);
    const out = 70;
    // Dar boğazda (Gelibolu gibi) dalgakıran karşı kıyıya uzanmasın: ucu ve ötesi açık deniz olmalı
    const openSea = (m: { x: number; z: number }) =>
      coastDist(m.x - (dx / len) * out, m.z - (dz / len) * out) < -45 && coastDist(m.x - (dx / len) * out * 2.2, m.z - (dz / len) * out * 2.2) < -45;
    if (mole && openSea(mole)) {
      const ex = mole.x - (dx / len) * out;
      const ez = mole.z - (dz / len) * out;
      const [mx0, mz0] = L(mole.x, mole.z);
      const [mx1, mz1] = L(ex, ez);
      M.quay(b, mx0, mz0, mx1, mz1, 10);
      const fx = ex - px * 45;
      const fz = ez - pz * 45;
      const [fx1, fz1] = L(fx, fz);
      M.quay(b, mx1, mz1, fx1, fz1, 10);
      M.lighthouse(b, fx1, 3, fz1);
      for (let k = 0; k < 4; k++) lamps.push(fx1 + Math.sin((k * Math.PI) / 2) * 3, 31, fz1 + Math.cos((k * Math.PI) / 2) * 3);
    }
  }
  if (def.services.shipyard) {
    const sheds = size === 'city' ? 5 : 3;
    for (let i = 0; i < sheds; i++) {
      const sh = shoreFrom(-140 - i * 16);
      if (!sh) continue;
      const ix = sh.x + (dx / len) * 14;
      const iz = sh.z + (dz / len) * 14;
      const [lx, lz] = L(ix, iz);
      M.shed(b, lx, Math.max(0.5, terrainHeight(ix, iz)), lz, Math.atan2(dx, dz), 30);
    }
  }

  // --- Limanda demirli büyük yelkenliler (demirleme noktasının yanında, açıkta)
  const ships = size === 'city' ? 3 : size === 'large' ? 2 : size === 'town' ? 1 : 0;
  for (let i = 0, placed = 0; i < ships * 4 && placed < ships; i++) {
    const lat = (i % 2 === 0 ? 1 : -1) * (70 + Math.floor(i / 2) * 45);
    const sh = shoreFrom(lat);
    if (!sh) continue;
    const out = 55 + rng() * 40;
    const sx = sh.x - (dx / len) * out;
    const sz = sh.z - (dz / len) * out;
    // Derin su, demirleme noktasından ve diğer gemilerden açık
    if (coastDist(sx, sz) > -22 || Math.hypot(sx - def.x, sz - def.z) < 55 || avoid.some((v) => Math.hypot(v.x - sx, v.z - sz) < v.r)) continue;
    avoid.push({ x: sx, z: sz, r: 45 });
    const [lx, lz] = L(sx, sz);
    M.anchoredShip(b, rng, lx, lz, Math.atan2(px, pz) + (rng() - 0.5) * 0.6 + (rng() < 0.5 ? Math.PI : 0), size === 'city' ? 1.25 : 1);
    placed++;
  }

  // --- Pazar tenteleri (çarşı) şehrin kıyıya yakın merkezinde
  if (def.services.market && size !== 'village') {
    const stalls = yield* spots(cx, cz, rng, size === 'city' ? 14 : 8, S.r * 0.5, { gap: 6, avoid, minCoast: 18 });
    for (const st of stalls) {
      if (houses.some((h2) => Math.hypot(h2.x - st.x, h2.z - st.z) < 9)) continue;
      const [lx, lz] = L(st.x, st.z);
      M.awning(b, rng, lx, st.h, lz, rng() * Math.PI);
    }
  }

  // Kalesi olmayan kasabalarda en yüksek evin yanında bayrak
  if (!castle) {
    const top = houses.reduce<Spot | null>((m, s2) => (!m || s2.h > m.h ? s2 : m), null);
    if (top) {
      const [lx, lz] = L(top.x, top.z);
      bigFlag(b, group, flagOwner(def), lx + 6, top.h, lz + 6, 14);
    }
  }

  if (lamps.length > 0) group.add(townLamps(lamps));
  if (b.count === 0) return group;
  yield;
  const mesh = b.build(townMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

const MED_STONE = 0xc9bfa8;

const townMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/** Kare başına kasaba kurulumuna ayrılan süre (ms). */
const TOWN_BUDGET_MS = 3;

/** Kasabaları kameraya yakınken kurar, uzaklaşınca kaldırır. */
export class TownRenderer {
  readonly group = new THREE.Group();
  private readonly built = new Map<string, THREE.Group>();
  private job: { def: IslandDef; it: Generator<void, THREE.Group, void> } | null = null;

  constructor(
    scene: THREE.Scene,
    private readonly places: readonly IslandDef[],
  ) {
    scene.add(this.group);
  }

  update(cx: number, cz: number, force = false): void {
    for (const p of this.places) {
      const d = Math.hypot(p.townX - cx, p.townZ - cz);
      const have = this.built.get(p.id);
      if (d < 2300 && !have) {
        if (force) {
          if (this.job?.def === p) this.job = null;
          this.add(p, buildTown(p));
        } else if (!this.job) this.job = { def: p, it: townSteps(p) };
      } else if (d > 2900) {
        if (this.job?.def === p) this.job = null; // yarım kalan kurulum bırakılır
        if (have) {
          this.group.remove(have);
          have.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.userData.lamp) releaseLamp(m);
            if (m.userData.flag) (m.material as THREE.Material).dispose();
            else m.geometry?.dispose();
          });
          this.built.delete(p.id);
        }
      }
    }
    // Yeni kasaba kare başına küçük bir süre bütçesiyle kurulur: telefonda yarım saniyelik donma olmasın
    const job = this.job;
    if (job) {
      const t0 = performance.now();
      for (;;) {
        const r = job.it.next();
        if (r.done) {
          this.job = null;
          this.add(job.def, r.value);
          break;
        }
        if (performance.now() - t0 > TOWN_BUDGET_MS) break;
      }
    }
  }

  private add(def: IslandDef, g: THREE.Group): void {
    this.group.add(g);
    this.built.set(def.id, g);
  }

  get count(): number {
    return this.built.size;
  }

  /** Kurulmuş şehrin merkezi (yoksa limanın şehir noktası). */
  center(def: IslandDef): { x: number; z: number } {
    const g = this.built.get(def.id);
    return g ? { x: g.position.x, z: g.position.z } : { x: def.townX, z: def.townZ };
  }
}
