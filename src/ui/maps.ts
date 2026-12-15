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
  enemies: { x: number; z: number; faction: Faction; surrendered: boolean }[];
  crates: { x: number; z: number }[];
  windDir: number;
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
function landImage(kind: 'big' | 'mini'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = GRID_W;
  c.height = GRID_H;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(GRID_W, GRID_H);
  const sdf = rawSdf();
  const px = img.data;
  for (let i = 0; i < sdf.length; i++) {
    const d = sdf[i];
    let r: number;
    let g: number;
    let b: number;
    let a = 255;
    if (kind === 'big') {
      if (d > 0) {
        // Parşömen üstünde kara: kıyı çizgisi koyu, iç kısım açık
        const edge = d < 20 ? 1 : 0;
        r = edge ? 110 : 176 - Math.min(36, d / 40);
        g = edge ? 82 : 156 - Math.min(28, d / 50);
        b = edge ? 44 : 100 - Math.min(18, d / 60);
      } else {
        // Deniz: kıyıya yakın hafif mavi, açıkta saydam (parşömen görünür)
        const t = Math.max(0, 1 + d / 120);
        r = 120;
        g = 165;
        b = 185;
        a = Math.round(45 + 55 * t);
      }
    } else if (d > 0) {
      const edge = d < 14;
      r = edge ? 240 : 190;
      g = edge ? 217 : 178;
      b = edge ? 160 : 120;
    } else {
      const t = Math.max(0, 1 + d / 90);
      r = 18 + 50 * t;
      g = 82 + 110 * t;
      b = 127 + 70 * t;
    }
    px[i * 4] = r;
    px[i * 4 + 1] = g;
    px[i * 4 + 2] = b;
    px[i * 4 + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  return c;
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
    ctx.fillStyle = e.surrendered ? '#ffffff' : FACTION_COLOR[e.faction];
    ctx.beginPath();
    ctx.arc(mx(e.x), mz(e.z), big ? 4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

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
    ctx.fillStyle = e.surrendered ? '#ffffff' : FACTION_COLOR[e.faction];
    ctx.beginPath();
    ctx.arc(X(e.x), Z(e.z), 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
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
