/** Girdi türüne göre metin seçimi: dokunmatikte düğme adları, klavyede tuşlar. */

export const touchCapable = (): boolean =>
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)) &&
  (typeof matchMedia === 'undefined' || matchMedia('(pointer: coarse)').matches);

export const device = { touch: touchCapable() };

/** Klavye metni ya da dokunmatik metni. */
export const k = (keys: string, touch: string): string => (device.touch ? touch : keys);
