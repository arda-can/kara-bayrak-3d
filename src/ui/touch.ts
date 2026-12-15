import type { Input } from '../input';
import { el } from './dom';

export interface TouchData {
  reloadPort: number;
  reloadStarboard: number;
  /** Bağlama göre eylem düğmesi metni (yağmala, liman, akın); null = gizli. */
  action: string | null;
  /** Seçili mermi kısa adı. */
  ammo: string;
}

const STEER_RANGE = 70;

/**
 * Dokunmatik kontroller: sol başparmak dümen + yelken, sağ başparmak iki borda + eylem + mermi,
 * üstte duraklat ve harita. Düğmeler Input'a sanal tuş kodu yollar; oyun mantığı değişmez.
 * Boş ekranda: tek parmak kamerayı döndürür, iki parmak yakınlaştırır/çevirir, çift dokunuş sıfırlar.
 */
export class TouchControls {
  readonly root: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly fire: Record<'port' | 'starboard', { btn: HTMLElement; ring: HTMLElement }>;
  private readonly actionBtn: HTMLElement;
  private readonly ammoBtn: HTMLElement;
  private lastAction: string | null = '';
  private lastAmmo: string | null = null;

  constructor(
    parent: HTMLElement,
    private readonly input: Input,
    canvas: HTMLElement,
  ) {
    this.root = el('div', 'touch', undefined, parent);
    this.root.hidden = true;

    // --- sol: dümen kaydırıcısı + yelken
    const left = el('div', 'touch-left', undefined, this.root);
    const sail = el('div', 'touch-sail', undefined, left);
    this.tapBtn(sail, '−', 'KeyS', 'touch-btn small', 'Yelken kıs');
    el('span', 'touch-cap', 'Yelken', sail);
    this.tapBtn(sail, '+', 'KeyW', 'touch-btn small', 'Yelken aç');
    const steer = el('div', 'touch-steer', undefined, left);
    el('span', 'touch-steer-l', '◀', steer);
    el('span', 'touch-steer-r', '▶', steer);
    this.knob = el('div', 'touch-knob', undefined, steer);
    this.bindSteer(steer);

    // --- sağ: borda ateşleri, eylem, mermi
    const right = el('div', 'touch-right', undefined, this.root);
    const mkFire = (label: string, code: string) => {
      const btn = el('div', 'touch-btn fire', undefined, right);
      const ring = el('div', 'touch-ring', undefined, btn);
      el('span', 'touch-label', label, btn);
      this.holdBtn(btn, code);
      return { btn, ring };
    };
    this.ammoBtn = this.tapBtn(right, 'Gülle', 'KeyR', 'touch-btn ammo', 'Mermi değiştir');
    this.fire = { port: mkFire('◀ Sol', 'KeyQ'), starboard: mkFire('Sağ ▶', 'KeyE') };
    this.actionBtn = this.tapBtn(right, '', 'KeyF', 'touch-btn action', 'Eylem');

    // --- üst: duraklat, harita
    const top = el('div', 'touch-top', undefined, this.root);
    this.tapBtn(top, 'Ⅱ', 'Escape', 'touch-btn tiny', 'Duraklat');
    this.tapBtn(top, 'Harita', 'KeyM', 'touch-btn tiny', 'Harita');

    this.bindPinch(canvas);
  }

  setVisible(v: boolean): void {
    this.root.hidden = !v;
    if (!v) {
      for (const c of ['KeyQ', 'KeyE']) this.input.release(c);
      this.input.steerAxis = null;
      this.knob.style.transform = '';
    }
  }

  update(d: TouchData): void {
    if (this.root.hidden) return;
    for (const side of ['port', 'starboard'] as const) {
      const v = Math.max(0, Math.min(1, side === 'port' ? d.reloadPort : d.reloadStarboard));
      const f = this.fire[side];
      f.ring.style.setProperty('--p', `${(v * 360).toFixed(0)}deg`);
      f.btn.classList.toggle('ready', v >= 1);
    }
    if (d.action !== this.lastAction) {
      this.lastAction = d.action;
      this.actionBtn.hidden = !d.action;
      this.actionBtn.textContent = d.action ?? '';
    }
    if (d.ammo !== this.lastAmmo) {
      this.lastAmmo = d.ammo;
      this.ammoBtn.textContent = d.ammo;
      this.ammoBtn.hidden = !d.ammo;
    }
  }

  private tapBtn(parent: HTMLElement, label: string, code: string, cls: string, aria: string): HTMLElement {
    const b = el('div', cls, label, parent);
    b.setAttribute('role', 'button');
    b.setAttribute('aria-label', aria);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.classList.add('down');
      this.input.tap(code);
      vibrate(12);
    });
    const up = () => b.classList.remove('down');
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('pointerleave', up);
    return b;
  }

  private holdBtn(b: HTMLElement, code: string): void {
    b.setAttribute('role', 'button');
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      b.classList.add('down');
      this.input.press(code);
      if (b.classList.contains('ready')) vibrate(25);
    });
    const up = () => {
      b.classList.remove('down');
      this.input.release(code);
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  }

  private bindSteer(area: HTMLElement): void {
    let id: number | null = null;
    let cx = 0;
    const set = (x: number) => {
      const dx = Math.max(-STEER_RANGE, Math.min(STEER_RANGE, x - cx));
      this.knob.style.transform = `translateX(${dx.toFixed(0)}px)`;
      // Sola sürükle = iskele (+1), sağa = sancak (-1); küçük ölü bölge
      const v = -dx / STEER_RANGE;
      this.input.steerAxis = Math.abs(v) < 0.08 ? 0 : v;
    };
    area.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      area.setPointerCapture(e.pointerId);
      const r = area.getBoundingClientRect();
      cx = r.left + r.width / 2;
      set(e.clientX);
    });
    area.addEventListener('pointermove', (e) => {
      if (e.pointerId === id) set(e.clientX);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null;
      this.input.steerAxis = 0;
      this.knob.style.transform = '';
    };
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', end);
  }

  /** Kamera hareketleri (oyun bağlar): yakınlaştırma oranı, döndürme, sıfırlama. */
  onZoom: ((factor: number) => void) | null = null;
  onRotate: ((dYaw: number, dPitch: number) => void) | null = null;
  onResetView: (() => void) | null = null;

  /**
   * Boş ekranda parmak hareketleri: tek parmak sürükle = kamerayı döndür/eğ,
   * iki parmak = sıkıştırarak yakınlaştır + çevirerek döndür, çift dokun = kamerayı geminin arkasına al.
   */
  private bindPinch(canvas: HTMLElement): void {
    const pts = new Map<number, { x: number; y: number }>();
    let lastTap = 0;
    let moved = 0;
    const pair = () => {
      const [a, b] = [...pts.values()];
      return { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x) };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 1) {
        const dx = e.clientX - p.x;
        const dy = e.clientY - p.y;
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > 6) this.onRotate?.(-dx * 0.008, dy * 0.005);
        p.x = e.clientX;
        p.y = e.clientY;
      } else if (pts.size === 2) {
        const before = pair();
        p.x = e.clientX;
        p.y = e.clientY;
        const after = pair();
        moved += 10;
        if (before.d > 20 && after.d > 20) {
          this.onZoom?.(before.d / after.d);
          let da = after.ang - before.ang;
          if (da > Math.PI) da -= Math.PI * 2;
          if (da < -Math.PI) da += Math.PI * 2;
          this.onRotate?.(-da, 0);
        }
      }
    });
    const end = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size === 0 && moved < 6 && e.pointerType !== 'mouse') {
        const now = performance.now();
        if (now - lastTap < 320) this.onResetView?.();
        lastTap = now;
      }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }
}

export function vibrate(ms: number): void {
  if (!vibrateOn) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* desteklenmiyor */
  }
}

let vibrateOn = true;
export function setVibrate(on: boolean): void {
  vibrateOn = on;
}

/** Android Chrome: tam ekran + yatay kilit. Kullanıcı hareketi içinde çağrılmalı. */
export function enterImmersive(): void {
  const d = document.documentElement;
  if (document.fullscreenElement || !d.requestFullscreen) return;
  d.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
    .catch(() => {
      /* tarayıcı izin vermedi: oyun yine çalışır */
    });
}
