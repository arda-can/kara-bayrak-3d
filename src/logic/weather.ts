import { clamp } from './mathx';

/**
 * Hava: oyun saatinden hesaplanır (kayıtta yer tutmaz, aynı an hep aynı hava). Zaman "cephelere" bölünür;
 * her cephe kendi sırasını izler, böylece fırtınadan önce hep bulut ve yağmur gelir. Three.js'ten bağımsızdır.
 */

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog';

export interface WeatherLook {
  /** 0..1 */
  cloud: number;
  rain: number;
  storm: number;
  fog: number;
  /** Dalga yüksekliği çarpanı. */
  wave: number;
  /** Rüzgârın hıza etkisi (çarpan). */
  wind: number;
  /** Düşmanın seni fark ettiği uzaklık çarpanı. */
  sight: number;
}

export interface Weather extends WeatherLook {
  kind: WeatherKind;
}

export const WEATHER: Record<WeatherKind, WeatherLook> = {
  clear: { cloud: 0, rain: 0, storm: 0, fog: 0, wave: 1, wind: 1, sight: 1 },
  cloudy: { cloud: 0.45, rain: 0, storm: 0, fog: 0.08, wave: 1.15, wind: 1.03, sight: 1 },
  rain: { cloud: 0.75, rain: 0.55, storm: 0, fog: 0.3, wave: 1.35, wind: 1.06, sight: 0.85 },
  storm: { cloud: 1, rain: 1, storm: 1, fog: 0.42, wave: 2, wind: 1.15, sight: 0.7 },
  fog: { cloud: 0.4, rain: 0, storm: 0, fog: 1, wave: 0.75, wind: 0.88, sight: 0.45 },
};

export const WEATHER_ICON: Record<WeatherKind, string> = { clear: '☀️', cloudy: '⛅', rain: '🌧️', storm: '⛈️', fog: '🌫️' };

/** Bir hava parçası (sn) ve sonrakine geçiş süresi. */
export const SLOT_SEC = 60;
export const BLEND_SEC = 14;

const CALM: readonly WeatherKind[] = ['clear', 'clear', 'cloudy', 'clear', 'clear'];
const RAIN: readonly WeatherKind[] = ['clear', 'cloudy', 'rain', 'rain', 'cloudy'];
const STORM: readonly WeatherKind[] = ['cloudy', 'rain', 'storm', 'storm', 'cloudy'];
const FOG: readonly WeatherKind[] = ['clear', 'fog', 'fog', 'cloudy', 'clear'];
const FRONT = CALM.length;
/** Yeni oyuncu her havayı ilk 25 dakikada bir kez görür; sonrası karışıktır. */
const OPENING = [CALM, RAIN, STORM, FOG] as const;
/** Ağırlıklar: açık hava çoğunlukta kalır. */
const BAG = [CALM, CALM, CALM, CALM, RAIN, RAIN, RAIN, STORM, STORM, FOG, FOG] as const;

function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function pattern(front: number): readonly WeatherKind[] {
  if (front < OPENING.length) return OPENING[Math.max(0, front)];
  const p = BAG[Math.floor(hash(front) * BAG.length)];
  // Peş peşe iki fırtına olmasın
  return p === STORM && BAG[Math.floor(hash(front - 1) * BAG.length)] === STORM ? CALM : p;
}

export function kindAt(timeSec: number): WeatherKind {
  const slot = Math.floor(Math.max(0, timeSec) / SLOT_SEC);
  return pattern(Math.floor(slot / FRONT))[slot % FRONT];
}

const KEYS = ['cloud', 'rain', 'storm', 'fog', 'wave', 'wind', 'sight'] as const;

export function newWeather(): Weather {
  return { kind: 'clear', ...WEATHER.clear };
}

/** O anki hava: bir önceki parçadan yumuşak geçişle. */
export function weatherAt(timeSec: number, out: Weather): Weather {
  const t = Math.max(0, timeSec);
  out.kind = kindAt(t);
  const a = WEATHER[kindAt(t - SLOT_SEC)];
  const b = WEATHER[out.kind];
  const u = clamp((t % SLOT_SEC) / BLEND_SEC, 0, 1);
  const s = u * u * (3 - 2 * u);
  for (const k of KEYS) out[k] = t < SLOT_SEC ? b[k] : a[k] + (b[k] - a[k]) * s;
  return out;
}

/** Muharebe ve benzeri anlar için yumuşatılmış hava: dengeyi değiştirmesin (dalga, rüzgâr ve görüş normal). */
export function soften(w: Weather): Weather {
  if (w.kind === 'storm' || w.kind === 'fog') w.kind = 'cloudy';
  w.storm = 0;
  w.rain = Math.min(w.rain, 0.4);
  w.fog = Math.min(w.fog, 0.2);
  w.cloud = Math.min(w.cloud, 0.7);
  w.wave = Math.min(w.wave, 1.3);
  w.wind = 1;
  w.sight = 1;
  return w;
}

/** Görünen havayı hedefe yaklaştırır (sıçrama olmasın); rate 1/sn. */
export function approachWeather(cur: Weather, target: Weather, dt: number, rate = 0.8): void {
  const f = 1 - Math.exp(-rate * dt);
  cur.kind = target.kind;
  for (const k of KEYS) cur[k] += (target[k] - cur[k]) * f;
}

/** Fırtınaya kaç saniye var? within saniye içinde yoksa ya da zaten fırtınadaysa null. */
export function stormIn(timeSec: number, within: number): number | null {
  if (kindAt(timeSec) === 'storm') return null;
  const end = timeSec + within;
  for (let t = (Math.floor(timeSec / SLOT_SEC) + 1) * SLOT_SEC; t <= end; t += SLOT_SEC) {
    if (kindAt(t) === 'storm') return t - timeSec;
  }
  return null;
}

/** Fırtınada tam yelkenle gidilince yelkenin saniyede yırtılması ve üst sınırı (hız en çok bu kadar düşer). */
export const STORM_TEAR = 0.022;
export const STORM_TEAR_MAX = 0.35;
/** Fırtınada topların ek sapması (± derece). */
export const STORM_SPREAD = 2.5;

/** Hava değişince ekrana yazılacak haber (yoksa null). */
export function weatherNews(prev: WeatherKind, next: WeatherKind): { text: string; bad: boolean } | null {
  if (prev === next) return null;
  switch (next) {
    case 'storm':
      return { text: 'Fırtına koptu! Tam yelken yelkenleri yırtar, yarıma in', bad: true };
    case 'fog':
      return { text: 'Denize sis çöktü: düşman seni ancak yakından fark eder', bad: false };
    case 'rain':
      return prev === 'storm' ? null : { text: 'Yağmur başladı', bad: false };
    case 'cloudy':
    case 'clear':
      return prev === 'storm' ? { text: 'Fırtına dindi', bad: false } : prev === 'fog' ? { text: 'Sis dağıldı', bad: false } : null;
  }
}

const DIR_NAMES = ['kuzeyde', 'kuzeydoğuda', 'doğuda', 'güneydoğuda', 'güneyde', 'güneybatıda', 'batıda', 'kuzeybatıda'];
/** (dx, dz) yönünün adı. Haritada kuzey -Z, doğu +X. */
export function dirName(dx: number, dz: number): string {
  const a = Math.atan2(dx, -dz);
  return DIR_NAMES[(Math.round((a / (Math.PI * 2)) * 8) + 8) % 8];
}
