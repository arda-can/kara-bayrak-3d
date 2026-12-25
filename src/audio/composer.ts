import { pick, type Rng } from '../logic/rng';

/**
 * Müziği yazan kısım: dosya yok, her ölçü o anda bestelenir. Ses üretmez (o iş `music.ts`'te),
 * bu yüzden test edilebilir. Ud ezgisi makam dizisinde adım adım yürür, cümle sonunda karara döner.
 */

export type Mood = 'sail' | 'port' | 'battle';
export type Instrument = 'ud' | 'ney' | 'dum' | 'tek';

export interface Note {
  inst: Instrument;
  /** Ölçü başından saniye. */
  t: number;
  /** MIDI numarası (davulda önemsiz). */
  midi: number;
  vel: number;
  /** Süre (sn); udda tel kendi söner. */
  dur: number;
}

export interface Bar {
  dur: number;
  notes: Note[];
  /** Dem sesi (karar perdesi). */
  drone: number;
}

interface Style {
  /** Karar perdesi. Telefon hoparlörü 200 Hz altını veremez: ezgi bunun üstünde kalır. */
  root: number;
  /** Bir oktavlık dizi (yarım ses). */
  scale: readonly number[];
  /** Ölçüdeki sekizlik sayısı ve bir sekizliğin süresi. */
  beats: number;
  beat: number;
  /** Vurgulu sekizlikler (usulün düm'leri) ve tek'ler. */
  dum: readonly number[];
  tek: readonly number[];
  /** Sekizliğe nota düşme olasılığı. */
  density: number;
}

const HICAZ = [0, 1, 4, 5, 7, 8, 10] as const;
const NIHAVENT = [0, 2, 3, 5, 7, 8, 10] as const;
const RAST = [0, 2, 4, 5, 7, 9, 10] as const;

export const STYLES: Record<Mood, Style> = {
  // Açık deniz: yürük semai havasında, geniş ve sakin
  sail: { root: 57, scale: NIHAVENT, beats: 6, beat: 0.36, dum: [0], tek: [3], density: 0.55 },
  // Liman: yedi zamanlı, neşeli
  port: { root: 60, scale: RAST, beats: 7, beat: 0.25, dum: [0, 4], tek: [2, 6], density: 0.62 },
  // Savaş: düyek, davul önde
  battle: { root: 55, scale: HICAZ, beats: 8, beat: 0.2, dum: [0, 3, 4], tek: [2, 6, 7], density: 0.6 },
};

/** Cümle: iki ölçülük soru + iki ölçülük cevap; soru bir kez tekrarlanır (A A' B A). */
const PHRASE = [0, 1, 0, 1, 2, 3, 0, 4] as const;
export const SONG_BARS = PHRASE.length * 2;

interface Step {
  beat: number;
  deg: number;
}

/** Dizinin derecesi → MIDI (oktav dışına taşan dereceler alt/üst oktava gider). */
export function degreeToMidi(style: Style, deg: number): number {
  const n = style.scale.length;
  const oct = Math.floor(deg / n);
  return style.root + 12 * oct + style.scale[deg - oct * n];
}

export class Composer {
  private motifs: Step[][] = [];
  private bar = 0;
  mood: Mood = 'sail';

  constructor(private readonly rng: Rng) {
    this.restart('sail');
  }

  /** Yeni parça: hava değişince ya da aradan sonra. */
  restart(mood: Mood): void {
    this.mood = mood;
    this.bar = 0;
    const s = STYLES[mood];
    let deg = pick(this.rng, [2, 4, 4, 7]);
    this.motifs = [];
    for (let m = 0; m < 5; m++) {
      const steps: Step[] = [];
      for (let b = 0; b < s.beats; b++) {
        const strong = s.dum.includes(b);
        if (!strong && this.rng() > s.density) continue;
        // Çoğunlukla komşu sese, arada bir üçlü atlayış; ezgi -2..9 aralığında kalır
        const r = this.rng();
        deg += r < 0.4 ? -1 : r < 0.75 ? 1 : r < 0.85 ? 2 : r < 0.95 ? -2 : 0;
        if (deg > 9) deg -= 3;
        if (deg < -2) deg += 3;
        steps.push({ beat: b, deg });
      }
      // Cevap ölçüsü (3) beşliye, son ölçü (4) karara iner
      if (m >= 3) {
        const last = m === 4 ? 0 : 4;
        const tail = steps.filter((x) => x.beat < s.beats - 2);
        const from = tail.length ? tail[tail.length - 1].deg : last + 2;
        if (Math.abs(from - last) > 2) tail.push({ beat: s.beats - 2, deg: last + Math.sign(from - last) });
        tail.push({ beat: s.beats - 1, deg: last });
        steps.splice(0, steps.length, ...tail);
      }
      this.motifs.push(steps);
    }
  }

  /** Parça bitti mi: çalan taraf bir süre susar. */
  get finished(): boolean {
    return this.bar >= SONG_BARS;
  }

  next(night: boolean): Bar {
    const s = STYLES[this.mood];
    const i = this.bar++;
    const idx = PHRASE[i % PHRASE.length];
    const second = i >= PHRASE.length;
    const notes: Note[] = [];
    const slow = night && this.mood !== 'battle' ? 1.18 : 1;
    const beat = s.beat * slow;
    const dur = beat * s.beats;
    // İlk ölçü giriş: yalnız dem ve davul
    const steps = i === 0 ? [] : this.motifs[idx];
    for (const st of steps) {
      if (night && this.mood === 'sail' && !s.dum.includes(st.beat) && st.beat % 2 === 1) continue;
      const strong = s.dum.includes(st.beat);
      notes.push({ inst: 'ud', t: st.beat * beat, midi: degreeToMidi(s, st.deg), vel: strong ? 0.8 : 0.55 + this.rng() * 0.12, dur: 1.4 });
      // Çarpma: uzun seste komşu perdeden hafif süs
      if (strong && this.mood !== 'battle' && this.rng() < 0.18) notes.push({ inst: 'ud', t: st.beat * beat + beat * 0.5, midi: degreeToMidi(s, st.deg + 1), vel: 0.35, dur: 0.6 });
    }
    // Pes tel: ölçü başında karar ya da beşli
    if (i > 0) notes.push({ inst: 'ud', t: 0, midi: degreeToMidi(s, idx === 2 ? 4 : 0) - 12, vel: 0.36, dur: 2 });
    // İkinci dönüşte ney ezgiyi uzun seslerle sarar (savaşta susar)
    if (this.mood !== 'battle' && (second || night) && steps.length && i % 2 === 0) {
      notes.push({ inst: 'ney', t: 0, midi: degreeToMidi(s, steps[0].deg) + 12, vel: 0.5, dur: dur * 1.7 });
    }
    // Usul: gecenin sakinliğinde davul yok
    if (!(night && this.mood === 'sail')) {
      const v = this.mood === 'battle' ? 1 : 0.5;
      for (const b of s.dum) notes.push({ inst: 'dum', t: b * beat, midi: 0, vel: v * (b === 0 ? 0.9 : 0.6), dur: 0.4 });
      if (i > 0 || this.mood === 'battle') for (const b of s.tek) notes.push({ inst: 'tek', t: b * beat, midi: 0, vel: v * 0.45, dur: 0.1 });
    }
    notes.sort((a, b) => a.t - b.t);
    return { dur, notes, drone: s.root };
  }
}
