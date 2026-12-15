// `npx tsx scripts/coast-route.ts [eski|yeni]`: Ege'de limandan limana adaların arasından seyir.
// Rota: gövdenin sığdığı sudan (kıyıdan yarı genişlik + 4 birim açık) en kısa ızgara yolu. Gemi iyi bir oyuncu gibi
// rotada görebildiği en uzak noktaya dümen kırar. Kara yüzünden 8 sn ilerleyemezse "takıldı" sayılır.
import { ISLANDS, ISLAND_BY_ID } from '../src/data/islands';
import { SHIPS } from '../src/data/ships';
import type { IslandId, ShipId } from '../src/data/types';
import { mulberry32 } from '../src/logic/rng';
import { latToZ, lonToX } from '../src/world/geo';
import { coastDist } from '../src/world/land';
import { sailRoute, seaRoute } from '../src/sim/navigation';

const MODE = (process.argv[2] ?? 'yeni') as 'eski' | 'yeni';

const PAIRS: [IslandId, IslandId][] = [
  ['izmir', 'sakiz'], ['izmir', 'midilli'], ['sakiz', 'midilli'], ['midilli', 'gelibolu'], ['izmir', 'rodos'],
  ['sakiz', 'naksos'], ['naksos', 'rodos'], ['naksos', 'kandiye'], ['kandiye', 'rodos'], ['naksos', 'mani'],
  ['mani', 'selanik'], ['selanik', 'midilli'], ['gelibolu', 'istanbul'], ['sakiz', 'selanik'], ['izmir', 'naksos'],
];

/** Ege'de rastgele açık su noktaları (adaların arası dahil). */
function randomPairs(n: number): [{ x: number; z: number }, { x: number; z: number }][] {
  const rng = mulberry32(2026);
  const pt = () => {
    for (;;) {
      const x = lonToX(23 + rng() * 5.5);
      const z = latToZ(35.6 + rng() * 4.6);
      if (coastDist(x, z) < -40) return { x, z };
    }
  };
  const out: [{ x: number; z: number }, { x: number; z: number }][] = [];
  while (out.length < n) {
    const a = pt();
    const b = pt();
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d > 500 && d < 2500) out.push([a, b]);
  }
  return out;
}

/** AKDENIZ=1: bütün limanlar, birbirine 300-1800 birim uzaktaki her çift (Ege dışı da). */
function medPairs(): { name: string; a: { x: number; z: number }; b: { x: number; z: number } }[] {
  const ports = ISLANDS.filter((i) => !i.hidden);
  const out: { name: string; a: { x: number; z: number }; b: { x: number; z: number } }[] = [];
  for (let i = 0; i < ports.length; i++)
    for (let j = i + 1; j < ports.length; j++) {
      const d = Math.hypot(ports[i].x - ports[j].x, ports[i].z - ports[j].z);
      if (d > 300 && d < 1800) out.push({ name: `${ports[i].id}→${ports[j].id}`, a: ports[i], b: ports[j] });
    }
  return out;
}

const trips: { name: string; a: { x: number; z: number }; b: { x: number; z: number } }[] = process.env.AKDENIZ
  ? medPairs()
  : [
      ...PAIRS.map(([a, b]) => ({ name: `${a}→${b}`, a: ISLAND_BY_ID[a], b: ISLAND_BY_ID[b] })),
      ...randomPairs(25).map(([a, b], i) => ({ name: `rastgele ${i + 1}`, a, b })),
    ];
console.log(`Mod: ${MODE}, ${trips.length} yolculuk${process.env.AKDENIZ ? ' (bütün Akdeniz, liman çiftleri)' : ` (${PAIRS.length} liman arası + 25 rastgele adalar arası)`}`);
for (const id of ['sloop', 'galleon', 'flagship'] as ShipId[]) {
  const s = SHIPS[id];
  let done = 0;
  let stallN = 0;
  let stallSec = 0;
  let noRoute = 0;
  let total = 0;
  const where: string[] = [];
  trips.forEach((tr, i) => {
    const path = seaRoute(tr.a, tr.b, s.width * 0.6 + 4);
    if (!path || path.length < 4) {
      noRoute++;
      if (where.length < 10) where.push(`${tr.name}: ${path ? 'çok kısa' : 'rota yok'}`);
      return;
    }
    const r = sailRoute(id, path, (i * 1.7) % (Math.PI * 2), MODE);
    total += r.time;
    if (r.done) done++;
    stallN += r.stalls.length;
    for (const st of r.stalls) {
      stallSec += st.sec < 0 ? r.time : st.sec;
      if (where.length < 10) where.push(`${tr.name} ${st.at} (${st.sec < 0 ? 'kurtulamadı' : st.sec.toFixed(0) + ' sn'})`);
    }
    if (!r.done && r.stalls.length === 0 && where.length < 10) where.push(`${tr.name}: süre doldu`);
  });
  const n = trips.length - noRoute;
  console.log(`${s.name.padEnd(13)} vardı ${done}/${n}, takılma ${stallN} kez (toplam ${Math.round(stallSec)} sn), ortalama yolculuk ${Math.round(total / Math.max(1, n))} sn${noRoute ? `, rota yok ${noRoute}` : ''}`);
  if (where.length) console.log('   ' + where.join('\n   '));
}
