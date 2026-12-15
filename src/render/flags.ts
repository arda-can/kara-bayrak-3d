import * as THREE from 'three';
import { GROUPS, type GroupId, type OwnerId } from '../data/factions';

/**
 * 1538 Akdeniz bayrakları (sadeleştirilmiş). Amaç uzaktan tanınmak: her devletin
 * kendine özgü deseni var, korsan gruplarının bayrağı kendi renginde.
 * Aynı çizim hem gemi direğinde (doku) hem arayüzde (küçük resim) kullanılır.
 */

const W = 96;
const H = 64;

type Ctx = CanvasRenderingContext2D;

function field(c: Ctx, color: string): void {
  c.fillStyle = color;
  c.fillRect(0, 0, W, H);
}

function crescent(c: Ctx, x: number, y: number, r: number, color: string, bg: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = bg;
  c.beginPath();
  c.arc(x + r * 0.32, y, r * 0.8, 0, Math.PI * 2);
  c.fill();
}

function cross(c: Ctx, color: string, t: number): void {
  c.fillStyle = color;
  c.fillRect(0, H / 2 - t / 2, W, t);
  c.fillRect(W * 0.4 - t / 2, 0, t, H);
}

function saltire(c: Ctx, color: string, t: number, ragged = false): void {
  c.strokeStyle = color;
  c.lineWidth = t;
  c.lineCap = 'butt';
  c.beginPath();
  c.moveTo(6, 4);
  c.lineTo(W - 6, H - 4);
  c.moveTo(W - 6, 4);
  c.lineTo(6, H - 4);
  c.stroke();
  if (ragged) {
    // Burgonya haçının budaklı dalları
    c.fillStyle = color;
    for (const [x, y, s] of [[24, 16, 1], [72, 48, 1], [72, 16, -1], [24, 48, -1]] as const) {
      c.fillRect(x - 3 + s * 4, y - 8, 6, 6);
      c.fillRect(x - 3 - s * 4, y + 2, 6, 6);
    }
  }
}

function skull(c: Ctx, x: number, y: number, s: number, fg: string): void {
  c.fillStyle = fg;
  c.beginPath();
  c.arc(x, y, s, 0, Math.PI * 2);
  c.fill();
  c.fillRect(x - s * 0.6, y + s * 0.5, s * 1.2, s * 0.7);
  c.strokeStyle = fg;
  c.lineWidth = s * 0.45;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(x - s * 2, y + s * 1.6);
  c.lineTo(x + s * 2, y + s * 3);
  c.moveTo(x + s * 2, y + s * 1.6);
  c.lineTo(x - s * 2, y + s * 3);
  c.stroke();
  c.fillStyle = '#000';
  c.beginPath();
  c.arc(x - s * 0.38, y, s * 0.26, 0, Math.PI * 2);
  c.arc(x + s * 0.38, y, s * 0.26, 0, Math.PI * 2);
  c.fill();
}

function fleur(c: Ctx, x: number, y: number, s: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y - s * 0.4, s * 0.28, s * 0.7, 0, 0, Math.PI * 2);
  c.ellipse(x - s * 0.5, y - s * 0.1, s * 0.22, s * 0.5, -0.7, 0, Math.PI * 2);
  c.ellipse(x + s * 0.5, y - s * 0.1, s * 0.22, s * 0.5, 0.7, 0, Math.PI * 2);
  c.fill();
  c.fillRect(x - s * 0.6, y + s * 0.15, s * 1.2, s * 0.22);
}

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Bir tarafın bayrağını 96×64 tuvale çizer. */
export function drawFlag(c: Ctx, owner: OwnerId | 'player' | 'none'): void {
  c.save();
  switch (owner) {
    case 'player':
      field(c, '#101014');
      skull(c, W / 2, 22, 9, '#f3ead2');
      break;
    case 'ottoman':
      field(c, '#c0281e');
      crescent(c, W / 2 - 4, H / 2, 17, '#ffffff', '#c0281e');
      break;
    case 'venice':
      field(c, '#9e1b1b');
      // Altın aslan yerine: altın kanatlı arma + saçaklı uç
      c.fillStyle = '#f2c230';
      c.beginPath();
      c.arc(36, 30, 11, 0, Math.PI * 2);
      c.fill();
      c.fillRect(22, 40, 28, 6);
      c.fillStyle = '#9e1b1b';
      c.beginPath();
      c.arc(36, 30, 5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f2c230';
      for (let i = 0; i < 4; i++) c.fillRect(W - 14, 4 + i * 16, 14, 8);
      break;
    case 'spain':
      field(c, '#f7f3ea');
      saltire(c, '#c1121f', 9, true);
      break;
    case 'papal':
      c.fillStyle = '#f2c230';
      c.fillRect(0, 0, W / 2, H);
      c.fillStyle = '#f7f3ea';
      c.fillRect(W / 2, 0, W / 2, H);
      c.strokeStyle = '#8a6d1c';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(W / 2 - 14, 16);
      c.lineTo(W / 2 + 14, 48);
      c.moveTo(W / 2 + 14, 16);
      c.lineTo(W / 2 - 14, 48);
      c.stroke();
      break;
    case 'genoa':
      field(c, '#f7f3ea');
      cross(c, '#c1121f', 12);
      break;
    case 'france':
      field(c, '#1f3f94');
      fleur(c, 28, 22, 12, '#f2c230');
      fleur(c, 68, 22, 12, '#f2c230');
      fleur(c, 48, 48, 12, '#f2c230');
      break;
    case 'portugal':
      field(c, '#f7f3ea');
      c.fillStyle = '#c1121f';
      c.fillRect(W / 2 - 17, 12, 34, 40);
      c.fillStyle = '#1f3f94';
      c.fillRect(W / 2 - 12, 17, 24, 30);
      c.fillStyle = '#f7f3ea';
      for (const [x, y] of [[0, -8], [-7, 0], [7, 0], [0, 8], [0, 0]]) c.fillRect(W / 2 + x - 2, 32 + y - 2, 4, 4);
      break;
    case 'malta':
      field(c, '#b3141d');
      c.fillStyle = '#ffffff';
      c.fillRect(W / 2 - 6, 6, 12, H - 12);
      c.fillRect(14, H / 2 - 6, W - 28, 12);
      break;
    case 'tunis':
      field(c, '#f2e6c8');
      crescent(c, W / 2 - 4, H / 2, 16, '#b3141d', '#f2e6c8');
      break;
    case 'morocco':
      field(c, '#a3261e');
      c.strokeStyle = '#1e7a3a';
      c.lineWidth = 6;
      c.strokeRect(5, 5, W - 10, H - 10);
      break;
    case 'ragusa':
      field(c, '#f7f3ea');
      c.fillStyle = '#b3141d';
      c.font = 'bold 15px Georgia, serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('LIBERTAS', W / 2, H / 2 + 1);
      break;
    case 'none':
      field(c, '#8a8a8a');
      break;
    default: {
      const g = GROUPS[owner as GroupId];
      if (!g) {
        field(c, '#8a8a8a');
        break;
      }
      field(c, hex(g.color));
      if (g.id === 'karaBayrak') {
        skull(c, W / 2, 22, 9, '#f3ead2');
      } else if (g.aggressive) {
        // Saldırgan korsan: siyah zemin, grup renginde kuşak, beyaz kurukafa
        field(c, '#121214');
        c.fillStyle = hex(g.color);
        c.fillRect(0, 0, 16, H);
        skull(c, W / 2 + 6, 22, 8, '#f3ead2');
      } else if (g.patron === 'ottoman') {
        // Berberi reisleri: yeşil-kırmızı-sarı şeritli, hilalli
        c.fillStyle = '#c0281e';
        c.fillRect(0, 0, W, H / 3);
        c.fillStyle = '#e7b416';
        c.fillRect(0, (H * 2) / 3, W, H / 3);
        crescent(c, W / 2 - 3, H / 2, 12, '#ffffff', hex(g.color));
      } else {
        // Kaçakçılar: düz renk, çapraz beyaz şerit
        c.strokeStyle = '#f3ead2';
        c.lineWidth = 8;
        c.beginPath();
        c.moveTo(0, H);
        c.lineTo(W, 0);
        c.stroke();
      }
    }
  }
  c.restore();
}

const cache = new Map<string, THREE.CanvasTexture>();

/** Gemi direği için bayrak dokusu (önbellekli). */
export function flagTexture(owner: OwnerId | 'player' | 'none'): THREE.CanvasTexture {
  const hit = cache.get(owner);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  drawFlag(cv.getContext('2d')!, owner);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(owner, tex);
  return tex;
}

/** Arayüz için küçük bayrak resmi (data URL, önbellekli). */
const urlCache = new Map<string, string>();
export function flagDataUrl(owner: OwnerId | 'player' | 'none'): string {
  const hit = urlCache.get(owner);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  drawFlag(cv.getContext('2d')!, owner);
  const url = cv.toDataURL();
  urlCache.set(owner, url);
  return url;
}
