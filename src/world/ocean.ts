import * as THREE from 'three';
import { MOBILE } from '../render/quality';
import { GRID_H, GRID_W, HALF_H, HALF_W, WORLD_H, WORLD_W } from './geo';
import { rawSdf } from './land';
import type { Daylight } from './daylight';

/**
 * Dalga tanımları hem shader'da hem de gemilerin yalpalaması için CPU tarafında
 * kullanılır; ikisi aynı tablodan üretildiği için her zaman uyumludur.
 */
export const WAVES = [
  { dx: 0.8, dz: 0.6, len: 95, amp: 0.85, speed: 1.1 },
  { dx: -0.45, dz: 0.893, len: 150, amp: 0.6, speed: 0.75 },
  { dx: 0.3, dz: -0.954, len: 62, amp: 0.32, speed: 1.6 },
] as const;

const TAU = Math.PI * 2;

/** Dalga yüksekliği çarpanı (hava): shader ve gemi yalpası aynı değeri kullanır. */
let amp = 1;
export function setSeaAmp(v: number): void {
  amp = v;
}
export function seaAmp(): number {
  return amp;
}

export function waveHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const w of WAVES) h += w.amp * Math.sin((TAU / w.len) * (w.dx * x + w.dz * z) + w.speed * t);
  return h * amp;
}

const f = (n: number) => n.toFixed(5);
const WAVE_GLSL = `
float waveH(vec2 p) {
  float h = 0.0;
${WAVES.map(
  (w) => `  h += ${f(w.amp)} * sin(${f(TAU / w.len)} * (${f(w.dx)} * p.x + ${f(w.dz)} * p.y) + ${f(w.speed)} * uTime);`,
).join('\n')}
  return h * uAmp;
}`;

/** Kara alanı dokusu: 8 bit, sdf = v*2 - 400 (−400…+110 birim). */
function landTexture(): THREE.DataTexture {
  const sdf = rawSdf();
  const data = new Uint8Array(GRID_W * GRID_H);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, Math.round((sdf[i] + 400) / 2)));
  const t = new THREE.DataTexture(data, GRID_W, GRID_H, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/** land.ts coastDetail ile aynı formül (köpük kıyıyla örtüşsün). */
const COAST_GLSL = `
float coastDetail(vec2 p) {
  return 5.0 * (sin(p.x * 0.021 + 1.3) * sin(p.y * 0.017 + 0.4) + 0.6 * sin(p.x * 0.047 + p.y * 0.039 + 2.1));
}`;
const SIZE = 3300;
/** Telefonda daha seyrek ızgara (135 bin → ~45 bin üçgen); dalgalar yine akıcı. */
const SEGMENTS = MOBILE ? 150 : 260;
const CELL = SIZE / SEGMENTS;

/** Güneşe doğru yön (lighting.ts güneş konumu ile aynı). */
const SUN_DIR = new THREE.Vector3(-230, 300, 70).normalize();

/**
 * Deniz: dalga yüksekliği ve eğimi köşe gölgelendiricide, ışık piksel başına ama ucuz
 * (ışık döngüsü ve gölge yok): yumuşak dalgalar + küçük kırışıklıklar, gökyüzü yansıması
 * (Fresnel), güneş parıltısı, dalga tepesi köpüğü ve kıyı köpüğü. Telefonda Phong'a göre
 * belirgin şekilde hızlı (Mali-G57: 39 → ~55 kare/sn).
 */
/** Döşenebilen yumuşak gürültü (tek kanal, 128²): dalga köpüğünü doğal lekelere böler. 0..1'e yayılır. */
function foamNoise(): THREE.DataTexture {
  const N = 128;
  const acc = new Float32Array(N * N);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [cells, amp] of [[8, 0.5], [16, 0.3], [32, 0.2]] as const) {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    const s = cells / N;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const gx = x * s;
        const gy = y * s;
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const u = gx - x0;
        const v = gy - y0;
        const su = u * u * (3 - 2 * u);
        const sv = v * v * (3 - 2 * v);
        const at = (a: number, b: number) => g[(b % cells) * cells + (a % cells)];
        const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * su;
        const bot = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * su;
        acc[y * N + x] += (top + (bot - top) * sv) * amp;
      }
    }
  }
  let lo = 1;
  let hi = 0;
  for (const v of acc) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const tex = new THREE.DataTexture(Uint8Array.from(acc, (v) => ((v - lo) / (hi - lo)) * 255), N, N, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export class Ocean {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uAmp: { value: 1 },
    uLand: { value: null as THREE.DataTexture | null },
    uLandXf: { value: new THREE.Vector4(HALF_W, HALF_H, WORLD_W, WORLD_H) },
    uDeep: { value: new THREE.Color(0x0b4f8c) },
    uShallow: { value: new THREE.Color(0x35d0c2) },
    uSky: { value: new THREE.Color(0xbfe3f7) },
    uSunDir: { value: SUN_DIR.clone() },
    uSunCol: { value: new THREE.Color(0xfff0c8) },
    /** Gece denizi kendi rengine doğru koyulaşır; köpük de parlamaz. */
    uFoam: { value: new THREE.Color(0xecf8ff) },
    uNoise: { value: foamNoise() },
  };

  constructor() {
    this.uniforms.uLand.value = landTexture();

    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uAmp;
varying vec2 vWorldXZ;
varying float vWaveH;
varying vec2 vSlope;
${WAVE_GLSL}
vec2 waveSlope(vec2 p) {
  vec2 s = vec2(0.0);
${WAVES.map((w) => {
  const k = TAU / w.len;
  return `  s += ${f(w.amp * k)} * cos(${f(k)} * (${f(w.dx)} * p.x + ${f(w.dz)} * p.y) + ${f(w.speed)} * uTime) * vec2(${f(w.dx)}, ${f(w.dz)});`;
}).join('\n')}
  return s * uAmp;
}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec4 oceanWorld = modelMatrix * vec4(position, 1.0);
vWorldXZ = oceanWorld.xz;
vWaveH = waveH(oceanWorld.xz);
vSlope = waveSlope(oceanWorld.xz);
transformed.y += vWaveH;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform float uAmp;
uniform sampler2D uLand;
uniform vec4 uLandXf;
${COAST_GLSL}
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFoam;
uniform sampler2D uNoise;
varying vec2 vWorldXZ;
varying float vWaveH;
varying vec2 vSlope;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec2 p = vWorldXZ;
// Küçük kırışıklıklar: yalnızca ışığı etkiler (geometri değil), iki ucuz dalga; uzakta söner (desen oluşmasın)
float near = 1.0 - smoothstep(220.0, 700.0, distance(cameraPosition.xz, p));
float r1 = near * 0.08 * cos(0.21 * (0.93 * p.x - 0.37 * p.y) + 2.6 * uTime);
float r2 = near * 0.06 * cos(0.29 * (-0.42 * p.x + 0.91 * p.y) + 3.1 * uTime);
vec2 slope = vSlope + r1 * vec2(0.93, -0.37) + r2 * vec2(-0.42, 0.91);
vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
vec3 V = normalize(cameraPosition - vec3(p.x, vWaveH, p.y));

vec2 landUv = (p + uLandXf.xy) / uLandXf.zw;
// Kara alanı: kıyıya uzaklık (denizde pozitif)
float shore = -(texture2D(uLand, landUv).r * 510.0 - 400.0 + coastDetail(p));
// Derinliğe göre renk: kıyıda turkuaz sığlık, açıkta koyu mavi
float shallow = 1.0 - smoothstep(-8.0, 110.0, shore);
vec3 waterCol = mix(uDeep, uShallow, shallow * (0.35 + 0.65 * shallow));
// Işık: yandan gelen güneş dalgaları belirginleştirir
float ndl = max(dot(N, uSunDir), 0.0);
vec3 col = waterCol * (0.55 + 0.6 * ndl);
// Gökyüzü yansıması (uzağa bakarken açık mavi)
float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
col = mix(col, uSky, clamp(fres, 0.0, 1.0) * 0.55);
// Güneş parıltısı
vec3 R = reflect(-uSunDir, N);
col += uSunCol * pow(max(dot(R, V), 0.0), 140.0) * 0.45;
// Dalga tepesinde köpük
// Tepe köpüğü gürültü dokusuyla parçalanır: kameraya yakın dalgada kocaman bulanık beyaz leke olmasın
float n = texture2D(uNoise, p * 0.0135 + vec2(0.012, -0.008) * uTime).r * 0.6 + texture2D(uNoise, p.yx * 0.041 - vec2(0.009, 0.013) * uTime).r * 0.4;
// Dalga büyüyünce köpük artar ama deniz bembeyaz olmaz
float crest = smoothstep(1.1, 1.95, vWaveH / pow(uAmp, 0.42) + r1 * 1.5);
crest *= mix(0.4, smoothstep(0.66 - 0.16 * crest, 0.78 - 0.1 * crest, n), near);
col = mix(col, uFoam, crest * 0.6);
// Kıyıya vuran köpük kuşağı; dalga gibi içe-dışa nefes alır
float edge = shore + 2.0 * sin(uTime * 0.9 + shore * 0.35);
float foam = smoothstep(-14.0, -2.0, -abs(edge - 8.0)) * (1.0 - smoothstep(10.0, 18.0, shore));
foam += (1.0 - smoothstep(-6.0, 3.0, shore)) * 0.6;
col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.55);
diffuseColor.rgb = col;`,
        );
    };

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }

  /** Günün saatine göre deniz renkleri ve ışık yönü. */
  applyLight(d: Daylight, dir: THREE.Vector3): void {
    const u = this.uniforms;
    u.uDeep.value.setRGB(d.seaDeep[0], d.seaDeep[1], d.seaDeep[2], THREE.SRGBColorSpace);
    u.uShallow.value.setRGB(d.seaShallow[0], d.seaShallow[1], d.seaShallow[2], THREE.SRGBColorSpace);
    u.uSky.value.setRGB(d.seaSky[0], d.seaSky[1], d.seaSky[2], THREE.SRGBColorSpace);
    u.uSunCol.value.setRGB(d.glint[0], d.glint[1], d.glint[2], THREE.SRGBColorSpace);
    // Köpük gündüz beyaz, gece ay ışığında soluk mavi
    const f = 1 - d.lamp * 0.62;
    u.uFoam.value.setRGB(0.93 * f, 0.97 * f, f, THREE.SRGBColorSpace);
    u.uSunDir.value.copy(dir);
  }

  /** Okyanus ızgarası kamerayı takip eder; hücreye yuvarlandığı için dalgalar dünyada sabit kalır. */
  update(time: number, cx: number, cz: number): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uAmp.value = amp;
    this.mesh.position.set(Math.round(cx / CELL) * CELL, 0, Math.round(cz / CELL) * CELL);
  }
}
