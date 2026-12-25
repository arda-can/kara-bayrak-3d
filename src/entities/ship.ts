import type * as THREE from 'three';
import { CONFIG } from '../data/config';
import type { EnemyBehavior, EnemyDef } from '../data/enemies';
import type { OwnerId } from '../data/factions';
import type { AmmoId, Faction } from '../data/types';
import { crewSpeedMult } from '../logic/crew';
import type { AiState } from '../ai/enemyFsm';
import type { Side } from '../logic/combat';
import type { Loot } from '../logic/loot';
import { angleDiff, clamp, lerp } from '../logic/mathx';
import type { Handling, Kinematics } from '../logic/sailing';
import { flagTexture } from '../render/flags';
import { WHITE_FLAG, buildShipModel, type ShipModelSpec, type ShipView } from '../render/shipModel';
import { waveHeight } from '../world/ocean';
import { releaseLamp, shipLantern } from '../render/lamps';

export interface ShipOptions {
  faction: Faction;
  spec: ShipModelSpec;
  x: number;
  z: number;
  heading: number;
  maxSpeed: number;
  /** rad/sn */
  turnRate: number;
  hp: number;
  maxHp: number;
  crew: number;
  cannonsPerSide: number;
  damage: number;
  reloadSec: number;
}

const SAIL_SET = [0.12, 0.55, 1];

export class Ship {
  private static nextId = 1;
  readonly id = Ship.nextId++;
  readonly kin: Kinematics;
  readonly prev = { x: 0, z: 0, heading: 0 };
  handling: Handling;
  rudder = 0;
  hp: number;
  maxHp: number;
  crew: number;
  maxCrew: number;
  cannonsPerSide: number;
  damage: number;
  reloadSec: number;
  /** Rüzgâr ve yelken hasarı dışında azami hız. */
  baseMaxSpeed: number;
  /** Yelken/direk hasarı 0..0.6 (zincirli gülle). */
  sailDmg = 0;
  ammo: AmmoId = 'ball';
  readonly reload: Record<Side, number> = { port: 0, starboard: 0 };
  readonly length: number;
  readonly width: number;
  readonly faction: Faction;
  readonly view: ShipView;
  /** Kıç feneri (gece yanar). */
  private readonly lantern: THREE.Sprite;
  /** Batış animasyonu süresi; batmıyorsa -1. */
  sinkT = -1;
  private roll = 0;
  private pitch = 0;
  private sailAmt = 0.12;
  private jibSide = 0;
  /** Salvonun geri tepmesi: gemi ateş ettiği yanın tersine yatar, yaylanıp doğrulur. */
  private kick = 0;
  private kickV = 0;
  /** Görünen yara (0 sağlam .. 1 batmak üzere): yana yatma, suya gömülme, yırtık yelken. */
  private wound = 0;
  private torn: 0 | 1 | 2 = 0;
  /** Son hasardan bu yana geçen süre (can çubuğunu göstermek için). */
  sinceHit = 99;

  constructor(o: ShipOptions) {
    this.kin = { x: o.x, z: o.z, heading: o.heading, speed: 0, sail: 0 };
    this.handling = { maxSpeed: o.maxSpeed, turnRate: o.turnRate, windFloor: o.spec.oars && o.faction === 'player' ? CONFIG.wind.oarFloor : 0 };
    this.baseMaxSpeed = o.maxSpeed;
    this.hp = o.hp;
    this.maxHp = o.maxHp;
    this.crew = o.crew;
    this.maxCrew = o.crew;
    this.cannonsPerSide = o.cannonsPerSide;
    this.damage = o.damage;
    this.reloadSec = o.reloadSec;
    this.length = o.spec.length;
    this.width = o.spec.width;
    this.faction = o.faction;
    this.view = buildShipModel(o.spec, o.faction);
    this.lantern = shipLantern(this.length, this.view.deckY + this.length * 0.17);
    this.view.tilt.add(this.lantern);
    this.savePrev();
  }

  /** Sahneden kaldırılınca model ve fener bırakılır. */
  dispose(): void {
    releaseLamp(this.lantern);
    this.view.dispose();
  }

  get sinking(): boolean {
    return this.sinkT >= 0;
  }

  /** İsabet testi için yön ve ölçüler. */
  get box() {
    return { x: this.kin.x, z: this.kin.z, heading: this.kin.heading, length: this.length, width: this.width };
  }

  savePrev(): void {
    this.prev.x = this.kin.x;
    this.prev.z = this.kin.z;
    this.prev.heading = this.kin.heading;
  }

  teleport(x: number, z: number, heading: number): void {
    this.kin.x = x;
    this.kin.z = z;
    this.kin.heading = heading;
    this.kin.speed = 0;
    this.kin.sail = 0;
    this.rudder = 0;
    this.savePrev();
  }

  /** Yelken hasarı ve tayfa eksikliğine göre azami hızı tazeler; tayfa yelkenleri yavaşça onarır. */
  tickRigging(dt: number): void {
    if (this.sailDmg > 0) this.sailDmg = Math.max(0, this.sailDmg - 0.006 * dt);
    this.handling.maxSpeed = this.baseMaxSpeed * (1 - this.sailDmg) * crewSpeedMult(this.crew, this.maxCrew);
  }

  tickReload(dt: number): void {
    this.reload.port = Math.max(0, this.reload.port - dt);
    this.reload.starboard = Math.max(0, this.reload.starboard - dt);
  }

  /** Güvertede bir nokta (dünya konumu). along: -1 kıç .. 1 baş. */
  deckPoint(along: number, up = 1): { x: number; y: number; z: number } {
    const d = along * this.length * 0.42;
    const p = this.view.root.position;
    return { x: this.kin.x + Math.sin(this.kin.heading) * d, y: p.y + this.view.deckY + up, z: this.kin.z + Math.cos(this.kin.heading) * d };
  }

  recoil(side: Side): void {
    this.kickV += (side === 'port' ? 1 : -1) * Math.min(0.62, 0.2 + this.cannonsPerSide * 0.035);
  }

  showWhiteFlag(): void {
    this.view.flagMat.map = null;
    this.view.flagMat.needsUpdate = true;
    this.view.flagMat.color.set(WHITE_FLAG);
    this.view.flagMat.emissive.set(WHITE_FLAG);
    this.view.flagPivot.scale.setScalar(1.7);
  }

  /** Görünümü fizik durumuna göre günceller (ara değerleme, dalga yalpası, yelkenler, bayrak). */
  syncView(alpha: number, waveTime: number, windDir: number, dt: number): void {
    const x = lerp(this.prev.x, this.kin.x, alpha);
    const z = lerp(this.prev.z, this.kin.z, alpha);
    const h = this.prev.heading + angleDiff(this.kin.heading, this.prev.heading) * alpha;
    const fx = Math.sin(h);
    const fz = Math.cos(h);
    const hl = this.length * 0.45;
    const hw = this.width * 0.5;

    const bow = waveHeight(x + fx * hl, z + fz * hl, waveTime);
    const stern = waveHeight(x - fx * hl, z - fz * hl, waveTime);
    const left = waveHeight(x + fz * hw, z - fx * hw, waveTime);
    const right = waveHeight(x - fz * hw, z + fx * hw, waveTime);
    const speedFrac = this.handling.maxSpeed > 0 ? this.kin.speed / this.handling.maxSpeed : 0;

    const k = 1 - Math.exp(-6 * dt);
    this.pitch = lerp(this.pitch, Math.atan2(stern - bow, hl * 2), k);
    this.roll = lerp(this.roll, Math.atan2(left - right, hw * 2) * 0.7 + this.rudder * 0.09 * speedFrac, k);

    // Geri tepme yayı
    const sdt = Math.min(dt, 0.05);
    this.kickV += (-this.kick * 70 - this.kickV * 5.5) * sdt;
    this.kick += this.kickV * sdt;

    // Yara: %35 hasardan sonra gemi bir yana yatar ve suya gömülür
    const hurt = this.maxHp > 0 ? clamp(1 - this.hp / this.maxHp, 0, 1) : 0;
    this.wound = lerp(this.wound, hurt, 1 - Math.exp(-1.5 * dt));
    const list = clamp((this.wound - 0.35) / 0.65, 0, 1);
    const side = this.id % 2 === 0 ? 1 : -1;
    const tear = Math.max(hurt, this.sailDmg / 0.6);
    const torn = tear < 0.3 ? 0 : tear < 0.65 ? 1 : 2;
    if (torn !== this.torn) {
      this.torn = torn;
      this.view.setTorn(torn);
    }

    let y = (bow + stern + left + right) * 0.25 * 0.7 - list * this.view.deckY * 0.3;
    let roll = this.roll + this.kick + side * list * 0.12;
    let pitch = this.pitch;
    if (this.sinkT >= 0) {
      // Bir ucundan su alır: önce yavaş, sonra o uç dikine dalar
      const p = clamp(this.sinkT / CONFIG.death.sinkDuration, 0, 1);
      const end = this.id % 3 === 0 ? 1 : -1;
      roll += side * p * 0.45;
      pitch += end * Math.pow(p, 1.4) * 0.85;
      y -= Math.pow(p, 1.8) * (this.view.deckY + this.length * 0.85);
    }

    const v = this.view;
    v.root.position.set(x, y, z);
    v.root.rotation.y = h;
    v.tilt.rotation.x = pitch;
    v.tilt.rotation.z = roll;

    // Yelkenler: kademeye göre açılır, rüzgâra göre şişer ve döner
    this.sailAmt = lerp(this.sailAmt, SAIL_SET[clamp(this.kin.sail, 0, 2)], 1 - Math.exp(-3 * dt));
    const rel = angleDiff(windDir, h);
    const billow = clamp(0.25 + 0.75 * Math.cos(rel), -0.4, 1);
    const flutter = 1 + Math.sin(waveTime * 3 + this.id) * 0.05;
    for (const s of v.sails) {
      s.scale.y = this.sailAmt;
      s.scale.z = billow * flutter;
    }
    const yaw = Math.sin(rel) * 0.45;
    for (const pv of v.sailPivots) pv.rotation.y = yaw;
    // Flok ve kıç yelkeni rüzgârın estiği tarafa doğru şişer
    this.jibSide = lerp(this.jibSide, clamp(Math.sin(rel) * 2.2, -1, 1), 1 - Math.exp(-2.5 * dt));
    const jibAmt = Math.max(0.08, Math.abs(this.jibSide)) * Math.sign(this.jibSide || 1) * flutter;
    for (const j of v.jibs) {
      j.scale.x = jibAmt;
      j.scale.y = this.sailAmt;
    }
    v.flagPivot.rotation.y = rel + Math.sin(waveTime * 7 + this.id * 1.3) * 0.18;
  }
}

/** Düşman gemisi: tip tanımı, AI durumu ve taşıdığı ganimet. */
export class Enemy extends Ship {
  ai: AiState = 'wander';
  aiTime = 0;
  /** Oyuncu bu gemiye ateş etti. */
  provoked = false;
  plundered = false;
  wp = { x: 0, z: 0 };
  /** Oyuncudan uzakta, işi bitmiş halde geçen süre (temizlik için). */
  idleFar = 0;
  /** Geminin sahibi (devlet veya korsan grubu). */
  owner: OwnerId | null = null;
  category: 'merchant' | 'navy' | 'corsair' | null = null;
  /** Görev gemisi etiketi (aranan korsan vb.): rastgele trafikle karışmaz, yerinden dağıtılmaz. */
  tag: string | null = null;
  /** Muharebede oyuncunun yanında savaşır. */
  ally = false;
  /** Oyuncunun filosundaki gemi (ps.fleet kimliği). */
  fleetId: number | null = null;
  /** Yağmalandıktan sonra filoya katılmayı beklediği süre (sn). */
  prizeT = 0;
  /** Muharebenin düşman gemisi. */
  battle = false;
  /** Bu gemi için geçerli davranış (sahibine ve ilişkilere göre). */
  behavior: EnemyBehavior;
  /** Ekranda görünen ad: "Venedik Ticaret Kalyonu". */
  name: string;

  constructor(
    readonly def: EnemyDef,
    opts: ShipOptions,
    public loot: Loot,
  ) {
    super(opts);
    this.behavior = def.behavior;
    this.name = def.name;
  }

  /** Sahibinin bayrağını çeker (uzaktan tanınsın diye büyük). */
  setFlag(owner: OwnerId): void {
    const m = this.view.flagMat;
    m.map = flagTexture(owner);
    m.color.set(0xffffff);
    m.emissive.set(0x333333);
    m.needsUpdate = true;
    this.view.flagPivot.scale.setScalar(1.6);
  }
}
