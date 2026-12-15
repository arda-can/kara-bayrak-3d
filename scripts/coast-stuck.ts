// `npx tsx scripts/coast-stuck.ts [eski|yeni] [bölge]`: gemiler kıyıda sıkışıyor mu?
// Kıyı boyunca yüzlerce noktada gemiyi burnu karaya dönük başlatır, oyuncu gibi dümeni bir yana kırar
// ve kurtulup kurtulamadığını ölçer; ayrıca kıyıya sürterek giden geminin hızını ölçer.
// Bölgeler: ege (İzmir, Sakız, Midilli, Rodos, Kiklad), akdeniz (tüm harita, seyrek).
import { CONFIG } from '../src/data/config';
import { SHIPS } from '../src/data/ships';
import type { ShipId } from '../src/data/types';
import { DEG, moveToward } from '../src/logic/mathx';
import { applyWorldBounds, stepKinematics, targetSpeed, type Kinematics } from '../src/logic/sailing';
import { latToZ, lonToX, xToLon, zToLat } from '../src/world/geo';
import { coastDist, collideShip, resolveLandCollision, seaward } from '../src/world/land';

const MODE = (process.argv[2] ?? 'yeni') as 'eski' | 'yeni';
const REGION = process.argv[3] ?? 'ege';
const BOX = REGION === 'ege' ? { lon: [22.8, 29.6], lat: [35.0, 41.0], step: 20 } : { lon: [-6, 36.5], lat: [30, 46], step: 60 };
const SHIP_IDS: ShipId[] = ['sloop', 'galleon', 'flagship'];
const DT = 1 / 60;


/** Oyuncu gemisinin bir fizik adımı (game.ts ile aynı sıra). */
function step(k: Kinematics, rudderState: { r: number }, target: number, id: ShipId, wind: number): boolean {
  const s = SHIPS[id];
  const h = { maxSpeed: s.maxSpeed, turnRate: s.turnRateDeg * DEG, windFloor: s.oars ? CONFIG.wind.oarFloor : 0 };
  rudderState.r = moveToward(rudderState.r, target, CONFIG.sailing.rudderRate * DT);
  stepKinematics(k, rudderState.r, h, wind, DT);
  applyWorldBounds(k, DT);
  if (MODE === 'eski') {
    if (resolveLandCollision(k, s.length * 0.32)) {
      k.speed = Math.min(k.speed, 5);
      return true;
    }
    return false;
  }
  return collideShip(k, s.length, s.width, s.maxSpeed, DT);
}

interface Coast {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

function coastPoints(): Coast[] {
  const out: Coast[] = [];
  const x0 = lonToX(BOX.lon[0]);
  const x1 = lonToX(BOX.lon[1]);
  const z0 = latToZ(BOX.lat[1]);
  const z1 = latToZ(BOX.lat[0]);
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x += BOX.step) {
    for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z += BOX.step) {
      const d = coastDist(x, z);
      if (Math.abs(d) > BOX.step * 0.5) continue;
      // Kıyı çizgisine yaklaştır
      const n = seaward(x, z);
      const cx = x + n.x * d;
      const cz = z + n.z * d;
      if (Math.abs(coastDist(cx, cz)) > 4) continue;
      // Gemi doğabilecek kadar açık su olmalı (kapalı göl, kanal içi değil)
      if (coastDist(cx + n.x * 60, cz + n.z * 60) > -40) continue;
      out.push({ x: cx, z: cz, nx: n.x, nz: n.z });
    }
  }
  return out;
}

const pts = coastPoints();
const winds = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
console.log(`Mod: ${MODE}, bölge: ${REGION}, kıyı noktası: ${pts.length}`);

for (const id of SHIP_IDS) {
  const s = SHIPS[id];
  let cases = 0;
  let stuck = 0;
  let slow = 0;
  const escT: number[] = [];
  const stuckAt: string[] = [];
  let rubRatio = 0;
  let rubN = 0;
  pts.forEach((p, i) => {
    const wind = winds[i % 4];
    const into = Math.atan2(-p.nx, -p.nz);
    // A) Burnu karaya: iki yöne dümen kırılır, en iyisi sayılır
    for (const off of [-40, 0, 40]) {
      cases++;
      let best = Infinity;
      for (const target of [-1, 1]) {
        const k: Kinematics = { x: p.x + p.nx * s.length * 0.45, z: p.z + p.nz * s.length * 0.45, heading: into + off * DEG, speed: s.maxSpeed * 0.5, sail: 2 };
        const rs = { r: 0 };
        const sx = k.x;
        const sz = k.z;
        for (let t = 0; t < 30; t += DT) {
          // Oyuncu gibi: burun en yakın kıyıdan uzaklaşana kadar dümen tam, sonra düz
          const ln = seaward(k.x, k.z);
          const away = Math.sin(k.heading) * ln.x + Math.cos(k.heading) * ln.z;
          step(k, rs, away > 0.3 ? 0 : target, id, wind);
          // Kurtuldu: açık suya çıktı; dar körfezde ise gemi boyunun 1,5 katı yol alıp serbestçe yürüyor
          const open = coastDist(k.x, k.z) < -s.length * 0.6 && Math.hypot(k.x - sx, k.z - sz) > s.length;
          const moving = Math.hypot(k.x - sx, k.z - sz) > s.length * 1.5 && k.speed > s.maxSpeed * 0.3;
          if ((open || moving) && k.speed > 6) {
            best = Math.min(best, t);
            break;
          }
        }
      }
      if (best === Infinity) {
        stuck++;
        if (stuckAt.length < 12) stuckAt.push(`${zToLat(p.z).toFixed(2)}K ${xToLon(p.x).toFixed(2)}D`);
      } else {
        escT.push(best);
        if (best > 15) slow++;
      }
    }
    // B) Kıyıya 15° sürterek, dümen düz: ortalama hız / açık denizdeki hızı
    const tang = into + (i % 2 ? 1 : -1) * 75 * DEG; // karaya 15° açıyla
    const k: Kinematics = { x: p.x + p.nx * (s.width * 0.6 + 1), z: p.z + p.nz * (s.width * 0.6 + 1), heading: tang, speed: s.maxSpeed * 0.8, sail: 2 };
    const free = targetSpeed({ ...k }, { maxSpeed: s.maxSpeed, turnRate: 1 }, wind);
    const rs = { r: 0 };
    let sum = 0;
    let n = 0;
    for (let t = 0; t < 8; t += DT) {
      step(k, rs, 0, id, wind);
      k.heading = tang; // oyuncu rotayı tutar
      if (t > 2) {
        sum += k.speed;
        n++;
      }
    }
    rubRatio += sum / n / Math.max(1, free);
    rubN++;
  });
  escT.sort((a, b) => a - b);
  const med = escT[Math.floor(escT.length / 2)] ?? NaN;
  const p90 = escT[Math.floor(escT.length * 0.9)] ?? NaN;
  console.log(
    `${s.name.padEnd(13)} burun karada: ${cases} durum, sıkıştı ${stuck} (%${((stuck / cases) * 100).toFixed(1)}), 15 sn'den uzun ${slow}, kurtulma ortanca ${med.toFixed(1)} sn, %90 ${p90.toFixed(1)} sn | kıyıya sürterken hız: açık denizin %${Math.round((rubRatio / rubN) * 100)}`,
  );
  if (stuckAt.length) console.log('   sıkıştığı yerler:', stuckAt.join('; '));
}
