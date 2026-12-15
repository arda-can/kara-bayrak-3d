import * as THREE from 'three';
import { DEG, angleDiff, clamp, lerp, wrapAngle } from '../logic/mathx';

export interface CamOptions {
  /** Kameranın baktığı noktaya uzaklığı (varsayılan: gemi boyuna göre). */
  dist?: number;
  /** Bakış noktasının gemiden ne kadar ilerde olduğu (uzaklığın oranı değil, sabit sayı). */
  ahead?: number;
  /** Eğim (radyan): ufka göre aşağı bakış açısı. */
  pitch?: number;
  /** Savaş kadrajı: kamera en az bu kadar uzaklaşır (yandaki düşmanlar ekranda kalsın diye). */
  minDist?: number;
}

const AHEAD = 0.3;

/**
 * Dümenci kamerası: gemiyi kıç tarafından, hafif yukarıdan izler ve geminin
 * yönüyle birlikte yumuşakça döner (A/D ile döndükçe ekran da döner).
 */
export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  readonly focus = new THREE.Vector3();
  /** Kameranın şu anki bakış yönü (heading kuralı). */
  yaw = 0;
  private base = 130;
  private dist = 130;
  private targetZoom = 1;
  /** Oyuncunun kamerayı gemi etrafında döndürmesi (radyan; 0 = kıçtan bakış). */
  orbit = 0;
  /** Eğim (oyuncu parmakla değiştirebilir). */
  pitch = 32 * DEG;
  private shake = 0;
  private readonly look = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(55, aspect, 2, 4500);
  }

  /**
   * Yanda (lateral) ve önde (forward) duran bir hedefin ekranda kalması için gereken
   * en küçük kamera uzaklığı. Hedef ekranın yatay açısının %78'ine sığdırılır.
   */
  needDist(lateral: number, forward: number): number {
    const tanHalf = Math.tan((this.camera.fov * DEG) / 2) * this.camera.aspect;
    const depth = Math.abs(lateral) / (0.78 * tanHalf) - forward;
    return depth / (Math.cos(this.pitch) - AHEAD);
  }

  get baseDist(): number {
    return this.base;
  }

  get maxDist(): number {
    return this.base * 3.2;
  }

  /** Kamera gerçek bakış yönü (gemi yönü + oyuncunun döndürmesi). */
  get viewYaw(): number {
    return this.yaw + this.orbit;
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Kamera uzaklığı gemi boyuyla ölçeklenir; küçük şalupa da büyük kalyon da ekranda aynı boyda görünür. */
  /**
   * Kamera uzaklığı gemi boyuyla artar ama doğru orantılı değil: şalupada (22) aynı (119),
   * Büyük Kalyon'da (70) 258. Eskiden 378'di; deniz ekranda yavaş kaydığı için büyük gemi duruyor sanılıyordu.
   */
  setShipLength(len: number): void {
    this.base = 55 + len * 2.9;
    this.dist = this.base * this.targetZoom;
  }

  /** Fare tekerleği: yakınlaştır/uzaklaştır (sınırlı). */
  zoom(wheelDelta: number, sensitivity: number): void {
    this.targetZoom = clamp(this.targetZoom + wheelDelta * 0.0013 * sensitivity, 0.45, 3.2);
  }

  /** İki parmak sıkıştırma: oranla yakınlaştır (>1 uzaklaştırır). */
  zoomBy(factor: number): void {
    this.targetZoom = clamp(this.targetZoom * factor, 0.45, 3.2);
  }

  /** Parmakla döndürme / eğme. */
  rotateBy(dYaw: number, dPitch: number): void {
    this.orbit = wrapAngle(this.orbit + dYaw);
    this.pitch = clamp(this.pitch + dPitch, 12 * DEG, 72 * DEG);
  }

  /** Çift dokunuş: kamerayı geminin arkasına geri al. */
  resetView(): void {
    this.orbit = 0;
    this.pitch = 32 * DEG;
    this.targetZoom = 1;
  }

  addShake(amount: number): void {
    this.shake = Math.min(4, this.shake + amount);
  }

  snapTo(x: number, z: number, heading: number): void {
    this.focus.set(x, 0, z);
    this.yaw = heading;
  }

  update(tx: number, tz: number, heading: number, dt: number, o: CamOptions = {}): void {
    const k = 1 - Math.exp(-9 * dt);
    this.focus.x = lerp(this.focus.x, tx, k);
    this.focus.z = lerp(this.focus.z, tz, k);
    this.yaw = wrapAngle(this.yaw + angleDiff(heading, this.yaw) * (1 - Math.exp(-4.2 * dt)));
    this.shake *= Math.exp(-6 * dt);

    // Uzaklık: oyuncunun tekerlek ayarı ile savaş kadrajının büyüğü; geri çekilirken yumuşak, yaklaşırken daha yavaş
    const want = Math.min(this.maxDist, Math.max(this.base * this.targetZoom, o.minDist ?? 0));
    this.dist = lerp(this.dist, want, 1 - Math.exp(-(want > this.dist ? 3.2 : 1.1) * dt));
    const D = o.dist ?? this.dist;
    const ahead = o.ahead ?? D * AHEAD;
    const p = o.pitch ?? this.pitch;
    const vy = this.yaw + (o.dist === undefined ? this.orbit : 0);
    const fx = Math.sin(vy);
    const fz = Math.cos(vy);
    this.look.set(this.focus.x + fx * ahead, 0, this.focus.z + fz * ahead);

    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    const back = D * Math.cos(p);
    this.camera.position.set(this.look.x - fx * back + sx, Math.max(14, D * Math.sin(p)) + sy, this.look.z - fz * back);
    this.camera.lookAt(this.look.x, 0, this.look.z);
  }
}
