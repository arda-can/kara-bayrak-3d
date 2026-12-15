// `npx tsx scripts/ship-speeds.ts`: tüm gemilerin hız ve dönüşünü başlangıç şalupasıyla kıyaslar (eski ve yeni değerler).
import { CONFIG } from '../src/data/config';
import { BRANCH_NAMES, SHIPS, SHIP_ORDER } from '../src/data/ships';
import { DEG } from '../src/logic/mathx';
import { stepKinematics, type Kinematics } from '../src/logic/sailing';

/** 2026-12-15 öncesi değerler (hız, dönüş) ve eski rüzgâr eğrisi. */
const OLD: Record<string, [number, number]> = {
  kayik: [44, 52], sloop: [42, 46], tartane: [36, 36], kalyata: [41, 46], brigantine: [36, 38], pinas: [31, 30],
  sebek: [38, 40], corvette: [34, 34], carrack: [26, 24], kadirga: [36, 32], frigate: [31, 29], galleon: [24, 20],
  bastarda: [33, 26], manowar: [25, 17], flagship: [20, 13],
};
const OLD_WIND = { tail: 1, beam: 0.75, head: 0.35 };

function mult(a: number, w: { tail: number; beam: number; head: number }, floor = 0): number {
  const h = Math.PI / 2;
  const m = a <= h ? w.tail + (w.beam - w.tail) * (a / h) : w.beam + (w.head - w.beam) * Math.min(1, (a - h) / h);
  return Math.max(m, floor);
}
/** Rüzgâra göre rastgele rotada ortalama çarpan. */
function avgMult(w: typeof OLD_WIND, floor = 0): number {
  let s = 0;
  const n = 360;
  for (let i = 0; i < n; i++) s += mult((i / n) * Math.PI, w, floor);
  return s / n;
}
/** Dururken tam yelkenle 1000 birim (≈ 125 km) yol alma süresi, rüzgâr yandan. */
function timeTo(dist: number, maxSpeed: number, turnDeg: number, m: number): number {
  const k: Kinematics = { x: 0, z: 0, heading: 0, speed: 0, sail: 2 };
  const dt = 1 / 30;
  let t = 0;
  // Rüzgâr çarpanı m sabit kabul edilir (yandan rüzgârı taklit eden mult)
  while (k.z < dist && t < 600) {
    stepKinematics(k, 0, { maxSpeed: maxSpeed * m, turnRate: turnDeg * DEG }, 0, dt);
    t += dt;
  }
  return t;
}

const W = CONFIG.wind;
const ref = SHIPS.sloop;
const rows: string[] = [];
rows.push('| Gemi | Kol | Hız eski → yeni | Şalupaya göre eski → yeni | Karşı rüzgâr hızı eski → yeni | Dönüş °/sn eski → yeni | 180° dönüş sn eski → yeni | 1000 birim, yan rüzgâr, sn eski → yeni |');
rows.push('|---|---|---|---|---|---|---|---|');
for (const id of SHIP_ORDER) {
  const s = SHIPS[id];
  const o = OLD[id];
  const floor = s.oars ? W.oarFloor : 0;
  const pct = (v: number, r: number) => `%${Math.round((v / r) * 100)}`;
  const head = (v: number, w: typeof OLD_WIND, f: number) => (v * mult(Math.PI, w, f)).toFixed(1);
  const turn = (deg: number) => (180 / deg).toFixed(1);
  const t1000 = (v: number, deg: number, w: typeof OLD_WIND) => timeTo(1000, v, deg, mult(Math.PI / 2, w)).toFixed(0);
  rows.push(
    `| ${s.name} | ${BRANCH_NAMES[s.branch]} ${s.tier} | ${o ? o[0] : '—'} → ${s.maxSpeed} | ${o ? pct(o[0], OLD.sloop[0]) : '—'} → ${pct(s.maxSpeed, ref.maxSpeed)} | ${o ? head(o[0], OLD_WIND, 0) : '—'} → ${head(s.maxSpeed, W, floor)}${s.oars ? ' (kürek)' : ''} | ${o ? o[1] : '—'} → ${s.turnRateDeg} | ${o ? turn(o[1]) : '—'} → ${turn(s.turnRateDeg)} | ${o ? t1000(o[0], o[1], OLD_WIND) : '—'} → ${t1000(s.maxSpeed, s.turnRateDeg, W)} |`,
  );
}
console.log(rows.join('\n'));
console.log(`\nOrtalama rüzgâr çarpanı (rastgele rota): eski ${avgMult(OLD_WIND).toFixed(3)} → yeni ${avgMult(W).toFixed(3)}; kürekli ${avgMult(W, W.oarFloor).toFixed(3)}`);
