import * as THREE from 'three';
import { CONFIG } from './data/config';
import { activeEnemies } from './data/enemies';
import { ISLAND_BY_ID, STARTING_ISLAND, activeIslands, type IslandDef } from './data/islands';
import { SHIPS } from './data/ships';
import type { EnemyTypeId, IslandId } from './data/types';
import { Cannonball, Crate } from './entities/projectiles';
import { Enemy, Ship } from './entities/ship';
import { Input } from './input';
import { type Side } from './logic/combat';
import { advanceMarket, cargoUsed, createMarket, type MarketState } from './logic/economy';
import { dist, lerp, moveToward } from './logic/mathx';
import { createNewPlayer, type PlayerState } from './logic/player';
import { mulberry32 } from './logic/rng';
import { applyDeathPenalty, dayOf, inPortZone, payWages } from './logic/rules';
import { accrue, holdingsSummary, producing } from './logic/workshops';
import { applyWorldBounds, stepKinematics } from './logic/sailing';
import { clearSave, loadGame, readPendingGold, saveGame, writePendingGold, type StorageLike } from './logic/save';
import { computeStats, type ShipStats } from './logic/upgrades';
import { HOSTILE_AT, applyDeed, driftRelations, navyHunts, type Deed } from './logic/relations';
import { flagDataUrl } from './render/flags';
import { GROUPS, STATES, isState, ownerAdj, type OwnerId } from './data/factions';
import { AMMO, merchantsFear, namLevel, namTitle } from './logic/crew';
import { createWind, updateWind, windMultiplier, type WindState } from './logic/wind';
import { FixedLoop } from './loop';
import { FollowCamera } from './render/camera';
import { Sfx } from './audio/sfx';
import { Effects } from './render/effects';
import { pixelRatioFor } from './render/quality';
import { buildBroadsideGuide, type BroadsideGuide } from './render/shipModel';
import { DebugPanel } from './ui/debug';
import { fmt } from './ui/dom';
import { GAME_VERSION, TelemetryRecorder, type Context as TelemetryContext, type TargetView } from './logic/telemetry';
import { TUTORIAL_STEPS, TutorialState, isTutorialDone, setTutorialDone } from './logic/tutorial';
import { TutorialPanel } from './ui/tutorialPanel';
import { DeathCard } from './ui/deathCard';
import { ads } from './platform/ads';
import { initStore, store } from './platform/store';
import { TouchControls, enterImmersive } from './ui/touch';
import { device } from './ui/device';
import { Hud, Notifications } from './ui/hud';
import { CombatSystem } from './systems/combat';
import { Controls } from './systems/controls';
import { PortSystem } from './systems/port';
import { SpawnSystem } from './systems/spawner';
import { CoastSystem } from './systems/coast';
import { VoyageSystem } from './systems/voyage';
import { ShipBars, type BarEntry } from './ui/shipBars';
import { BigMap, Minimap, type MapData } from './ui/maps';
import { Menus, loadSettings, type Settings } from './ui/menus';
import { PortMenu } from './ui/portMenu';
import { LandRenderer } from './world/landRenderer';
import { TownRenderer, townSize } from './world/towns';
import { collideShip, seaward } from './world/land';
import { SKY_COLOR, SunRig } from './world/lighting';
import { dayFraction, daylightAt, isNight, lightDir, newDaylight } from './world/daylight';
import { setLampLevel } from './render/lamps';
import { RELIC_FX, relicMult } from './data/relics';
import { dropContract } from './logic/quests';
import { QuestSystem } from './systems/quests';
import { Journal, LetterCard, Tracker } from './ui/journal';
import { Soundscape, type SoundScene } from './audio/soundscape';
import { Ocean } from './world/ocean';

export type Mode = 'menu' | 'playing' | 'paused' | 'port' | 'map' | 'dead' | 'voyage' | 'journal';

const FOG_NEAR = 330;
const FOG_FAR = 1300;
/** Kameradan bu kadar uzaktaki gemiler çizilmez (sis zaten gizler). */
const DRAW_DIST = 1450;
/** Ana menünün arkasındaki sahne hep ikindi ışığında. */
const MENU_TIME = 0.578;
/** Düşmanın can çubuğu bu mesafeden yakında görünür. */
const BAR_DIST = 650;
/** Hasarsız gemilerin bayrak etiketinin göründüğü uzaklık. */
const LABEL_DIST = 560;
const CATEGORY_NAMES = { merchant: 'Ticaret', navy: 'Donanma', corsair: 'Korsan' } as const;

const memoryStorage = (): StorageLike => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

function safeStorage(): StorageLike {
  try {
    const s = window.localStorage;
    s.getItem('karaBayrak.test');
    return s;
  } catch {
    return memoryStorage();
  }
}

export class Game {
  /** Sınama ve ölçüm için: dünya rastgeleliğini sabitler (?debug&seed=N). null = rastgele. */
  static seed: number | null = null;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam: FollowCamera;
  readonly ocean: Ocean;
  readonly land: LandRenderer;
  readonly towns: TownRenderer;
  /** Liman görünümünde sahnenin yana kaydırılması (ekran oranı). */
  private viewShift = 0;
  readonly sun: SunRig;
  readonly effects: Effects;
  readonly fog: THREE.Fog;
  readonly input = new Input();
  readonly loop: FixedLoop;
  readonly storage = safeStorage();
  readonly islands: IslandDef[] = activeIslands();
  readonly rng = mulberry32((Game.seed ?? (Date.now() ^ 0x9e3779b9)) >>> 0);

  // Arayüz
  readonly notes: Notifications;
  private deathCard: DeathCard;
  readonly bars: ShipBars;
  readonly dmgAcc = new Map<number, { ship: Ship; dmg: number; t: number; taken: boolean }>();
  readonly hud: Hud;
  readonly minimap: Minimap;
  readonly bigMap: BigMap;
  readonly portMenu: PortMenu;
  readonly menus: Menus;
  readonly debug: DebugPanel | null;
  readonly tutorialPanel: TutorialPanel;
  readonly touch: TouchControls;
  readonly settings: Settings = loadSettings();
  /** Oynanış kaydı: varsayılan kapalı, yalnızca gözlem alır (oyun durumunu etkilemez). */
  readonly telemetry = new TelemetryRecorder(this.storage);
  /** Ses efektleri: dinleyen oyuncunun gemisi, yön kameranın bakışı. */
  readonly sfx = new Sfx(
    () => this.settings.volume,
    () => (this.player ? { x: this.player.kin.x, z: this.player.kin.z, yaw: this.cam.viewYaw } : { x: 0, z: 0, yaw: 0 }),
  );

  /** Müzik ve ortam sesi (deniz, rüzgâr). */
  readonly soundscape = new Soundscape(this.sfx, () => this.settings);
  readonly tracker: Tracker;
  readonly letters: LetterCard;
  readonly journal: Journal;
  private readonly daylight = newDaylight();
  private readonly lightVec = { x: 0, y: 1, z: 0 };

  // Sistemler: Game bunları koordine eder
  readonly combat = new CombatSystem(this);
  readonly spawner = new SpawnSystem(this);
  readonly coast = new CoastSystem(this);
  readonly quests = new QuestSystem(this);
  voyage!: VoyageSystem;
  readonly port = new PortSystem(this);
  readonly controls = new Controls(this);

  // Oturum durumu
  mode: Mode = 'menu';
  ps: PlayerState = createNewPlayer();
  stats: ShipStats = computeStats(this.ps.shipId, this.ps.upgrades);
  market: MarketState = createMarket();
  wind: WindState = createWind(this.rng);
  timeSec = 0;
  player!: Ship;
  enemies: Enemy[] = [];
  balls: Cannonball[] = [];
  crates: Crate[] = [];
  god = false;
  /** Yeniden doğuştan sonra bu ana kadar oyuncu hasar almaz, kaleler ateş etmez. */
  graceUntil = 0;
  /** Tayfa ücretinin en son ödendiği gün (seyir kumanyası ayrıca ödenir). */
  wageDay = 1;

  guide!: BroadsideGuide;
  lastDay = 1;
  waveTime = 0;
  borderDepth = 0;
  fxTimer = 0;
  frameCount = 0;
  private touchVis = false;
  tutorial: TutorialState | null = null;
  shotsFired = 0;
  portVisits = 0;
  readonly debugEnabled: boolean;

  constructor(container: HTMLElement, ui: HTMLElement, opts: { debug?: boolean } = {}) {
    this.debugEnabled = opts.debug ?? false;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(pixelRatioFor(window.devicePixelRatio, window.innerWidth, window.innerHeight, this.settings.quality.resolution));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(SKY_COLOR);
    this.fog = new THREE.Fog(SKY_COLOR, FOG_NEAR, FOG_FAR);
    this.scene.fog = this.fog;

    this.cam = new FollowCamera(window.innerWidth / window.innerHeight);
    this.sun = new SunRig(this.scene);
    this.sun.sun.castShadow = this.settings.quality.shadows;
    this.ocean = new Ocean();
    this.scene.add(this.ocean.mesh);
    this.land = new LandRenderer(this.scene);
    this.towns = new TownRenderer(this.scene, this.islands);
    this.effects = new Effects(this.scene);

    this.bars = new ShipBars(ui);
    this.hud = new Hud(ui);
    this.minimap = new Minimap(this.hud.root);
    this.tracker = new Tracker(this.hud.root, () => this.openJournal());
    this.letters = new LetterCard(ui);
    this.journal = new Journal(ui, {
      player: () => this.ps,
      close: () => this.closeJournal(),
      track: (id) => {
        this.ps.quests.track = id;
        this.quests.refresh();
      },
      drop: (id) => {
        dropContract(this.ps, id);
        this.quests.refresh();
      },
    });
    this.touch = new TouchControls(ui, this.input, this.renderer.domElement);
    this.touch.onZoom = (f) => this.cam.zoomBy(f);
    this.touch.onRotate = (dy, dp) => {
      if (this.mode === 'playing' || this.mode === 'dead') this.cam.rotateBy(dy, dp);
    };
    this.touch.onResetView = () => this.cam.resetView();
    this.input.onDeviceChange = (d) => {
      device.touch = d === 'touch';
      document.body.classList.toggle('is-touch', device.touch);
    };
    document.body.classList.toggle('is-touch', device.touch);
    this.notes = new Notifications(ui);
    this.deathCard = new DeathCard(ui);
    initStore((gold) => this.grantGold(gold));
    this.bigMap = new BigMap(ui);
    this.bigMap.onClose = () => {
      if (this.mode !== 'map') return;
      this.bigMap.hide();
      this.mode = 'playing';
    };
    this.voyage = new VoyageSystem(this, ui);
    this.bigMap.onPick = (id) => {
      if (this.mode !== 'map') return false;
      const isl = this.islands.find((i) => i.id === id)!;
      this.bigMap.hide();
      this.mode = 'playing';
      return this.voyage.start(isl);
    };
    this.portMenu = new PortMenu(ui, {
      player: () => this.ps,
      market: () => this.market,
      day: () => dayOf(this.timeSec),
      changed: () => this.refreshPlayerStats(),
      closed: () => this.port.close(),
      raid: (isl) => {
        this.portMenu.close();
        this.coast.startRaid(isl);
      },
      canRaid: (isl) => this.coast.canRaid(isl),
      notify: (t, k) => this.notes.push(t, k),
      sold: (gold, units) => this.telemetry.sale(gold, units),
      spent: (kind, gold) => this.telemetry.spend(kind, gold),
      buyGold: (id) => store().buy(id),
      questsChanged: () => this.quests.refresh(),
      questPaid: (c) => this.quests.payContract(c),
      shipChanged: () => {
        const k = this.player.kin;
        this.createPlayerShip(k.x, k.z, k.heading);
        this.cam.snapTo(k.x, k.z, k.heading);
      },
    });
    this.tutorialPanel = new TutorialPanel(ui, () => this.endTutorial());
    this.menus = new Menus(ui, {
      settings: this.settings,
      debug: this.debugEnabled,
      qualityChanged: () => this.applyQuality(),
      previewSound: () => {
        const p = this.player?.kin ?? { x: 0, z: 0, heading: 0 };
        this.sfx.cannon(p.x + Math.sin(p.heading + Math.PI / 2) * 10, p.z + Math.cos(p.heading + Math.PI / 2) * 10, true);
      },
      telemetry: {
        enabled: () => this.telemetry.enabled,
        set: (on) => {
          // Menüdeyken oturum açılmaz; oyuna girişte (enterPlay) başlar.
          const inGame = this.mode !== 'menu';
          this.telemetry.setEnabled(on, inGame ? this.telemetryCtx() : undefined, { ...this.ps.cargo });
        },
        count: () => this.telemetry.attemptCount,
        exportJson: () => this.telemetry.exportJson(),
        clear: () => this.telemetry.clear(),
      },
      restartTutorial: () => {
        setTutorialDone(this.storage, false);
        this.notes.push('Öğretici bir sonraki oyunda / devamda yeniden başlayacak', 'info');
        this.pendingTutorial = true;
      },
      hasSave: () => loadGame(this.storage) !== null,
      newGame: () => this.newGame(),
      continueGame: () => this.continueGame(),
      resume: () => this.resume(),
      saveNow: () => {
        const ok = this.save();
        this.notes.push(ok ? 'Oyun kaydedildi' : 'Kayıt başarısız!', ok ? 'good' : 'bad');
      },
      toMainMenu: () => this.toMainMenu(),
    });
    this.debug = this.debugEnabled
      ? new DebugPanel(ui, {
          info: () => this.debugInfo(),
          addGold: (n) => {
            this.ps.gold += n;
            this.notes.push(`+${fmt(n)} altın (hata ayıklama)`, 'good');
          },
          toggleGod: () => (this.god = !this.god),
          spawn: (type) => this.spawner.debugSpawn(type),
          spawnTypes: () => activeEnemies().map((e) => ({ id: e.id, name: e.name })),
        })
      : null;

    window.addEventListener('resize', () => {
      this.applyQuality();
      this.cam.resize(window.innerWidth / window.innerHeight);
      this.viewShift = -1; // görünüm kaydırması yeni boyuta göre yeniden kurulsun
    });
    // Sekme arka plana alınınca veya pencere odağı kaybolunca oyun duraklar.
    // Geri dönünce kendiliğinden devam ETMEZ: oyuncu "Devam"a basar.
    const autoPause = () => {
      if (this.mode === 'playing') this.pause('Pencere arka plana alındı. Hazır olduğunda devam et.');
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) autoPause();
    });
    window.addEventListener('blur', autoPause);
    // Telefon dik tutulunca oyun duraklar (yatay oynanır)
    matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
      if (e.matches && device.touch && this.mode === 'playing') this.pause('Telefonu yan çevir ve devam et.');
    });
    window.addEventListener('beforeunload', () => {
      if (this.mode !== 'menu') {
        this.save();
        this.telemetry.endSession({ ...this.ps.cargo });
      }
    });

    // Menü arkasında görünen başlangıç sahnesi
    this.startSession(createNewPlayer(), null, 0, createWind(this.rng), createMarket());
    this.mode = 'menu';
    this.hud.setVisible(false);
    this.menus.showMain();

    this.loop = new FixedLoop(
      (dt) => this.step(dt),
      (alpha, frameDt) => this.frame(alpha, frameDt),
    );
  }

  // Dışarıdan (testler, hata ayıklama) kullanılan kısayollar: sistemlere yönlendirir.
  get spawnTimer(): number { return this.spawner.timer; }
  set spawnTimer(v: number) { this.spawner.timer = v; }
  get portLock(): IslandId | null { return this.port.portLock; }
  set portLock(v: IslandId | null) { this.port.portLock = v; }
  fire(ship: Ship, side: Side, aimOffset: number, fromPlayer: boolean): void { this.combat.fire(ship, side, aimOffset, fromPlayer); }
  board(e: Enemy): void { this.combat.board(e); }
  debugSpawn(type: EnemyTypeId): void { this.spawner.debugSpawn(type); }

  start(): void {
    this.loop.start();
  }

  /** Kalite ayarlarını (çözünürlük, gölge) ve pencere boyutunu çizime uygular. */
  applyQuality(): void {
    const q = this.settings.quality;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(pixelRatioFor(window.devicePixelRatio, w, h, q.resolution));
    this.renderer.setSize(w, h);
    this.sun.sun.castShadow = q.shadows;
  }

  // ---------------------------------------------------------------- oturum

  newGame(): void {
    if (device.touch) enterImmersive();
    clearSave(this.storage);
    this.startSession(createNewPlayer(), null, 0, createWind(this.rng), createMarket());
    this.enterPlay();
    this.notes.push('Cezayir\'den denize açıldın', 'info');
    this.save();
    if (!isTutorialDone(this.storage) || this.pendingTutorial) this.startTutorial();
  }

  continueGame(): void {
    if (device.touch) enterImmersive();
    const data = loadGame(this.storage);
    if (!data) {
      this.notes.push('Kayıt bulunamadı', 'bad');
      return;
    }
    // Kayıttaki ada bu fazda sahnede yoksa başlangıç limanına dön
    if (!this.islands.some((i) => i.id === data.player.lastPort)) data.player.lastPort = STARTING_ISLAND;
    this.startSession(data.player, data.pos, data.timeSec, data.wind, data.market);
    this.enterPlay();
    this.notes.push('Kaldığın yerden devam', 'info');
    if (this.pendingTutorial) this.startTutorial();
  }

  enterPlay(): void {
    queueMicrotask(() => this.applyPendingGold());
    this.tutorial = null;
    this.tutorialPanel.hide();
    this.shotsFired = 0;
    this.portVisits = 0;
    this.mode = 'playing';
    this.menus.hide();
    this.bigMap.hide();
    this.journal.hide();
    this.letters.hide();
    this.hud.setVisible(true);
    this.telemetry.beginSession(this.telemetryCtx(), { ...this.ps.cargo });
  }

  // ---------------------------------------------------------------- oynanış kaydı (yalnızca gözlem)

  telemetryCtx(): TelemetryContext {
    return {
      gameVersion: GAME_VERSION,
      shipId: this.ps.shipId,
      upgrades: { ...this.ps.upgrades },
      cannonsPerSide: this.stats.cannonsPerSide,
      maxHp: this.stats.maxHp,
      maxSpeed: Math.round(this.stats.maxSpeed * 10) / 10,
    };
  }

  targetView(e: Enemy): TargetView {
    const k = this.player.kin;
    return { uid: e.id, type: e.def.id, faction: e.faction, dist: dist(k.x, k.z, e.kin.x, e.kin.z), ai: e.ai, sinking: e.sinking };
  }

  /** Oyuncuya en yakın, henüz yağmalanmamış ticaret gemisi. */
  nearestPrey(): TargetView | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    const k = this.player.kin;
    for (const e of this.enemies) {
      if (e.faction !== 'merchant' || e.sinking || e.plundered || e.ai === 'released') continue;
      const d = dist(k.x, k.z, e.kin.x, e.kin.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best ? this.targetView(best) : null;
  }

  private observeTelemetry(dt: number, dead: boolean): void {
    const uid = this.telemetry.targetUid;
    const te = uid === null ? undefined : this.enemies.find((e) => e.id === uid);
    this.telemetry.step(dt, dead, dead ? null : this.nearestPrey(), te ? this.targetView(te) : null, this.crates.length);
  }

  portSpawn(id: IslandId): { x: number; z: number; heading: number } {
    const isl = ISLAND_BY_ID[this.islands.some((i) => i.id === id) ? id : STARTING_ISLAND];
    // Demirleme noktasından denize doğru, kıyıya sırtını dönerek
    const n = seaward(isl.x, isl.z);
    return { x: isl.x + n.x * (isl.radius + 60), z: isl.z + n.z * (isl.radius + 60), heading: Math.atan2(n.x, n.z) };
  }

  startSession(
    ps: PlayerState,
    pos: { x: number; z: number; heading: number } | null,
    timeSec: number,
    wind: WindState,
    market: MarketState,
  ): void {
    this.clearEntities();
    this.notes.clear();
    this.deathCard.hide();
    this.ps = ps;
    this.market = market;
    this.wind = wind;
    this.timeSec = timeSec;
    this.lastDay = dayOf(timeSec);
    this.wageDay = this.lastDay;
    this.god = false;
    this.borderDepth = 0;
    this.spawner.timer = 0;
    const p = pos ?? this.portSpawn(ps.lastPort);
    this.createPlayerShip(p.x, p.z, p.heading);
    this.cam.snapTo(p.x, p.z, p.heading);
    // Işınlanınca (yeni oyun, ölüm, kayıt) çevredeki kara hemen kurulur
    this.land.update(p.x, p.z, true);
    this.towns.update(p.x, p.z, true);
    this.port.portLock = this.islands.find((i) => inPortZone(i, p.x, p.z))?.id ?? null;
    // Dünyayı baştan doldur
    this.spawner.fillWorld();
  }

  /** Seyir sonunda (veya yarıda) gemiyi yeni yere koyar ve çevreyi yeniden kurar. */
  arriveAt(x: number, z: number, heading: number): void {
    this.clearEntities();
    this.player.teleport(x, z, heading);
    this.cam.snapTo(x, z, heading);
    this.land.update(x, z, true);
    this.towns.update(x, z, true);
    this.port.portLock = this.islands.find((i) => inPortZone(i, x, z))?.id ?? null;
    this.spawner.fillWorld();
    this.save();
  }

  clearEntities(): void {
    for (const e of this.enemies) this.removeShip(e);
    for (const b of this.balls) this.scene.remove(b.mesh);
    for (const c of this.crates) this.scene.remove(c.mesh);
    this.enemies = [];
    this.balls = [];
    this.crates = [];
    this.effects.clear();
    this.bars.clear();
    this.combat.dmgAcc.clear();
    this.port.boardTarget = null;
    this.port.reopenPort = null;
    this.port.raidTarget = null;
    this.port.questAction = null;
    this.quests.reset();
    if (this.coast.forts.length === 0) this.coast.init(this.islands);
    this.coast.reset();
  }

  removeShip(s: Ship): void {
    this.scene.remove(s.view.root);
    s.dispose();
  }

  /** Gemi + geliştirmeler + yadigârlar. */
  private shipStats(): ShipStats {
    const s = computeStats(this.ps.shipId, this.ps.upgrades);
    s.maxSpeed *= relicMult(this.ps.relics, 'yelken', RELIC_FX.speedMult);
    s.reloadSec *= relicMult(this.ps.relics, 'olcek', RELIC_FX.reloadMult);
    return s;
  }

  createPlayerShip(x: number, z: number, heading: number): void {
    if (this.player) this.removeShip(this.player);
    const def = SHIPS[this.ps.shipId];
    this.stats = this.shipStats();
    this.player = new Ship({
      faction: 'player',
      spec: def,
      x,
      z,
      heading,
      maxSpeed: this.stats.maxSpeed,
      turnRate: this.stats.turnRate,
      hp: this.ps.hp,
      maxHp: this.stats.maxHp,
      crew: Math.min(this.ps.crew, this.stats.crew),
      cannonsPerSide: this.stats.cannonsPerSide,
      damage: CONFIG.combat.baseDamage * this.stats.damageMult,
      reloadSec: this.stats.reloadSec,
    });
    this.player.maxCrew = this.stats.crew;
    this.guide = buildBroadsideGuide(CONFIG.combat.range, CONFIG.combat.fanDeg + CONFIG.combat.jitterDeg * 2, def.width);
    this.player.view.root.add(this.guide.group);
    this.scene.add(this.player.view.root);
    this.cam.setShipLength(def.length);
  }

  /** Geliştirme/onarım sonrası gemi değerlerini oyuncu durumundan tazeler. */
  refreshPlayerStats(): void {
    this.stats = this.shipStats();
    const pl = this.player;
    pl.baseMaxSpeed = pl.handling.maxSpeed = this.stats.maxSpeed;
    pl.handling.turnRate = this.stats.turnRate;
    pl.maxCrew = this.stats.crew;
    pl.crew = this.ps.crew = Math.min(this.ps.crew, this.stats.crew);
    pl.maxHp = this.stats.maxHp;
    pl.hp = this.ps.hp;
    pl.damage = CONFIG.combat.baseDamage * this.stats.damageMult;
    pl.reloadSec = this.stats.reloadSec;
    if (this.telemetry.enabled) this.telemetry.setContext(this.telemetryCtx(), { ...this.ps.cargo });
  }

  save(pos?: { x: number; z: number; heading: number }): boolean {
    const k = this.player.kin;
    // Batarken yapılan her kayıt (kapanış dahil) son limandan doğma konumunu yazar
    if (!pos && this.mode === 'dead') pos = this.portSpawn(this.ps.lastPort);
    return saveGame(this.storage, {
      player: this.ps,
      pos: pos ?? { x: k.x, z: k.z, heading: k.heading },
      timeSec: this.timeSec,
      wind: this.wind,
      market: this.market,
    });
  }

  pause(note?: string): void {
    this.mode = 'paused';
    this.save();
    this.telemetry.flush();
    this.menus.showPause(note);
  }

  // ---------------------------------------------------------------- kaptan defteri

  openJournal(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'journal';
    this.journal.show();
  }

  closeJournal(): void {
    if (this.mode !== 'journal') return;
    this.journal.hide();
    this.mode = 'playing';
  }

  // ---------------------------------------------------------------- öğretici

  pendingTutorial = false;

  startTutorial(): void {
    this.pendingTutorial = false;
    this.tutorial = new TutorialState({ shots: this.shotsFired, plundered: this.ps.stats.plundered, ports: this.portVisits });
    this.showTutorialStep();
  }

  showTutorialStep(): void {
    const t = this.tutorial;
    if (!t || !t.step) {
      this.tutorialPanel.hide();
      return;
    }
    this.tutorialPanel.show(t.step, t.index, TUTORIAL_STEPS.length);
  }

  endTutorial(): void {
    this.tutorial?.skip();
    this.tutorial = null;
    this.tutorialPanel.hide();
    setTutorialDone(this.storage, true);
  }

  resume(): void {
    this.menus.hide();
    this.mode = 'playing';
  }

  toMainMenu(): void {
    this.save();
    this.telemetry.endSession({ ...this.ps.cargo });
    this.deathCard.hide();
    this.mode = 'menu';
    this.hud.setVisible(false);
    this.menus.showMain();
  }

  /** Bir tarafın gemisine yapılan iş: ilişkiler değişir, donanmalar tavır alır. */
  deed(e: Enemy, d: Deed): void {
    if (e.owner) this.deedOwner(e.owner, d);
  }

  deedOwner(owner: OwnerId, d: Deed): void {
    const wasHostile = navyHunts(this.ps.rel, owner);
    const { expelled } = applyDeed(this.ps.rel, owner, d, this.ps.group);
    if (expelled && this.ps.group) {
      this.notes.push(`${GROUPS[this.ps.group].name} seni aralarından attı!`, 'bad');
      this.ps.group = null;
    }
    if (!wasHostile && navyHunts(this.ps.rel, owner) && isState(owner)) {
      this.notes.push(`${STATES[owner].name} donanması artık seni avlıyor`, 'bad');
    }
    this.spawner.refreshBehaviors();
  }

  /** Nam puanı ekler, seviye atlayınca bildirir. */
  gainNam(n: number): void {
    const before = namLevel(this.ps.nam);
    this.ps.nam += Math.round(n * relicMult(this.ps.relics, 'sancak', RELIC_FX.namMult));
    const after = namLevel(this.ps.nam);
    if (after > before) {
      this.notes.push(`Namın yürüdü! Seviye ${after}: ${namTitle(after)}`, 'good');
      if (!merchantsFear(before) && merchantsFear(after)) this.notes.push('Tüccarlar artık bayrağını görünce kaçıyor', 'info');
      this.spawner.refreshBehaviors();
    }
  }

  die(): void {
    if (this.mode === 'dead') return; // aynı adımdaki ikinci isabet cezayı tekrarlamaz
    this.mode = 'dead';
    const pl = this.player;
    pl.sinkT = 0;
    pl.kin.sail = 0;
    this.effects.splash(pl.kin.x, pl.kin.z, 2);
    // Ceza hemen uygulanır ve kaydedilir; sayfayı yenilemek cezadan kurtarmaz
    const lostCargo = { ...this.ps.cargo };
    const pen = applyDeathPenalty(this.ps);
    // Batan gemiyi kaleler unutur; son liman düşmansa en yakın güvenli limanda doğulur (ölüm döngüsü olmasın)
    this.coast.forgive();
    const from = this.ps.lastPort;
    this.ps.lastPort = this.safePort(pl.kin.x, pl.kin.z);
    if (this.ps.lastPort !== from) this.notes.push(`${ISLAND_BY_ID[from]?.name ?? 'Son liman'} sana düşman: ${ISLAND_BY_ID[this.ps.lastPort].name} limanında doğacaksın`, 'info');
    this.save(this.portSpawn(this.ps.lastPort));
    if (this.telemetry.enabled) this.telemetry.died(pen.goldLost, pen.cargoLost);
    this.notes.push('Gemin batıyor!', 'bad');
    this.notes.push(`Yükün tamamı (${pen.cargoLost} mal) ve ${fmt(pen.goldLost)} altın kayboldu`, 'bad');
    if (ads().ready()) this.offerRevive(pen.goldLost, pen.cargoLost, lostCargo);
  }

  /** Satın alınan altın önce kalıcı "bekleyen" kutusuna yazılır, oyun açıksa hemen oyuncuya geçer. */
  private grantGold(gold: number): void {
    writePendingGold(this.storage, readPendingGold(this.storage) + gold);
    this.applyPendingGold();
  }

  applyPendingGold(): void {
    if (this.mode === 'menu') return;
    const n = readPendingGold(this.storage);
    if (n <= 0) return;
    this.ps.gold += n;
    writePendingGold(this.storage, 0);
    this.save();
    this.notes.push(`Hazineye ${fmt(n)} altın eklendi`, 'good');
  }

  /** Gün dönümü: tayfa ücreti ve atölye üretimi. */
  private newDay(day: number): void {
    const ps = this.ps;
    if (day > this.wageDay) {
      const days = Math.min(3, day - this.wageDay);
      this.wageDay = day;
      const w = payWages(ps, days);
      if (w.deserted > 0) {
        this.player.crew = ps.crew;
        this.notes.push(`Ücret ödenemedi: ${w.deserted} adam gemiyi terk etti`, 'bad');
      } else if (w.paid > 0) this.notes.push(`Tayfa ücreti: -${fmt(w.paid)} altın`, 'info');
    }
    const made = accrue(ps, day, (id) => {
      const isl = ISLAND_BY_ID[id];
      return !!isl && producing(isl, ps);
    });
    if (made > 0 && day % 2 === 0) {
      const s = holdingsSummary(ps);
      if (s.ready > 0) this.notes.push(`Atölyelerinde ${s.ready} mal birikti`, 'good');
    }
  }

  /** Doğulacak liman: son liman güvenliyse o, değilse ölüm yerine en yakın güvenli liman. */
  safePort(x: number, z: number): IslandId {
    const ok = (isl: IslandDef) => !isl.hidden && isl.services.repair && !this.coast.hostilePort(isl);
    const last = this.islands.find((i) => i.id === this.ps.lastPort);
    if (last && ok(last)) return last.id;
    let best: IslandDef | null = null;
    let bd = Infinity;
    for (const isl of this.islands) {
      if (!ok(isl)) continue;
      const d = dist(isl.x, isl.z, x, z);
      if (d < bd) {
        bd = d;
        best = isl;
      }
    }
    return best?.id ?? STARTING_ISLAND;
  }

  /** Ödüllü reklam: izlenirse altın ve yük geri gelir, gemi tam canla limanda başlar. */
  private offerRevive(goldLost: number, cargoLost: number, cargo: PlayerState['cargo']): void {
    this.deathCard.show({
      goldLost,
      cargoLost,
      onWatch: async () => {
        const r = await ads().showRewarded('batınca kurtarma');
        if (r !== 'rewarded' || this.mode !== 'dead') return false;
        this.ps.gold += goldLost;
        this.ps.cargo = cargo;
        this.ps.hp = computeStats(this.ps.shipId, this.ps.upgrades).maxHp;
        this.deathCard.hide();
        this.respawn(true);
        return true;
      },
      onContinue: () => this.deathCard.hide(),
    });
  }

  respawn(revived = false): void {
    this.deathCard.hide();
    const sp = this.portSpawn(this.ps.lastPort);
    this.createPlayerShip(sp.x, sp.z, sp.heading);
    this.cam.snapTo(sp.x, sp.z, sp.heading);
    const port = this.islands.find((i) => inPortZone(i, sp.x, sp.z));
    this.port.portLock = port?.id ?? null;
    for (const b of this.balls) b.dead = true;
    this.mode = 'playing';
    this.graceUntil = this.timeSec + CONFIG.death.graceSec;
    this.notes.push(
      revived
        ? `Kurtarıldın! Altının ve yükün geri geldi; ${port?.name ?? 'limanda'} tam canla başlıyorsun`
        : `${port?.name ?? 'Liman'} limanında, yarı canla yeniden doğdun (${CONFIG.death.graceSec} sn korumalısın)`,
      revived ? 'good' : 'info',
    );
    this.save();
  }

  // ---------------------------------------------------------------- fizik adımı (60 Hz)

  step(dt: number): void {
    if (this.mode !== 'playing' && this.mode !== 'dead') return;
    const alive = this.mode === 'playing';
    const pl = this.player;

    this.timeSec += dt;
    const day = dayOf(this.timeSec);
    if (day !== this.lastDay) {
      this.lastDay = day;
      advanceMarket(this.market, day);
      driftRelations(this.ps.rel, this.ps.group);
      this.notes.push(`Gün ${day} başladı: pazar fiyatları değişti`, 'info');
      this.newDay(day);
    }
    updateWind(this.wind, dt, this.rng);

    // Oyuncu
    pl.savePrev();
    if (alive) {
      const target = this.input.steer();
      pl.rudder = moveToward(pl.rudder, target, CONFIG.sailing.rudderRate * dt);
      pl.tickRigging(dt);
      stepKinematics(pl.kin, pl.rudder, pl.handling, this.wind.dir, dt);
      this.borderDepth = applyWorldBounds(pl.kin, dt);
      collideShip(pl.kin, pl.length, pl.width, pl.handling.maxSpeed, dt);
      pl.tickReload(dt);
      if (this.input.isDown('KeyQ')) this.combat.fire(pl, 'port', 0, true);
      if (this.input.isDown('KeyE')) this.combat.fire(pl, 'starboard', 0, true);
    } else {
      pl.sinkT += dt;
      pl.kin.speed *= 0.97;
      pl.kin.x += Math.sin(pl.kin.heading) * pl.kin.speed * dt;
      pl.kin.z += Math.cos(pl.kin.heading) * pl.kin.speed * dt;
      // Kurtarma kartı açıkken oyuncunun seçimi beklenir
      if (pl.sinkT >= CONFIG.death.sinkDuration + 0.8 && !this.deathCard.open) {
        this.respawn();
        return;
      }
    }

    this.combat.stepEnemies(dt, alive);
    this.combat.stepBalls(dt, alive);
    // Savaş bu adımda oyuncuyu batırmış olabilir: sonraki işlemler güncel moda bakar
    const stillAlive = this.mode === 'playing';
    this.combat.stepCrates(dt, stillAlive);
    this.coast.step(dt, stillAlive);
    this.quests.step(dt, stillAlive);
    if (stillAlive) this.port.step();
    this.spawner.step(dt);
    this.stepAmbientFx(dt);
    if (this.telemetry.enabled) this.observeTelemetry(dt, !alive);
  }

  /** Dümen suyu köpüğü ve hasarlı gemilerden duman. */
  stepAmbientFx(dt: number): void {
    this.fxTimer -= dt;
    if (this.fxTimer > 0) return;
    this.fxTimer = 0.11;
    const fx = this.cam.focus.x;
    const fz = this.cam.focus.z;
    const each = (s: Ship) => {
      if (s.sinking || dist(fx, fz, s.kin.x, s.kin.z) > 600) return;
      const sx = Math.sin(s.kin.heading);
      const sz = Math.cos(s.kin.heading);
      if (s.kin.speed > 4) {
        const k = Math.min(1, s.kin.speed / 24);
        this.effects.wake(s.kin.x - sx * s.length * 0.5, s.kin.z - sz * s.length * 0.5, s.width * 0.13 * k);
        // Baştan iki yana açılan dalga köpüğü
        if (s.kin.speed > 12) {
          this.effects.wake(s.kin.x + sx * s.length * 0.42 + sz * s.width * 0.5, s.kin.z + sz * s.length * 0.42 - sx * s.width * 0.5, s.width * 0.1 * k);
          this.effects.wake(s.kin.x + sx * s.length * 0.42 - sz * s.width * 0.5, s.kin.z + sz * s.length * 0.42 + sx * s.width * 0.5, s.width * 0.1 * k);
        }
      }
      if (s.hp < s.maxHp * 0.5 && Math.random() < 0.45) this.effects.smoke(s.kin.x, 6, s.kin.z);
    };
    each(this.player);
    for (const e of this.enemies) each(e);
  }

  // ---------------------------------------------------------------- kare (çizim)

  mapData(all: boolean): MapData {
    const k = this.player.kin;
    const range = all ? 900 : 800;
    return {
      islands: this.islands,
      discovered: this.ps.discovered,
      player: { x: k.x, z: k.z, heading: k.heading },
      enemies: this.enemies
        .filter((e) => !e.sinking && dist(k.x, k.z, e.kin.x, e.kin.z) < range)
        .map((e) => ({ x: e.kin.x, z: e.kin.z, faction: e.faction, surrendered: e.ai === 'surrendered' || e.ai === 'released' })),
      crates: this.crates.map((c) => ({ x: c.x, z: c.z })),
      windDir: this.wind.dir,
      marks: this.quests.marks(),
    };
  }

  debugInfo(): string[] {
    const k = this.player.kin;
    const counts: Record<string, number> = {};
    for (const e of this.enemies) counts[e.ai] = (counts[e.ai] ?? 0) + 1;
    return [
      `Konum: ${k.x.toFixed(0)}, ${k.z.toFixed(0)}  yön ${((k.heading * 180) / Math.PI).toFixed(0)}°`,
      `Hız: ${k.speed.toFixed(1)} / ${this.stats.maxSpeed.toFixed(1)}  yelken ${k.sail}`,
      `Rüzgâr: ${((this.wind.dir * 180) / Math.PI).toFixed(0)}°  x${windMultiplier(k.heading, this.wind.dir).toFixed(2)}  (${this.wind.timer.toFixed(0)} sn)`,
      `Düşman: ${this.enemies.length}  ${Object.entries(counts).map(([s, n]) => `${s}:${n}`).join(' ')}`,
      `Gülle: ${this.balls.length}  Sandık: ${this.crates.length}  Mod: ${this.mode}`,
      `Yağma: ${this.ps.stats.plundered}  Batırılan: ${this.ps.stats.sunk}  Ölüm: ${this.ps.stats.deaths}`,
      `Çizim çağrısı: ${this.renderer.info.render.calls}  Üçgen: ${this.renderer.info.render.triangles}`,
    ];
  }

  /** Geminin oyuncuya tavrı (etiket rengi). */
  stanceOf(e: Enemy): 'hostile' | 'neutral' | 'friend' {
    if (e.ally) return 'friend';
    if (e.ai === 'attack' || e.behavior === 'aggressive' || e.behavior === 'hunt' || e.behavior === 'boss') return 'hostile';
    const r = e.owner ? (this.ps.rel[e.owner] ?? 0) : 0;
    if (r <= HOSTILE_AT) return 'hostile';
    return r >= 15 ? 'friend' : 'neutral';
  }

  /**
   * Savaş kadrajı: borda menzilindeki düşmanlar ekranın yanlarında kalıyor. Yakında
   * aktif bir düşman varsa kamera, onu ekranda tutacak kadar geri çekilir.
   */
  battleFraming(): number {
    if (this.mode !== 'playing') return 0;
    const k = this.player.kin;
    const yaw = this.cam.viewYaw;
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    let need = 0;
    for (const e of this.enemies) {
      if (e.sinking || e.ally || e.ai === 'released' || e.ai === 'wander') continue;
      const dx = e.kin.x - k.x;
      const dz = e.kin.z - k.z;
      if (Math.hypot(dx, dz) > 330) continue;
      const fwd = dx * sy + dz * cy;
      const lat = dx * cy - dz * sy;
      // Geride kalan gemiler kameranın arkasında kalır; kadraja katılmaz
      if (fwd < -45) continue;
      need = Math.max(need, this.cam.needDist(lat, fwd));
    }
    return Math.min(need, this.cam.baseDist * 2.1);
  }

  /** Günün saatine göre gök, güneş, deniz ve fener ışıkları. */
  private applyDaylight(): void {
    const f = this.mode === 'menu' ? MENU_TIME : dayFraction(this.timeSec);
    const d = daylightAt(f, this.daylight);
    this.sun.apply(d, lightDir(f, this.lightVec));
    this.ocean.applyLight(d, this.sun.dir);
    (this.scene.background as THREE.Color).setRGB(d.sky[0], d.sky[1], d.sky[2], THREE.SRGBColorSpace);
    this.fog.color.copy(this.scene.background as THREE.Color);
    setLampLevel(d.lamp);
  }

  /** Müzik ve ortam sesi için sahnenin havası. */
  private soundScene(): SoundScene {
    const k = this.player.kin;
    const fight = !!this.quests.battle || this.enemies.some((e) => !e.sinking && !e.ally && e.ai === 'attack' && dist(e.kin.x, e.kin.z, k.x, k.z) < 700);
    return {
      mood: this.mode === 'port' ? 'port' : fight && this.mode !== 'menu' ? 'battle' : 'sail',
      night: this.mode !== 'menu' && isNight(dayFraction(this.timeSec)),
      speed: this.player.handling.maxSpeed > 0 ? k.speed / this.player.handling.maxSpeed : 0,
      quiet: this.mode === 'paused' || this.mode === 'journal' || this.mode === 'map' || this.mode === 'dead',
    };
  }

  frame(alpha: number, frameDt: number): void {
    this.controls.handle();
    this.frameCount++;
    if (this.mode === 'voyage') this.voyage.update(frameDt);
    if (this.telemetry.enabled) this.telemetry.wall(frameDt, this.mode);

    const sim = this.mode === 'playing' || this.mode === 'dead';
    const animate = sim || this.mode === 'menu';
    const dt = animate ? frameDt : 0;
    const a = sim ? alpha : 1;
    if (animate) this.waveTime += frameDt;

    const pl = this.player;
    pl.syncView(a, this.waveTime, this.wind.dir, dt);
    // Kameradan uzaktaki gemiler çizilmez ve görünümleri güncellenmez
    const fx = this.cam.focus.x;
    const fz = this.cam.focus.z;
    // Kara parçaları ve kasabalar kameranın çevresinde yüklenir
    this.land.update(fx, fz, this.frameCount < 2);
    this.towns.update(fx, fz, this.frameCount < 2);
    for (const e of this.enemies) {
      e.sinceHit += frameDt;
      const near = dist(fx, fz, e.kin.x, e.kin.z) < DRAW_DIST;
      e.view.root.visible = near;
      if (near) e.syncView(a, this.waveTime, this.wind.dir, dt);
    }
    for (const b of this.balls) b.syncView(a);
    for (const c of this.crates) c.syncView(this.waveTime);
    if (animate) this.effects.update(frameDt);

    // Borda yelpazesi: dolu bordada belirgin, dolarken soluk
    this.guide.group.visible = this.mode !== 'menu' && !pl.sinking;
    this.guide.port.material.opacity = pl.reload.port <= 0 ? 0.075 : 0.02;
    this.guide.starboard.material.opacity = pl.reload.starboard <= 0 ? 0.075 : 0.02;

    // Kamera: menüde başlangıç adasının çevresinde döner; oyunda gemiyi kıç tarafından izler
    const portIsl = this.mode === 'port' ? this.port.current : null;
    if (this.mode === 'menu') {
      const isl = ISLAND_BY_ID[STARTING_ISLAND];
      this.cam.update(isl.x, isl.z + 20, this.waveTime * 0.05, frameDt, { dist: 380, ahead: 0 });
    } else if (portIsl) {
      // Limanda: kamera şehrin üstünde, denizden bakıp yavaşça döner; şehir panelin solunda kalır
      const c = this.towns.center(portIsl);
      const size = townSize(portIsl);
      const D = size === 'city' ? 430 : size === 'large' ? 350 : size === 'town' ? 260 : 200;
      const fromSea = Math.atan2(c.x - portIsl.x, c.z - portIsl.z);
      const t = (performance.now() - this.port.enteredAt) / 1000;
      this.cam.update(c.x, c.z, fromSea + Math.sin(t * 0.08) * 0.6, frameDt, { dist: D, ahead: 0, pitch: 0.5 });
    } else {
      this.cam.update(pl.view.root.position.x, pl.view.root.position.z, pl.view.root.rotation.y, frameDt, {
        minDist: this.battleFraming(),
      });
    }
    const shift = portIsl && window.innerWidth > window.innerHeight ? 0.22 : 0;
    if (shift !== this.viewShift) {
      this.viewShift = shift;
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (shift) this.cam.camera.setViewOffset(w, h, w * shift, 0, w, h);
      else this.cam.camera.clearViewOffset();
    }
    this.applyDaylight();
    this.ocean.update(this.waveTime, this.cam.camera.position.x, this.cam.camera.position.z);
    this.sun.follow(this.cam.focus.x, this.cam.focus.z);

    // Harita kenarında sis yoğunlaşır
    const fogT = this.mode === 'menu' ? 0 : Math.min(1, this.borderDepth * 1.8);
    this.fog.near = lerp(this.fog.near, lerp(FOG_NEAR, 110, fogT), 0.05);
    this.fog.far = lerp(this.fog.far, lerp(FOG_FAR, 520, fogT), 0.05);

    if (this.mode !== 'menu') {
      this.hud.update({
        gold: this.ps.gold,
        hp: pl.hp,
        maxHp: pl.maxHp,
        cargoUsed: cargoUsed(this.ps.cargo),
        cargoCap: this.stats.cargo,
        sail: pl.kin.sail,
        day: dayOf(this.timeSec),
        night: isNight(dayFraction(this.timeSec)),
        windDir: this.wind.dir,
        heading: this.cam.viewYaw,
        windMult: Math.max(windMultiplier(pl.kin.heading, this.wind.dir), pl.handling.windFloor ?? 0),
        rowing: windMultiplier(pl.kin.heading, this.wind.dir) < (pl.handling.windFloor ?? 0),
        reloadPort: 1 - pl.reload.port / pl.reloadSec,
        reloadStarboard: 1 - pl.reload.starboard / pl.reloadSec,
        hint: this.mode === 'playing' ? this.port.hint : '',
        god: this.god,
        crew: pl.crew,
        maxCrew: pl.maxCrew,
        nam: this.ps.nam,
        ammo: AMMO[this.ps.ammo].short,
        powder: this.ps.cargo.powder,
      });
      this.touch.update({
        reloadPort: 1 - pl.reload.port / pl.reloadSec,
        reloadStarboard: 1 - pl.reload.starboard / pl.reloadSec,
        action: this.mode !== 'playing' ? null : this.port.boardTarget ? 'Yağmala' : this.port.questAction ? this.port.questAction : this.port.raidTarget ? 'Akın' : this.port.reopenPort ? 'Liman' : null,
        ammo: AMMO[this.ps.ammo].short,
      });
      if (this.frameCount % 4 === 0) this.minimap.draw({ ...this.mapData(false), player: { x: pl.kin.x, z: pl.kin.z, heading: this.cam.viewYaw } });

      // Hasar almış veya teslim olmuş düşmanların can çubukları
      const entries: BarEntry[] = [];
      for (const e of this.enemies) {
        if (e.sinking || !e.view.root.visible) continue;
        const damaged = e.hp < e.maxHp - 0.01;
        const d = dist(fx, fz, e.kin.x, e.kin.z);
        // Yakındaki her gemi bayrağı ve tarafıyla etiketlenir; can çubuğu yalnızca hasarlıysa
        if (d > (damaged || e.ai === 'surrendered' ? BAR_DIST : LABEL_DIST)) continue;
        const p = e.view.root.position;
        entries.push({
          id: e.id,
          name: e.name,
          x: p.x,
          y: e.length * 0.62,
          z: p.z,
          hp: e.hp,
          maxHp: e.maxHp,
          surrendered: e.ai === 'surrendered',
          faction: e.faction,
          tag: e.owner ? `${ownerAdj(e.owner)} · ${CATEGORY_NAMES[e.category ?? 'merchant']}` : undefined,
          flagUrl: e.owner ? flagDataUrl(e.owner) : undefined,
          stance: this.stanceOf(e),
          showBar: damaged || e.ai === 'surrendered',
        });
      }
      this.coast.barEntries(fx, fz, BAR_DIST, entries);
      this.bars.update(this.cam.camera, entries, frameDt);
      this.combat.flushDamage(frameDt);
    }
    const inGame = this.mode === 'playing' || this.mode === 'dead';
    this.letters.frame(frameDt, this.mode === 'playing');
    // Öğretici ve mektup aynı yeri kullanır: hedef göstergesi onlardan sonra gelir
    this.tracker.update(!inGame || this.tutorial || this.letters.visible ? null : this.quests.trackerData());
    this.quests.frame(this.waveTime, inGame && !this.tutorial);
    this.soundscape.frame(frameDt, this.soundScene());
    this.debug?.update(frameDt);

    // Öğretici yalnızca oyun akarken ilerler
    if (this.tutorial && this.mode === 'playing') {
      const k = pl.kin;
      const advanced = this.tutorial.update({
        dt: frameDt,
        sail: k.sail,
        heading: k.heading,
        speedFrac: pl.handling.maxSpeed > 0 ? k.speed / pl.handling.maxSpeed : 0,
        shotsFired: this.shotsFired,
        plundered: this.ps.stats.plundered,
        portVisits: this.portVisits,
      });
      if (this.tutorial.done) this.endTutorial();
      else if (advanced) this.showTutorialStep();
    }

    const touchVis = device.touch && this.mode === 'playing';
    if (touchVis !== this.touchVis) {
      this.touchVis = touchVis;
      this.touch.setVisible(touchVis);
    }

    this.renderer.render(this.scene, this.cam.camera);
    this.input.endFrame();
  }
}
