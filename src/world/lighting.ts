import * as THREE from 'three';
import type { Daylight } from './daylight';

export const SKY_COLOR = 0xa9d8f2;

/** Yönlü güneş + gökyüzü ışığı. Gölge kamerası oyuncuyu takip eder. */
export class SunRig {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  // Güneş batıdan, hafifçe kameranın arkasından vurur: kameraya bakan yüzler aydınlık,
  // dalga yüzeyleri yandan ışık alıp belirginleşir, gölgeler sağa-yukarı düşer
  private readonly offset = new THREE.Vector3(-230, 300, 70);
  /** Işığın geldiği yön (birim); deniz parıltısı da bunu kullanır. */
  readonly dir = this.offset.clone().normalize();

  constructor(scene: THREE.Scene) {
    this.hemi = new THREE.HemisphereLight(0xd8efff, 0x2f6f8f, 1.25);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d0, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    const half = 400;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    cam.near = 10;
    cam.far = 900;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun);
    scene.add(this.sun.target);
    this.follow(0, 0);
  }

  /** Günün saatine göre ışık rengi, şiddeti ve yönü. */
  apply(d: Daylight, dir: { x: number; y: number; z: number }): void {
    this.sun.color.setRGB(d.sunCol[0], d.sunCol[1], d.sunCol[2], THREE.SRGBColorSpace);
    this.sun.intensity = d.sunInt;
    this.hemi.color.setRGB(d.hemiSky[0], d.hemiSky[1], d.hemiSky[2], THREE.SRGBColorSpace);
    this.hemi.groundColor.setRGB(d.hemiGround[0], d.hemiGround[1], d.hemiGround[2], THREE.SRGBColorSpace);
    this.hemi.intensity = d.hemiInt;
    this.dir.set(dir.x, dir.y, dir.z);
    this.offset.copy(this.dir).multiplyScalar(385);
  }

  follow(x: number, z: number): void {
    // Gölge titremesini azaltmak için kabaca ızgaraya oturt
    const sx = Math.round(x / 4) * 4;
    const sz = Math.round(z / 4) * 4;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx + this.offset.x, this.offset.y, sz + this.offset.z);
    this.sun.target.updateMatrixWorld();
  }
}
