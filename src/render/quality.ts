import { clamp } from '../logic/mathx';

export type ResolutionSetting = 'auto' | 100 | 75 | 50;

export interface QualitySettings {
  resolution: ResolutionSetting;
  shadows: boolean;
}

/** Telefon/tablet: dokunmatik ve kaba işaretçi. Mobil profil buna göre seçilir. */
export const MOBILE =
  typeof window !== 'undefined' &&
  typeof matchMedia !== 'undefined' &&
  matchMedia('(pointer: coarse)').matches &&
  (navigator.maxTouchPoints ?? 0) > 0;

/** Mobilde gölge varsayılan kapalı (ölçüm: gölge ≈ 3 ms masaüstü iGPU'da bile). */
export const DEFAULT_QUALITY: QualitySettings = { resolution: 'auto', shadows: !MOBILE };
export const RESOLUTION_CHOICES: readonly ResolutionSetting[] = ['auto', 100, 75, 50];

/**
 * Piksel bütçesi. Ölçüm: `npm run perf` (Intel UHD, 22 gemi, 17 ada, gölge açık):
 *   1600x900  @1,0 (1,4 MP) → saf çizim 6,8-8,9 ms
 *   1920x1080 @1,5 (4,7 MP) → 16,4 ms
 *   3840x2160 @1,0 (8,3 MP) → 27,4 ms
 * Yaklaşık model: çizim ≈ 5,3 + 2,6 × MP (ms). 60 FPS'te (16,7 ms) CPU payı ve p95 payı
 * bırakmak için çizim ≤ ~12 ms hedeflenir → ~2,6 MP. 1080p@1x (2,07 MP) dokunulmaz.
 * Güçlü ekran kartlarında Ayarlar'dan "%100" seçilerek aşılabilir.
 */
export const PIXEL_BUDGET = 2_600_000;
/** Telefon GPU'ları için piksel bütçesi (~1 MP: 1280x800 civarı). */
export const MOBILE_PIXEL_BUDGET = 1_000_000;

/** Renderer'ın kullanacağı piksel oranı. dpr: cihaz oranı, cssW/cssH: pencere boyutu. */
export function pixelRatioFor(dpr: number, cssW: number, cssH: number, resolution: ResolutionSetting, budget = MOBILE ? MOBILE_PIXEL_BUDGET : PIXEL_BUDGET): number {
  const base = clamp(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, 1, 2);
  if (resolution === 'auto') {
    const cap = Math.sqrt(budget / Math.max(1, cssW * cssH));
    return clamp(Math.min(base, cap), 0.5, 2);
  }
  return clamp((base * resolution) / 100, 0.5, 2);
}

export function parseQuality(raw: unknown): QualitySettings {
  const r = (raw ?? {}) as Partial<Record<keyof QualitySettings, unknown>>;
  const res = (RESOLUTION_CHOICES as readonly unknown[]).includes(r.resolution) ? (r.resolution as ResolutionSetting) : DEFAULT_QUALITY.resolution;
  return { resolution: res, shadows: typeof r.shadows === 'boolean' ? r.shadows : DEFAULT_QUALITY.shadows };
}
