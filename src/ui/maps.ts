import { CONFIG, HALF_WORLD } from '../data/config';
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

function setupCanvas(canvas: HTMLCanvasElement, size: number): CanvasRenderingContext2D {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** Dünya → harita. Kuzey (-Z) yukarıda, doğu (+X) sağda. */
function drawMap(ctx: CanvasRenderingContext2D, size: number, d: MapData, big: boolean): void {
  const s = size / CONFIG.world.size;
  const mx = (x: number) => (x + HALF_WORLD) * s;
  const mz = (z: number) => (z + HALF_WORLD) * s;

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = big ? '#d9c79a' : '#12527f';
  ctx.fillRect(0, 0, size, size);

  if (big) {
    // Parşömen üstünde deniz ızgarası ve sınır
    ctx.strokeStyle = 'rgba(90, 60, 20, 0.18)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      ctx.beginPath();
      ctx.moveTo((size / 8) * i, 0);
      ctx.lineTo((size / 8) * i, size);
      ctx.moveTo(0, (size / 8) * i);
      ctx.lineTo(size, (size / 8) * i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(90, 60, 20, 0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, size - 8, size - 8);
  }

  for (const isl of d.islands) {
    if (isl.hidden && !d.discovered.includes(isl.id)) continue;
    const known = d.discovered.includes(isl.id);
    const r = Math.max(big ? 6 : 3.5, isl.radius * s);
    const x = mx(isl.x);
    const y = mz(isl.z);
    if (known) {
      ctx.fillStyle = big ? '#e9d08a' : '#f0d9a0';
      ctx.beginPath();
      ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = big ? '#6f9a4a' : '#7fb24f';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = big ? 'rgba(90, 60, 20, 0.28)' : 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (big) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3b2a12';
      if (known) {
        ctx.font = 'bold 15px Georgia, serif';
        ctx.fillText(isl.name, x, y + r + 20);
        const tags = [
          isl.services.shipyard ? 'Tersane' : '',
          isl.services.market ? 'Pazar' : '',
          isl.services.tavern ? 'Meyhane' : '',
          isl.repairCostPerHp < CONFIG_REPAIR_DEFAULT ? 'Ucuz onarım' : '',
        ].filter(Boolean);
        ctx.font = '11px Georgia, serif';
        ctx.fillStyle = 'rgba(59, 42, 18, 0.75)';
        ctx.fillText(tags.join(' · '), x, y + r + 35);
      } else {
        ctx.font = 'bold 18px Georgia, serif';
        ctx.fillText('?', x, y + 6);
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
function drawMini(ctx: CanvasRenderingContext2D, size: number, d: MapData): void {
  const c = size / 2;
  const s = c / MINI_RANGE;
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

  // Harita sınırı
  ctx.strokeStyle = 'rgba(255, 90, 70, 0.75)';
  ctx.lineWidth = 2;
  ctx.strokeRect(X(-HALF_WORLD), Z(-HALF_WORLD), CONFIG.world.size * s, CONFIG.world.size * s);

  for (const isl of d.islands) {
    if (isl.hidden && !d.discovered.includes(isl.id)) continue;
    const known = d.discovered.includes(isl.id);
    const r = Math.max(3.5, isl.radius * s);
    ctx.fillStyle = known ? '#f0d9a0' : 'rgba(255, 255, 255, 0.3)';
    ctx.beginPath();
    ctx.arc(X(isl.x), Z(isl.z), known ? r * 1.15 : r, 0, Math.PI * 2);
    ctx.fill();
    if (known) {
      ctx.fillStyle = '#7fb24f';
      ctx.beginPath();
      ctx.arc(X(isl.x), Z(isl.z), r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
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

  constructor(parent: HTMLElement) {
    const wrap = el('div', 'minimap', undefined, parent);
    this.canvas = el('canvas', undefined, undefined, wrap);
    this.ctx = setupCanvas(this.canvas, this.size);
    el('span', 'minimap-key', 'M: harita', wrap);
  }

  draw(d: MapData): void {
    drawMini(this.ctx, this.size, d);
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
  private openedAt = 0;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'overlay bigmap', undefined, parent);
    this.root.hidden = true;
    const panel = el('div', 'parchment', undefined, this.root);
    el('h2', undefined, 'Deniz Haritası', panel);
    this.canvas = el('canvas', undefined, undefined, panel);
    this.ctx = setupCanvas(this.canvas, this.size);
    this.root.addEventListener('click', () => {
      // Açan dokunuşun 'click' olayı haritayı hemen kapatmasın
      if (performance.now() - this.openedAt > 400) this.onClose?.();
    });
    el('div', 'dim center', 'M veya ESC ya da dokunarak kapat  ·  ? işaretli yerler henüz keşfedilmedi', panel);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  show(d: MapData): void {
    this.size = Math.max(320, Math.min(680, window.innerHeight - 190, window.innerWidth - 80));
    this.ctx = setupCanvas(this.canvas, this.size);
    drawMap(this.ctx, this.size, d, true);
    this.root.hidden = false;
    this.openedAt = performance.now();
  }

  hide(): void {
    this.root.hidden = true;
  }
}
