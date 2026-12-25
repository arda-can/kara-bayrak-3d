import { angleDiff, bearing, clamp } from '../logic/mathx';

/**
 * Ses efektleri: hiçbir ses dosyası yok, hepsi Web Audio ile o anda üretilir (top, isabet, su sıçraması).
 * Tarayıcılar sesi ancak oyuncu ekrana dokununca/tuşa basınca açar: ses bağlamı ilk dokunuşta kurulur.
 * Uzaktaki ses hem kısık hem boğuk duyulur, kameraya göre sağdan/soldan gelir.
 */

/** Bu uzaklıktan ötesi duyulmaz. */
export const MAX_DIST = 1100;
/** Aynı anda çalan en çok ses (telefonu yormamak için). Oyuncunun topları için biraz fazlasına izin var. */
const MAX_VOICES = 12;
const PLAYER_EXTRA = 4;
/** Tarayıcının sesi açmaya izin verdiği dokunuşlar (telefonda parmak kalkınca, fareyle basınca, tuşla). */
const UNLOCK_EVENTS = ['keydown', 'mousedown', 'pointerup', 'touchend'] as const;

/** Uzaklığa göre kazanç (0-1) ve alçak geçiren süzgeç başlangıcı (Hz). Duyulmayacak kadar uzaksa null. */
export function falloff(d: number): { gain: number; cutoff: number } | null {
  if (d > MAX_DIST) return null;
  const gain = 1 / (1 + d / 140);
  if (gain < 0.04) return null;
  return { gain, cutoff: 2600 / (1 + d / 240) };
}

/**
 * Kameraya göre sağ/sol: -1 sol, +1 sağ. Oyunda iskele (sol) yönü baş + 90°, yani bakışa göre pozitif açı soldadır.
 */
export function panFor(sx: number, sz: number, lx: number, lz: number, viewYaw: number): number {
  const d = Math.hypot(sx - lx, sz - lz);
  if (d < 1) return 0;
  const rel = angleDiff(bearing(lx, lz, sx, sz), viewYaw);
  // Çok yakındaki ses iki kulakta da duyulur
  return clamp(-Math.sin(rel) * Math.min(1, d / 50), -0.85, 0.85);
}

export interface Listener {
  x: number;
  z: number;
  yaw: number;
}

interface Voice {
  ctx: AudioContext;
  t: number;
  out: AudioNode;
  cutoff: number;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: AudioNode | null = null;
  private noise: AudioBuffer | null = null;
  private voices = 0;
  private lastSplash = 0;

  constructor(
    private readonly volume: () => number,
    private readonly listener: () => Listener,
  ) {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this.ensure();
      if (this.ctx?.state === 'running') {
        for (const ev of UNLOCK_EVENTS) window.removeEventListener(ev, unlock, true);
      }
    };
    for (const ev of UNLOCK_EVENTS) window.addEventListener(ev, unlock, true);
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  /** Ses açık ve çalışıyor mu (testler için). */
  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Müzik ve ortam sesinin paylaştığı bağlam (ilk dokunuştan önce null). Top sesi ortak sıkıştırıcıda müziği bastırır. */
  get audio(): { ctx: AudioContext; out: AudioNode; noise: AudioBuffer } | null {
    return this.ctx && this.bus && this.noise ? { ctx: this.ctx, out: this.bus, noise: this.noise } : null;
  }

  /** Ses bağlamını kurar ya da uyandırır; yalnızca kullanıcı dokunuşu içinde çağrılmalı. */
  private ensure(): void {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    if (!this.ctx) {
      try {
        const ctx = new AC();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 12;
        comp.ratio.value = 5;
        comp.attack.value = 0.003;
        comp.release.value = 0.25;
        comp.connect(ctx.destination);
        const master = ctx.createGain();
        master.connect(comp);
        // 2 sn beyaz gürültü: bütün patlama ve sıçramalar bundan süzülür
        const len = Math.floor(ctx.sampleRate * 2);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        this.ctx = ctx;
        this.master = master;
        this.bus = comp;
        this.noise = buf;
      } catch {
        return;
      }
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  /** Bir ses için uzaklık, yön ve ses seviyesini hazırlar; duyulmayacaksa ya da çok ses varsa null. */
  private voice(x: number, z: number, base: number, own: boolean, life: number): Voice | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || ctx.state !== 'running') return null;
    const vol = this.volume();
    if (vol <= 0.001) return null;
    if (this.voices >= MAX_VOICES + (own ? PLAYER_EXTRA : 0)) return null;
    const l = this.listener();
    const f = falloff(Math.hypot(x - l.x, z - l.z));
    if (!f) return null;
    this.master.gain.value = vol;
    const t = ctx.currentTime + 0.005;
    const g = ctx.createGain();
    g.gain.value = base * f.gain;
    let out: AudioNode = g;
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = panFor(x, z, l.x, l.z, l.yaw);
      g.connect(p);
      out = p;
    }
    out.connect(this.master);
    this.voices++;
    setTimeout(() => {
      this.voices--;
      g.disconnect();
      out.disconnect();
    }, life * 1000 + 100);
    return { ctx, t, out: g, cutoff: f.cutoff };
  }

  /** Gürültü patlaması: alçak geçiren süzgeç zamanla kapanır (top gümbürtüsü, toz). */
  private burst(v: Voice, type: BiquadFilterType, f0: number, f1: number, q: number, peak: number, attack: number, decay: number, rate = 1): void {
    const { ctx, t } = v;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = rate;
    const flt = ctx.createBiquadFilter();
    flt.type = type;
    flt.Q.value = q;
    flt.frequency.setValueAtTime(f0, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + attack + decay * 0.6);
    const g = ctx.createGain();
    envelope(g.gain, t, attack, peak, decay);
    src.connect(flt).connect(g).connect(v.out);
    const dur = attack + decay + 0.05;
    src.start(t, Math.random() * 0.4, dur);
  }

  /** Düşen sinüs: göğüste hissedilen "güm". */
  private thump(v: Voice, f0: number, f1: number, peak: number, decay: number): void {
    const { ctx, t } = v;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + decay * 0.8);
    const g = ctx.createGain();
    envelope(g.gain, t, 0.003, peak, decay);
    o.connect(g).connect(v.out);
    o.start(t);
    o.stop(t + decay + 0.05);
  }

  /** Top atışı. own: oyuncunun topu (biraz daha dolgun). */
  cannon(x: number, z: number, own: boolean): void {
    const v = this.voice(x, z, own ? 0.55 : 0.5, own, 1.3);
    if (!v) return;
    const r = 0.88 + Math.random() * 0.24;
    this.burst(v, 'lowpass', v.cutoff * r, 120, 0.7, 0.9, 0.004, 1.0 * r, r);
    this.thump(v, 82 * r, 34, 0.9, 0.42);
    // Yakın topun ilk "çat"ı
    if (v.cutoff > 1500) this.burst(v, 'highpass', 2600, 1800, 0.6, 0.25, 0.001, 0.05);
  }

  /** Cephanelik patlaması. */
  explode(x: number, z: number): void {
    const v = this.voice(x, z, 0.6, true, 2.4);
    if (!v) return;
    this.burst(v, 'lowpass', v.cutoff * 0.8, 70, 0.6, 1, 0.006, 2.0, 0.7);
    this.thump(v, 64, 26, 1, 0.8);
  }

  /** Gök gürültüsü: uzaktan, uzun ve boğuk. */
  thunder(): void {
    const l = this.listener();
    const v = this.voice(l.x + (Math.random() - 0.5) * 240, l.z + (Math.random() - 0.5) * 240, 0.5, true, 4.2);
    if (!v) return;
    this.burst(v, 'lowpass', 420, 60, 0.5, 0.9, 0.05, 3.6, 0.5);
    this.thump(v, 52, 28, 0.5, 1.4);
  }

  /** Güllenin gemiye isabeti: tahta çatırtısı ve tok vuruş. */
  hit(x: number, z: number): void {
    const v = this.voice(x, z, 0.45, true, 0.5);
    if (!v) return;
    this.burst(v, 'bandpass', Math.min(1300, v.cutoff), 500, 1.3, 0.8, 0.002, 0.22, 0.9 + Math.random() * 0.2);
    this.thump(v, 150, 55, 0.6, 0.16);
  }

  /** Güllenin karaya düşmesi. */
  thud(x: number, z: number): void {
    const v = this.voice(x, z, 0.3, false, 0.5);
    if (!v) return;
    this.burst(v, 'lowpass', Math.min(500, v.cutoff), 150, 0.7, 0.7, 0.004, 0.3);
  }

  /** Güllenin suya düşmesi (scale > 1: batan gemi). Peş peşe sıçramalar seyreltilir. */
  splash(x: number, z: number, scale = 1): void {
    const now = this.ctx?.currentTime ?? 0;
    if (scale <= 1 && now - this.lastSplash < 0.06) return;
    const v = this.voice(x, z, 0.32 * scale, false, 0.8);
    if (!v) return;
    this.lastSplash = now;
    this.burst(v, 'bandpass', Math.min(1800, v.cutoff), 450, 0.8, 0.8, 0.012, 0.35 * scale);
  }
}

/** Hızlı yükselip üstel sönen zarf. */
function envelope(p: AudioParam, t: number, attack: number, peak: number, decay: number): void {
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(peak, t + attack);
  p.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
