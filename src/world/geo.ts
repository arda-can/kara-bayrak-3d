/**
 * Akdeniz izdüşümü: boylam/enlem → oyun koordinatı. Eşdikdörtgen izdüşüm, merkez enlemde
 * boylam ölçeği düzeltilir. Oyun ekseni: +X doğu, +Z güney (kuzey = -Z), y yukarı.
 * Ölçek: 1 birim = 125 m (oynanış için sıkıştırılmış; Lizbon–İstanbul ≈ 32.000 birim).
 */
export const GEO = {
  lon0: -11,
  lon1: 36.6,
  lat0: 30.0,
  lat1: 46.2,
  kmPerUnit: 0.125,
  /** Kara maskesi hücresi (birim). 16 birim = 2 km. */
  cell: 16,
} as const;

const LAT_C = (GEO.lat0 + GEO.lat1) / 2;
const LON_C = (GEO.lon0 + GEO.lon1) / 2;
const KM_LON = 111.32 * Math.cos((LAT_C * Math.PI) / 180);
const KM_LAT = 110.95;

export const WORLD_W = ((GEO.lon1 - GEO.lon0) * KM_LON) / GEO.kmPerUnit;
export const WORLD_H = ((GEO.lat1 - GEO.lat0) * KM_LAT) / GEO.kmPerUnit;
export const HALF_W = WORLD_W / 2;
export const HALF_H = WORLD_H / 2;
export const GRID_W = Math.ceil(WORLD_W / GEO.cell);
export const GRID_H = Math.ceil(WORLD_H / GEO.cell);

export const lonToX = (lon: number): number => ((lon - LON_C) * KM_LON) / GEO.kmPerUnit;
export const latToZ = (lat: number): number => ((LAT_C - lat) * KM_LAT) / GEO.kmPerUnit;
export const xToLon = (x: number): number => LON_C + (x * GEO.kmPerUnit) / KM_LON;
export const zToLat = (z: number): number => LAT_C - (z * GEO.kmPerUnit) / KM_LAT;

/** Dünya koordinatı → ızgara hücresi (kesirli; hücre merkezleri tam sayı + 0,5'te). */
export const xToGx = (x: number): number => (x + HALF_W) / GEO.cell;
export const zToGz = (z: number): number => (z + HALF_H) / GEO.cell;
