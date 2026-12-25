import { GEO, GRID_H, GRID_W, HALF_H, HALF_W, WORLD_H, WORLD_W } from '../world/geo';
import { rawSdf } from '../world/land';
import type { IslandDef } from '../data/islands';
import type { Faction, IslandId } from '../data/types';
import { el } from './dom';

export interface MapData {
  islands: readonly IslandDef[];
  discovered: readonly IslandId[];
  player: { x: number; z: number; heading: number };
  /** Yalnızca oyuncuya yakın düşmanlar. */
  enemies: { x: number; z: number; faction: Faction; surrendered: boolean; ally?: boolean }[];
  crates: { x: number; z: number }[];
  windDir: number;
  /** Görev ve hazine işaretleri. */
  marks: MapMark[];
}

export interface MapMark {
  x: number;
  z: number;
  kind: 'story' | 'contract' | 'treasure';
  /** Ekranda izlenen hedef: vurgulu çizilir, mini haritada kenarda da görünür. */
  tracked: boolean;
}

/** Görev işareti: hazine kırmızı çarpı, hikâye altın flama, ilan küçük altın baklava. */
function drawMark(ctx: CanvasRenderingContext2D, x: number, y: number, m: MapMark, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  if (m.tracked) {
    ctx.strokeStyle = 'rgba(255, 210, 63, 0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.75, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (m.kind === 'treasure') {
    for (const [c, w] of [['#fff3d0', r * 0.95], ['#c0261c', r * 0.55]] as const) {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-r * 0.8, -r * 0.8);
      ctx.lineTo(r * 0.8, r * 0.8);
      ctx.moveTo(r * 0.8, -r * 0.8);
      ctx.lineTo(-r * 0.8, r * 0.8);
      ctx.stroke();
    }
  } else {
    const k = m.kind === 'story' ? 1.1 : 0.85;
    ctx.fillStyle = '#ffd23f';
    ctx.strokeStyle = '#2c1d0e';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -r * k);
    ctx.lineTo(r * k, 0);
    ctx.lineTo(0, r * k);
    ctx.lineTo(-r * k, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

const FACTION_COLOR: Record<Faction, string> = {
  player: '#111',
  merchant: '#f2c230',
  navy: '#3b82f6',
  pirate: '#b91c1c',
  ghost: '#7fffd4',
};

function setupCanvas(canvas: HTMLCanvasElement, size: number, h = size): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = size * dpr;
  canvas.height = h * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** Kara alanından bir kez çizilen harita görüntüsü (ızgara çözünürlüğünde). */
/** Hücre başına sabit gürültü (doku için, 0..1). */
function cellNoise(i: number): number {
  let h = (i * 374761393) ^ 0x5bd1e995;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const lerp3 = (a: readonly number[], b: readonly number[], t: number): [number, number, number] => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** Kara renkleri (iç kısma doğru): kum, ova yeşili, zeytinlik, kuru bozkır, dağ kahvesi. */
const LAND_STOPS: readonly [number, readonly number[]][] = [
  [0, [226, 206, 150]],
  [20, [164, 180, 108]],
  [260, [138, 160, 92]],
  [700, [178, 168, 112]],
  [1400, [170, 142, 100]],
  [2400, [150, 124, 92]],
];

/** Kaba ölçekli değer gürültüsü (0..1): kara renginde orman/kuru alan lekeleri. */
function patchNoise(x: number, y: number, cell: number): number {
  const gx = Math.floor(x / cell);
  const gy = Math.floor(y / cell);
  const fx = x / cell - gx;
  const fy = y / cell - gy;
  const h = (a: number, b: number) => cellNoise(a * 7919 + b * 104729 + 13);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = h(gx, gy) + (h(gx + 1, gy) - h(gx, gy)) * sx;
  const bot = h(gx, gy + 1) + (h(gx + 1, gy + 1) - h(gx, gy + 1)) * sx;
  return top + (bot - top) * sy;
}

function landColor(d: number): [number, number, number] {
  for (let k = 1; k < LAND_STOPS.length; k++) {
    if (d <= LAND_STOPS[k][0]) {
      const [d0, c0] = LAND_STOPS[k - 1];
      const [d1, c1] = LAND_STOPS[k];
      return lerp3(c0, c1, (d - d0) / (d1 - d0));
    }
  }
  const last = LAND_STOPS[LAND_STOPS.length - 1][1];
  return [last[0], last[1], last[2]];
}

function landImage(kind: 'big' | 'mini'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = GRID_W;
  c.height = GRID_H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(GRID_W, GRID_H);
  const sdf = rawSdf();
  const px = img.data;
  const W = GRID_W;
  const shallow = kind === 'big' ? [104, 178, 186] : [64, 176, 190];
  const deep = kind === 'big' ? [44, 96, 140] : [16, 70, 118];
  for (let i = 0; i < sdf.length; i++) {
    const d = sdf[i];
    const n = cellNoise(i) - 0.5;
    let col: [number, number, number];
    if (d > 0) {
      const x = i % W;
      const y = (i - x) / W;
      // Renk: içeriye doğru yeşilden toprağa; büyük lekelerle orman (koyu yeşil) ve kurak (açık) alanlar
      const p1 = patchNoise(x, y, 40);
      const p2 = patchNoise(x, y, 17);
      col = landColor(d * (0.75 + p1 * 0.6));
      const forest = Math.max(0, p2 - 0.6) * 2 * (d > 30 ? 1 : 0);
      col = lerp3(col, [92, 124, 68], Math.min(0.5, forest));
      // Kuzey Afrika içleri çöl
      const lat = GEO.lat1 - (y / GRID_H) * (GEO.lat1 - GEO.lat0);
      const desert = Math.min(1, Math.max(0, (34.2 - lat) / 1.6)) * Math.min(1, d / 120);
      if (desert > 0) col = lerp3(col, [222, 196, 142], desert * 0.85);
      // Hafif kabartma: kıyıdan içeri yükselen arazi gölgelenir (sert sırt çizgisi olmasın)
      const l = sdf[x > 0 ? i - 1 : i];
      const r = sdf[x < W - 1 ? i + 1 : i];
      const u = sdf[i >= W ? i - W : i];
      const dn = sdf[i + W < sdf.length ? i + W : i];
      const shade = Math.max(-0.07, Math.min(0.07, ((r - l) * -0.5 + (dn - u) * 0.7) / 140)) * Math.min(1, d / 200);
      const k = 1 + shade + n * 0.06 + (p2 - 0.5) * 0.08;
      col = [col[0] * k, col[1] * k, col[2] * k];
      if (kind === 'big' && d < 10) col = [96, 70, 40]; // mürekkep kıyı çizgisi
    } else {
      const t = Math.min(1, -d / 420);
      col = lerp3(shallow, deep, Math.sqrt(t));
      // Portolan haritalarındaki gibi kıyıya paralel ince çizgiler
      if (kind === 'big' && ((d < -16 && d > -22) || (d < -40 && d > -44))) col = lerp3(col, [236, 230, 205], 0.45);
      const k = 1 + n * 0.04;
      col = [col[0] * k, col[1] * k, col[2] * k];
    }
    px[i * 4] = col[0];
    px[i * 4 + 1] = col[1];
    px[i * 4 + 2] = col[2];
    px[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Pusula gülü (büyük harita süsü). */
function compassRose(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.85;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const len = k % 4 === 0 ? r : k % 2 === 0 ? r * 0.62 : r * 0.4;
    const w = k % 4 === 0 ? r * 0.16 : r * 0.1;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(w, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = k === 0 ? '#8b1e1e' : '#3b2a12';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(-w, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fillStyle = k === 0 ? '#c0392b' : '#efe3c2';
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd23f';
  ctx.fill();
  ctx.strokeStyle = 'rgba(59, 42, 18, 0.7)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#3b2a12';
  ctx.font = `bold ${Math.round(r * 0.32)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillText('K', 0, -r - 4);
  ctx.restore();
}

let bigLand: HTMLCanvasElement | null = null;
let miniLand: HTMLCanvasElement | null = null;

/** Dünya → harita. Kuzey (-Z) yukarıda, doğu (+X) sağda. */
function drawMap(ctx: CanvasRenderingContext2D, size: number, d: MapData, big: boolean, height = size * (WORLD_H / WORLD_W)): void {
  const s = size / WORLD_W;
  const mx = (x: number) => (x + HALF_W) * s;
  const mz = (z: number) => (z + HALF_H) * s;

  ctx.clearRect(0, 0, size, height);
  ctx.fillStyle = '#d9c79a';
  ctx.fillRect(0, 0, size, height);
  bigLand ??= landImage('big');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bigLand, 0, 0, size, height);

  // Enlem-boylam ızgarası (5°)
  ctx.strokeStyle = 'rgba(90, 60, 20, 0.16)';
  ctx.lineWidth = 1;
  const degX = (111.32 * Math.cos((38.1 * Math.PI) / 180)) / GEO.kmPerUnit;
  const degZ = 110.95 / GEO.kmPerUnit;
  for (let lon = -10; lon <= 35; lon += 5) {
    const x = mx(((lon - (GEO.lon0 + GEO.lon1) / 2) * degX));
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = 30; lat <= 45; lat += 5) {
    const y = mz(((GEO.lat0 + GEO.lat1) / 2 - lat) * degZ);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(90, 60, 20, 0.6)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, size - 4, height - 4);
  if (big) compassRose(ctx, size * 0.055, height * 0.2, Math.max(18, size * 0.035));

  ctx.textAlign = 'center';
  for (const isl of d.islands) {
    if (isl.hidden && !d.discovered.includes(isl.id)) continue;
    const known = d.discovered.includes(isl.id);
    const x = mx(isl.townX);
    const y = mz(isl.townZ);
    ctx.fillStyle = known ? '#8b1e1e' : 'rgba(90, 60, 20, 0.45)';
    ctx.beginPath();
    ctx.arc(x, y, known ? 3.6 : 2.4, 0, Math.PI * 2);
    ctx.fill();
    if (known) {
      ctx.strokeStyle = '#2c1d0e';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = 'bold 11px Georgia, serif';
      ctx.fillStyle = '#3b2a12';
      ctx.fillText(isl.name, x, y - 7);
      if (isl.services.shipyard) {
        ctx.font = '9px Georgia, serif';
        ctx.fillStyle = 'rgba(59, 42, 18, 0.75)';
        ctx.fillText('Tersane', x, y + 13);
      }
    }
  }

  for (const c of d.crates) {
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(mx(c.x) - 1.5, mz(c.z) - 1.5, 3, 3);
  }

  for (const e of d.enemies) {
    ctx.fillStyle = e.ally ? '#7dff9a' : e.surrendered ? '#ffffff' : FACTION_COLOR[e.faction];
    ctx.beginPath();
    ctx.arc(mx(e.x), mz(e.z), big ? 4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  for (const m of d.marks) drawMark(ctx, mx(m.x), mz(m.z), m, big ? 7 : 4);

  // Oyuncu oku
  ctx.save();
  ctx.translate(mx(d.player.x), mz(d.player.z));
  ctx.rotate(-d.player.heading);
  const a = big ? 9 : 6;
  ctx.fillStyle = big ? '#8b1e1e' : '#ffffff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, a);
  ctx.lineTo(a * 0.62, -a * 0.7);
  ctx.lineTo(0, -a * 0.3);
  ctx.lineTo(-a * 0.62, -a * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  if (big) {
    // Rüzgâr gülü
    const cx = size - 54;
    const cy = 54;
    ctx.strokeStyle = 'rgba(59, 42, 18, 0.7)';
    ctx.fillStyle = '#3b2a12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('K', cx, cy - 34);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-d.windDir);
    ctx.beginPath();
    ctx.moveTo(0, 22);
    ctx.lineTo(7, 4);
    ctx.lineTo(2, 4);
    ctx.lineTo(2, -20);
    ctx.lineTo(-2, -20);
    ctx.lineTo(-2, 4);
    ctx.lineTo(-7, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.font = '11px Georgia, serif';
    ctx.fillText('Rüzgâr', cx, cy + 46);
  }
}

const CONFIG_REPAIR_DEFAULT = 2;

/** Mini haritanın gösterdiği yarıçap (dünya birimi). */
const MINI_RANGE = 1500;

/**
 * Mini harita: oyuncunun çevresi, ekranla aynı yönde (gemi hep yukarı bakar).
 * Adalar ve yakın düşmanlar gösterilir; harita sınırı kırmızı çizgidir.
 */
function drawMini(ctx: CanvasRenderingContext2D, size: number, d: MapData, range = MINI_RANGE): void {
  const c = size / 2;
  const s = c / range;
  const px = d.player.x;
  const pz = d.player.z;
  const rot = d.player.heading - Math.PI;

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, c, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#12527f';
  ctx.fillRect(0, 0, size, size);

  ctx.translate(c, c);
  ctx.rotate(rot);
  const X = (x: number) => (x - px) * s;
  const Z = (z: number) => (z - pz) * s;

  // Kara (ızgara görüntüsünün oyuncu çevresi)
  miniLand ??= landImage('mini');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(miniLand, X(-HALF_W), Z(-HALF_H), WORLD_W * s, WORLD_H * s);
  // Harita sınırı
  ctx.strokeStyle = 'rgba(255, 90, 70, 0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(X(-HALF_W), Z(-HALF_H), WORLD_W * s, WORLD_H * s);

  for (const isl of d.islands) {
    if (isl.hidden && !d.discovered.includes(isl.id)) continue;
    const known = d.discovered.includes(isl.id);
    // Liman işareti: demirleme noktası
    ctx.fillStyle = known ? '#ffd23f' : 'rgba(255, 255, 255, 0.5)';
    ctx.strokeStyle = '#2c1d0e';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(X(isl.x), Z(isl.z), known ? 4 : 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  for (const cr of d.crates) {
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(X(cr.x) - 1.5, Z(cr.z) - 1.5, 3, 3);
  }
  for (const e of d.enemies) {
    ctx.fillStyle = e.ally ? '#7dff9a' : e.surrendered ? '#ffffff' : FACTION_COLOR[e.faction];
    ctx.beginPath();
    ctx.arc(X(e.x), Z(e.z), 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  // Görev işaretleri; izlenen hedef alan dışındaysa kenarda yönünü gösterir
  for (const m of d.marks) {
    let x = X(m.x);
    let y = Z(m.z);
    const r = Math.hypot(x, y);
    const max = c - 13;
    if (r > max) {
      if (!m.tracked) continue;
      x *= max / r;
      y *= max / r;
    }
    drawMark(ctx, x, y, m, 5);
  }
  ctx.restore();

  // Menzil halkaları (yaklaşık borda menzili ve görüş)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  for (const rr of [500, 1000]) {
    ctx.beginPath();
    ctx.arc(c, c, rr * s, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Gerçek kuzey işareti
  const nx = c + Math.sin(rot) * (c - 11);
  const ny = c - Math.cos(rot) * (c - 11);
  ctx.fillStyle = '#ff8a7a';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('K', nx, ny);

  // Oyuncu (hep yukarı bakar)
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(c, c - 8);
  ctx.lineTo(c + 5, c + 6);
  ctx.lineTo(c, c + 3);
  ctx.lineTo(c - 5, c + 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

/** Sağ üstteki mini harita: adalar ve yakın düşmanlar. */
export class Minimap {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly size = 200;
  private readonly wrap: HTMLElement;
  /** Dokununca büyür ve daha geniş alanı gösterir. */
  big = false;
  private last: MapData | null = null;

  constructor(parent: HTMLElement) {
    this.wrap = el('div', 'minimap', undefined, parent);
    this.canvas = el('canvas', undefined, undefined, this.wrap);
    this.ctx = setupCanvas(this.canvas, this.size);
    el('span', 'minimap-key', 'M: harita · tıkla: büyüt', this.wrap);
    this.wrap.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.big = !this.big;
      this.wrap.classList.toggle('big', this.big);
      if (this.last) this.draw(this.last);
    });
  }

  draw(d: MapData): void {
    this.last = d;
    drawMini(this.ctx, this.size, d, this.big ? MINI_RANGE * 2.2 : MINI_RANGE);
  }
}

/** M ile açılan büyük harita: keşfedilen adalar ve isimleri. */
export class BigMap {
  private readonly root: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private size = 640;
  /** Dokunarak kapatma. */
  onClose: (() => void) | null = null;
  /** Keşfedilmiş limana dokunuldu: true dönerse harita kapanır (seyir başladı). */
  onPick: ((id: IslandId) => boolean) | null = null;
  private openedAt = 0;
  private data: MapData | null = null;
  private mapH = 0;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'overlay bigmap', undefined, parent);
    this.root.hidden = true;
    const panel = el('div', 'parchment', undefined, this.root);
    el('h2', undefined, 'Deniz Haritası', panel);
    this.canvas = el('canvas', undefined, undefined, panel);
    this.ctx = setupCanvas(this.canvas, this.size);
    this.canvas.addEventListener('click', (ev) => {
      if (performance.now() - this.openedAt <= 400 || !this.data) return;
      const r = this.canvas.getBoundingClientRect();
      const s = this.size / WORLD_W;
      const wx = ((ev.clientX - r.left) * (this.size / r.width)) / s - HALF_W;
      const wz = ((ev.clientY - r.top) * (this.mapH / r.height)) / s - HALF_H;
      let best: IslandDef | null = null;
      let bd = 22 / s; // ~22 piksel
      for (const i of this.data.islands) {
        if (!this.data.discovered.includes(i.id)) continue;
        const d = Math.hypot(i.townX - wx, i.townZ - wz);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      if (best && this.onPick?.(best.id)) ev.stopPropagation();
    });
    this.root.addEventListener('click', () => {
      // Açan dokunuşun 'click' olayı haritayı hemen kapatmasın
      if (performance.now() - this.openedAt > 400) this.onClose?.();
    });
    el('div', 'dim center', 'Keşfettiğin bir limana dokun: oraya seyret  ·  M, ESC ya da boş yere dokun: kapat', panel);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  show(d: MapData): void {
    const aspect = WORLD_W / WORLD_H;
    const small = window.innerHeight < 520;
    this.size = Math.max(320, Math.min(1400, window.innerWidth - (small ? 40 : 80), (window.innerHeight - (small ? 90 : 190)) * aspect));
    const h = Math.round(this.size / aspect);
    this.ctx = setupCanvas(this.canvas, this.size, h);
    drawMap(this.ctx, this.size, d, true, h);
    this.data = d;
    this.mapH = h;
    this.root.hidden = false;
    this.openedAt = performance.now();
  }

  hide(): void {
    this.root.hidden = true;
  }
}
