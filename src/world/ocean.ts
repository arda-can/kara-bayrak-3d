import * as THREE from 'three';
import { MOBILE } from '../render/quality';
import { GRID_H, GRID_W, HALF_H, HALF_W, WORLD_H, WORLD_W } from './geo';
import { rawSdf } from './land';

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

export function waveHeight(x: number, z: number, t: number): number {
  let h = 0;
  for (const w of WAVES) h += w.amp * Math.sin((TAU / w.len) * (w.dx * x + w.dz * z) + w.speed * t);
  return h;
}

const f = (n: number) => n.toFixed(5);
const WAVE_GLSL = `
float waveH(vec2 p) {
  float h = 0.0;
${WAVES.map(
  (w) => `  h += ${f(w.amp)} * sin(${f(TAU / w.len)} * (${f(w.dx)} * p.x + ${f(w.dz)} * p.y) + ${f(w.speed)} * uTime);`,
).join('\n')}
  return h;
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

export class Ocean {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    uTime: { value: 0 },
    uLand: { value: null as THREE.DataTexture | null },
    uLandXf: { value: new THREE.Vector4(HALF_W, HALF_H, WORLD_W, WORLD_H) },
    uDeep: { value: new THREE.Color(0x0f5c9a) },
    uShallow: { value: new THREE.Color(0x3fd6c6) },
  };

  constructor() {
    this.uniforms.uLand.value = landTexture();

    const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEGMENTS, SEGMENTS);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.MeshPhongMaterial({
      color: 0xffffff,
      flatShading: true,
      shininess: 70,
      specular: new THREE.Color(0x4a6a80),
    });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vWorldXZ;
varying float vWaveH;
${WAVE_GLSL}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec4 oceanWorld = modelMatrix * vec4(position, 1.0);
vWorldXZ = oceanWorld.xz;
vWaveH = waveH(oceanWorld.xz);
transformed.y += vWaveH;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform sampler2D uLand;
uniform vec4 uLandXf;
${COAST_GLSL}
uniform vec3 uDeep;
uniform vec3 uShallow;
varying vec2 vWorldXZ;
varying float vWaveH;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec2 landUv = (vWorldXZ + uLandXf.xy) / uLandXf.zw;
// Kara alanı: kıyıya uzaklık (denizde pozitif)
float shore = -(texture2D(uLand, landUv).r * 510.0 - 400.0 + coastDetail(vWorldXZ));
// Derinliğe göre renk: kıyıda turkuaz sığlık, açıkta koyu mavi
float shallow = 1.0 - smoothstep(-8.0, 100.0, shore);
vec3 waterCol = mix(uDeep, uShallow, shallow * (0.35 + 0.65 * shallow));
// Dalga tepeleri daha açık
float crest = smoothstep(0.35, 1.6, vWaveH);
waterCol = mix(waterCol, waterCol * 1.22 + vec3(0.015, 0.035, 0.05), crest);
// Kıyıya vuran köpük şeritleri
// Yalnızca kıyıya yakın tek bir köpük kuşağı; dalga gibi içe-dışa nefes alır
float edge = shore + 2.0 * sin(uTime * 0.9 + shore * 0.35);
float foam = smoothstep(-14.0, -2.0, -abs(edge - 8.0)) * (1.0 - smoothstep(10.0, 18.0, shore));
foam += (1.0 - smoothstep(-6.0, 3.0, shore)) * 0.6;
waterCol = mix(waterCol, vec3(0.92, 0.98, 1.0), clamp(foam, 0.0, 1.0) * 0.55);
diffuseColor.rgb = waterCol;`,
        );
    };

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  /** Okyanus ızgarası kamerayı takip eder; hücreye yuvarlandığı için dalgalar dünyada sabit kalır. */
  update(time: number, cx: number, cz: number): void {
    this.uniforms.uTime.value = time;
    this.mesh.position.set(Math.round(cx / CELL) * CELL, 0, Math.round(cz / CELL) * CELL);
  }
}
