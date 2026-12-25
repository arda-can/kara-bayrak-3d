import { mulberry32 } from '../logic/rng';
import { Composer, type Mood } from './composer';
import { MusicPlayer } from './music';
import type { Sfx } from './sfx';

export interface SoundScene {
  mood: Mood;
  night: boolean;
  /** Geminin hızı / azami hızı (0..1): su sesi. */
  speed: number;
  /** Yağmur ve fırtına şiddeti (0..1). */
  rain: number;
  storm: number;
  /** Duraklatma, harita, defter: her şey kısılır. */
  quiet: boolean;
}

/** Ölçüler bu kadar önceden sıraya konur: kare düşse de müzik takılmaz. */
const LOOKAHEAD = 0.45;
/** Parçalar arası sessizlik (sn): yalnız deniz duyulur, müzik bıktırmaz. */
const REST_MIN = 22;
const REST_MAX = 50;

/** Müzik ve ortam sesi. Ses bağlamını Sfx kurar (ilk dokunuşta); o zamana dek hiçbir şey yapmaz. */
export class Soundscape {
  private player: MusicPlayer | null = null;
  private readonly composer = new Composer(mulberry32((Date.now() ^ 0x51ed27) >>> 0));
  /** Sıradaki ölçünün başlayacağı an (ses saatiyle). */
  private nextAt = 0;
  private sea: { out: GainNode; hiss: GainNode; rain: GainNode; wind: GainNode } | null = null;
  private timer = 0;

  constructor(
    private readonly sfx: Sfx,
    private readonly settings: () => { volume: number; music: number },
  ) {}

  private setup(): AudioContext | null {
    const a = this.sfx.audio;
    if (!a) return null;
    if (!this.player) {
      this.player = new MusicPlayer(a.ctx, a.out, a.noise);
      this.player.bus.gain.value = 0;
      this.nextAt = a.ctx.currentTime + 1.5;
      this.sea = this.buildSea(a.ctx, a.out, a.noise);
    }
    return a.ctx;
  }

  /** Deniz: süzülmüş gürültünün üstünde yavaş kabaran dalga; hızlanınca su sesi eklenir. */
  private buildSea(ctx: AudioContext, dest: AudioNode, noise: AudioBuffer): { out: GainNode; hiss: GainNode; rain: GainNode; wind: GainNode } {
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(dest);
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.playbackRate.value = 0.7;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 380;
    const swell = ctx.createGain();
    swell.gain.value = 0.6;
    // İki ayrı hızda kabaran dalga: düzenli bir "vın vın" olmasın
    for (const [f, d] of [[0.11, 0.25], [0.067, 0.18]] as const) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = d;
      lfo.connect(g).connect(swell.gain);
      lfo.start();
    }
    src.connect(low).connect(swell).connect(out);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.5;
    const hiss = ctx.createGain();
    hiss.gain.value = 0;
    src.connect(band).connect(hiss).connect(out);
    // Yağmur: ince hışırtı. Rüzgâr: dar bantta yavaşça inip çıkan uğultu
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 2400;
    const rain = ctx.createGain();
    rain.gain.value = 0;
    src.connect(high).connect(rain).connect(out);
    const howl = ctx.createBiquadFilter();
    howl.type = 'bandpass';
    howl.frequency.value = 460;
    howl.Q.value = 5;
    const gust = ctx.createOscillator();
    gust.frequency.value = 0.13;
    const gustAmt = ctx.createGain();
    gustAmt.gain.value = 170;
    gust.connect(gustAmt).connect(howl.frequency);
    gust.start();
    const wind = ctx.createGain();
    wind.gain.value = 0;
    src.connect(howl).connect(wind).connect(out);
    src.start();
    return { out, hiss, rain, wind };
  }

  frame(dt: number, s: SoundScene): void {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.1;
    const ctx = this.setup();
    if (!ctx || !this.player || !this.sea || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const { volume, music } = this.settings();
    const hush = s.quiet ? 0.35 : 1;
    this.sea.out.gain.setTargetAtTime(volume * 0.16 * hush * (s.mood === 'port' ? 0.7 : 1), t, 0.5);
    this.sea.hiss.gain.setTargetAtTime(s.quiet ? 0 : Math.min(1, s.speed) * 0.22, t, 0.6);
    this.sea.rain.gain.setTargetAtTime(s.rain * 0.3, t, 0.8);
    this.sea.wind.gain.setTargetAtTime(s.storm * 1.1, t, 1.2);
    this.player.bus.gain.setTargetAtTime(music * hush, t, 0.35);

    const c = this.composer;
    if (music <= 0.001) {
      this.nextAt = Math.max(this.nextAt, t + 1);
      return;
    }
    // Savaş hemen, diğer geçişler parça bitince başlar
    if (c.mood !== s.mood && (s.mood === 'battle' || c.mood === 'battle' || c.finished)) {
      c.restart(s.mood);
      this.nextAt = Math.min(this.nextAt, t + 1.2);
    }
    if (this.nextAt > t + LOOKAHEAD) return;
    if (c.finished) {
      const battle = s.mood === 'battle';
      c.restart(s.mood);
      // Savaşta davul susmaz
      if (!battle) {
        this.nextAt = Math.max(this.nextAt, t) + REST_MIN + Math.random() * (REST_MAX - REST_MIN);
        return;
      }
    }
    const at = Math.max(this.nextAt, t + 0.05);
    const bar = c.next(s.night);
    this.player.playBar(bar, at);
    this.nextAt = at + bar.dur;
  }

  /** Görev bitti: kısa ud koşusu (big: bölüm sonu ve muharebe, davullu). Ses efektleri seviyesine bağlıdır. */
  fanfare(big: boolean): void {
    const a = this.sfx.audio;
    if (!a || a.ctx.state !== 'running') return;
    const { volume } = this.settings();
    if (volume <= 0.001) return;
    const p = new MusicPlayer(a.ctx, a.out, a.noise);
    p.bus.gain.value = volume * 1.1;
    const t = a.ctx.currentTime + 0.05;
    const run = big ? [50, 57, 62, 66, 69, 74] : [62, 66, 69, 74];
    run.forEach((midi, i) => p.play({ inst: 'ud', t: 0, midi, vel: 0.9, dur: 1.5 }, t + i * 0.09));
    if (big) for (const [d, v] of [[0, 0.9], [0.27, 0.6], [0.54, 1]] as const) p.play({ inst: 'dum', t: 0, midi: 0, vel: v, dur: 0.4 }, t + d);
    setTimeout(() => p.bus.disconnect(), 4000);
  }
}
