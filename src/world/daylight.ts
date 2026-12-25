import { CONFIG } from '../data/config';

/**
 * Gece/gündüz döngüsü: bir oyun günü (3 dk) boyunca gökyüzü, güneş, deniz ve ışık renkleri.
 * Yalnızca renk ve ışık şiddeti değişir (ek çizim yok): telefonda bedava. Gece kısadır ve
 * ay ışığı oynanacak kadar aydınlıktır. Three.js'ten bağımsızdır, test edilir.
 */

export type RGB = readonly [number, number, number];

export interface Daylight {
  sky: RGB;
  sunCol: RGB;
  sunInt: number;
  hemiSky: RGB;
  hemiGround: RGB;
  hemiInt: number;
  seaDeep: RGB;
  seaShallow: RGB;
  seaSky: RGB;
  glint: RGB;
  /** Fener ve pencere ışıkları (0..1). */
  lamp: number;
}

const h = (n: number): RGB => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];

const key = (
  sky: number, sunCol: number, sunInt: number, hemiSky: number, hemiGround: number, hemiInt: number,
  seaDeep: number, seaShallow: number, seaSky: number, glint: number, lamp: number,
): Daylight => ({
  sky: h(sky), sunCol: h(sunCol), sunInt, hemiSky: h(hemiSky), hemiGround: h(hemiGround), hemiInt,
  seaDeep: h(seaDeep), seaShallow: h(seaShallow), seaSky: h(seaSky), glint: h(glint), lamp,
});

/** Gündüz renkleri oyunun önceki tek görünümüyle aynıdır. */
const DAY = key(0xa9d8f2, 0xfff1d0, 2.4, 0xd8efff, 0x2f6f8f, 1.25, 0x0b4f8c, 0x35d0c2, 0xbfe3f7, 0xfff0c8, 0);
const MORNING = key(0xc3dcea, 0xffe3b0, 2.2, 0xe2ecf4, 0x3a6f88, 1.15, 0x12528a, 0x3fcabb, 0xd8e4ea, 0xffe6b0, 0);
const GOLDEN = key(0xf2cf9c, 0xffc070, 2.3, 0xf2dcc0, 0x4a5f78, 1.05, 0x1a4a7a, 0x4bb6a4, 0xf5d3a2, 0xffc878, 0.15);
const SUNSET = key(0xe58f63, 0xff8a4a, 1.7, 0xd8a89a, 0x3f4a6a, 0.95, 0x233c66, 0x4f8f92, 0xec9a6c, 0xff9a5a, 0.75);
const DUSK = key(0x56557f, 0x9c86b8, 0.8, 0x8086b8, 0x2a3352, 0.9, 0x142a50, 0x2b6276, 0x6a6796, 0xb8a0d0, 1);
const NIGHT = key(0x1b2a4c, 0x9fb8ff, 0.95, 0x6078b4, 0x18233e, 0.95, 0x0a1c3c, 0x1c4d63, 0x35497c, 0xcfdcff, 1);
const DAWN = key(0xd9a3a0, 0xffb48a, 1.2, 0xc4b4c8, 0x36486a, 1.0, 0x1d3f6c, 0x449a98, 0xe0b2aa, 0xffc4a0, 0.5);

/** Gün kesri → görünüm. 0 = sabah 08:00 (gün sayacı da bu anda artar). */
const KEYS: readonly [number, Daylight][] = [
  [0, MORNING],
  [0.09, DAY],
  [0.47, DAY],
  [0.57, GOLDEN],
  [0.645, SUNSET],
  [0.71, DUSK],
  [0.765, NIGHT],
  [0.875, NIGHT],
  [0.94, DAWN],
  [1, MORNING],
];

export function dayFraction(timeSec: number): number {
  const L = CONFIG.time.dayLengthSec;
  return (((timeSec % L) + L) % L) / L;
}

/** Yeni bir renk tablosu nesnesi yaratmadan ara değer hesaplamak için hazır kutu. */
type Mutable<T> = { -readonly [K in keyof T]: T[K] extends RGB ? [number, number, number] : T[K] };
export type DaylightOut = Mutable<Daylight>;

const COLS = ['sky', 'sunCol', 'hemiSky', 'hemiGround', 'seaDeep', 'seaShallow', 'seaSky', 'glint'] as const;
const NUMS = ['sunInt', 'hemiInt', 'lamp'] as const;

export function newDaylight(): DaylightOut {
  const o = {} as DaylightOut;
  for (const c of COLS) o[c] = [0, 0, 0];
  for (const n of NUMS) o[n] = 0;
  return o;
}

export function daylightAt(f: number, out: DaylightOut): DaylightOut {
  let k = 1;
  while (k < KEYS.length - 1 && f > KEYS[k][0]) k++;
  const [f0, a] = KEYS[k - 1];
  const [f1, b] = KEYS[k];
  const u = Math.min(1, Math.max(0, (f - f0) / (f1 - f0)));
  const t = u * u * (3 - 2 * u);
  for (const c of COLS) for (let i = 0; i < 3; i++) out[c][i] = a[c][i] + (b[c][i] - a[c][i]) * t;
  for (const n of NUMS) out[n] = a[n] + (b[n] - a[n]) * t;
  return out;
}

/** Bulut ve fırtına renkleri soldurup karartır; şimşek gökyüzünü bir an aydınlatır (0..1). */
export function applyWeather(d: DaylightOut, w: { cloud: number; storm: number; fog: number }, flash = 0): DaylightOut {
  const grey = w.cloud * 0.68 + w.storm * 0.14;
  const dim = 1 - w.cloud * 0.1 - w.storm * 0.3;
  for (const c of COLS) {
    const v = d[c];
    const lum = v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11;
    // Deniz rengi göğünkinden az solar: fırtınada da su gibi kalsın
    const g = c === 'seaDeep' || c === 'seaShallow' ? grey * 0.6 : grey;
    const lift = (c === 'sky' || c === 'seaSky' || c === 'hemiSky') ? flash * 0.4 : flash * 0.08;
    v[0] = Math.min(1, (v[0] + (lum * 0.94 - v[0]) * g) * dim + lift);
    v[1] = Math.min(1, (v[1] + (lum * 1.0 - v[1]) * g) * dim + lift);
    v[2] = Math.min(1, (v[2] + (lum * 1.07 - v[2]) * g) * dim + lift * 1.1);
  }
  const gl = 1 - w.cloud * 0.85;
  for (let i = 0; i < 3; i++) d.glint[i] *= gl;
  d.sunInt *= 1 - w.cloud * 0.5 - w.storm * 0.18;
  d.hemiInt = d.hemiInt * (1 + w.cloud * 0.12 - w.storm * 0.12) + flash * 1.1;
  d.lamp = Math.max(d.lamp, w.storm * 0.55);
  return d;
}

/** Işığın geldiği yön (birim vektör): gündüz doğudan batıya, alacakaranlıktan sonra sabit ay. */
export function lightDir(f: number, out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  let az: number;
  let el: number;
  if (f < SUN_SET || f > SUN_RISE) {
    // Güneşin izlediği yol: doğuş (SUN_RISE) → batış (SUN_SET)
    const len = 1 - SUN_RISE + SUN_SET;
    const u = (f > SUN_RISE ? f - SUN_RISE : f + 1 - SUN_RISE) / len;
    az = -1.9 + u * 2.6;
    el = 0.42 + 0.62 * Math.sin(Math.PI * u);
  } else {
    az = -1.1;
    el = 0.85;
  }
  out.x = Math.sin(az) * Math.cos(el);
  out.y = Math.sin(el);
  out.z = Math.cos(az) * Math.cos(el);
  return out;
}
/** Işığın en zayıf olduğu anlar: güneş/ay yer değiştirir, sıçrama göze çarpmaz. */
export const SUN_SET = 0.712;
export const SUN_RISE = 0.905;

/** Gece düşman seni daha geç fark eder (görüş uzaklığı çarpanı). */
export function visibility(f: number): number {
  return isNight(f) ? 0.7 : 1;
}

export function isNight(f: number): boolean {
  return f > 0.69 && f < 0.92;
}

/** Saat (0-24): 0 kesri 08:00. */
export function clockHour(f: number): number {
  return (8 + f * 24) % 24;
}
