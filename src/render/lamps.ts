import * as THREE from 'three';

/**
 * Gece ışıkları: şehir pencereleri ve sokak fenerleri (şehir başına tek nokta bulutu) ile gemi fenerleri.
 * Hepsi iki ortak malzemeyi kullanır; gündüz hiç çizilmez.
 */

function glowTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, 'rgba(255,240,200,1)');
  r.addColorStop(0.18, 'rgba(255,205,120,0.85)');
  r.addColorStop(0.5, 'rgba(255,150,50,0.22)');
  r.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

const tex = glowTexture();
export const lampPoints = new THREE.PointsMaterial({
  map: tex, size: 13, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true,
});
const lampSprite = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });

const live = new Set<THREE.Object3D>();
let level = 0;

/** Işıkların açıklığı (0 = gündüz, çizilmez). */
export function setLampLevel(v: number): void {
  const on = v > 0.02;
  lampPoints.opacity = v;
  lampSprite.opacity = v * 0.95;
  if (on !== level > 0.02) for (const o of live) o.visible = on;
  level = v;
}

export function lampLevel(): number {
  return level;
}

function track(o: THREE.Object3D): void {
  o.visible = level > 0.02;
  live.add(o);
}

/** Artık sahnede olmayan ışığı bırakır (geometriyi çağıran temizler). */
export function releaseLamp(o: THREE.Object3D): void {
  live.delete(o);
}

/** Şehir ışıkları: [x, y, z, x, y, z, …] yerel konumlar. */
export function townLamps(pos: number[]): THREE.Points {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const p = new THREE.Points(geo, lampPoints);
  p.userData.lamp = true;
  track(p);
  return p;
}

/** Geminin kıç feneri. */
export function shipLantern(length: number, y: number): THREE.Sprite {
  const s = new THREE.Sprite(lampSprite);
  s.position.set(0, y, -length * 0.46);
  s.scale.setScalar(5 + length * 0.09);
  track(s);
  return s;
}
