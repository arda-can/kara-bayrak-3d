// `npm run bot`: gerçek oyunda yağmacı botu oynatır; ekonomi simülatörünün ölçülmemiş varsayımlarını
// (arama süresi, savaş süresi, hasar, ganimet değeri, ölüm) ölçer. Çıktı: e2e/out/bot-raw.json
// Sabit tohum (?seed=N) ve hızlandırılmış sabit adımla (g.step) çalışır; dünya gerçek doğma sistemidir.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BASE, ROOT, ev, launchBrowser, newPage, startServer, sleep } from './harness.mjs';

const MINUTES = Number(process.env.BOT_MINUTES ?? 20);
const SEEDS = (process.env.BOT_SEEDS ?? '1,2,3').split(',').map(Number);

async function runSeed(browser, seed) {
  const { page, problems } = await newPage(browser);
  await page.goto(`${BASE}/?debug&seed=${seed}`, { waitUntil: 'load' });
  await ev(page, () => localStorage.clear());
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => !!window.game && document.querySelector('.menu-panel .btn'), { timeout: 30000 });
  await ev(page, () => [...document.querySelectorAll('.menu-panel .btn')].find((b) => b.textContent === 'Yeni Oyun').click());
  await page.waitForFunction(() => window.game.mode === 'playing');
  await ev(page, () => document.querySelector('.tutorial-skip')?.click());

  const out = await ev(
    page,
    async (minutes) => {
      const g = window.game;
      const dt = 1 / 60;
      const kizil = g.islands.find((i) => i.id === 'cezayir');
      const price = (good) => (kizil.prices[good] ?? 10) * 0.85;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const goods = Object.keys(g.ps.cargo);
      const cargoValue = () => goods.reduce((s, k) => s + g.ps.cargo[k] * price(k), 0);

      const raids = [];
      const trace = [];
      const causes = [];
      const process_trace = true;
      let deaths = 0;
      let wasDead = false;
      let target = null;
      let raidStart = g.timeSec; // arama başlangıcı
      let firstShot = null;
      let hp0 = g.player.hp;
      let wpIdx = 0;
      let wpAt = g.timeSec;
      let repairHp = 0;
      const total = minutes * 60;
      const startT = g.timeSec;

      const tier = () => (g.player.cannonsPerSide >= 6 ? 'safe' : 'weak');
      const pickTarget = () => {
        const k = g.player.kin;
        let best = null;
        let bd = 2400;
        for (const e of g.enemies) {
          if (e.faction !== 'merchant' || e.sinking || e.ai === 'released' || e.ai === 'surrendered' && e.plundered) continue;
          if (e.def.damage > 0 && tier() === 'weak') continue; // şalupa silahlı kalyona saldırmaz (simülatörle aynı kural)
          const d = Math.hypot(e.kin.x - k.x, e.kin.z - k.z);
          if (d < bd) { bd = d; best = e; }
        }
        return best;
      };

      const steer = (desired) => {
        const k = g.player.kin;
        const err = wrap(desired - k.heading);
        g.input.down.delete('KeyA');
        g.input.down.delete('KeyD');
        if (err > 0.06) g.input.down.add('KeyA');
        else if (err < -0.06) g.input.down.add('KeyD');
      };

      for (let i = 0; i < total * 60; i++) {
        if (g.mode === 'port') g.portMenu.close();
        if (g.mode === 'dead') {
          if (!wasDead) { deaths++; wasDead = true; const near = g.enemies.filter((e) => e.def.damage > 0 && !e.sinking).sort((a, b) => Math.hypot(a.kin.x - g.player.kin.x, a.kin.z - g.player.kin.z) - Math.hypot(b.kin.x - g.player.kin.x, b.kin.z - g.player.kin.z))[0]; causes.push(near ? near.def.id + ':' + near.ai : 'bilinmiyor'); target = null; firstShot = null; }
          g.step(dt);
          continue;
        }
        if (wasDead) { wasDead = false; raidStart = g.timeSec; hp0 = g.player.hp; }
        const pl = g.player;
        const k = pl.kin;

        // Hedef seçimi / geçerlilik
        if (target && (target.sinking || target.plundered || !g.enemies.includes(target) || Math.hypot(target.kin.x - k.x, target.kin.z - k.z) > 1800)) {
          if (target.sinking && firstShot !== null) {
            raids.push({ outcome: 'sunk', find: firstShot - raidStart, fight: g.timeSec - firstShot, dmg: Math.max(0, hp0 - pl.hp), value: 0 });
            raidStart = g.timeSec; firstShot = null; hp0 = pl.hp;
          }
          target = null;
        }
        if (!target) { target = pickTarget(); if (!target) { firstShot = null; } }

        if (!target) {
          // Dolaş: ticaret rotası üstünde adadan adaya
          // Yakındaki limanlar arasında dolaş (kara üstünden geçen uzak rotalar yok)
          const nearIsl = [...g.islands].sort((a, b) => Math.hypot(a.x - k.x, a.z - k.z) - Math.hypot(b.x - k.x, b.z - k.z)).slice(1, 5);
          if (g.timeSec - wpAt > 150) { wpIdx = (wpIdx + 1) % nearIsl.length; wpAt = g.timeSec; }
          const w = nearIsl[wpIdx % nearIsl.length];
          steer(Math.atan2(w.x - k.x, w.z - k.z));
          k.sail = 2;
        } else {
          const dx = target.kin.x - k.x;
          const dz = target.kin.z - k.z;
          const d = Math.hypot(dx, dz);
          // Önden nişan: hedefin gideceği yere yönel
          const tv = target.kin.speed;
          const lt = d / Math.max(20, k.speed);
          const ax = dx + Math.sin(target.kin.heading) * tv * lt;
          const az = dz + Math.cos(target.kin.heading) * tv * lt;
          const brgDirect = Math.atan2(dx, dz);
          const brg = target.ai === 'surrendered' ? brgDirect : Math.atan2(ax, az);
          if (target.ai === 'surrendered') {
            steer(brg);
            k.sail = d > 80 ? 2 : 1;
            if (g.port.boardTarget === target) {
              const gold0 = g.ps.gold;
              const v0 = cargoValue();
              g.board(target);
              const value = g.ps.gold - gold0 + (cargoValue() - v0);
              raids.push({ outcome: 'boarded', find: (firstShot ?? g.timeSec) - raidStart, fight: g.timeSec - (firstShot ?? g.timeSec), dmg: Math.max(0, hp0 - pl.hp), value });
              // Simülatörle aynı: yükü sat, onar
              for (const gd of goods) g.ps.cargo[gd] = 0;
              repairHp += Math.max(0, pl.maxHp - pl.hp);
              pl.hp = pl.maxHp; g.ps.hp = pl.hp;
              raidStart = g.timeSec; firstShot = null; hp0 = pl.hp; target = null;
            }
          } else {
            // Bordayı hedefe çevir: hedef iskele (sol) tarafta kalsın
            const aimSide = wrap(brg - k.heading) >= 0 ? 1 : -1; // +: hedef solda
            // Toplar doluyken bordayı çevir, dolarken kovala
            const ready = pl.reload.port <= 0 || pl.reload.starboard <= 0;
            steer(d > 160 || !ready ? brg : brg - aimSide * (Math.PI / 2));
            k.sail = d > 110 || target.ai === 'flee' ? 2 : 1;
            if (d < 245) {
              for (const side of ['port', 'starboard']) {
                if (pl.reload[side] > 0) continue;
                const beam = k.heading + (side === 'port' ? Math.PI / 2 : -Math.PI / 2);
                const off = Math.abs(wrap(brg - beam));
                if (off < 0.5) {
                  g.fire(pl, side, 0, true);
                  if (firstShot === null) firstShot = g.timeSec;
                }
              }
            }
            if (firstShot !== null && g.timeSec - firstShot > 300) { // takıldı: pes
              raids.push({ outcome: 'aborted', find: firstShot - raidStart, fight: g.timeSec - firstShot, dmg: Math.max(0, hp0 - pl.hp), value: 0 });
              raidStart = g.timeSec; firstShot = null; hp0 = pl.hp; target = null;
            }
          }
        }
        if (process_trace && i % 600 === 0 && target) trace.push([Math.round(g.timeSec), target.ai, Math.round(Math.hypot(target.kin.x - k.x, target.kin.z - k.z)), Math.round(target.hp), Math.round(k.speed), Math.round(target.kin.speed), Math.round(target.handling.maxSpeed), target.def.id, Math.round(pl.handling.maxSpeed)]);
        g.step(dt);
        if (i % 600 === 599) await new Promise((r) => setTimeout(r)); // tarayıcıyı dondurma
      }
      return { trace: trace.slice(0, 60), causes, raids, deaths, simMinutes: (g.timeSec - startT) / 60, repairGold: repairHp * 2 };
    },
    MINUTES,
  );
  const problemsText = problems.slice(0, 3);
  await page.close();
  return { seed, ...out, problems: problemsText };
}

const server = await startServer();
let browser;
const runs = [];
try {
  browser = await launchBrowser();
  for (const seed of SEEDS) {
    const t0 = Date.now();
    const r = await runSeed(browser, seed);
    const done = r.raids.filter((x) => x.outcome !== 'aborted');
    console.log(`tohum ${seed}: ${r.raids.length} yağma (${r.raids.filter((x) => x.outcome === 'boarded').length} borda), ölüm ${r.deaths}, ${r.simMinutes.toFixed(1)} sim-dk, ${((Date.now() - t0) / 1000).toFixed(0)} sn gerçek${r.problems.length ? ' | uyarı: ' + r.problems.join(' | ') : ''}`);
    void done;
    runs.push(r);
  }
} finally {
  await browser?.close();
  server.stop();
}
mkdirSync(path.join(ROOT, 'e2e', 'out'), { recursive: true });
writeFileSync(path.join(ROOT, 'e2e', 'out', 'bot-raw.json'), JSON.stringify({ minutesPerSeed: MINUTES, runs, at: new Date().toISOString() }, null, 2));
console.log('Kaydedildi: e2e/out/bot-raw.json');
await sleep(0);
