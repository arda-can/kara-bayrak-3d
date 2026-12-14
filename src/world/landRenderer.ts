import * as THREE from 'three';
import { mulberry32 } from '../logic/rng';
import { GeoBuilder } from '../render/geoBuilder';
import { MOBILE } from '../render/quality';
import { zToLat } from './geo';
import { BEACH_H, BEACH_W, coastDist, fbm, terrainHeight } from './land';
import * as M from './medDecor';

/** Bir kara parçasının kenarı (birim). */
export const CHUNK = 512;
const NEAR_RES = MOBILE ? 40 : 56;
const FAR_RES = MOBILE ? 26 : 32;
/** Bu uzaklıktan sonra düşük ayrıntı. */
const LOD_DIST = MOBILE ? 700 : 950;
/** Bu uzaklığa kadar parçalar yüklenir. */
const LOAD_DIST = MOBILE ? 1250 : 1450;
const UNLOAD_DIST = LOAD_DIST + 450;
const TREE_STEP = MOBILE ? 30 : 22;
const MAX_BUILDS_PER_FRAME = 2;

const C = {
  sandWet: new THREE.Color(0xcdb98a),
  sand: new THREE.Color(0xefdcaa),
  grassN: new THREE.Color(0x7fa653),
  grassN2: new THREE.Color(0x5f8d43),
  dryS: new THREE.Color(0xc4a56a),
  dryS2: new THREE.Color(0xa8925e),
  rock: new THREE.Color(0x9c9384),
  rockHi: new THREE.Color(0xd8d1c2),
};

const tmp = new THREE.Color();
const tmp2 = new THREE.Color();
const cOut = new THREE.Color();

interface Chunk {
  key: string;
  ix: number;
  iz: number;
  lod: 0 | 1;
  mesh: THREE.Mesh | null;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Parçada kara var mı (kaba örnekleme)? */
function hasLand(x0: number, z0: number): boolean {
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 6; j++) {
      if (coastDist(x0 + (CHUNK * i) / 6, z0 + (CHUNK * j) / 6) > -45) return true;
    }
  }
  return false;
}

/** Arazi rengi: yükseklik, eğim, enlem (güney kuru, kuzey yeşil) ve gürültüye göre yumuşak geçiş. */
function colorAt(x: number, z: number, h: number, d: number, slope: number, out: THREE.Color): THREE.Color {
  if (d < BEACH_W * 0.35) return out.copy(C.sandWet).lerp(C.sand, smooth(-3, BEACH_H * 0.55, h));
  const lat = zToLat(z);
  const dry = smooth(37.5, 33.5, lat) * 0.85 + (fbm(x * 0.0021 + 9, z * 0.0021) - 0.5) * 0.5;
  const n = fbm(x * 0.011, z * 0.011);
  tmp.copy(C.grassN).lerp(C.grassN2, n);
  tmp2.copy(C.dryS).lerp(C.dryS2, n);
  out.copy(tmp).lerp(tmp2, Math.min(1, Math.max(0, dry)));
  // Kumsal geçişi: kıyıya uzaklığa göre (alçak iç ovalar kum olmasın)
  out.lerp(C.sand, 1 - smooth(BEACH_W * 0.35, BEACH_W * 1.3, d));
  // Kaya: dik yamaç ve yüksek kesim
  const rockT = Math.max(smooth(0.55, 0.95, slope), smooth(70, 120, h));
  out.lerp(C.rock, rockT);
  out.lerp(C.rockHi, smooth(140, 190, h));
  return out;
}

function buildChunk(ix: number, iz: number, lod: 0 | 1, material: THREE.Material): THREE.Mesh | null {
  const x0 = ix * CHUNK;
  const z0 = iz * CHUNK;
  if (!hasLand(x0, z0)) return null;
  const res = lod === 0 ? NEAR_RES : FAR_RES;
  const step = CHUNK / res;
  const n = res + 1;
  // Kenarlarda bir hücre taşkın örnek: komşu parçalarla normaller dikişsiz olsun
  const hs = new Float32Array((n + 2) * (n + 2));
  for (let j = -1; j <= n; j++) {
    for (let i = -1; i <= n; i++) hs[(j + 1) * (n + 2) + (i + 1)] = terrainHeight(x0 + i * step, z0 + j * step);
  }
  const H = (i: number, j: number) => hs[(j + 1) * (n + 2) + (i + 1)];

  const pos = new Float32Array(n * n * 3);
  const nor = new Float32Array(n * n * 3);
  const col = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 3;
      const h = H(i, j);
      pos[k] = i * step;
      pos[k + 1] = h;
      pos[k + 2] = j * step;
      // Merkezi fark normali (yumuşak gölge)
      const dx = (H(i + 1, j) - H(i - 1, j)) / (2 * step);
      const dz = (H(i, j + 1) - H(i, j - 1)) / (2 * step);
      const len = Math.hypot(dx, 1, dz);
      nor[k] = -dx / len;
      nor[k + 1] = 1 / len;
      nor[k + 2] = -dz / len;
      const slope = Math.hypot(dx, dz);
      const c = colorAt(x0 + i * step, z0 + j * step, h, coastDist(x0 + i * step, z0 + j * step), slope, cOut);
      // Ortam gölgesi: çukurlar koyu, tepeler açık
      const avg = (H(i + 1, j) + H(i - 1, j) + H(i, j + 1) + H(i, j - 1)) / 4;
      const ao = Math.min(1.12, Math.max(0.72, 1 + (h - avg) * 0.05));
      col[k] = c.r * ao;
      col[k + 1] = c.g * ao;
      col[k + 2] = c.b * ao;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      // Tamamen derin su altındaki dörtgenleri atla
      if (pos[a * 3 + 1] < -6 && pos[b * 3 + 1] < -6 && pos[c * 3 + 1] < -6 && pos[d * 3 + 1] < -6) continue;
      idx.push(a, c, b, b, c, d);
    }
  }
  if (idx.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);

  const b = new GeoBuilder();
  b.addRaw(geo.toNonIndexed());
  geo.dispose();
  if (lod === 0) plantTrees(b, x0, z0);
  const mesh = b.build(material);
  mesh.position.set(x0, 0, z0);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

/** Ağaçlar: titreşimli ızgara; tür enleme ve kıyı uzaklığına göre. Parça yerel koordinatında. */
function plantTrees(b: GeoBuilder, x0: number, z0: number): void {
  const rng = mulberry32(((x0 * 73856093) ^ (z0 * 19349663)) >>> 0);
  for (let z = 0; z < CHUNK; z += TREE_STEP) {
    for (let x = 0; x < CHUNK; x += TREE_STEP) {
      const lx = x + rng() * TREE_STEP;
      const lz = z + rng() * TREE_STEP;
      const wx = x0 + lx;
      const wz = z0 + lz;
      const d = coastDist(wx, wz);
      if (d < BEACH_W + 3 || d > 1400) continue;
      const dens = fbm(wx * 0.006 + 3, wz * 0.006 - 7);
      if (dens < 0.5 || rng() > 0.85) continue;
      const h = terrainHeight(wx, wz);
      if (h > 110) continue;
      const lat = zToLat(wz);
      const r = rng();
      const s = 0.9 + rng() * 0.4;
      if (lat < 34.2 && d < 160) M.datePalm(b, rng, lx, h - 0.4, lz, s);
      else if (h > 60 || r < 0.22) M.umbrellaPine(b, rng, lx, h - 0.4, lz, s);
      else if (r < 0.45) M.cypress(b, rng, lx, h - 0.4, lz, s);
      else if (r < 0.95) M.olive(b, rng, lx, h - 0.4, lz, s);
      else M.boulder(b, rng, lx, h, lz, 2.5 + rng() * 3);
    }
  }
}

/** Kameranın çevresindeki kara parçalarını yükler/boşaltır (kare başına sınırlı inşa). */
export class LandRenderer {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<string, Chunk>();
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true });
  /** Ölçüm/test için: inşa edilen parça sayısı. */
  builds = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** Görünür parçaları günceller. force: hepsini bu karede inşa et (ilk açılış). */
  update(cx: number, cz: number, force = false): void {
    const r = Math.ceil(LOAD_DIST / CHUNK);
    const cix = Math.floor(cx / CHUNK);
    const ciz = Math.floor(cz / CHUNK);
    const want: { ix: number; iz: number; lod: 0 | 1; d: number }[] = [];
    for (let iz = ciz - r; iz <= ciz + r; iz++) {
      for (let ix = cix - r; ix <= cix + r; ix++) {
        // Parçanın kameraya en yakın noktasına uzaklık (merkez değil): yakın kıyılar hep ayrıntılı
        const nx = Math.max(ix * CHUNK, Math.min(cx, (ix + 1) * CHUNK));
        const nz = Math.max(iz * CHUNK, Math.min(cz, (iz + 1) * CHUNK));
        const d = Math.hypot(nx - cx, nz - cz);
        if (d > LOAD_DIST) continue;
        want.push({ ix, iz, lod: d < LOD_DIST ? 0 : 1, d });
      }
    }
    want.sort((a, b) => a.d - b.d);
    let budget = force ? Infinity : MAX_BUILDS_PER_FRAME;
    for (const w of want) {
      const key = `${w.ix},${w.iz}`;
      const c = this.chunks.get(key);
      if (c && c.lod === w.lod) continue;
      if (budget <= 0) break;
      budget--;
      const mesh = buildChunk(w.ix, w.iz, w.lod, this.material);
      this.builds++;
      if (c?.mesh) this.dispose(c.mesh);
      if (mesh) this.group.add(mesh);
      this.chunks.set(key, { key, ix: w.ix, iz: w.iz, lod: w.lod, mesh });
    }
    for (const [key, c] of this.chunks) {
      const d = Math.hypot((c.ix + 0.5) * CHUNK - cx, (c.iz + 0.5) * CHUNK - cz);
      if (d > UNLOAD_DIST) {
        if (c.mesh) this.dispose(c.mesh);
        this.chunks.delete(key);
      }
    }
  }

  private dispose(m: THREE.Mesh): void {
    this.group.remove(m);
    m.geometry.dispose();
  }

  get loaded(): number {
    return this.chunks.size;
  }

  get triangles(): number {
    let t = 0;
    for (const c of this.chunks.values()) if (c.mesh) t += c.mesh.geometry.attributes.position.count / 3;
    return t;
  }
}
