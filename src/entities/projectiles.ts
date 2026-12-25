import * as THREE from 'three';
import type { Shot } from '../logic/combat';
import type { Loot } from '../logic/loot';
import type { AmmoId } from '../data/types';
import { lerp } from '../logic/mathx';
import { waveHeight } from '../world/ocean';

const ballGeo = new THREE.SphereGeometry(0.9, 7, 5);
const ballMat = new THREE.MeshLambertMaterial({ color: 0x17171b });

export class Cannonball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  px: number;
  py: number;
  pz: number;
  delay: number;
  fired = false;
  dead = false;
  trailT = 0;
  readonly mesh: THREE.Mesh;

  constructor(
    shot: Shot,
    readonly damage: number,
    readonly fromPlayer: boolean,
    readonly ammo: AmmoId = 'ball',
    /** Müttefik geminin güllesi: düşmana işler, oyuncuya işlemez. */
    readonly ally = false,
  ) {
    this.x = this.px = shot.x;
    this.y = this.py = shot.y;
    this.z = this.pz = shot.z;
    this.vx = shot.vx;
    this.vy = shot.vy;
    this.vz = shot.vz;
    this.delay = shot.delay;
    this.mesh = new THREE.Mesh(ballGeo, ballMat);
    this.mesh.visible = false;
  }

  savePrev(): void {
    this.px = this.x;
    this.py = this.y;
    this.pz = this.z;
  }

  syncView(alpha: number): void {
    this.mesh.visible = this.fired && !this.dead;
    this.mesh.position.set(lerp(this.px, this.x, alpha), lerp(this.py, this.y, alpha), lerp(this.pz, this.z, alpha));
  }
}

const crateGeo = new THREE.BoxGeometry(3.6, 3, 3.6);
const crateMat = new THREE.MeshLambertMaterial({ color: 0xb07a3a, flatShading: true });
const bandGeo = new THREE.BoxGeometry(3.8, 0.5, 3.8);
const bandMat = new THREE.MeshLambertMaterial({ color: 0xf2c230 });

/** Batırılan gemiden kalan, denizde yüzen ganimet sandığı. */
export class Crate {
  readonly mesh: THREE.Group;
  private readonly phase = Math.random() * 6.28;

  constructor(
    public x: number,
    public z: number,
    readonly loot: Loot,
    public ttl: number,
    /** Enkaza tutunmuş kazazede sayısı: sandıkla birlikte gemiye alınır. */
    readonly rescue = 0,
  ) {
    this.mesh = new THREE.Group();
    const box = new THREE.Mesh(crateGeo, crateMat);
    box.castShadow = true;
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 0.6;
    this.mesh.add(box, band);
  }

  syncView(waveTime: number): void {
    const y = waveHeight(this.x, this.z, waveTime) * 0.7 + 0.5;
    this.mesh.position.set(this.x, y, this.z);
    this.mesh.rotation.set(Math.sin(waveTime * 1.3 + this.phase) * 0.18, this.phase + waveTime * 0.2, Math.cos(waveTime * 1.1 + this.phase) * 0.18);
    // Süre azalınca yanıp söner
    this.mesh.visible = this.ttl > 7 || Math.floor(this.ttl * 5) % 2 === 0;
  }
}
