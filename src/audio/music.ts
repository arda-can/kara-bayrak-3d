import type { Bar, Note } from './composer';

/**
 * Enstrümanlar: ud (Karplus-Strong tel), ney (nefesli sinüs), bendir ve dem sesi.
 * BaseAudioContext ile çalışır: oyunda canlı, ölçümde çevrimdışı aynı kod kullanılır.
 */

const freq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);
/** Tel sesi bu perdelerde hazırlanır, aradakiler hızla kaydırılır (en çok 2 yarım ses). */
const PLUCK_STEP = 4;
const PLUCK_SEC = 1.8;

/** Tek bir tel vuruşu: gürültüyle başlayan, her turda yumuşayan gecikme hattı. */
export function pluckSamples(hz: number, rate: number, sec: number, rnd: () => number): Float32Array<ArrayBuffer> {
  const n = Math.max(2, Math.round(rate / hz));
  const line = new Float32Array(n);
  let prev = 0;
  // Başlangıç gürültüsü biraz süzülür: metalik değil, mızrap gibi
  for (let i = 0; i < n; i++) {
    prev = prev * 0.45 + (rnd() * 2 - 1) * 0.55;
    line[i] = prev;
  }
  // Doğru akım kalmasın: ortalama sıfırlanır
  let mean = 0;
  for (let i = 0; i < n; i++) mean += line[i];
  mean /= n;
  for (let i = 0; i < n; i++) line[i] -= mean;
  const out = new Float32Array(Math.floor(rate * sec));
  // Sönüm: ses yaklaşık 2 sn'de 60 dB düşer
  const loss = Math.pow(0.001, 1 / (hz * 2));
  let k = 0;
  let max = 0;
  for (let i = 0; i < out.length; i++) {
    const next = k + 1 === n ? 0 : k + 1;
    const v = line[k];
    out[i] = v;
    line[k] = (v * 0.5 + line[next] * 0.5) * loss;
    if (Math.abs(v) > max) max = Math.abs(v);
    k = next;
  }
  // Tepe 1'e eşitlenir, sonda tıkırtı kalmasın diye kısılır
  const fade = Math.floor(rate * 0.05);
  for (let i = 0; i < out.length; i++) out[i] = (out[i] / (max || 1)) * Math.min(1, (out.length - i) / fade);
  return out;
}

export class MusicPlayer {
  /** Bütün enstrümanların toplandığı yer; ses seviyesi buradan ayarlanır. */
  readonly bus: GainNode;
  private readonly plucks = new Map<number, AudioBuffer>();
  private readonly body: BiquadFilterNode;
  private drone: { osc: OscillatorNode[]; gain: GainNode } | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    out: AudioNode,
    private readonly noise: AudioBuffer,
  ) {
    this.bus = ctx.createGain();
    this.bus.connect(out);
    // Udun gövdesi: tizleri kısar, tok ses
    this.body = ctx.createBiquadFilter();
    this.body.type = 'lowpass';
    this.body.frequency.value = 3000;
    this.body.Q.value = 0.4;
    this.body.connect(this.bus);
  }

  private pluck(midi: number): { buf: AudioBuffer; rate: number } {
    const base = Math.round(midi / PLUCK_STEP) * PLUCK_STEP;
    let buf = this.plucks.get(base);
    if (!buf) {
      const data = pluckSamples(freq(base), this.ctx.sampleRate, PLUCK_SEC, Math.random);
      buf = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      buf.copyToChannel(data, 0);
      this.plucks.set(base, buf);
    }
    return { buf, rate: Math.pow(2, (midi - base) / 12) };
  }

  playBar(bar: Bar, at: number): void {
    for (const n of bar.notes) this.play(n, at + n.t);
    this.holdDrone(bar.drone, at, bar.dur);
  }

  play(n: Note, t: number): void {
    switch (n.inst) {
      case 'ud':
        return this.ud(n, t);
      case 'ney':
        return this.ney(n, t);
      case 'dum':
        return this.dum(n, t);
      case 'tek':
        return this.tek(n, t);
    }
  }

  private ud(n: Note, t: number): void {
    const { buf, rate } = this.pluck(n.midi);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = n.vel * 0.36;
    src.connect(g).connect(this.body);
    src.start(t);
    src.onended = () => g.disconnect();
  }

  private ney(n: Note, t: number): void {
    const { ctx } = this;
    const f = freq(n.midi);
    const g = ctx.createGain();
    const a = 0.22;
    const r = Math.min(0.6, n.dur * 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(n.vel * 0.11, t + a);
    g.gain.setValueAtTime(n.vel * 0.11, t + n.dur - r);
    g.gain.linearRampToValueAtTime(0.0001, t + n.dur);
    g.connect(this.bus);
    const o = ctx.createOscillator();
    o.type = 'sine';
    // Alttan hafifçe yerine oturur
    o.frequency.setValueAtTime(f * 0.985, t);
    o.frequency.linearRampToValueAtTime(f, t + 0.18);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.9, n.dur * 0.6));
    vib.connect(vg).connect(o.frequency);
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = f * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.18;
    o.connect(g);
    o2.connect(g2).connect(g);
    // Üfleme sesi
    const br = ctx.createBufferSource();
    br.buffer = this.noise;
    br.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f * 2;
    bp.Q.value = 2.5;
    const bg = ctx.createGain();
    bg.gain.value = 0.16;
    br.connect(bp).connect(bg).connect(g);
    for (const s of [o, o2, vib, br]) {
      s.start(t);
      s.stop(t + n.dur + 0.05);
    }
    o.onended = () => g.disconnect();
  }

  private dum(n: Note, t: number): void {
    const { ctx } = this;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t);
    o.frequency.exponentialRampToValueAtTime(62, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(n.vel * 0.34, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + 0.4);
    o.onended = () => g.disconnect();
  }

  private tek(n: Note, t: number): void {
    const { ctx } = this;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1900;
    f.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(n.vel * 0.3, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    s.connect(f).connect(g).connect(this.bus);
    s.start(t, Math.random(), 0.1);
    s.onended = () => g.disconnect();
  }

  /** Dem sesi ölçüler boyunca kesintisiz sürer; yeni ölçü gelmezse kendiliğinden söner. */
  private holdDrone(midi: number, at: number, dur: number): void {
    const { ctx } = this;
    if (!this.drone) {
      const gain = ctx.createGain();
      // Doğrudan değer: aşağıdaki iptal, zamanlanmış başlangıcı silip kazancı 1'den başlatırdı
      gain.gain.value = 0.0001;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      gain.connect(lp).connect(this.bus);
      const osc = [0, 7].map((iv, i) => {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = freq(midi + iv);
        o.detune.value = i ? 3 : -3;
        o.connect(gain);
        o.start(at);
        return o;
      });
      this.drone = { osc, gain };
    }
    const { osc, gain } = this.drone;
    osc[0].frequency.setTargetAtTime(freq(midi), at, 0.08);
    osc[1].frequency.setTargetAtTime(freq(midi + 7), at, 0.08);
    gain.gain.cancelScheduledValues(at);
    gain.gain.setTargetAtTime(0.028, at, 0.6);
    gain.gain.setTargetAtTime(0.0001, at + dur + 0.1, 0.7);
  }
}
