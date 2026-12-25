import * as THREE from 'three';
import type { Weather } from '../logic/weather';
import { MOBILE } from './quality';

const DROPS = MOBILE ? 420 : 900;
/** Damlaların dolaştığı kutu (kameranın önünde). */
const BOX = new THREE.Vector3(170, 100, 170);

const VERT = `
attribute float aEnd;
uniform vec3 uCenter;
uniform vec3 uBox;
uniform vec3 uFall;
uniform vec3 uOffset;
varying float vA;
void main() {
  vec3 p = position * uBox + uOffset;
  p = mod(p - uCenter + uBox * 0.5, uBox) - uBox * 0.5 + uCenter;
  p -= uFall * aEnd * 0.034;
  vA = 1.0 - aEnd;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = `
uniform vec3 uColor;
uniform float uAlpha;
varying float vA;
void main() {
  gl_FragColor = linearToOutputTexel(vec4(uColor, uAlpha * (0.25 + 0.75 * vA)));
}`;

/** Yağmur çizgileri ve şimşek. Açık havada hiçbir şey çizilmez. */
export class WeatherFx {
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly bolt: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly u = {
    uCenter: { value: new THREE.Vector3() },
    uBox: { value: BOX },
    uFall: { value: new THREE.Vector3(0, -110, 0) },
    /** Damlaların toplam yolu (kutu boyuna göre sarılır; rüzgâr dönünce damlalar sıçramaz). */
    uOffset: { value: new THREE.Vector3() },
    uColor: { value: new THREE.Color(0xc9dcec) },
    uAlpha: { value: 0 },
  };
  private readonly fwd = new THREE.Vector3();
  /** Şimşek parlaması 0..1 (gökyüzü ve deniz de aydınlanır). */
  flash = 0;
  /** Bir sonraki şimşeğe kalan süre (sn). */
  private next = 5;

  constructor(scene: THREE.Scene, private readonly onStrike: (delay: number) => void) {
    const pos = new Float32Array(DROPS * 6);
    const end = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const p = [Math.random(), Math.random(), Math.random()];
      pos.set([...p, ...p], i * 6);
      end[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    this.rain = new THREE.LineSegments(geo, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.rain.renderOrder = 4;
    this.bolt = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xeef4ff, transparent: true, fog: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    scene.add(this.rain, this.bolt);
  }

  /** Kırık çizgi hâlinde iki kollu şimşek: kameraya dönük ince şerit. */
  private strike(cam: THREE.Camera): void {
    cam.getWorldDirection(this.fwd);
    const yaw = Math.atan2(this.fwd.x, this.fwd.z) + (Math.random() - 0.5) * 0.9;
    const d = 700 + Math.random() * 500;
    const bx = cam.position.x + Math.sin(yaw) * d;
    const bz = cam.position.z + Math.cos(yaw) * d;
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const v: number[] = [];
    const branch = (off: number, top: number, bottom: number, w: number) => {
      let a = off;
      const n = 9;
      for (let i = 0; i < n; i++) {
        const y0 = top + ((bottom - top) * i) / n;
        const y1 = top + ((bottom - top) * (i + 1)) / n;
        const b = a + (Math.random() - 0.5) * 46;
        const p = (o: number, y: number) => [bx + rx * o, y, bz + rz * o];
        const q = [p(a - w, y0), p(a + w, y0), p(b + w, y1), p(b - w, y1)];
        v.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
        if (i === 4 && w > 1.5) branch(b, y1, y1 - 130, w * 0.5);
        a = b;
      }
    };
    branch(0, 420, 0, 2.6);
    this.bolt.geometry.dispose();
    this.bolt.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    this.flash = 1;
    // Ses ışıktan sonra gelir
    this.onStrike(0.5 + (d - 700) / 500);
  }

  /** active: oyun akıyor (duraklatınca şimşek çakmaz). */
  update(dt: number, w: Weather, cam: THREE.Camera, windDir: number, brightness: number, active: boolean): void {
    this.rain.visible = w.rain > 0.02;
    if (this.rain.visible) {
      const slant = 16 + w.storm * 34;
      const fall = this.u.uFall.value.set(Math.sin(windDir) * slant, -110, Math.cos(windDir) * slant);
      const o = this.u.uOffset.value.addScaledVector(fall, dt);
      o.set(o.x % BOX.x, o.y % BOX.y, o.z % BOX.z);
      cam.getWorldDirection(this.fwd);
      this.u.uCenter.value.copy(cam.position).addScaledVector(this.fwd, 80);
      this.u.uAlpha.value = 0.34 * Math.min(1, w.rain * 1.3);
      this.u.uColor.value.setHex(0xc9dcec).multiplyScalar(0.25 + 0.75 * brightness);
      this.rain.geometry.setDrawRange(0, Math.floor(DROPS * Math.min(1, 0.25 + w.rain * 0.75)) * 2);
    }
    // En az 5 saniye arayla tek parlama: göz yormasın
    if (active && w.storm > 0.6) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = 5 + Math.random() * 8;
        this.strike(cam);
      }
    }
    this.flash = Math.max(0, this.flash - dt * 3.2);
    this.bolt.visible = this.flash > 0.25;
    this.bolt.material.opacity = Math.min(1, this.flash * 1.3);
  }
}
