import * as THREE from 'three';
import { waveHeight } from '../world/ocean';
import { MOBILE } from './quality';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  /** Ömür boyunca boyut çarpanı 1 → grow. */
  grow: number;
  gravity: number;
  /** Havayla (ve rüzgârla) aynı hıza gelme oranı (1/sn). */
  drag: number;
  r: number;
  g: number;
  b: number;
  rot: number;
  spin: number;
  /** Yumuşak parçacığın en koyu hâli (0..1). */
  alpha: number;
  /** 1 = ışık saçar (alev), 0 = ışık alır (duman, su). */
  glow: number;
  /** soft: kameraya dönük leke · foam: suya yatık leke · chunk: katı tahta parçası */
  kind: 'soft' | 'foam' | 'chunk';
  /** Suya düşünce batmaz, yüzer (enkaz tahtası). */
  floats: boolean;
}

const MAX_SOFT = MOBILE ? 700 : 1500;
const MAX_CHUNK = MOBILE ? 160 : 320;
/** Telefonda parçacık sayısı azaltılır; tek tek büyüklükleri aynı kalır. */
const N = MOBILE ? 0.6 : 1;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
/** Sayıyı telefona göre azaltır (en az 1). */
const cnt = (n: number) => Math.max(1, Math.round(n * N));

/** Duman lekesi: kenarı yumuşak, içi hafif topak topak (tek kanal). */
function puffTexture(): THREE.DataTexture {
  const S = 64;
  const data = new Uint8Array(S * S);
  let seed = 11;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lumps = Array.from({ length: 9 }, () => {
    const a = rand() * Math.PI * 2;
    const d = 0.12 + rand() * 0.42;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.3 + rand() * 0.22 };
  });
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = ((x + 0.5) / S) * 2 - 1;
      const v = ((y + 0.5) / S) * 2 - 1;
      let m = 0;
      for (const l of lumps) m += Math.max(0, 1 - Math.hypot(u - l.x, v - l.y) / l.r) ** 1.3 * 0.75;
      const edge = Math.max(0, 1 - Math.hypot(u, v));
      const a = Math.min(1, m + edge * 0.35) * Math.min(1, edge * 3.2);
      data[y * S + x] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RedFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERT = `
attribute vec4 iPos;
attribute vec4 iCol;
attribute vec3 iFx;
varying vec2 vUv;
varying vec4 vCol;
varying float vGlow;
varying float vShade;
#include <fog_pars_vertex>
void main() {
  float c = cos(iFx.x);
  float s = sin(iFx.x);
  vec2 q = vec2(position.x * c - position.y * s, position.x * s + position.y * c);
  vUv = uv;
  vCol = iCol;
  vGlow = iFx.y;
  vec4 mvPosition;
  if (iFx.z > 0.5) {
    // Suya yatık köpük: dalganın altında kalmasın diye kameraya bir adım yaklaştırılır
    mvPosition = viewMatrix * vec4(iPos.xyz + vec3(q.x, 0.0, q.y) * iPos.w, 1.0);
    mvPosition.xyz *= 1.0 - 1.4 / max(2.0, length(mvPosition.xyz));
    vShade = 1.0;
  } else {
    mvPosition = viewMatrix * vec4(iPos.xyz, 1.0);
    mvPosition.xy += q * iPos.w;
    vShade = 0.86 + q.y * 0.34; // üstten ışık: duman hacimli görünür
  }
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

// Tek çizimde hem duman (örter) hem alev (ekler): önceden çarpılmış alfa
const FRAG = `
uniform sampler2D uTex;
uniform vec3 uLight;
varying vec2 vUv;
varying vec4 vCol;
varying float vGlow;
varying float vShade;
#include <fog_pars_fragment>
void main() {
  float a = texture2D(uTex, vUv).r * vCol.a;
  if (a < 0.004) discard;
  vec3 col = mix(vCol.rgb * uLight * vShade, vCol.rgb, vGlow);
  #ifdef USE_FOG
    float f = smoothstep(fogNear, fogFar, vFogDepth);
    col = mix(col, fogColor, f * (1.0 - vGlow));
    a *= 1.0 - f * vGlow * 0.6;
  #endif
  col = linearToOutputTexel(vec4(col, 1.0)).rgb;
  gl_FragColor = vec4(col * a, a * (1.0 - vGlow));
}`;

const tmpColor = new THREE.Color();

/**
 * Parçacıklar: duman, alev, su ve köpük yumuşak lekelerle (tek çizim), tahta parçaları küçük kutularla.
 * Duman rüzgârla sürüklenir, gece kararır; alev kendi ışığını saçar.
 */
export class Effects {
  readonly soft: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly chunks: THREE.InstancedMesh;
  private ps: Particle[] = [];
  private readonly pos = new Float32Array(MAX_SOFT * 4);
  private readonly col = new Float32Array(MAX_SOFT * 4);
  private readonly fx = new Float32Array(MAX_SOFT * 3);
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private readonly light = new THREE.Color(1, 1, 1);
  private readonly dummy = new THREE.Object3D();
  private wx = 0;
  private wz = 0;

  constructor(scene: THREE.Scene) {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.attributes.position);
    geo.setAttribute('uv', quad.attributes.uv);
    this.attrs = [
      new THREE.InstancedBufferAttribute(this.pos, 4),
      new THREE.InstancedBufferAttribute(this.col, 4),
      new THREE.InstancedBufferAttribute(this.fx, 3),
    ];
    ['iPos', 'iCol', 'iFx'].forEach((n, i) => {
      this.attrs[i].setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(n, this.attrs[i]);
    });
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTex: { value: puffTexture() }, uLight: { value: this.light } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.soft = new THREE.Mesh(geo, mat);
    this.soft.frustumCulled = false;
    this.soft.renderOrder = 3;
    scene.add(this.soft);

    this.chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX_CHUNK);
    this.chunks.frustumCulled = false;
    this.chunks.count = 0;
    this.chunks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chunks.setColorAt(0, tmpColor.set(0xffffff));
    scene.add(this.chunks);
  }

  /** Dumanı aydınlatan ışık (günün saati ve hava). */
  setLight(r: number, g: number, b: number): void {
    this.light.setRGB(r, g, b);
  }

  /** Dumanı sürükleyen rüzgâr (birim/sn). */
  setWind(x: number, z: number): void {
    this.wx = x;
    this.wz = z;
  }

  get count(): number {
    return this.ps.length;
  }

  clear(): void {
    this.ps.length = 0;
    this.soft.geometry.instanceCount = 0;
    this.chunks.count = 0;
  }

  private emit(p: Partial<Omit<Particle, 'r' | 'g' | 'b'>> & { x: number; y: number; z: number; color: number }): void {
    if (this.ps.length >= MAX_SOFT) this.ps.shift();
    const life = p.life ?? 1;
    const { color, ...rest } = p;
    tmpColor.set(color);
    this.ps.push({
      vx: 0,
      vy: 0,
      vz: 0,
      size: 1,
      grow: 1,
      gravity: 0,
      drag: 0,
      rot: Math.random() * 6.28,
      spin: 0,
      alpha: 1,
      glow: 0,
      kind: 'soft',
      floats: false,
      r: tmpColor.r,
      g: tmpColor.g,
      b: tmpColor.b,
      ...rest,
      life,
      maxLife: life,
    });
  }

  private splinters(x: number, y: number, z: number, n: number, force: number): void {
    for (let i = 0; i < cnt(n); i++) {
      this.emit({
        kind: 'chunk', x, y, z,
        vx: rnd(-14, 14) * force, vy: rnd(6, 20) * force, vz: rnd(-14, 14) * force,
        life: rnd(0.6, 1.2), size: rnd(0.4, 1.2), gravity: 34, spin: rnd(-9, 9),
        color: Math.random() < 0.5 ? 0x8a6a3c : 0x5c4326,
      });
    }
  }

  /** İsabet: tahta parçaları, kıvılcım ve duman. */
  hit(x: number, y: number, z: number): void {
    this.splinters(x, y, z, 9, 1);
    this.emit({ x, y, z, life: 0.16, size: rnd(6, 8), grow: 1.5, color: 0xffb040, glow: 1, alpha: 0.9 });
    for (let i = 0; i < cnt(4); i++) {
      this.emit({
        x: x + rnd(-1, 1), y: y + rnd(0, 2), z: z + rnd(-1, 1),
        vx: rnd(-4, 4), vy: rnd(3, 8), vz: rnd(-4, 4), spin: rnd(-0.8, 0.8),
        life: rnd(0.9, 1.7), size: rnd(3.5, 5.5), grow: 2.4, drag: 1.2, color: 0x6a655f, alpha: 0.6,
      });
    }
  }

  /** Iska: su sütunu, damlalar ve genişleyen köpük halkası. */
  splash(x: number, z: number, scale = 1): void {
    const q = Math.sqrt(scale);
    for (let i = 0; i < cnt(5 * q); i++) {
      this.emit({
        x: x + rnd(-0.7, 0.7) * scale, y: 0.5, z: z + rnd(-0.7, 0.7) * scale,
        vx: rnd(-1.6, 1.6) * q, vy: rnd(13, 25) * q, vz: rnd(-1.6, 1.6) * q,
        life: rnd(0.7, 1.05), size: rnd(2, 3.2) * q, grow: 2, gravity: 30, color: 0xf2fbff, alpha: 0.75,
      });
    }
    for (let i = 0; i < cnt(8 * q); i++) {
      this.emit({
        x, y: 1, z,
        vx: rnd(-7, 7) * q, vy: rnd(10, 22) * q, vz: rnd(-7, 7) * q,
        life: rnd(0.5, 0.95), size: rnd(0.8, 1.5) * q, gravity: 36, color: 0xdff4ff, alpha: 0.9,
      });
    }
    this.foam(x, z, 4 * scale, rnd(1.6, 2.2), 2.8, 0.6);
  }

  /** Suya yatık köpük lekesi. */
  foam(x: number, z: number, size: number, life: number, grow: number, alpha: number): void {
    this.emit({ kind: 'foam', x, y: 0, z, life, size, grow, alpha, color: 0xf2fbff, spin: rnd(-0.15, 0.15) });
  }

  /** Namlu alevi ve top dumanı. */
  muzzle(x: number, y: number, z: number, dx: number, dz: number): void {
    this.emit({ x: x + dx * 1.5, y, z: z + dz * 1.5, vx: dx * 14, vz: dz * 14, life: 0.13, size: rnd(5, 7), grow: 1.5, color: 0xffd27a, glow: 1, alpha: 1 });
    this.emit({ x: x + dx * 3, y, z: z + dz * 3, vx: dx * 26, vz: dz * 26, life: 0.2, size: rnd(2.6, 3.8), color: 0xff7a1a, glow: 1, alpha: 0.9 });
    for (let i = 0; i < cnt(3); i++) {
      this.emit({
        x: x + dx * i * 1.6, y: y + rnd(-0.3, 0.5), z: z + dz * i * 1.6,
        vx: dx * rnd(9, 24) + rnd(-2, 2), vy: rnd(0.6, 3), vz: dz * rnd(9, 24) + rnd(-2, 2), spin: rnd(-0.7, 0.7),
        life: rnd(1.3, 2.6), size: rnd(2.6, 4), grow: 3, drag: 1.9, color: 0xe4e1da, alpha: 0.62,
      });
    }
  }

  smoke(x: number, y: number, z: number, color = 0x45484f, size = 1): void {
    this.emit({
      x: x + rnd(-1.5, 1.5), y, z: z + rnd(-1.5, 1.5),
      vx: rnd(-1.2, 1.2), vy: rnd(4, 8), vz: rnd(-1.2, 1.2), spin: rnd(-0.6, 0.6),
      life: rnd(1.6, 3), size: rnd(3, 5) * size, grow: 3, drag: 0.7, color, alpha: 0.55,
    });
  }

  /** Güvertede yangın: titreyen alev dili ve kıvılcım. */
  flame(x: number, y: number, z: number, size = 1): void {
    this.emit({
      x: x + rnd(-0.8, 0.8) * size, y, z: z + rnd(-0.8, 0.8) * size,
      vx: rnd(-1, 1), vy: rnd(5, 9), vz: rnd(-1, 1), spin: rnd(-2, 2),
      life: rnd(0.35, 0.65), size: rnd(2.6, 4) * size, grow: 0.35, drag: 1, color: Math.random() < 0.45 ? 0xffc04a : 0xff6a1e, glow: 0.9, alpha: 0.85,
    });
    if (Math.random() < 0.3) {
      this.emit({ x, y: y + 1, z, vx: rnd(-3, 3), vy: rnd(8, 14), vz: rnd(-3, 3), life: rnd(0.6, 1.1), size: 0.6, color: 0xffb03a, glow: 1, drag: 0.8 });
    }
  }

  /** Cephanelik patlaması: parlama, alev topu, kara duman ve savrulan tahtalar. */
  explosion(x: number, y: number, z: number, scale = 1): void {
    this.emit({ x, y: y + 2, z, life: 0.28, size: 26 * scale, grow: 1.6, color: 0xffe2a0, glow: 1, alpha: 1 });
    for (let i = 0; i < cnt(12); i++) {
      this.emit({
        x: x + rnd(-2, 2) * scale, y: y + rnd(0, 3), z: z + rnd(-2, 2) * scale,
        vx: rnd(-13, 13) * scale, vy: rnd(6, 22) * scale, vz: rnd(-13, 13) * scale, spin: rnd(-2, 2),
        life: rnd(0.5, 1), size: rnd(5, 9) * scale, grow: 1.6, drag: 1.8, color: Math.random() < 0.5 ? 0xffa63a : 0xff5a14, glow: 0.92, alpha: 0.9,
      });
    }
    for (let i = 0; i < cnt(14); i++) {
      this.emit({
        x: x + rnd(-3, 3) * scale, y: y + rnd(0, 5), z: z + rnd(-3, 3) * scale,
        vx: rnd(-9, 9) * scale, vy: rnd(7, 19) * scale, vz: rnd(-9, 9) * scale, spin: rnd(-0.6, 0.6),
        life: rnd(2.2, 4.2), size: rnd(6, 10) * scale, grow: 2.6, drag: 1.1, color: 0x34302d, alpha: 0.7,
      });
    }
    this.splinters(x, y, z, 26, 1.5 * Math.sqrt(scale));
  }

  /** Yüzen enkaz tahtaları. */
  debris(x: number, z: number, n: number, spread: number): void {
    for (let i = 0; i < cnt(n); i++) {
      this.emit({
        kind: 'chunk', floats: true, x: x + rnd(-spread, spread), y: 0, z: z + rnd(-spread, spread),
        vx: rnd(-1.4, 1.4), vz: rnd(-1.4, 1.4), life: rnd(9, 16), size: rnd(1.6, 3.4), spin: rnd(-0.3, 0.3), drag: 0.15,
        color: [0x7a5a34, 0x5c4326, 0x9a7748][Math.floor(Math.random() * 3)],
      });
    }
  }

  /** Dümen suyu ve baş dalgası köpüğü. */
  wake(x: number, z: number, size: number): void {
    this.foam(x + rnd(-0.8, 0.8), z + rnd(-0.8, 0.8), size * 4, rnd(1.5, 2.6), 2.4, 0.5);
  }

  trail(x: number, y: number, z: number): void {
    this.emit({ x, y, z, life: 0.45, size: 1.3, grow: 1.8, color: 0xd6d6d2, alpha: 0.4 });
  }

  /** Sandık toplama parıltısı. */
  sparkle(x: number, y: number, z: number): void {
    for (let i = 0; i < 14; i++) {
      this.emit({
        x, y, z,
        vx: rnd(-7, 7), vy: rnd(8, 18), vz: rnd(-7, 7),
        life: rnd(0.5, 0.9), size: rnd(1, 2), gravity: 22, color: Math.random() < 0.7 ? 0xffd23f : 0xfff2b0, glow: 0.7,
      });
    }
  }

  update(dt: number, waveTime: number): void {
    const ps = this.ps;
    let kept = 0;
    let n = 0;
    let c = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      if (p.drag > 0) {
        const d = Math.exp(-p.drag * dt);
        const wind = p.kind === 'soft' ? 1 - d : 0;
        p.vx = p.vx * d + this.wx * wind;
        p.vz = p.vz * d + this.wz * wind;
        if (!p.floats) p.vy *= d;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      if (p.gravity > 0 && p.y < 0) continue; // suya düştü
      ps[kept++] = p;

      const t = 1 - p.life / p.maxLife;
      const s = p.size * (1 + (p.grow - 1) * (1 - (1 - t) * (1 - t)));
      if (p.kind === 'chunk') {
        if (c >= MAX_CHUNK) continue;
        const o = this.dummy;
        const fade = Math.min(1, p.life / (p.maxLife * 0.25));
        if (p.floats) {
          // Sönerken büzülmez, suya gömülür
          o.position.set(p.x, waveHeight(p.x, p.z, waveTime) + 0.25 - (1 - fade) * 1.2, p.z);
          o.rotation.set(Math.sin(waveTime * 1.4 + p.rot) * 0.14, p.rot, Math.cos(waveTime * 1.1 + p.rot) * 0.14);
          o.scale.set(s * 1.7, 0.35, s * 0.42);
        } else {
          o.position.set(p.x, p.y, p.z);
          o.rotation.set(p.rot, p.rot * 1.7, 0);
          o.scale.set(s * fade * 1.6, s * fade * 0.4, s * fade * 0.5);
        }
        o.updateMatrix();
        this.chunks.setMatrixAt(c, o.matrix);
        this.chunks.setColorAt(c, tmpColor.setRGB(p.r, p.g, p.b));
        c++;
        continue;
      }
      if (n >= MAX_SOFT) continue;
      const foam = p.kind === 'foam';
      const k = n * 4;
      this.pos[k] = p.x;
      this.pos[k + 1] = foam ? waveHeight(p.x, p.z, waveTime) + 0.2 : p.y;
      this.pos[k + 2] = p.z;
      this.pos[k + 3] = s;
      this.col[k] = p.r;
      this.col[k + 1] = p.g;
      this.col[k + 2] = p.b;
      // Çabuk belirir, yavaş dağılır
      this.col[k + 3] = p.alpha * Math.min(1, t * 14 + 0.25) * (1 - t) ** (p.glow > 0.5 ? 0.7 : 1.15);
      this.fx[n * 3] = p.rot;
      this.fx[n * 3 + 1] = p.glow;
      this.fx[n * 3 + 2] = foam ? 1 : 0;
      n++;
    }
    ps.length = kept;
    this.soft.geometry.instanceCount = n;
    this.soft.visible = n > 0;
    if (n > 0) {
      for (const a of this.attrs) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, n * a.itemSize);
        a.needsUpdate = true;
      }
    }
    this.chunks.count = c;
    this.chunks.visible = c > 0;
    if (c > 0) {
      this.chunks.instanceMatrix.needsUpdate = true;
      if (this.chunks.instanceColor) this.chunks.instanceColor.needsUpdate = true;
    }
  }
}
